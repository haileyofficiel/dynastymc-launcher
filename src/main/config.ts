import { app } from 'electron'
import { join } from 'node:path'
import rawConfig from '../../launcher.config.json'

export interface LauncherConfig {
  name: string
  dataFolderName: string
  modpackManifestUrl: string
  newsUrl?: string
  microsoftClientId: string
  links: Record<string, string>
}

/**
 * En développement, DYNASTY_MANIFEST_URL et DYNASTY_NEWS_URL permettent de tester
 * avec un modpack local sans toucher à launcher.config.json.
 */
export const config: LauncherConfig = {
  ...rawConfig,
  ...(!app.isPackaged && process.env.DYNASTY_MANIFEST_URL ? { modpackManifestUrl: process.env.DYNASTY_MANIFEST_URL } : {}),
  ...(!app.isPackaged && process.env.DYNASTY_NEWS_URL ? { newsUrl: process.env.DYNASTY_NEWS_URL } : {})
}

export function microsoftConfigured(): boolean {
  return Boolean(config.microsoftClientId) && !config.microsoftClientId.startsWith('REMPLACER')
}

/**
 * Le compte hors-ligne n'existe que pour développer et tester le launcher :
 * jamais dans une version installée, et seulement si on le demande explicitement.
 */
export function devOfflineAllowed(): boolean {
  return !app.isPackaged && process.env.DYNASTY_DEV_OFFLINE === '1'
}

/** Dossier des fichiers du jeu (.dynastymc). */
export function dataRoot(): string {
  if (!app.isPackaged && process.env.DYNASTY_DATA_DIR) return process.env.DYNASTY_DATA_DIR
  const home = app.getPath('home')
  if (process.platform === 'win32') return join(app.getPath('appData'), `.${config.dataFolderName}`)
  if (process.platform === 'darwin') return join(home, 'Library', 'Application Support', config.dataFolderName)
  return join(home, `.${config.dataFolderName}`)
}
