import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { GameState, LauncherApi, UpdateState } from '../shared/ipc'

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
    openGameFolder: () => ipcRenderer.send('app:open-game-folder')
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
    modpack: () => ipcRenderer.invoke('game:modpack'),
    play: (options) => ipcRenderer.invoke('game:play', options),
    kill: () => ipcRenderer.send('game:kill'),
    state: () => ipcRenderer.invoke('game:state'),
    logs: () => ipcRenderer.invoke('game:logs'),
    onState: (cb) => subscribe<GameState>('game:state', cb),
    onLog: (cb) => subscribe<string>('game:log', cb)
  },
  server: {
    status: () => ipcRenderer.invoke('server:status')
  },
  news: {
    list: () => ipcRenderer.invoke('news:list')
  },
  updates: {
    onState: (cb) => subscribe<UpdateState>('updates:state', cb),
    install: () => ipcRenderer.send('updates:install')
  }
}

contextBridge.exposeInMainWorld('launcher', api)
