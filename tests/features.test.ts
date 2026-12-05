import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { analyzeCrash } from '../src/core/crash'
import { decodeFrames, DiscordPresence, encodeFrame, ipcPaths } from '../src/core/discord'
import { presetJvmArgs, presetMemoryMb, suggestPreset } from '../src/core/performance'

describe('assistant de crash', () => {
  const cases: [string, string][] = [
    ["Unrecognized VM option 'UseFooGC'\nError: Could not create the Java Virtual Machine.", 'jvm_option'],
    ['Error occurred during initialization of VM\nCould not reserve enough space for 8388608KB object heap', 'heap_reserve'],
    ['[Render thread/ERROR]: java.lang.OutOfMemoryError: Java heap space', 'out_of_memory'],
    ['java.lang.UnsupportedClassVersionError: Foo has been compiled by a more recent version', 'java_version'],
    ['GLFW error 65542: WGL: The driver does not appear to support OpenGL', 'graphics_driver'],
    ['# EXCEPTION_ACCESS_VIOLATION (0xc0000005)\n# C  [atio6axx.dll+0x1234]', 'graphics_driver'],
    ['java.util.zip.ZipException: invalid LOC header (bad signature)', 'corrupted_files'],
    ["Failed to create mod instance. ModID: create, class com.simibubi.Create", 'mod_error'],
    ['java.io.IOException: No space left on device', 'disk_full']
  ]
  for (const [log, id] of cases) {
    it(`reconnaît « ${id} »`, () => {
      const d = analyzeCrash(`[12:00:00] démarrage\n${log}\n[12:00:01] fin`, 1)
      expect(d.id).toBe(id)
      expect(d.explanation.length).toBeGreaterThan(20)
      expect(d.evidence).toBeTruthy()
    })
  }

  it('cite le mod en cause', () => {
    expect(analyzeCrash('Failed to create mod instance. ModID: create, class x', 1).explanation).toContain('create')
  })

  it('donne un diagnostic générique sinon', () => {
    const d = analyzeCrash('rien de spécial', 255)
    expect(d.id).toBe('unknown')
    expect(d.explanation).toContain('255')
  })
})

describe('profils de performance', () => {
  it('propose un profil selon la machine', () => {
    expect(suggestPreset(8 * 1024, 8)).toBe('low')
    expect(suggestPreset(16 * 1024, 4)).toBe('low')
    expect(suggestPreset(16 * 1024, 8)).toBe('high')
    expect(suggestPreset(12 * 1024, 6)).toBe('balanced')
  })

  it('ne dépasse jamais la mémoire de la machine', () => {
    expect(presetMemoryMb('high', 8 * 1024, 6144)).toBeLessThanOrEqual(6 * 1024)
    expect(presetMemoryMb('low', 4 * 1024, 6144)).toBeLessThanOrEqual(2048)
    expect(presetMemoryMb('balanced', 32 * 1024, 6144)).toBe(6144)
    expect(presetMemoryMb('high', 32 * 1024, 6144)).toBe(8192)
  })

  it('fournit des arguments Java par profil', () => {
    expect(presetJvmArgs('low')).toContain('-XX:+UseG1GC')
    expect(presetJvmArgs('high')).toContain('-XX:+UseZGC')
    expect(presetJvmArgs('custom')).toEqual([])
  })
})

describe('Discord Rich Presence', () => {
  it('encode et décode les trames', () => {
    const buf = Buffer.concat([encodeFrame(1, { a: 1 }), encodeFrame(3, { b: 2 }), Buffer.from([1, 2])])
    const { frames, rest } = decodeFrames(buf)
    expect(frames).toEqual([
      { op: 1, data: { a: 1 } },
      { op: 3, data: { b: 2 } }
    ])
    expect(rest.length).toBe(2)
  })

  it('cherche Discord aux bons endroits', () => {
    expect(ipcPaths('win32', {})[0]).toBe('\\\\?\\pipe\\discord-ipc-0')
    expect(ipcPaths('linux', { XDG_RUNTIME_DIR: '/run/user/1000' })).toContain('/run/user/1000/discord-ipc-0')
  })

  it('se présente puis envoie l’activité à Discord', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'buildev-discord-'))
    // Discord écoute sur un « named pipe » sous Windows et sur une socket Unix ailleurs.
    const path = process.platform === 'win32' ? `\\\\?\\pipe\\buildev-test-${process.pid}-${Date.now()}` : join(dir, 'discord-ipc-0')
    const received: { op: number; data: any }[] = []
    const server = createServer((sock) => {
      let buf: Buffer = Buffer.alloc(0)
      sock.on('data', (chunk) => {
        const { frames, rest } = decodeFrames(Buffer.concat([buf, chunk]))
        buf = rest
        for (const f of frames) {
          received.push(f as { op: number; data: any })
          if (f.op === 0) sock.write(encodeFrame(1, { cmd: 'DISPATCH', evt: 'READY', data: {} }))
        }
      })
    })
    await new Promise<void>((r) => server.listen(path, r))

    const presence = new DiscordPresence('123456', [join(dir, 'absent'), path])
    presence.setActivity({ details: 'Joue sur DynastyMC', state: 'En jeu', startTimestamp: 1_700_000_000_000, buttons: [{ label: 'Discord', url: 'https://discord.gg/x' }] })
    presence.start()
    for (let i = 0; i < 50 && received.length < 2; i++) await new Promise((r) => setTimeout(r, 20))
    presence.stop()
    server.close()
    await rm(dir, { recursive: true, force: true })

    expect(received[0]).toEqual({ op: 0, data: { v: 1, client_id: '123456' } })
    const activity = received[1].data.args.activity
    expect(received[1].data.cmd).toBe('SET_ACTIVITY')
    expect(activity.details).toBe('Joue sur DynastyMC')
    expect(activity.timestamps.start).toBe(1_700_000_000)
    expect(activity.buttons).toEqual([{ label: 'Discord', url: 'https://discord.gg/x' }])
  })
})

