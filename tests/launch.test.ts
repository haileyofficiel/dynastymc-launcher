import { describe, expect, it } from 'vitest'
import { offlineAccount } from '../src/core/auth/offline'
import { buildLaunchArgs, redactArgs, splitArgs, type LaunchOptions } from '../src/core/launch'
import { resolveToken } from '../src/core/loaders/forge'
import { gamePaths } from '../src/core/paths'
import type { VersionJson } from '../src/core/types'

const modern: VersionJson = {
  id: '1.21.1',
  mainClass: 'net.minecraft.client.main.Main',
  libraries: [],
  assetIndex: { id: '17', url: '', sha1: '', size: 0 },
  arguments: {
    game: [
      '--username',
      '${auth_player_name}',
      '--accessToken',
      '${auth_access_token}',
      { rules: [{ action: 'allow', features: { has_custom_resolution: true } }], value: ['--width', '${resolution_width}', '--height', '${resolution_height}'] },
      { rules: [{ action: 'allow', features: { is_quick_play_multiplayer: true } }], value: ['--quickPlayMultiplayer', '${quickPlayMultiplayer}'] },
      { rules: [{ action: 'allow', features: { is_demo_user: true } }], value: '--demo' }
    ],
    jvm: ['-Djava.library.path=${natives_directory}', '-cp', '${classpath}']
  }
}

function opts(version: VersionJson, extra: Partial<LaunchOptions> = {}): LaunchOptions {
  return {
    java: 'java',
    version,
    account: { name: 'Steve', uuid: '069a79f4-44e9-4726-a5be-fca90e38aaf5', accessToken: 'jeton-secret-123', userType: 'msa' },
    classpath: ['/a.jar', '/b.jar'],
    gameDir: '/jeu',
    assetsDir: '/assets',
    librariesDir: '/libs',
    nativesDir: '/natives',
    memory: { minMb: 1024, maxMb: 4096 },
    ...extra
  }
}

describe('arguments de lancement', () => {
  it('remplace les variables et applique la mémoire', () => {
    const args = buildLaunchArgs(opts(modern))
    expect(args.slice(0, 2)).toEqual(['-Xms1024M', '-Xmx4096M'])
    expect(args).toContain('Steve')
    expect(args).toContain('jeton-secret-123')
    expect(args).toContain('-Djava.library.path=/natives')
    expect(args).not.toContain('--demo')
    expect(args.indexOf('net.minecraft.client.main.Main')).toBeGreaterThan(args.indexOf('-cp'))
  })

  it('ajoute la résolution personnalisée sauf en plein écran', () => {
    expect(buildLaunchArgs(opts(modern, { resolution: { width: 1600, height: 900 } }))).toContain('1600')
    const full = buildLaunchArgs(opts(modern, { resolution: { width: 1600, height: 900, fullscreen: true } }))
    expect(full).not.toContain('1600')
    expect(full).toContain('--fullscreen')
  })

  it('utilise quickPlayMultiplayer quand la version le permet', () => {
    const args = buildLaunchArgs(opts(modern, { server: { address: 'play.dynastymc.fr', port: 25565 } }))
    expect(args).toContain('--quickPlayMultiplayer')
    expect(args).toContain('play.dynastymc.fr')
    expect(args).not.toContain('--server')
    const custom = buildLaunchArgs(opts(modern, { server: { address: 'play.dynastymc.fr', port: 25570 } }))
    expect(custom).toContain('play.dynastymc.fr:25570')
  })

  it('utilise --server/--port pour les anciennes versions', () => {
    const legacy: VersionJson = {
      id: '1.12.2',
      mainClass: 'net.minecraft.client.main.Main',
      libraries: [],
      minecraftArguments: '--username ${auth_player_name} --version ${version_name} --gameDir ${game_directory}'
    }
    const args = buildLaunchArgs(opts(legacy, { server: { address: 'play.dynastymc.fr' } }))
    expect(args).toContain('--server')
    expect(args).toContain('25565')
    expect(args).toContain('-cp')
    expect(args).toContain(['/a.jar', '/b.jar'].join(process.platform === 'win32' ? ';' : ':'))
  })

  it('masque le jeton dans les logs', () => {
    const args = buildLaunchArgs(opts(modern))
    const redacted = redactArgs(args, 'jeton-secret-123')
    expect(redacted.join(' ')).not.toContain('jeton-secret-123')
  })

  it('découpe les arguments Java du joueur avec les guillemets', () => {
    expect(splitArgs('-XX:+UseG1GC "-Dfoo=a b"  -Dbar=1')).toEqual(['-XX:+UseG1GC', '-Dfoo=a b', '-Dbar=1'])
  })
})

describe('compte hors-ligne (dev)', () => {
  it('produit le même UUID que Minecraft', () => {
    // Valeur de référence calculée par Minecraft pour « Notch » hors-ligne.
    expect(offlineAccount('Notch').uuid).toBe('b50ad385-829d-3141-a216-7e7d7539ba7f')
  })
})

describe('installeur NeoForge/Forge', () => {
  const paths = gamePaths('/jeu')
  it('résout les références Maven, les littéraux et les variables', () => {
    expect(resolveToken('[net.minecraft:client:1.21.1:mappings@txt]', {}, paths)).toMatch(/client-1\.21\.1-mappings\.txt$/)
    expect(resolveToken("'1.21.1-20240808'", {}, paths)).toBe('1.21.1-20240808')
    expect(resolveToken('{SIDE}', { SIDE: 'client' }, paths)).toBe('client')
    expect(() => resolveToken('{INCONNU}', {}, paths)).toThrow()
  })
})
