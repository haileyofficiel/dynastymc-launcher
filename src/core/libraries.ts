import AdmZip from 'adm-zip'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { DownloadTarget } from './http'
import { mavenPath } from './maven'
import type { GamePaths } from './paths'
import { currentPlatform, rulesAllow, type Platform } from './rules'
import type { Library, VersionJson } from './types'

const DEFAULT_LIBRARY_REPO = 'https://libraries.minecraft.net/'

export interface ResolvedLibraries {
  /** Fichiers à télécharger. */
  downloads: DownloadTarget[]
  /** Chemins absolus à mettre dans le classpath (sans le jar du client). */
  classpath: string[]
  /** Archives de natives à extraire (anciennes versions de Minecraft). */
  nativeArchives: { path: string; exclude: string[] }[]
}

function nativeClassifier(lib: Library, platform: Platform): string | undefined {
  const raw = lib.natives?.[platform.os]
  if (!raw) return undefined
  return raw.replace('${arch}', platform.arch === 'ia32' || platform.arch === 'arm' ? '32' : '64')
}

export function resolveLibraries(
  version: VersionJson,
  paths: GamePaths,
  platform: Platform = currentPlatform()
): ResolvedLibraries {
  const out: ResolvedLibraries = { downloads: [], classpath: [], nativeArchives: [] }
  const seenClasspath = new Set<string>()

  for (const lib of version.libraries) {
    if (!rulesAllow(lib.rules, platform)) continue

    // Bibliothèque « classique » (ou native moderne, qui est un artefact normal).
    const artifact = lib.downloads?.artifact
    const hasLegacyNatives = Boolean(lib.natives)
    if (artifact || !hasLegacyNatives) {
      const rel = artifact?.path ?? mavenPath(lib.name)
      const path = join(paths.libraries, ...rel.split('/'))
      let url = artifact?.url
      if (url === undefined) url = (lib.url ?? DEFAULT_LIBRARY_REPO).replace(/\/?$/, '/') + mavenPath(lib.name)
      // Une URL vide signifie que le fichier est produit localement (ex. par l'installeur NeoForge).
      if (url) out.downloads.push({ url, path, sha1: artifact?.sha1 ?? lib.sha1, size: artifact?.size ?? lib.size })
      if (!seenClasspath.has(path)) {
        seenClasspath.add(path)
        out.classpath.push(path)
      }
    }

    // Natives à l'ancienne (avant 1.19) : à télécharger puis extraire.
    const classifier = nativeClassifier(lib, platform)
    const nativeArtifact = classifier ? lib.downloads?.classifiers?.[classifier] : undefined
    if (classifier && nativeArtifact) {
      const rel = nativeArtifact.path ?? mavenPath(`${lib.name}:${classifier}`)
      const path = join(paths.libraries, ...rel.split('/'))
      out.downloads.push({ url: nativeArtifact.url, path, sha1: nativeArtifact.sha1, size: nativeArtifact.size })
      out.nativeArchives.push({ path, exclude: lib.extract?.exclude ?? ['META-INF/'] })
    }
  }
  return out
}

export function clientJarPath(paths: GamePaths, version: VersionJson): string {
  const id = version.jar ?? version.id
  return join(paths.versions, id, `${id}.jar`)
}

/**
 * NeoForge et Forge 1.17+ chargent eux-mêmes un Minecraft patché : mettre aussi le jar
 * vanilla dans le classpath crée un conflit de modules Java au démarrage.
 */
export function needsClientJarOnClasspath(version: VersionJson): boolean {
  const main = version.mainClass
  return !(main.includes('bootstraplauncher') || main.startsWith('net.neoforged.'))
}

export function clientJarTarget(paths: GamePaths, version: VersionJson): DownloadTarget | null {
  const client = version.downloads?.client
  if (!client) return null
  return { url: client.url, sha1: client.sha1, size: client.size, path: clientJarPath(paths, version) }
}

/** Extrait les natives des anciennes versions dans un dossier propre à la version. */
export async function extractNatives(archives: ResolvedLibraries['nativeArchives'], dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  for (const { path, exclude } of archives) {
    const zip = new AdmZip(path)
    for (const entry of zip.getEntries()) {
      if (entry.isDirectory) continue
      if (exclude.some((prefix) => entry.entryName.startsWith(prefix))) continue
      // Protection contre les chemins malveillants dans l'archive.
      if (entry.entryName.includes('..')) continue
      zip.extractEntryTo(entry, dir, true, true)
    }
  }
}
