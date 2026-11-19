import { app, type BrowserWindow } from 'electron'
import type { ChildProcess } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { prepareGame } from '../core/install'
import { launchGame, redactArgs, buildLaunchArgs, splitArgs, type LaunchOptions } from '../core/launch'
import { fetchModpackManifest, validateManifest, type ModpackManifest } from '../core/modpack'
import { gamePaths } from '../core/paths'
import type { GameState, ModpackInfo } from '../shared/ipc'
import { gameAccount } from './accounts'
import { config, dataRoot } from './config'
import { getSettings } from './settings'

type Emit = { state(s: GameState): void; log(line: string): void }

let state: GameState = { status: 'idle' }
let child: ChildProcess | null = null
let abort: AbortController | null = null
let emitter: Emit = { state: () => undefined, log: () => undefined }
const logBuffer: string[] = []

export function setGameEmitter(e: Emit): void {
  emitter = e
}

export function gameState(): GameState {
  return state
}

function setState(s: GameState) {
  state = s
  emitter.state(s)
}

function log(line: string) {
  logBuffer.push(line)
  if (logBuffer.length > 5000) logBuffer.shift()
  emitter.log(line)
}

export function recentLogs(): string[] {
  return [...logBuffer]
}

const paths = () => gamePaths(dataRoot())
const cachedManifest = () => join(paths().root, 'modpack.json')

/**
 * Récupère le manifeste du modpack. Si le site est injoignable, on réutilise
 * la dernière copie téléchargée pour que les joueurs puissent quand même jouer.
 */
export async function loadManifest(): Promise<ModpackManifest> {
  try {
    const manifest = await fetchModpackManifest(config.modpackManifestUrl)
    await mkdir(paths().root, { recursive: true })
    await writeFile(cachedManifest(), JSON.stringify(manifest, null, 2))
    return manifest
  } catch (err) {
    try {
      const manifest = validateManifest(JSON.parse(await readFile(cachedManifest(), 'utf8')))
      log(`[Launcher] Modpack injoignable, utilisation de la copie locale (${(err as Error).message})`)
      return manifest
    } catch {
      throw new Error(`Impossible de récupérer le modpack : ${(err as Error).message}`)
    }
  }
}

export async function modpackInfo(): Promise<ModpackInfo | null> {
  try {
    const m = await loadManifest()
    return {
      version: m.version,
      minecraft: m.minecraft,
      loader: m.loader && m.loader.type !== 'vanilla' ? `${m.loader.type} ${m.loader.version}` : 'vanilla',
      server: m.server,
      recommendedMemoryMb: m.recommendedMemoryMb
    }
  } catch {
    return null
  }
}

export async function play(win: BrowserWindow | null, opts: { repair?: boolean } = {}): Promise<void> {
  if (state.status === 'preparing' || state.status === 'running') return
  abort = new AbortController()
  try {
    setState({ status: 'preparing', progress: { phase: 'version', label: 'Connexion…' } })
    const account = await gameAccount()
    const manifest = await loadManifest()
    const settings = getSettings()
    const p = paths()

    const prepared = await prepareGame(p, manifest, {
      verify: opts.repair ? 'hash' : 'size',
      signal: abort.signal,
      javaOverride: settings.javaPath || undefined,
      onLog: (l) => log(`[Installeur] ${l}`),
      onProgress: (progress) => setState({ status: 'preparing', progress })
    })

    const launch: LaunchOptions = {
      java: prepared.java,
      version: prepared.version,
      account,
      classpath: prepared.classpath,
      gameDir: p.game,
      assetsDir: p.assets,
      legacyAssetsDir: prepared.legacyAssetsDir,
      librariesDir: p.libraries,
      nativesDir: prepared.nativesDir,
      memory: { minMb: Math.min(1024, settings.memoryMb), maxMb: settings.memoryMb },
      extraJvmArgs: [...(manifest.jvmArgs ?? []), ...splitArgs(settings.jvmArgs)],
      resolution: { width: settings.width, height: settings.height, fullscreen: settings.fullscreen },
      server: settings.autoConnect && manifest.server ? manifest.server : undefined,
      launcherName: config.name,
      launcherVersion: app.getVersion()
    }
    log(`[Launcher] Lancement de ${prepared.versionId} pour ${account.name}`)
    log(`[Launcher] ${prepared.java} ${redactArgs(buildLaunchArgs(launch), account.accessToken).join(' ')}`)

    child = await launchGame(launch)
    const startedAt = Date.now()
    setState({ status: 'running', startedAt })
    const onData = (buf: Buffer) => buf.toString('utf8').split(/\r?\n/).forEach((l) => l && log(l))
    child.stdout?.on('data', onData)
    child.stderr?.on('data', onData)

    if (settings.onLaunch === 'hide') win?.hide()
    else if (settings.onLaunch === 'minimize') win?.minimize()

    child.on('error', (err) => {
      log(`[Launcher] Impossible de démarrer Java : ${err.message}`)
      setState({ status: 'error', message: `Impossible de démarrer Java : ${err.message}` })
      win?.show()
    })
    child.on('close', (code) => {
      child = null
      log(`[Launcher] Jeu fermé (code ${code})`)
      win?.show()
      // Un arrêt rapide avec un code d'erreur est presque toujours un crash au démarrage.
      if (code && code !== 0 && Date.now() - startedAt < 5 * 60 * 1000) {
        setState({ status: 'error', message: `Le jeu s'est arrêté de façon inattendue (code ${code}). Consulte la console pour les détails.` })
      } else {
        setState({ status: 'idle' })
      }
    })
  } catch (err) {
    const message = abort?.signal.aborted ? 'Lancement annulé.' : (err as Error).message
    log(`[Launcher] Erreur : ${message}`)
    setState({ status: 'error', message })
  } finally {
    abort = null
  }
}

export function killGame(): void {
  abort?.abort(new Error('Annulé'))
  child?.kill()
}
