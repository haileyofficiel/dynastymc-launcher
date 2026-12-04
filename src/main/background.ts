import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { prepareGame } from '../core/install'
import type { BackgroundState } from '../shared/ipc'
import { gameState, instancePaths } from './game'
import { getServer, listServers, loadManifest } from './servers'
import { getSettings } from './settings'

/**
 * Mise à jour des modpacks en arrière-plan : tant que le launcher est ouvert, les nouveaux
 * fichiers (et même la première installation) se téléchargent tout seuls, et « Jouer » est instantané.
 */

const FIRST_CHECK_DELAY = 20_000
const INTERVAL = 30 * 60 * 1000

let state: BackgroundState = { status: 'idle' }
let emit: (s: BackgroundState) => void = () => undefined
let onUpdated: (serverName: string, version: string) => void = () => undefined
let running: { abort: AbortController; done: Promise<void> } | null = null
let timer: NodeJS.Timeout | null = null

function setState(s: BackgroundState) {
  state = s
  emit(s)
}

export function backgroundState(): BackgroundState {
  return state
}

const versionFile = (serverId: string) => join(instancePaths(serverId).game, '.buildev', 'installed.json')

async function installedVersion(serverId: string): Promise<string | null> {
  try {
    return (JSON.parse(await readFile(versionFile(serverId), 'utf8')) as { version: string }).version
  } catch {
    return null
  }
}

/** Version du modpack réellement installée (après une préparation complète). */
export async function markInstalled(serverId: string, version: string): Promise<void> {
  await mkdir(join(instancePaths(serverId).game, '.buildev'), { recursive: true })
  await writeFile(versionFile(serverId), JSON.stringify({ version, at: new Date().toISOString() }))
}

/** Serveurs à tenir à jour : celui sélectionné et ceux déjà installés. */
async function serversToUpdate(): Promise<string[]> {
  const ids = new Set<string>()
  const selected = getSettings().selectedServer
  const servers = await listServers().catch(() => [])
  if (selected && servers.some((s) => s.id === selected)) ids.add(selected)
  else if (servers[0]) ids.add(servers[0].id)
  for (const s of servers) if (existsSync(instancePaths(s.id).game)) ids.add(s.id)
  return [...ids]
}

async function updateServer(serverId: string, signal: AbortSignal): Promise<void> {
  const server = await getServer(serverId)
  setState({ status: 'checking', serverId })
  const manifest = await loadManifest(server)
  const before = await installedVersion(serverId)
  await prepareGame(instancePaths(serverId), manifest, {
    signal,
    onProgress: (p) => {
      const percent = p.totalBytes ? Math.round(((p.bytes ?? 0) / p.totalBytes) * 100) : p.total ? Math.round(((p.done ?? 0) / p.total) * 100) : null
      setState({ status: 'downloading', serverId, percent })
    }
  })
  await markInstalled(serverId, manifest.version)
  setState({ status: 'ready', serverId, version: manifest.version })
  if (before !== null && before !== manifest.version) onUpdated(server.name, manifest.version)
}

/** Lance une vérification maintenant (sauf si le jeu est en cours ou déjà en préparation). */
export function checkNow(): void {
  if (running || !getSettings().backgroundUpdates) return
  if (gameState().status === 'preparing' || gameState().status === 'running') return
  const abort = new AbortController()
  const done = (async () => {
    try {
      for (const id of await serversToUpdate()) {
        if (abort.signal.aborted) break
        await updateServer(id, abort.signal)
      }
    } catch (err) {
      if (!abort.signal.aborted && state.status !== 'idle' && 'serverId' in state) {
        setState({ status: 'error', serverId: state.serverId, message: (err as Error).message })
      } else if (abort.signal.aborted) {
        setState({ status: 'idle' })
      }
    } finally {
      running = null
    }
  })()
  running = { abort, done }
}

/** Arrête la mise à jour en cours (le lancement du jeu reprendra là où elle s'est arrêtée). */
export async function stopBackground(): Promise<void> {
  if (!running) return
  running.abort.abort(new Error('Lancement du jeu'))
  await running.done.catch(() => undefined)
}

export function startBackgroundUpdates(
  emitter: (s: BackgroundState) => void,
  updated: (serverName: string, version: string) => void
): void {
  emit = emitter
  onUpdated = updated
  setTimeout(checkNow, FIRST_CHECK_DELAY)
  timer = setInterval(checkNow, INTERVAL)
}

export function stopBackgroundUpdates(): void {
  if (timer) clearInterval(timer)
  timer = null
  void stopBackground()
}
