import { app } from 'electron'
import electronUpdater from 'electron-updater'
import type { UpdateState } from '../shared/ipc'

const { autoUpdater } = electronUpdater

/** Temps maximal pour savoir s'il existe une nouvelle version au démarrage (hors ligne, GitHub lent…). */
const STARTUP_CHECK_TIMEOUT_MS = 10_000
/** Au démarrage, un téléchargement bloqué plus longtemps que ça continue en arrière-plan. */
const STALL_TIMEOUT_MS = 30_000
/** Nouvelle vérification si le launcher reste ouvert longtemps. */
const RECHECK_INTERVAL_MS = 2 * 60 * 60 * 1000

let state: UpdateState = { status: app.isPackaged ? 'checking' : 'none' }

export function updateState(): UpdateState {
  return state
}

/**
 * Mises à jour du launcher depuis les Releases GitHub (voir electron-builder.yml et .github/workflows/release.yml).
 *
 * Au démarrage, l'écran de chargement attend le résultat : si une nouvelle version existe, elle est téléchargée
 * (progression affichée), installée sans assistant, puis le launcher redémarre tout seul. Sans connexion ou en cas
 * d'erreur, le launcher démarre normalement. Une version publiée pendant que le launcher est ouvert est téléchargée
 * en arrière-plan et proposée par un bandeau (et installée de toute façon à la fermeture).
 */
export function initUpdater(emit: (s: UpdateState) => void): void {
  const set = (s: UpdateState): void => {
    state = s
    emit(s)
  }
  if (!app.isPackaged || process.env.BUILDEV_NO_UPDATE) {
    set({ status: 'none' })
    return
  }

  // Tant que l'écran de démarrage est affiché, la mise à jour s'installe tout de suite.
  let startup = true
  const endStartup = (): void => {
    if (!startup) return
    startup = false
    clearTimeout(timeout)
    clearTimeout(stall)
    set({ status: 'none' })
  }
  let stall: ReturnType<typeof setTimeout> | undefined
  const watchStall = (): void => {
    clearTimeout(stall)
    stall = setTimeout(endStartup, STALL_TIMEOUT_MS)
  }
  const timeout = setTimeout(() => {
    if (state.status === 'checking') endStartup()
  }, STARTUP_CHECK_TIMEOUT_MS)

  let version = ''
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('update-available', (info) => {
    version = info.version
    if (startup) {
      clearTimeout(timeout)
      watchStall()
      set({ status: 'downloading', version, percent: 0 })
    }
  })
  autoUpdater.on('update-not-available', () => endStartup())
  autoUpdater.on('download-progress', (p) => {
    if (!startup) return
    watchStall()
    set({ status: 'downloading', version, percent: Math.floor(p.percent) })
  })
  autoUpdater.on('update-downloaded', (info) => {
    if (startup) {
      clearTimeout(stall)
      set({ status: 'installing', version: info.version })
      // Laisse le temps d'afficher « Installation… », puis installe sans assistant et relance le launcher.
      setTimeout(() => autoUpdater.quitAndInstall(true, true), 900)
    } else {
      set({ status: 'ready', version: info.version })
    }
  })
  autoUpdater.on('error', (err) => {
    console.error('[updater]', err)
    endStartup()
  })

  autoUpdater.checkForUpdates().catch((err) => {
    console.error('[updater]', err)
    endStartup()
  })
  setInterval(() => autoUpdater.checkForUpdates().catch(() => undefined), RECHECK_INTERVAL_MS)
}

export function installUpdate(): void {
  if (app.isPackaged) autoUpdater.quitAndInstall(true, true)
}
