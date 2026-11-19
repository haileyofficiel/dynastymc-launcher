import { describe, expect, it } from 'vitest'
import { resolveLibraries, needsClientJarOnClasspath } from '../src/core/libraries'
import { libraryKey, mavenPath, parseMaven } from '../src/core/maven'
import { gamePaths } from '../src/core/paths'
import { rulesAllow } from '../src/core/rules'
import type { VersionJson } from '../src/core/types'
import { mergeVersions } from '../src/core/version'
import { join } from 'node:path'

const linux = { os: 'linux' as const, arch: 'x64' }
const windows = { os: 'windows' as const, arch: 'x64' }
const mac = { os: 'osx' as const, arch: 'arm64' }

describe('règles de Mojang', () => {
  it('autorise par défaut sans règle', () => {
    expect(rulesAllow(undefined, linux)).toBe(true)
    expect(rulesAllow([], linux)).toBe(true)
  })

  it('applique la dernière règle correspondante', () => {
    const rules = [{ action: 'allow' as const }, { action: 'disallow' as const, os: { name: 'osx' } }]
    expect(rulesAllow(rules, linux)).toBe(true)
    expect(rulesAllow(rules, mac)).toBe(false)
  })

  it('refuse si aucune règle allow ne correspond', () => {
    const rules = [{ action: 'allow' as const, os: { name: 'windows' } }]
    expect(rulesAllow(rules, windows)).toBe(true)
    expect(rulesAllow(rules, linux)).toBe(false)
  })

  it('gère l’architecture x86 (32 bits)', () => {
    const rules = [{ action: 'allow' as const, os: { arch: 'x86' } }]
    expect(rulesAllow(rules, { os: 'windows', arch: 'ia32' })).toBe(true)
    expect(rulesAllow(rules, windows)).toBe(false)
  })

  it('gère les « features »', () => {
    const rules = [{ action: 'allow' as const, features: { has_custom_resolution: true } }]
    expect(rulesAllow(rules, linux, { has_custom_resolution: true })).toBe(true)
    expect(rulesAllow(rules, linux, {})).toBe(false)
  })
})

describe('coordonnées Maven', () => {
  it('construit le chemin d’un artefact', () => {
    expect(mavenPath('org.ow2.asm:asm:9.8')).toBe('org/ow2/asm/asm/9.8/asm-9.8.jar')
  })

  it('gère le classifier et l’extension', () => {
    expect(mavenPath('net.neoforged:neoform:1.21.1-20240808.144430:mappings@txt')).toBe(
      'net/neoforged/neoform/1.21.1-20240808.144430/neoform-1.21.1-20240808.144430-mappings.txt'
    )
    expect(parseMaven('a.b:c:1:natives-linux').classifier).toBe('natives-linux')
  })

  it('identifie une bibliothèque sans sa version', () => {
    expect(libraryKey('org.ow2.asm:asm:9.8')).toBe(libraryKey('org.ow2.asm:asm:9.3'))
    expect(libraryKey('a:b:1:natives-linux')).not.toBe(libraryKey('a:b:1'))
  })
})

const parent: VersionJson = {
  id: '1.21.1',
  mainClass: 'net.minecraft.client.main.Main',
  libraries: [
    { name: 'org.ow2.asm:asm:9.3', downloads: { artifact: { path: 'org/ow2/asm/asm/9.3/asm-9.3.jar', url: 'https://x/asm-9.3.jar', sha1: 'a', size: 1 } } },
    { name: 'com.mojang:brigadier:1.0', downloads: { artifact: { path: 'com/mojang/brigadier/1.0/brigadier-1.0.jar', url: 'https://x/b.jar', sha1: 'b', size: 2 } } }
  ],
  arguments: { game: ['--username', '${auth_player_name}'], jvm: ['-cp', '${classpath}'] },
  assetIndex: { id: '17', url: 'https://x/17.json', sha1: 'c', size: 3 },
  downloads: { client: { url: 'https://x/client.jar', sha1: 'd', size: 4 } },
  javaVersion: { component: 'java-runtime-delta', majorVersion: 21 }
}

