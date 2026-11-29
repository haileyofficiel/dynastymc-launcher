import { app, type BrowserWindow } from 'electron'
import type { ChildProcess } from 'node:child_process'
import { prepareGame } from '../core/install'
import { launchGame, redactArgs, buildLaunchArgs, splitArgs, type LaunchOptions } from '../core/launch'
import { downloadFile, fileSize } from '../core/http'
import { gamePaths } from '../core/paths'
import type { ServerEntry } from '../core/servers'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { GameState, ModpackInfo } from '../shared/ipc'
import { gameAccount } from './accounts'
import { config, dataRoot } from './config'
import { getServer, loadManifest } from './servers'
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

const LOADER_NAMES = { fabric: 'Fabric', quilt: 'Quilt', neoforge: 'NeoForge', forge: 'Forge', vanilla: 'Vanilla' } as const

export function instancePaths(serverId: string) {
  return gamePaths(dataRoot(), serverId)
}

export async function modpackInfo(serverId: string): Promise<ModpackInfo | null> {
  try {
    const m = await loadManifest(await getServer(serverId))
    return {
      version: m.version,
      minecraft: m.minecraft,
      loader: m.loader && m.loader.type !== 'vanilla' ? `${LOADER_NAMES[m.loader.type]} ${m.loader.version}` : 'Vanilla',
      server: m.server,
      recommendedMemoryMb: m.recommendedMemoryMb
    }
  } catch {
    return null
  }
}

/**
 * Réglages transmis au mod Buildev : serveur imposé, titre et icône de la fenêtre du jeu.
 * Sans le mod, ces propriétés sont simplement ignorées par le jeu.
 */
async function studioJvmArgs(server: ServerEntry, gameDir: string, target?: { address: string; port?: number }): Promise<string[]> {
  const args = [`-Dbuildev.title=${server.name}`, `-Dbuildev.serverName=${server.name}`]
  if (target) args.push(`-Dbuildev.server=${target.address}${target.port && target.port !== 25565 ? `:${target.port}` : ''}`)
  if (server.icon) {
    const icon = join(gameDir, '.buildev', 'icon.png')
    try {
      await downloadFile({ url: server.icon, path: icon })
      args.push(`-Dbuildev.icon=${icon}`)
    } catch {
      // Icône injoignable : on garde l'icône précédente si elle existe.
      if ((await fileSize(icon)) !== null) args.push(`-Dbuildev.icon=${icon}`)
    }
  }
  return args
}

/**
 * Au tout premier lancement, Minecraft affiche un écran d'accessibilité et attend un clic
 * avant de rejoindre le serveur. On le désactive, sans toucher à un options.txt existant.
 */
async function skipFirstLaunchScreens(gameDir: string): Promise<void> {
  const options = join(gameDir, 'options.txt')
  if ((await fileSize(options)) !== null) return
  await mkdir(gameDir, { recursive: true })
  await writeFile(options, 'onboardAccessibility:false\n')
}

export async function play(win: BrowserWindow | null, serverId: string, opts: { repair?: boolean } = {}): Promise<void> {
  if (state.status === 'preparing' || state.status === 'running') return
  abort = new AbortController()
  try {
    setState({ status: 'preparing', serverId, progress: { phase: 'version', label: 'Connexion…' } })
    const account = await gameAccount()
    const server = await getServer(serverId)
    const manifest = await loadManifest(server, (reason) => log(`[Launcher] ${server.name} : ${reason}`))
    const settings = getSettings()
    const p = instancePaths(server.id)

    const prepared = await prepareGame(p, manifest, {
      verify: opts.repair ? 'hash' : 'size',
      signal: abort.signal,
      javaOverride: settings.javaPath || undefined,
      onLog: (l) => log(`[Installeur] ${l}`),
      onProgress: (progress) => setState({ status: 'preparing', serverId, progress })
    })

    await skipFirstLaunchScreens(p.game)
    const target = manifest.server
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
      extraJvmArgs: [...(manifest.jvmArgs ?? []), ...splitArgs(settings.jvmArgs), ...(await studioJvmArgs(server, p.game, target))],
      resolution: { width: settings.width, height: settings.height, fullscreen: settings.fullscreen },
      // Le jeu rejoint toujours le serveur du studio (le mod Buildev bloque les autres serveurs).
      server: target,
      launcherName: config.name.replace(/\s+/g, ''),
      launcherVersion: app.getVersion()
    }
    log(`[Launcher] Lancement de ${server.name} (${prepared.versionId}) pour ${account.name}`)
    log(`[Launcher] ${prepared.java} ${redactArgs(buildLaunchArgs(launch), account.accessToken).join(' ')}`)

    child = await launchGame(launch)
    const startedAt = Date.now()
    setState({ status: 'running', serverId, startedAt })
    const onData = (buf: Buffer) => buf.toString('utf8').split(/\r?\n/).forEach((l) => l && log(l))
    child.stdout?.on('data', onData)
    child.stderr?.on('data', onData)

    if (settings.onLaunch === 'hide') win?.hide()
    else if (settings.onLaunch === 'minimize') win?.minimize()

    child.on('error', (err) => {
      log(`[Launcher] Impossible de démarrer Java : ${err.message}`)
      setState({ status: 'error', serverId, message: `Impossible de démarrer Java : ${err.message}` })
      win?.show()
    })
    child.on('close', (code) => {
      child = null
      log(`[Launcher] Jeu fermé (code ${code})`)
      win?.show()
      // Un arrêt rapide avec un code d'erreur est presque toujours un crash au démarrage.
      if (code && code !== 0 && Date.now() - startedAt < 5 * 60 * 1000) {
        setState({
          status: 'error',
          serverId,
          message: `Le jeu s'est arrêté de façon inattendue (code ${code}). Consulte la console pour les détails.`
        })
      } else {
        setState({ status: 'idle' })
      }
    })
  } catch (err) {
    const message = abort?.signal.aborted ? 'Lancement annulé.' : (err as Error).message
    log(`[Launcher] Erreur : ${message}`)
    setState({ status: 'error', serverId, message })
  } finally {
    abort = null
  }
}

export function killGame(): void {
  abort?.abort(new Error('Annulé'))
  child?.kill()
}
