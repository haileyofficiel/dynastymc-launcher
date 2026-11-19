import AdmZip from 'adm-zip'
import { spawn } from 'node:child_process'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { delimiter, dirname, join } from 'node:path'
import { downloadAll, type DownloadProgress } from '../downloader'
import { downloadFile, fileSize, sha1File, type VerifyMode } from '../http'
import { resolveLibraries, clientJarPath } from '../libraries'
import { mavenPath } from '../maven'
import { safeJoin, type GamePaths } from '../paths'
import type { Library, VersionJson } from '../types'
import { readLocalVersion, resolveVersion, writeLocalVersion } from '../version'

/**
 * Installation de NeoForge et de Forge (1.13+) sans passer par leur installeur graphique :
 * on lit `install_profile.json` dans le jar de l'installeur et on exécute ses « processors »
 * (découpage du jar, remappage, application des patchs) comme le ferait l'installeur.
 */

export type ForgeFlavor = 'neoforge' | 'forge'

interface InstallProfile {
  spec?: number
  version: string
  minecraft: string
  json: string
  data: Record<string, { client: string; server: string }>
  processors: Processor[]
  libraries: Library[]
}

interface Processor {
  sides?: string[]
  jar: string
  classpath: string[]
  args: string[]
  outputs?: Record<string, string>
}

export function installerUrl(flavor: ForgeFlavor, minecraft: string, loaderVersion: string): string {
  if (flavor === 'neoforge') {
    // NeoForge 1.20.1 utilisait encore l'artefact « forge ».
    if (minecraft === '1.20.1') {
      return `https://maven.neoforged.net/releases/net/neoforged/forge/1.20.1-${loaderVersion}/forge-1.20.1-${loaderVersion}-installer.jar`
    }
    return `https://maven.neoforged.net/releases/net/neoforged/neoforge/${loaderVersion}/neoforge-${loaderVersion}-installer.jar`
  }
  const full = `${minecraft}-${loaderVersion}`
  return `https://maven.minecraftforge.net/net/minecraftforge/forge/${full}/forge-${full}-installer.jar`
}

export interface ForgeInstallOptions {
  java: string
  verify?: VerifyMode
  onProgress?: (p: DownloadProgress) => void
  onStatus?: (text: string) => void
  onLog?: (line: string) => void
  signal?: AbortSignal
}

/** Lit l'attribut Main-Class du manifeste d'un jar. */
export function jarMainClass(jarPath: string): string {
  const zip = new AdmZip(jarPath)
  const manifest = zip.getEntry('META-INF/MANIFEST.MF')
  if (!manifest) throw new Error(`Pas de manifeste dans ${jarPath}`)
  const text = manifest.getData().toString('utf8').replace(/\r?\n /g, '')
  const match = /^Main-Class:\s*(.+)$/m.exec(text)
  if (!match) throw new Error(`Pas de Main-Class dans ${jarPath}`)
  return match[1].trim()
}

function libPath(paths: GamePaths, maven: string): string {
  return join(paths.libraries, ...mavenPath(maven).split('/'))
}

/** Résout une valeur de `data` ou un argument de processor. */
export function resolveToken(value: string, data: Record<string, string>, paths: GamePaths): string {
  if (value.startsWith('[') && value.endsWith(']')) return libPath(paths, value.slice(1, -1))
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1)
  return value.replace(/\{([A-Z_]+)\}/g, (_whole, key: string) => {
    if (!(key in data)) throw new Error(`Variable inconnue dans l'installeur : ${key}`)
    return data[key]
  })
}

function runJava(java: string, args: string[], cwd: string, onLog?: (l: string) => void, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(java, args, { cwd, signal, windowsHide: true })
    const tail: string[] = []
    const onData = (buf: Buffer) => {
      for (const line of buf.toString('utf8').split(/\r?\n/)) {
        if (!line) continue
        onLog?.(line)
        tail.push(line)
        if (tail.length > 30) tail.shift()
      }
    }
    child.stdout.on('data', onData)
    child.stderr.on('data', onData)
    child.on('error', reject)
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`Étape de l'installeur échouée (code ${code}) :\n${tail.join('\n')}`))
    )
  })
}

async function outputsValid(outputs: Record<string, string> | undefined, data: Record<string, string>, paths: GamePaths) {
  if (!outputs || Object.keys(outputs).length === 0) return false
  for (const [file, hash] of Object.entries(outputs)) {
    const path = resolveToken(file, data, paths)
    const expected = resolveToken(hash, data, paths)
    if (!(await fileSize(path)) || (await sha1File(path)) !== expected) return false
  }
  return true
}

