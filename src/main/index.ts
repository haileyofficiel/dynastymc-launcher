import { BrowserWindow, app, ipcMain, net, shell } from 'electron'
import { mkdir } from 'node:fs/promises'
import { totalmem } from 'node:os'
import { join } from 'node:path'
import { fetchJson, setFetch } from '../core/http'
import { pingServer } from '../core/ping'
import type { AppInfo, GameState, NewsItem, ServerInfo, ServerSummary, Settings, UpdateState } from '../shared/ipc'
import { currentAccount, loginOffline, loginWithMicrosoft, logout } from './accounts'
import { config, devOfflineAllowed, microsoftConfigured } from './config'
import { gameState, instancePaths, killGame, modpackInfo, play, recentLogs, setGameEmitter } from './game'
import { getServer, listServers, loadManifest } from './servers'
import { getSkin, getStats } from './profile'
import { getSettings, updateSettings } from './settings'
import { initUpdater, installUpdate } from './updater'

// net.fetch passe par la pile réseau de Chromium : proxys système et certificats de l'OS sont respectés.
setFetch((input, init) => net.fetch(input as string, init))

let win: BrowserWindow | null = null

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
  ipcMain.handle('settings:set', (_e, patch: Partial<Settings>) => updateSettings(patch ?? {}))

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

  ipcMain.on('updates:install', () => installUpdate())
}

// Une seule instance du launcher à la fois.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    }
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('fr.buildevstudios.launcher')
    registerIpc()
    setGameEmitter({
      state: (s: GameState) => send('game:state', s),
      log: (line: string) => send('game:log', line)
    })
    createWindow()
    initUpdater((s: UpdateState) => send('updates:state', s))
  })

  app.on('window-all-closed', () => {
    // Si le jeu tourne, le launcher se ferme mais le jeu continue.
    app.quit()
  })
}
