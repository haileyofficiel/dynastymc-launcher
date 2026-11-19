import { app } from 'electron'
import electronUpdater from 'electron-updater'
import type { UpdateState } from '../shared/ipc'

const { autoUpdater } = electronUpdater

/**
 * Mises à jour automatiques du launcher via GitHub Releases (voir electron-builder.yml).
 * Ne fait rien en développement.
 */
export function initUpdater(emit: (s: UpdateState) => void): void {
  if (!app.isPackaged) return
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('update-available', (info) => emit({ status: 'available', version: info.version }))
  autoUpdater.on('download-progress', (p) => emit({ status: 'downloading', percent: Math.round(p.percent) }))
  autoUpdater.on('update-downloaded', (info) => emit({ status: 'ready', version: info.version }))
  autoUpdater.on('error', (err) => console.error('[updater]', err))
  autoUpdater.checkForUpdates().catch((err) => console.error('[updater]', err))
  // Nouvelle vérification toutes les 2 heures si le launcher reste ouvert.
  setInterval(() => autoUpdater.checkForUpdates().catch(() => undefined), 2 * 60 * 60 * 1000)
}

export function installUpdate(): void {
  if (app.isPackaged) autoUpdater.quitAndInstall()
}