/** Installe NeoForge/Forge et renvoie l'identifiant de version à lancer. */
export async function installForge(
  paths: GamePaths,
  flavor: ForgeFlavor,
  minecraft: string,
  loaderVersion: string,
  opts: ForgeInstallOptions
): Promise<string> {
  const url = installerUrl(flavor, minecraft, loaderVersion)
  const installerDir = join(paths.root, 'installers')
  const installer = join(installerDir, url.slice(url.lastIndexOf('/') + 1))
  if (!(await fileSize(installer))) {
    opts.onStatus?.(`Téléchargement de ${flavor === 'neoforge' ? 'NeoForge' : 'Forge'}…`)
    await downloadFile({ url, path: installer })
  }

  const zip = new AdmZip(installer)
  const readEntry = (name: string) => {
    const e = zip.getEntry(name.replace(/^\//, ''))
    if (!e) throw new Error(`Fichier ${name} absent de l'installeur`)
    return e.getData()
  }
  const profile = JSON.parse(readEntry('install_profile.json').toString('utf8')) as InstallProfile
  if (!profile.processors || !profile.json) throw new Error('Installeur trop ancien (Forge < 1.13 non pris en charge)')
  const versionJson = JSON.parse(readEntry(profile.json).toString('utf8')) as VersionJson
  const id = versionJson.id

  const installerHash = await sha1File(installer)
  const marker = join(paths.versions, id, '.installed')
  const already = (await readFile(marker, 'utf8').catch(() => '')) === installerHash
  if (already && opts.verify !== 'hash' && (await readLocalVersion(paths, id))) return id

  await writeLocalVersion(paths, versionJson)

  // Artefacts embarqués dans l'installeur (dossier maven/).
  for (const entry of zip.getEntries()) {
    if (entry.isDirectory || !entry.entryName.startsWith('maven/')) continue
    const dest = safeJoin(paths.libraries, entry.entryName.slice('maven/'.length))
    await mkdir(dirname(dest), { recursive: true })
    await writeFile(dest, entry.getData())
  }

  // Bibliothèques du profil d'installation + de la version.
  opts.onStatus?.('Téléchargement des bibliothèques du mod loader…')
  const full = await resolveVersion(paths, id)
  const libs = resolveLibraries({ ...full, libraries: [...profile.libraries, ...full.libraries] }, paths)
  await downloadAll(libs.downloads, { verify: opts.verify, onProgress: opts.onProgress, signal: opts.signal })

  // Variables de l'installeur.
  const work = join(installerDir, `${id}-work`)
  await rm(work, { recursive: true, force: true })
  await mkdir(work, { recursive: true })
  const data: Record<string, string> = {
    SIDE: 'client',
    MINECRAFT_JAR: clientJarPath(paths, full),
    MINECRAFT_VERSION: profile.minecraft,
    ROOT: paths.root,
    INSTALLER: installer,
    LIBRARY_DIR: paths.libraries
  }
  for (const [key, value] of Object.entries(profile.data)) {
    const v = value.client
    if (v.startsWith('/')) {
      // Fichier à extraire de l'installeur (ex. /data/client.lzma).
      const dest = safeJoin(work, v.slice(1))
      await mkdir(dirname(dest), { recursive: true })
      await writeFile(dest, readEntry(v))
      data[key] = dest
    } else {
      data[key] = resolveToken(v, {}, paths)
    }
  }

  const processors = profile.processors.filter((p) => !p.sides || p.sides.includes('client'))
  for (const [i, proc] of processors.entries()) {
    if (await outputsValid(proc.outputs, data, paths)) continue
    opts.onStatus?.(`Installation du mod loader (${i + 1}/${processors.length})…`)
    const jar = libPath(paths, proc.jar)
    const classpath = [...new Set([...proc.classpath.map((c) => libPath(paths, c)), jar])]
    const args = proc.args.map((a) => resolveToken(a, data, paths))
    await runJava(opts.java, ['-cp', classpath.join(delimiter), jarMainClass(jar), ...args], work, opts.onLog, opts.signal)
    if (proc.outputs && !(await outputsValid(proc.outputs, data, paths))) {
      throw new Error(`Résultat invalide après l'étape ${i + 1} de l'installeur`)
    }
  }

  await rm(work, { recursive: true, force: true })
  await writeFile(marker, installerHash)
  return id
}
