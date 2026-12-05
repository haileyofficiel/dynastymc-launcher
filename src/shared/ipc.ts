/** Types partagés entre le processus principal et l'interface. */

export type PerfPreset = 'low' | 'balanced' | 'high' | 'custom'

export interface Settings {
  /** Profil de performance (réglages Java). « custom » : seulement les arguments saisis. */
  perfPreset: PerfPreset
  /** Mémoire maximale allouée au jeu, en Mo. */
  memoryMb: number
  jvmArgs: string
  width: number
  height: number
  fullscreen: boolean
  /** Comportement du launcher quand le jeu démarre. */
  onLaunch: 'hide' | 'minimize' | 'keep'
  /** Chemin d'un Java personnalisé (vide = Java fourni automatiquement). */
  javaPath: string
  /** Dernier serveur sélectionné. */
  selectedServer: string
  /** Télécharger les mises à jour des modpacks pendant que le launcher est ouvert. */
  backgroundUpdates: boolean
  /** Afficher l'activité sur Discord. */
  discordPresence: boolean
  /** La croix de la fenêtre réduit le launcher dans la zone de notification. */
  closeToTray: boolean
}

/** Diagnostic de l'assistant de crash. */
export interface CrashInfo {
  title: string
  explanation: string
  actions: ('repair' | 'settings' | 'console' | 'drivers')[]
  evidence?: string
}

/** Mise à jour d'un modpack en arrière-plan. */
export type BackgroundState =
  | { status: 'idle' }
  | { status: 'checking'; serverId: string }
  | { status: 'downloading'; serverId: string; percent: number | null }
  | { status: 'ready'; serverId: string; version: string }
  | { status: 'error'; serverId: string; message: string }

export interface AccountInfo {
  uuid: string
  name: string
  type: 'microsoft' | 'offline'
}

export type PlayPhase = 'version' | 'java' | 'game' | 'loader' | 'modpack' | 'done'

export interface PlayProgress {
  phase: PlayPhase
  label: string
  done?: number
  total?: number
  bytes?: number
  totalBytes?: number
}

export type GameState =
  | { status: 'idle' }
  | { status: 'preparing'; serverId: string; progress: PlayProgress }
  | { status: 'running'; serverId: string; startedAt: number }
  | { status: 'error'; serverId: string; message: string; crash?: CrashInfo }

/** Serveur du studio, tel qu'affiché dans le launcher. */
export interface ServerSummary {
  id: string
  name: string
  description?: string
  icon?: string
  background?: string
  color?: string
  links?: { website?: string; discord?: string }
  /** Le serveur publie les statistiques des joueurs. */
  hasStats?: boolean
}

/** Skin du joueur pour l'aperçu 3D (images en data URL). */
export interface SkinInfo {
  skin: string | null
  slim: boolean
  cape: string | null
}

/** Statistiques d'un joueur sur un serveur. */
export interface PlayerStats {
  neverJoined?: boolean
  online?: boolean
  lastSeen?: string
  playTimeTicks?: number
  deaths?: number
  mobKills?: number
  playerKills?: number
  blocksMined?: number
  distanceWalkedCm?: number
  jumps?: number
}

export interface NewsItem {
  title: string
  date?: string
  body: string
  image?: string
  url?: string
}

export interface ServerInfo {
  online: boolean
  players?: number
  maxPlayers?: number
  motd?: string
  version?: string
  latencyMs?: number
}

export interface ModpackInfo {
  version: string
  minecraft: string
  loader: string
  server?: { name?: string; address: string; port?: number }
  recommendedMemoryMb?: number
}

export interface AppInfo {
  name: string
  version: string
  platform: string
  totalMemoryMb: number
  devOfflineAllowed: boolean
  microsoftConfigured: boolean
  links: Record<string, string>
}

/** Mise à jour du launcher lui-même. */
export type UpdateState =
  /** Pas de mise à jour (ou vérification terminée) : le launcher peut s'afficher. */
  | { status: 'none' }
  /** Démarrage : recherche d'une nouvelle version sur GitHub. */
  | { status: 'checking' }
  /** Démarrage : téléchargement de la nouvelle version. */
  | { status: 'downloading'; version: string; percent: number }
  /** Démarrage : installation, le launcher va redémarrer. */
  | { status: 'installing'; version: string }
  /** Version publiée pendant que le launcher était ouvert : prête à installer. */
  | { status: 'ready'; version: string }

/** API exposée à l'interface par le script de preload (window.launcher). */
export interface LauncherApi {
  app: {
    info(): Promise<AppInfo>
    minimize(): void
    close(): void
    openExternal(url: string): void
    openGameFolder(serverId: string): void
  }
  servers: {
    list(): Promise<ServerSummary[]>
  }
  auth: {
    current(): Promise<AccountInfo | null>
    loginMicrosoft(): Promise<AccountInfo>
    loginOffline(name: string): Promise<AccountInfo>
    logout(): Promise<void>
  }
  settings: {
    get(): Promise<Settings>
    set(patch: Partial<Settings>): Promise<Settings>
  }
  game: {
    modpack(serverId: string): Promise<ModpackInfo | null>
    play(serverId: string, options?: { repair?: boolean }): Promise<void>
    kill(): void
    state(): Promise<GameState>
    logs(): Promise<string[]>
    onState(cb: (s: GameState) => void): () => void
    onLog(cb: (line: string) => void): () => void
  }
  server: {
    status(serverId: string): Promise<ServerInfo>
  }
  profile: {
    skin(force?: boolean): Promise<SkinInfo>
    stats(serverId: string): Promise<PlayerStats | null>
  }
  news: {
    list(serverId: string): Promise<NewsItem[]>
  }
  background: {
    state(): Promise<BackgroundState>
    onState(cb: (s: BackgroundState) => void): () => void
  }
  performance: {
    apply(preset: PerfPreset): Promise<Settings>
  }
  updates: {
    get(): Promise<UpdateState>
    onState(cb: (s: UpdateState) => void): () => void
    install(): void
  }
}
