import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fetchModpackManifest, validateManifest, type ModpackManifest } from '../core/modpack'
import { fetchServerList, validateServerList, type ServerEntry } from '../core/servers'
import { config, dataRoot } from './config'

/**
 * Lecture de la liste des serveurs et des manifestes de modpack, avec une copie locale :
 * si internet ou l'hébergement est indisponible, les joueurs peuvent quand même lancer le jeu.
 */
async function withCache<T>(file: string, fetcher: () => Promise<T>, validate: (raw: unknown) => T): Promise<{ value: T; fromCache: boolean }> {
  try {
    const value = await fetcher()
    await mkdir(join(file, '..'), { recursive: true })
    await writeFile(file, JSON.stringify(value, null, 2))
    return { value, fromCache: false }
  } catch (err) {
    try {
      return { value: validate(JSON.parse(await readFile(file, 'utf8'))), fromCache: true }
    } catch {
      throw err
    }
  }
}

const cacheDir = () => join(dataRoot(), 'cache')

export async function listServers(): Promise<ServerEntry[]> {
  const { value } = await withCache(join(cacheDir(), 'servers.json'), () => fetchServerList(config.serversUrl), validateServerList)
  return value.servers
}

export async function getServer(id: string): Promise<ServerEntry> {
  const server = (await listServers()).find((s) => s.id === id)
  if (!server) throw new Error('Ce serveur n’existe plus. Choisis-en un autre.')
  return server
}

export async function loadManifest(server: ServerEntry, onCacheUsed?: (reason: string) => void): Promise<ModpackManifest> {
  try {
    const { value, fromCache } = await withCache(
      join(cacheDir(), 'modpacks', `${server.id}.json`),
      () => fetchModpackManifest(server.manifestUrl),
      validateManifest
    )
    if (fromCache) onCacheUsed?.('modpack injoignable, utilisation de la copie locale')
    return value
  } catch (err) {
    throw new Error(`Impossible de récupérer le modpack de ${server.name} : ${(err as Error).message}`)
  }
}
