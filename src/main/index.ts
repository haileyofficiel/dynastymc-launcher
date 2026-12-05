import { BrowserWindow, app, ipcMain, net, shell } from 'electron'
import { mkdir } from 'node:fs/promises'
import { totalmem } from 'node:os'
import { join } from 'node:path'
import { fetchJson, setFetch } from '../core/http'
import { presetMemoryMb, type PerfPreset } from '../core/performance'
import { pingServer } from '../core/ping'
import type { ServerEntry } from '../core/servers'
import type { AppInfo, BackgroundState, GameState, NewsItem, ServerInfo, ServerSummary, Settings, UpdateState } from '../shared/ipc'
import { currentAccount, loginOffline, loginWithMicrosoft, logout } from './accounts'
import { backgroundState, checkNow, markInstalled, startBackgroundUpdates, stopBackground, stopBackgroundUpdates } from './background'
import { config, devOfflineAllowed, microsoftConfigured } from './config'
import { gameState, instancePaths, killGame, modpackInfo, play, recentLogs, setAfterPrepare, setBeforePlay, setGameEmitter } from './game'
import { stopPresence, updatePresence } from './presence'
import { getServer, listServers, loadManifest } from './servers'
import { getSkin, getStats } from './profile'
import { getSettings, totalMemoryMb, updateSettings } from './settings'
import { createTray, destroyTray, notify, updateTrayMenu } from './tray'
import { initUpdater, installUpdate, updateState } from './updater'

// net.fetch passe par la pile réseau de Chromium : proxys système et certificats de l'OS sont respectés.
setFetch((input, init) => net.fetch(input as string, init))

let win: BrowserWindow | null = null
/** Vrai quand le joueur quitte vraiment (menu de la zone de notification, mise à jour…). */
let quitting = false
let trayHintShown = false
let selectedServer: ServerEntry | null = null

