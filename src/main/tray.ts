import { Menu, Notification, Tray, nativeImage, type BrowserWindow } from 'electron'
import { join } from 'node:path'
import { config } from './config'

/**
 * Icône dans la zone de notification (à côté de l'horloge) : le launcher peut rester ouvert
 * en arrière-plan pour télécharger les mises à jour et prévenir le joueur.
 */
let tray: Tray | null = null

export interface TrayActions {
  show(): void
  play(): void
  quit(): void
  /** Nom du serveur sélectionné, pour le menu « Jouer à … ». */
  serverName(): string | null
  /** Vrai pendant la préparation ou quand le jeu tourne. */
  busy(): boolean
}

function iconPath(): string {
  return join(__dirname, '../../resources/icon.png')
}

export function createTray(actions: TrayActions): void {
  if (tray) return
  const image = nativeImage.createFromPath(iconPath()).resize({ width: 32, height: 32 })
  tray = new Tray(image)
  tray.setToolTip(`${config.name} Launcher`)
  const refresh = () => {
    const name = actions.serverName()
    tray?.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Ouvrir le launcher', click: actions.show },
        { label: name ? `Jouer à ${name}` : 'Jouer', enabled: Boolean(name) && !actions.busy(), click: actions.play },
        { type: 'separator' },
        { label: 'Quitter', click: actions.quit }
      ])
    )
  }
  refresh()
  // Le menu est reconstruit à l'ouverture pour refléter le serveur choisi et l'état du jeu.
  tray.on('click', actions.show)
  tray.on('right-click', refresh)
  tray.on('mouse-enter', refresh)
  refreshTray = refresh
}

let refreshTray: () => void = () => undefined

export function updateTrayMenu(): void {
  refreshTray()
}

export function destroyTray(): void {
  tray?.destroy()
  tray = null
}

/** Notification système (Windows, macOS, Linux). Un clic ramène le launcher. */
export function notify(title: string, body: string, win: BrowserWindow | null): void {
  if (!Notification.isSupported()) return
  const n = new Notification({ title, body, icon: iconPath(), silent: false })
  n.on('click', () => {
    win?.show()
    win?.focus()
  })
  n.show()
}
