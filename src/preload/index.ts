import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { BackgroundState, GameState, LauncherApi, UpdateState } from '../shared/ipc'

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, payload: T) => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: LauncherApi = {
  app: {
    info: () => ipcRenderer.invoke('app:info'),
    minimize: () => ipcRenderer.send('app:minimize'),
    close: () => ipcRenderer.send('app:close'),
    openExternal: (url) => ipcRenderer.send('app:open-external', url),
    openGameFolder: (serverId) => ipcRenderer.send('app:open-game-folder', serverId)
  },
  servers: {
    list: () => ipcRenderer.invoke('servers:list')
  },
  auth: {
    current: () => ipcRenderer.invoke('auth:current'),
    loginMicrosoft: () => ipcRenderer.invoke('auth:microsoft'),
    loginOffline: (name) => ipcRenderer.invoke('auth:offline', name),
    logout: () => ipcRenderer.invoke('auth:logout')
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (patch) => ipcRenderer.invoke('settings:set', patch)
  },
  game: {
    modpack: (serverId) => ipcRenderer.invoke('game:modpack', serverId),
    play: (serverId, options) => ipcRenderer.invoke('game:play', serverId, options),
    kill: () => ipcRenderer.send('game:kill'),
    state: () => ipcRenderer.invoke('game:state'),
    logs: () => ipcRenderer.invoke('game:logs'),
    onState: (cb) => subscribe<GameState>('game:state', cb),
    onLog: (cb) => subscribe<string>('game:log', cb)
  },
  server: {
    status: (serverId) => ipcRenderer.invoke('server:status', serverId)
  },
  profile: {
    skin: (force) => ipcRenderer.invoke('profile:skin', Boolean(force)),
    stats: (serverId) => ipcRenderer.invoke('profile:stats', serverId)
  },
  news: {
    list: (serverId) => ipcRenderer.invoke('news:list', serverId)
  },
  background: {
    state: () => ipcRenderer.invoke('background:state'),
    onState: (cb) => subscribe<BackgroundState>('background:state', cb)
  },
  performance: {
    apply: (preset) => ipcRenderer.invoke('performance:apply', preset)
  },
  updates: {
    get: () => ipcRenderer.invoke('updates:get'),
    onState: (cb) => subscribe<UpdateState>('updates:state', cb),
    install: () => ipcRenderer.send('updates:install')
  }
}

contextBridge.exposeInMainWorld('launcher', api)