describe('fusion des versions (mod loaders)', () => {
  const child: VersionJson = {
    id: 'fabric-loader-0.17.2-1.21.1',
    inheritsFrom: '1.21.1',
    mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient',
    libraries: [{ name: 'org.ow2.asm:asm:9.8', url: 'https://maven.fabricmc.net/' }],
    arguments: { game: [], jvm: ['-DFabricMcEmu= net.minecraft.client.main.Main '] }
  }
  const merged = mergeVersions(parent, child)

  it('donne la priorité aux bibliothèques de l’enfant', () => {
    const asm = merged.libraries.filter((l) => l.name.startsWith('org.ow2.asm:asm:'))
    expect(asm).toHaveLength(1)
    expect(asm[0].name).toBe('org.ow2.asm:asm:9.8')
    expect(merged.libraries.some((l) => l.name.startsWith('com.mojang:brigadier'))).toBe(true)
  })

  it('garde le jar, les assets et Java du parent', () => {
    expect(merged.mainClass).toBe(child.mainClass)
    expect(merged.jar).toBe('1.21.1')
    expect(merged.assetIndex?.id).toBe('17')
    expect(merged.javaVersion?.majorVersion).toBe(21)
    expect(merged.inheritsFrom).toBeUndefined()
  })

  it('concatène les arguments', () => {
    expect(merged.arguments?.jvm).toEqual(['-cp', '${classpath}', '-DFabricMcEmu= net.minecraft.client.main.Main '])
  })

  it('résout les URL Maven des bibliothèques Fabric', () => {
    const paths = gamePaths('/jeu')
    const libs = resolveLibraries(merged, paths, linux)
    const asm = libs.downloads.find((d) => d.url.includes('asm-9.8'))
    expect(asm?.url).toBe('https://maven.fabricmc.net/org/ow2/asm/asm/9.8/asm-9.8.jar')
    expect(asm?.path).toBe(join('/jeu', 'libraries', 'org', 'ow2', 'asm', 'asm', '9.8', 'asm-9.8.jar'))
  })
})

describe('bibliothèques', () => {
  it('ignore les artefacts à URL vide (générés par l’installeur) mais les garde dans le classpath', () => {
    const v: VersionJson = {
      ...parent,
      libraries: [{ name: 'net.neoforged:neoforge:21.1.267:client', downloads: { artifact: { path: 'net/neoforged/neoforge/21.1.267/neoforge-21.1.267-client.jar', url: '' } } }]
    }
    const libs = resolveLibraries(v, gamePaths('/jeu'), linux)
    expect(libs.downloads).toHaveLength(0)
    expect(libs.classpath).toHaveLength(1)
  })

  it('gère les natives à l’ancienne', () => {
    const v: VersionJson = {
      ...parent,
      libraries: [
        {
          name: 'org.lwjgl.lwjgl:lwjgl-platform:2.9.4',
          natives: { linux: 'natives-linux', windows: 'natives-windows-${arch}' },
          downloads: {
            classifiers: {
              'natives-linux': { path: 'l/natives-linux.jar', url: 'https://x/l.jar', sha1: 'e', size: 5 },
              'natives-windows-64': { path: 'w/natives-windows-64.jar', url: 'https://x/w.jar', sha1: 'f', size: 6 }
            }
          }
        }
      ]
    }
    expect(resolveLibraries(v, gamePaths('/jeu'), linux).nativeArchives).toHaveLength(1)
    const win = resolveLibraries(v, gamePaths('/jeu'), windows)
    expect(win.downloads[0].url).toBe('https://x/w.jar')
    expect(win.classpath).toHaveLength(0)
  })

  it('retire le jar vanilla du classpath pour NeoForge/Forge modernes', () => {
    expect(needsClientJarOnClasspath({ ...parent, mainClass: 'cpw.mods.bootstraplauncher.BootstrapLauncher' })).toBe(false)
    expect(needsClientJarOnClasspath({ ...parent, mainClass: 'net.neoforged.fml.startup.Client' })).toBe(false)
    expect(needsClientJarOnClasspath({ ...parent, mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient' })).toBe(true)
  })
})
