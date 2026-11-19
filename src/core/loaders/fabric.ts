import { fetchJson } from '../http'
import type { GamePaths } from '../paths'
import type { VersionJson } from '../types'
import { readLocalVersion, writeLocalVersion } from '../version'

const FABRIC_META = 'https://meta.fabricmc.net/v2'
const QUILT_META = 'https://meta.quiltmc.org/v3'

/** Installe le profil Fabric (ou Quilt) et renvoie l'identifiant de version à lancer. */
export async function installFabric(
  paths: GamePaths,
  minecraft: string,
  loaderVersion: string,
  flavor: 'fabric' | 'quilt' = 'fabric'
): Promise<string> {
  const id = `${flavor}-loader-${loaderVersion}-${minecraft}`
  const existing = await readLocalVersion(paths, id)
  if (existing) return id
  const base = flavor === 'fabric' ? FABRIC_META : QUILT_META
  const url = `${base}/versions/loader/${encodeURIComponent(minecraft)}/${encodeURIComponent(loaderVersion)}/profile/json`
  const profile = await fetchJson<VersionJson>(url)
  await writeLocalVersion(paths, { ...profile, id })
  return id
}
