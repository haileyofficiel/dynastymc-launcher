import { copyFile, mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { downloadFile, fileSize, sha1File, type DownloadTarget } from './http'
import type { GamePaths } from './paths'
import type { AssetIndex, VersionJson } from './types'

const RESOURCES_URL = 'https://resources.download.minecraft.net'

export function assetIndexPath(paths: GamePaths, id: string): string {
  return join(paths.assets, 'indexes', `${id}.json`)
}

/** Télécharge (si besoin) l'index des assets de la version et le renvoie. */
export async function loadAssetIndex(paths: GamePaths, version: VersionJson): Promise<AssetIndex> {
  const info = version.assetIndex
  if (!info) throw new Error(`La version ${version.id} n'a pas d'index d'assets`)
  const file = assetIndexPath(paths, info.id)
  const ok = (await fileSize(file)) === info.size && (await sha1File(file)) === info.sha1
  if (!ok) await downloadFile({ url: info.url, path: file, sha1: info.sha1, size: info.size })
  return JSON.parse(await readFile(file, 'utf8')) as AssetIndex
}

export function assetTargets(paths: GamePaths, index: AssetIndex): DownloadTarget[] {
  return Object.values(index.objects).map(({ hash, size }) => {
    const sub = `${hash.slice(0, 2)}/${hash}`
    return { url: `${RESOURCES_URL}/${sub}`, path: join(paths.assets, 'objects', hash.slice(0, 2), hash), sha1: hash, size }
  })
}

/**
 * Très vieilles versions (avant 1.7) : les assets doivent être recopiés sous leur vrai nom.
 * Retourne le dossier à passer en ${game_assets}.
 */
export async function materializeLegacyAssets(paths: GamePaths, index: AssetIndex, indexId: string): Promise<string> {
  const dir = index.map_to_resources ? join(paths.game, 'resources') : join(paths.assets, 'virtual', indexId)
  if (!index.virtual && !index.map_to_resources) return dir
  for (const [name, { hash, size }] of Object.entries(index.objects)) {
    const dest = join(dir, ...name.split('/'))
    if ((await fileSize(dest)) === size) continue
    await mkdir(dirname(dest), { recursive: true })
    await copyFile(join(paths.assets, 'objects', hash.slice(0, 2), hash), dest)
  }
  return dir
}
