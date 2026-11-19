/**
 * Génère servers/<serveur>/manifest.json à partir de servers/<serveur>/modpack.json
 * et du dossier servers/<serveur>/files.
 *
 *   npm run modpack -- dynastymc
 *   npm run modpack -- --config chemin/vers/modpack.json --out chemin/vers/manifest.json
 *
 * - Les fichiers de servers/<serveur>/files/ sont publiés à l'adresse « baseUrl/<chemin> » (à toi de les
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

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    config: { type: 'string' },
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
  const server = positionals[0]
  if (!values.config && !server) throw new Error('Indique le serveur : npm run modpack -- dynastymc')
  if (server && !/^[a-z0-9][a-z0-9_-]{0,39}$/.test(server)) throw new Error(`Identifiant de serveur invalide : ${server}`)
  const configPath = resolve(values.config ?? join('servers', server, 'modpack.json'))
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