function showWindow() {
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

async function refreshSelectedServer(): Promise<void> {
  const id = getSettings().selectedServer
  const servers = await listServers().catch(() => [])
  selectedServer = servers.find((s) => s.id === id) ?? servers[0] ?? null
  updateTrayMenu()
}

/** Activité Discord du joueur : serveur en cours de jeu, sinon serveur sélectionné. */
async function refreshPresence(state: GameState = gameState()): Promise<void> {
  let server = selectedServer
  if ('serverId' in state) server = await getServer(state.serverId).catch(() => selectedServer)
  updatePresence(state, server)
}

function send(channel: string, payload: unknown) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

function createWindow() {
  win = new BrowserWindow({
    width: 1140,
    height: 700,
    minWidth: 960,
    minHeight: 620,
    frame: false,
    show: false,
    title: `${config.name} Launcher`,
    backgroundColor: '#0a0a0a',
    icon: join(__dirname, '../../resources/icon.png'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  win.once('ready-to-show', () => win?.show())

  // La croix réduit le launcher dans la zone de notification (si le réglage est actif).
  win.on('close', (e) => {
    if (quitting || !getSettings().closeToTray) return
    e.preventDefault()
    win?.hide()
    if (!trayHintShown) {
      trayHintShown = true
      notify(config.name, 'Le launcher reste ouvert dans la zone de notification pour préparer tes mises à jour.', win)
    }
  })

  // L'interface ne navigue jamais ailleurs ; les liens s'ouvrent dans le navigateur.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('http://localhost') && !url.startsWith('file://')) e.preventDefault()
  })

  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

/** Les identifiants de serveur venant de l'interface sont toujours vérifiés. */
function serverId(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,39}$/.test(value)) throw new Error('Serveur invalide')
  return value
}

function registerIpc() {
  ipcMain.handle('app:info', (): AppInfo => ({
    name: config.name,
    version: app.getVersion(),
    platform: process.platform,
    totalMemoryMb: Math.floor(totalmem() / 1024 / 1024),
    devOfflineAllowed: devOfflineAllowed(),
    microsoftConfigured: microsoftConfigured(),
    links: Object.fromEntries(Object.entries(config.links).filter(([, v]) => typeof v === 'string' && v.startsWith('https://')))
  }))
  ipcMain.on('app:minimize', () => win?.minimize())
  ipcMain.on('app:close', () => win?.close())
  ipcMain.on('app:open-external', (_e, url: unknown) => {
    if (typeof url === 'string' && url.startsWith('https://')) shell.openExternal(url)
  })
  ipcMain.on('app:open-game-folder', async (_e, id: unknown) => {
    const dir = instancePaths(serverId(id)).game
    await mkdir(dir, { recursive: true })
    shell.openPath(dir)
  })

  ipcMain.handle('servers:list', async (): Promise<ServerSummary[]> =>
    (await listServers()).map(({ id, name, description, icon, background, color, links, statsUrl }) => ({
      id,
      name,
      description,
      icon,
      background,
      color,
      links,
      hasStats: Boolean(statsUrl)
    }))
  )

  ipcMain.handle('auth:current', () => currentAccount())
  ipcMain.handle('auth:microsoft', () => loginWithMicrosoft(win))
  ipcMain.handle('auth:offline', (_e, name: unknown) => loginOffline(String(name ?? '')))
  ipcMain.handle('auth:logout', () => logout())

  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('settings:set', async (_e, patch: Partial<Settings>) => {
    const next = await updateSettings(patch ?? {})
    if (patch && ('selectedServer' in patch || 'discordPresence' in patch)) {
      await refreshSelectedServer()
      void refreshPresence()
    }
    if (patch?.backgroundUpdates) checkNow()
    return next
  })

  // Profil de performance : réglages Java + mémoire conseillée pour le serveur sélectionné.
  ipcMain.handle('performance:apply', async (_e, preset: unknown) => {
    if (!['low', 'balanced', 'high', 'custom'].includes(String(preset))) throw new Error('Profil inconnu')
    const p = preset as PerfPreset
    if (p === 'custom') return updateSettings({ perfPreset: p })
    const recommended = selectedServer ? (await modpackInfo(selectedServer.id))?.recommendedMemoryMb : undefined
    return updateSettings({ perfPreset: p, memoryMb: presetMemoryMb(p, totalMemoryMb(), recommended) })
  })

  ipcMain.handle('background:state', () => backgroundState())

  ipcMain.handle('game:modpack', (_e, id: unknown) => modpackInfo(serverId(id)))
  ipcMain.handle('game:play', (_e, id: unknown, opts: { repair?: boolean } | undefined) => {
    // On ne bloque pas l'appel : la progression arrive par « game:state ».
    void play(win, serverId(id), { repair: Boolean(opts?.repair) })
  })
  ipcMain.on('game:kill', () => killGame())
  ipcMain.handle('game:state', () => gameState())
  ipcMain.handle('game:logs', () => recentLogs())

  ipcMain.handle('server:status', async (_e, id: unknown): Promise<ServerInfo> => {
    try {
      const manifest = await loadManifest(await getServer(serverId(id)))
      if (!manifest.server) return { online: false }
      const s = await pingServer(manifest.server.address, manifest.server.port)
      return {
        online: true,
        players: s.players.online,
        maxPlayers: s.players.max,
        motd: s.motd,
        version: s.version.name,
        latencyMs: s.latencyMs
      }
    } catch {
      return { online: false }
    }
  })

  ipcMain.handle('profile:skin', (_e, force: unknown) => getSkin(force === true))
  ipcMain.handle('profile:stats', (_e, id: unknown) => getStats(serverId(id)))

  ipcMain.handle('news:list', async (_e, id: unknown): Promise<NewsItem[]> => {
    try {
      const server = await getServer(serverId(id))
      if (!server.newsUrl) return []
      const items = await fetchJson<NewsItem[]>(`${server.newsUrl}?t=${Date.now()}`)
      return Array.isArray(items) ? items.filter((n) => n && typeof n.title === 'string').slice(0, 20) : []
    } catch {
      return []
    }
  })

  ipcMain.handle('updates:get', () => updateState())
  ipcMain.on('updates:install', () => installUpdate())
}

/** Prévient le joueur quand le serveur sélectionné revient en ligne (launcher en arrière-plan). */
function watchServerStatus(): void {
  let wasOnline: boolean | null = null
  let serverIdWatched: string | null = null
  setInterval(async () => {
    const server = selectedServer
    if (!server) return
    if (server.id !== serverIdWatched) {
      serverIdWatched = server.id
      wasOnline = null
    }
    let online = false
    try {
      const manifest = await loadManifest(server)
      if (manifest.server) {
        await pingServer(manifest.server.address, manifest.server.port)
        online = true
      }
    } catch {
      online = false
    }
    if (wasOnline === false && online && !win?.isFocused()) notify(`${server.name} est en ligne`, 'Le serveur est de nouveau accessible. Bon jeu !', win)
    wasOnline = online
  }, 2 * 60 * 1000)
}

// Une seule instance du launcher à la fois.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', showWindow)
  app.on('before-quit', () => {
    quitting = true
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('fr.buildevstudios.launcher')
    registerIpc()
    setGameEmitter({
      state: (s: GameState) => {
        send('game:state', s)
        updateTrayMenu()
        void refreshPresence(s)
        // Crash pendant que le launcher est caché : on prévient le joueur.
        if (s.status === 'error' && s.crash && !win?.isVisible()) notify(s.crash.title, s.crash.explanation, win)
      },
      log: (line: string) => send('game:log', line)
    })
    // Avant de lancer le jeu, on arrête une éventuelle mise à jour en arrière-plan (elle reprendra au lancement).
    setBeforePlay(stopBackground)
    setAfterPrepare((id, version) => markInstalled(id, version))
    createWindow()
    createTray({
      show: showWindow,
      play: () => selectedServer && void play(win, selectedServer.id),
      quit: () => {
        quitting = true
        app.quit()
      },
      serverName: () => selectedServer?.name ?? null,
      busy: () => ['preparing', 'running'].includes(gameState().status)
    })
    void refreshSelectedServer().then(() => refreshPresence())
    startBackgroundUpdates(
      (s: BackgroundState) => send('background:state', s),
      (name, version) => notify(`${name} est à jour`, `La version ${version} du modpack est téléchargée. Tu peux jouer !`, win)
    )
    watchServerStatus()
    initUpdater((s: UpdateState) => send('updates:state', s))
  })

  app.on('will-quit', () => {
    stopBackgroundUpdates()
    stopPresence()
    destroyTray()
  })

  app.on('window-all-closed', () => {
    // Si le jeu tourne, le launcher se ferme mais le jeu continue.
    app.quit()
  })
}
