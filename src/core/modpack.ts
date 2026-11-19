import { readdir, rm } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { downloadAll, type DownloadProgress } from './downloader'
import { fetchJson, fileSize, type DownloadTarget } from './http'
import { safeJoin } from './paths'

/**
 * Manifeste du modpack, hébergé par le serveur (GitHub, site web…).
 * Le launcher s'en sert pour savoir quelle version installer et quels fichiers synchroniser.
 */
export interface ModpackManifest {
  /** Version du modpack, affichée dans le launcher. */
  version: string
  minecraft: string
  loader?: { type: LoaderType; version: string }
  server?: { name?: string; address: string; port?: number }
  /** Dossiers gérés par le launcher : tout fichier absent du manifeste y est supprimé. */
  managedDirs?: string[]
  files: ModpackFile[]
  /** Arguments JVM conseillés (ajoutés après les réglages du joueur). */
  jvmArgs?: string[]
  /** Mémoire conseillée, en Mo. */
  recommendedMemoryMb?: number
}

export type LoaderType = 'vanilla' | 'fabric' | 'quilt' | 'neoforge' | 'forge'

export interface ModpackFile {
  /** Chemin relatif au dossier de jeu, avec des « / » (ex. mods/jei.jar). */
  path: string
  url: string
  sha1: string
  size: number
  /**
   * false : le fichier n'est téléchargé que s'il n'existe pas encore
   * (pratique pour options.txt ou des configs que le joueur peut modifier).
   */
  overwrite?: boolean
}

const LOADERS: LoaderType[] = ['vanilla', 'fabric', 'quilt', 'neoforge', 'forge']

/** Vérifie la structure du manifeste pour donner un message clair en cas d'erreur. */
export function validateManifest(raw: unknown): ModpackManifest {
  const m = raw as ModpackManifest
  const fail = (msg: string): never => {
    throw new Error(`Manifeste du modpack invalide : ${msg}`)
  }
  if (!m || typeof m !== 'object') fail('ce n’est pas un objet JSON')
  if (typeof m.minecraft !== 'string') fail('« minecraft » manquant')
  if (typeof m.version !== 'string') fail('« version » manquant')
  if (m.loader && (!LOADERS.includes(m.loader.type) || (m.loader.type !== 'vanilla' && !m.loader.version))) {
    fail('« loader » doit avoir un type (fabric, quilt, neoforge, forge) et une version')
  }
  if (!Array.isArray(m.files)) fail('« files » doit être une liste')
  for (const f of m.files) {
    if (typeof f.path !== 'string' || typeof f.url !== 'string' || !/^https?:\/\//.test(f.url)) fail(`fichier invalide : ${JSON.stringify(f)}`)
    if (typeof f.sha1 !== 'string' || !/^[0-9a-f]{40}$/i.test(f.sha1)) fail(`SHA1 invalide pour ${f.path}`)
    if (typeof f.size !== 'number') fail(`taille manquante pour ${f.path}`)
  }
  return m
}

export async function fetchModpackManifest(url: string): Promise<ModpackManifest> {
  // On évite les caches intermédiaires pour récupérer la dernière version publiée.
  const joiner = url.includes('?') ? '&' : '?'
  return validateManifest(await fetchJson<unknown>(`${url}${joiner}t=${Date.now()}`, { headers: { 'Cache-Control': 'no-cache' } }))
}

export interface SyncPlan {
  downloads: DownloadTarget[]
  /** Fichiers « overwrite: false » à ne télécharger que s'ils manquent. */
  optional: DownloadTarget[]
  /** Chemins absolus à supprimer. */
  deletions: string[]
}

async function listFiles(dir: string): Promise<string[]> {
  const out: string[] = []
  const walk = async (d: string) => {
    let entries
    try {
      entries = await readdir(d, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      const p = join(d, e.name)
      if (e.isDirectory()) await walk(p)
      else out.push(p)
    }
  }
  await walk(dir)
  return out
}

/** Calcule ce qu'il faut télécharger et supprimer pour que le dossier de jeu corresponde au modpack. */
export async function planSync(gameDir: string, manifest: ModpackManifest): Promise<SyncPlan> {
  const plan: SyncPlan = { downloads: [], optional: [], deletions: [] }
  const expected = new Set<string>()
  for (const f of manifest.files) {
    const path = safeJoin(gameDir, f.path)
    expected.add(path)
    const target = { url: f.url, path, sha1: f.sha1.toLowerCase(), size: f.size }
    ;(f.overwrite === false ? plan.optional : plan.downloads).push(target)
  }
  for (const dir of manifest.managedDirs ?? []) {
    const abs = safeJoin(gameDir, dir)
    for (const file of await listFiles(abs)) {
      if (!expected.has(file)) plan.deletions.push(file)
    }
  }
  return plan
}

export interface SyncOptions {
  onProgress?: (p: DownloadProgress) => void
  signal?: AbortSignal
}

/** Synchronise le dossier de jeu avec le modpack. Les fichiers gérés sont toujours vérifiés par SHA1. */
export async function syncModpack(gameDir: string, manifest: ModpackManifest, opts: SyncOptions = {}): Promise<SyncPlan> {
  const plan = await planSync(gameDir, manifest)
  for (const file of plan.deletions) await rm(file, { force: true })
  // Les fichiers optionnels ne sont téléchargés que s'ils n'existent pas (le joueur peut les modifier).
  const missingOptional = []
  for (const t of plan.optional) if ((await fileSize(t.path)) === null) missingOptional.push(t)
  await downloadAll(missingOptional, { signal: opts.signal })
  await downloadAll(plan.downloads, { verify: 'hash', onProgress: opts.onProgress, signal: opts.signal })
  return plan
}

/** Chemin relatif « propre » (avec des /) pour l'affichage. */
export function displayPath(gameDir: string, abs: string): string {
  return relative(gameDir, abs).split(sep).join('/')
}