import { buildTheme, withThemeSetting } from '../src/main/loadingTheme'
import { validateServerList } from '../src/core/servers'

describe('écran de chargement personnalisé', () => {
  it('active le thème sans toucher aux autres réglages de NeoForge', () => {
    const toml = '#Shows an early loading screen\nearlyWindowControl = true\n#Force a given theme-id\nearlyLoadingScreenTheme = ""\nmaxThreads = -1\n'
    const out = withThemeSetting(toml)
    expect(out).toContain('earlyLoadingScreenTheme = "buildev"')
    expect(out).toContain('earlyWindowControl = true')
    expect(out).toContain('maxThreads = -1')
    expect(withThemeSetting('')).toBe('earlyLoadingScreenTheme = "buildev"\n')
  })

  it('garde les fins de ligne Windows (\\r\\n) intactes', () => {
    const toml = '#Shows an early loading screen\r\nearlyWindowControl = true\r\n#Force a given theme-id to be used for the early loading screen\r\nearlyLoadingScreenTheme = ""\r\nmaxThreads = -1\r\n'
    const out = withThemeSetting(toml)
    expect(out).toBe(toml.replace('earlyLoadingScreenTheme = ""', 'earlyLoadingScreenTheme = "buildev"'))
    expect(out.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
  })

  it('répare un fichier abîmé (réglage collé au commentaire par un \\r isolé)', () => {
    const broken = '#Force a given theme-id to be used for the early loading screen\rearlyLoadingScreenTheme = "buildev"\r\nmaxThreads = -1\r\n'
    expect(withThemeSetting(broken)).toBe(
      '#Force a given theme-id to be used for the early loading screen\r\nearlyLoadingScreenTheme = "buildev"\r\nmaxThreads = -1\r\n'
    )
  })

  it('ne garde que le logo Buildev Studios, centré sur fond noir', () => {
    const theme = buildTheme({ id: 'x', name: 'DynastyMC', manifestUrl: 'https://x', color: '#e8b64c' }, { studioLogo: true, serverIcon: true }) as any
    expect(theme.extends).toBe('builtin:default')
    expect(theme.windowIcon).toBe('buildev-icon.png')
    expect(theme.colorScheme.screenBackground).toBe('#000000')
    for (const key of ['performance', 'progressBars', 'startupLog', 'mojangLogo']) expect(theme.loadingScreen[key].visible).toBe(false)
    expect(theme.loadingScreen.decoration.fox.visible).toBe(false)
    expect(theme.loadingScreen.decoration.version.visible).toBe(false)
    const logo = theme.loadingScreen.decoration.studioLogo
    expect(logo.texture.resource).toBe('buildev-logo.png')
    expect(logo.centerHorizontally && logo.centerVertically).toBe(true)
  })
})

describe('liens du menu Échap', () => {
  const base = { id: 'x', name: 'X', manifestUrl: 'https://x/m.json' }
  it('accepte jusqu’à 4 liens https', () => {
    const links = [{ label: 'Discord', url: 'https://discord.gg/x' }, { label: 'Boutique', url: 'https://x.fr/shop' }]
    expect(validateServerList({ servers: [{ ...base, menuLinks: links }] }).servers[0].menuLinks).toHaveLength(2)
  })
  it('refuse les liens invalides', () => {
    expect(() => validateServerList({ servers: [{ ...base, menuLinks: [{ label: 'X', url: 'http://x.fr' }] }] })).toThrow(/lien de menu/)
    const five = Array.from({ length: 5 }, (_, i) => ({ label: `L${i}`, url: 'https://x.fr' }))
    expect(() => validateServerList({ servers: [{ ...base, menuLinks: five }] })).toThrow(/4 liens/)
  })
})
