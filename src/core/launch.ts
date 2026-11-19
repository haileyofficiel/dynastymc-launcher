import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { delimiter } from 'node:path'
import { currentPlatform, rulesAllow, type Platform } from './rules'
import type { Argument, VersionJson } from './types'

export interface GameAccount {
  name: string
  uuid: string
  accessToken: string
  xuid?: string
  /** "msa" pour un compte Microsoft. */
  userType: 'msa' | 'legacy'
}

export interface LaunchOptions {
  java: string
  version: VersionJson
  account: GameAccount
  classpath: string[]
  gameDir: string
  assetsDir: string
  /** Dossier d'assets des très vieilles versions (virtual / resources). */
  legacyAssetsDir?: string
  librariesDir: string
  nativesDir: string
  memory: { minMb: number; maxMb: number }
  extraJvmArgs?: string[]
  resolution?: { width: number; height: number; fullscreen?: boolean }
  /** Connexion automatique au serveur au démarrage. */
  server?: { address: string; port?: number }
  launcherName?: string
  launcherVersion?: string
  platform?: Platform
}

/** Découpe une chaîne d'arguments en respectant les guillemets. */
export function splitArgs(input: string): string[] {
  const out: string[] = []
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(input))) out.push(m[1] ?? m[2] ?? m[3])
  return out
}

function flatten(args: Argument[] | undefined, platform: Platform, features: Record<string, boolean>): string[] {
  const out: string[] = []
  for (const arg of args ?? []) {
    if (typeof arg === 'string') out.push(arg)
    else if (rulesAllow(arg.rules, platform, features)) out.push(...(Array.isArray(arg.value) ? arg.value : [arg.value]))
  }
  return out
}

function substitute(arg: string, vars: Record<string, string>): string {
  return arg.replace(/\$\{([a-zA-Z_]+)\}/g, (whole, key: string) => (key in vars ? vars[key] : whole))
}

/** Indique si la version gère le paramètre « quickPlayMultiplayer » (1.20+). */
function supportsQuickPlay(version: VersionJson): boolean {
  return JSON.stringify(version.arguments?.game ?? []).includes('quickPlayMultiplayer')
}

/** Construit la ligne de commande complète (sans l'exécutable Java). */
export function buildLaunchArgs(opts: LaunchOptions): string[] {
  const { version, account } = opts
  const platform = opts.platform ?? currentPlatform()
  const quickPlay = Boolean(opts.server) && supportsQuickPlay(version)
  const features: Record<string, boolean> = {
    is_demo_user: false,
    has_custom_resolution: Boolean(opts.resolution && !opts.resolution.fullscreen),
    is_quick_play_multiplayer: quickPlay
  }

  const serverAddress = opts.server ? `${opts.server.address}${opts.server.port && opts.server.port !== 25565 ? `:${opts.server.port}` : ''}` : ''
  const vars: Record<string, string> = {
    auth_player_name: account.name,
    auth_uuid: account.uuid.replace(/-/g, ''),
    auth_access_token: account.accessToken,
    auth_session: account.accessToken,
    auth_xuid: account.xuid ?? '0',
    clientid: '0',
    user_type: account.userType,
    user_properties: '{}',
    version_name: version.id,
    version_type: opts.launcherName ?? version.type ?? 'release',
    game_directory: opts.gameDir,
    assets_root: opts.assetsDir,
    game_assets: opts.legacyAssetsDir ?? opts.assetsDir,
    assets_index_name: version.assetIndex?.id ?? version.assets ?? '',
    natives_directory: opts.nativesDir,
    library_directory: opts.librariesDir,
    classpath_separator: delimiter,
    classpath: opts.classpath.join(delimiter),
    launcher_name: opts.launcherName ?? 'BuildevStudios',
    launcher_version: opts.launcherVersion ?? '1.0.0',
    resolution_width: String(opts.resolution?.width ?? 854),
    resolution_height: String(opts.resolution?.height ?? 480),
    quickPlayMultiplayer: serverAddress
  }

  // Arguments JVM : ceux de la version, ou des valeurs par défaut pour les vieilles versions.
  let jvm = flatten(version.arguments?.jvm, platform, features)
  if (!version.arguments?.jvm) {
    jvm = [
      '-Djava.library.path=${natives_directory}',
      '-Dminecraft.launcher.brand=${launcher_name}',
      '-Dminecraft.launcher.version=${launcher_version}',
      '-cp',
      '${classpath}'
    ]
    if (platform.os === 'osx') jvm.unshift('-XstartOnFirstThread')
  }

  let game = version.arguments?.game ? flatten(version.arguments.game, platform, features) : splitArgs(version.minecraftArguments ?? '')
  if (opts.server && !quickPlay) {
    // Anciennes versions : --server / --port.
    game = [...game, '--server', opts.server.address, '--port', String(opts.server.port ?? 25565)]
  }
  if (opts.resolution?.fullscreen) game.push('--fullscreen')

  return [
    `-Xms${opts.memory.minMb}M`,
    `-Xmx${opts.memory.maxMb}M`,
    ...(opts.extraJvmArgs ?? []),
    ...jvm.map((a) => substitute(a, vars)),
    version.mainClass,
    ...game.map((a) => substitute(a, vars))
  ]
}

/** Masque le jeton d'accès avant d'écrire une ligne de commande dans les logs. */
export function redactArgs(args: string[], token: string): string[] {
  if (token.length < 8) return args
  return args.map((a) => (a.includes(token) ? a.replaceAll(token, '<jeton masqué>') : a))
}

export async function launchGame(opts: LaunchOptions): Promise<ChildProcess> {
  await mkdir(opts.gameDir, { recursive: true })
  await mkdir(opts.nativesDir, { recursive: true })
  const args = buildLaunchArgs(opts)
  return spawn(opts.java, args, {
    cwd: opts.gameDir,
    detached: false,
    windowsHide: false,
    env: { ...process.env, JAVA_HOME: undefined }
  })
}
