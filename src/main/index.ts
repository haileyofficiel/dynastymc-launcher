import { BrowserWindow, app, ipcMain, net, shell } from 'electron'
import { totalmem } from 'node:os'
import { join } from 'node:path'
import { fetchJson, setFetch } from '../core/http'
import { pingServer } from '../core/ping'
import type { AppInfo, GameState, NewsItem, ServerInfo, Settings, UpdateState } from '../shared/ipc'
import { currentAccount, loginOffline, loginWithMicrosoft, logout } from './accounts'
import { config, dataRoot, devOfflineAllowed, microsoftConfigured } from './config'
import { gameState, killGame, loadManifest, modpackInfo, play, recentLogs, setGameEmitter } from './game'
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
    width: 1100,
    height: 680,
    minWidth: 940,
    minHeight: 600,
    frame: false,
    show: false,
    title: `${config.name} Launcher`,
    backgroundColor: '#0d0f17',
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

function registerIpc() {
  ipcMain.handle('app:info', (): AppInfo => ({
    name: config.name,
    version: app.getVersion(),
    platform: process.platform,
    totalMemoryMb: Math.floor(totalmem() / 1024 / 1024),
    devOfflineAllowed: devOfflineAllowed(),
    microsoftConfigured: microsoftConfigured(),
    links: config.links
  }))
  ipcMain.on('app:minimize', () => win?.minimize())
  ipcMain.on('app:close', () => win?.close())
  ipcMain.on('app:open-external', (_e, url: unknown) => {
    if (typeof url === 'string' && url.startsWith('https://')) shell.openExternal(url)
  })
  ipcMain.on('app:open-game-folder', async () => {
    const { mkdir } = await import('node:fs/promises')
    const dir = join(dataRoot(), 'game')
    await mkdir(dir, { recursive: true })
    shell.openPath(dir)
  })

  ipcMain.handle('auth:current', () => currentAccount())
  ipcMain.handle('auth:microsoft', () => loginWithMicrosoft(win))
  ipcMain.handle('auth:offline', (_e, name: unknown) => loginOffline(String(name ?? '')))
  ipcMain.handle('auth:logout', () => logout())

  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('settings:set', (_e, patch: Partial<Settings>) => updateSettings(patch ?? {}))

  ipcMain.handle('game:modpack', () => modpackInfo())
  ipcMain.handle('game:play', (_e, opts: { repair?: boolean } | undefined) => {
    // On ne bloque pas l'appel : la progression arrive par « game:state ».
    void play(win, { repair: Boolean(opts?.repair) })
  })
  ipcMain.on('game:kill', () => killGame())
  ipcMain.handle('game:state', () => gameState())
  ipcMain.handle('game:logs', () => recentLogs())

  ipcMain.handle('server:status', async (): Promise<ServerInfo> => {
    try {
      const manifest = await loadManifest()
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

  ipcMain.handle('news:list', async (): Promise<NewsItem[]> => {
    if (!config.newsUrl) return []
    try {
      const items = await fetchJson<NewsItem[]>(`${config.newsUrl}?t=${Date.now()}`)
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
    app.setAppUserModelId('fr.dynastymc.launcher')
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
