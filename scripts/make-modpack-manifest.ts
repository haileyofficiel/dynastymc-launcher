/**
 * Génère modpack/manifest.json à partir de modpack/modpack.json et du dossier modpack/files.
 *
 *   npm run modpack
 *   npm run modpack -- --config modpack/modpack.json --out modpack/manifest.json
 *
 * - Les fichiers de modpack/files/ sont publiés à l'adresse « baseUrl/<chemin> » (à toi de les
 *   envoyer sur ton hébergement : GitHub Releases, site web, CDN…).
 * - Les fichiers listés dans « remote » restent hébergés ailleurs (Modrinth, CurseForge…) :
 *   le script les télécharge une fois pour calculer leur SHA1 et leur taille.
 */
import { createHash } from 'node:crypto'
import { readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'
import { sha1File } from '../src/core/http'
import { validateManifest, type ModpackFile, type ModpackManifest } from '../src/core/modpack'

interface ModpackConfig extends Omit<ModpackManifest, 'files'> {
  /** URL publique du dossier « files » (sans / final). */
  baseUrl: string
  /** Dossier des fichiers à publier, relatif au fichier de config. */
  filesDir?: string
  /** Fichiers hébergés ailleurs. */
  remote?: { path: string; url: string }[]
  /** Chemins (préfixes) à ne télécharger que s'ils n'existent pas encore chez le joueur. */
  keepExisting?: string[]
}

const { values } = parseArgs({
  options: {
    config: { type: 'string', default: 'modpack/modpack.json' },
    out: { type: 'string' }
  }
})

async function walk(dir: string): Promise<string[]> {
  const out: string[] = []
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...(await walk(p)))
    else out.push(p)
  }
  return out
}

async function main() {
  const configPath = resolve(values.config!)
  const cfg = JSON.parse(await readFile(configPath, 'utf8')) as ModpackConfig
  const root = dirname(configPath)
  const filesDir = resolve(root, cfg.filesDir ?? 'files')
  const outPath = resolve(values.out ?? join(root, 'manifest.json'))
  const keep = (p: string) => (cfg.keepExisting ?? []).some((prefix) => p === prefix || p.startsWith(prefix.replace(/\/?$/, '/')))

  const files: ModpackFile[] = []
  for (const abs of (await walk(filesDir)).sort()) {
    const rel = relative(filesDir, abs).split(sep).join('/')
    const url = `${cfg.baseUrl.replace(/\/$/, '')}/${rel.split('/').map(encodeURIComponent).join('/')}`
    files.push({ path: rel, url, sha1: await sha1File(abs), size: (await stat(abs)).size, ...(keep(rel) ? { overwrite: false } : {}) })
    console.log(`  + ${rel}`)
  }

  for (const r of cfg.remote ?? []) {
    const res = await fetch(r.url)
    if (!res.ok) throw new Error(`Téléchargement impossible : ${r.url} (HTTP ${res.status})`)
    const buf = Buffer.from(await res.arrayBuffer())
    files.push({
      path: r.path,
      url: r.url,
      sha1: createHash('sha1').update(buf).digest('hex'),
      size: buf.length,
      ...(keep(r.path) ? { overwrite: false } : {})
    })
    console.log(`  + ${r.path} (distant)`)
  }

  const { baseUrl: _b, filesDir: _f, remote: _r, keepExisting: _k, ...meta } = cfg
  const manifest = validateManifest({ ...meta, files })
  await writeFile(outPath, `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(`\n${files.length} fichiers → ${relative(process.cwd(), outPath)}`)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
