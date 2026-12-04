import { app } from 'electron'
import { join } from 'node:path'
import rawConfig from '../../launcher.config.json'

export interface LauncherConfig {
  name: string
  dataFolderName: string
  /** Liste des serveurs du studio (servers/servers.json). */
  serversUrl: string
  microsoftClientId: string
  /** Application Discord pour Rich Presence (vide = désactivé). */
  discordClientId?: string
  links: { website?: string; discord?: string }
}

/**
 * En développement, BUILDEV_SERVERS_URL permet de tester avec une liste de serveurs
 * locale sans toucher à launcher.config.json.
 */
export const config: LauncherConfig = {
  ...rawConfig,
  ...(!app.isPackaged && process.env.BUILDEV_SERVERS_URL ? { serversUrl: process.env.BUILDEV_SERVERS_URL } : {})
}

export function microsoftConfigured(): boolean {
  return Boolean(config.microsoftClientId) && !config.microsoftClientId.startsWith('REMPLACER')
}

/**
 * Le compte hors-ligne n'existe que pour développer et tester le launcher :
 * jamais dans une version installée, et seulement si on le demande explicitement.
 */
export function devOfflineAllowed(): boolean {
  return !app.isPackaged && process.env.BUILDEV_DEV_OFFLINE === '1'
}

/** Dossier des fichiers du jeu (.buildevstudios). */
export function dataRoot(): string {
  if (!app.isPackaged && process.env.BUILDEV_DATA_DIR) return process.env.BUILDEV_DATA_DIR
  const home = app.getPath('home')
  if (process.platform === 'win32') return join(app.getPath('appData'), `.${config.dataFolderName}`)
  if (process.platform === 'darwin') return join(home, 'Library', 'Application Support', config.dataFolderName)
  return join(home, `.${config.dataFolderName}`)
}
