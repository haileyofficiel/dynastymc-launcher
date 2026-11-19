import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fetchJson, fileSize } from './http'
import { libraryKey } from './maven'
import type { GamePaths } from './paths'
import type { Library, VersionJson, VersionManifest } from './types'

export const VERSION_MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'

export function versionJsonPath(paths: GamePaths, id: string): string {
  return join(paths.versions, id, `${id}.json`)
}

export async function readLocalVersion(paths: GamePaths, id: string): Promise<VersionJson | null> {
  try {
    return JSON.parse(await readFile(versionJsonPath(paths, id), 'utf8')) as VersionJson
  } catch {
    return null
  }
}

export async function writeLocalVersion(paths: GamePaths, json: VersionJson): Promise<void> {
  const file = versionJsonPath(paths, json.id)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify(json, null, 2))
}

/** Récupère le JSON d'une version vanilla (depuis le cache local s'il est valide). */
export async function fetchVanillaVersion(paths: GamePaths, id: string): Promise<VersionJson> {
  const local = await readLocalVersion(paths, id)
  if (local && (await fileSize(versionJsonPath(paths, id)))) {
    // Les versions publiées ne changent pas : le cache suffit.
    if (local.downloads?.client) return local
  }
  const manifest = await fetchJson<VersionManifest>(VERSION_MANIFEST_URL)
  const entry = manifest.versions.find((v) => v.id === id)
  if (!entry) throw new Error(`Version de Minecraft inconnue : ${id}`)
  const json = await fetchJson<VersionJson>(entry.url)
  await writeLocalVersion(paths, json)
  return json
}

/**
 * Fusionne une version enfant (Fabric, NeoForge…) avec son parent vanilla,
 * comme le fait le launcher officiel.
 */
export function mergeVersions(parent: VersionJson, child: VersionJson): VersionJson {
  // Les bibliothèques de l'enfant ont priorité sur celles du parent de même nom.
  const childKeys = new Set(child.libraries.map((l) => libraryKey(l.name)))
  const libraries: Library[] = [
    ...child.libraries,
    ...parent.libraries.filter((l) => !childKeys.has(libraryKey(l.name)))
  ]
  const merged: VersionJson = {
    ...parent,
    ...child,
    inheritsFrom: undefined,
    libraries,
    mainClass: child.mainClass ?? parent.mainClass,
    assetIndex: child.assetIndex ?? parent.assetIndex,
    assets: child.assets ?? parent.assets,
    downloads: child.downloads ?? parent.downloads,
    javaVersion: child.javaVersion ?? parent.javaVersion,
    // Le jar du client reste celui du parent.
    jar: child.jar ?? parent.jar ?? parent.id
  }
  if (child.minecraftArguments) merged.minecraftArguments = child.minecraftArguments
  if (parent.arguments || child.arguments) {
    merged.arguments = {
      game: [...(parent.arguments?.game ?? []), ...(child.arguments?.game ?? [])],
      jvm: [...(parent.arguments?.jvm ?? []), ...(child.arguments?.jvm ?? [])]
    }
  }
  return merged
}

/** Charge une version installée en résolvant toute sa chaîne d'héritage. */
export async function resolveVersion(paths: GamePaths, id: string): Promise<VersionJson> {
  const json = await readLocalVersion(paths, id)
  if (!json) throw new Error(`Version non installée : ${id}`)
  if (!json.inheritsFrom) return { ...json, jar: json.jar ?? json.id }
  const parent = await resolveVersion(paths, json.inheritsFrom)
  return mergeVersions(parent, json)
}
