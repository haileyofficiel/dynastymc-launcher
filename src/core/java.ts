import { chmod, mkdir, readFile, symlink, unlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { downloadAll, type DownloadProgress } from './downloader'
import { fetchJson, fileSize, type DownloadTarget, type VerifyMode } from './http'
import { safeJoin, type GamePaths } from './paths'
import type { VersionJson } from './types'

/** Index des environnements Java fournis par Mojang (identique au launcher officiel). */
const RUNTIME_INDEX_URL =
  'https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json'

type RuntimeIndex = Record<string, Record<string, { manifest: { url: string; sha1: string; size: number }; version: { name: string } }[]>>

interface RuntimeManifest {
  files: Record<
    string,
    | { type: 'directory' }
    | { type: 'link'; target: string }
    | { type: 'file'; executable?: boolean; downloads: { raw: { url: string; sha1: string; size: number } } }
  >
}

export function runtimePlatformKey(platform = process.platform, arch = process.arch): string {
  if (platform === 'win32') return arch === 'arm64' ? 'windows-arm64' : arch === 'ia32' ? 'windows-x86' : 'windows-x64'
  if (platform === 'darwin') return arch === 'arm64' ? 'mac-os-arm64' : 'mac-os'
  return arch === 'ia32' ? 'linux-i386' : 'linux'
}

/** Composant Java requis par la version (Java 8 pour les vieilles versions). */
export function requiredRuntime(version: VersionJson): string {
  return version.javaVersion?.component ?? 'jre-legacy'
}

export function javaExecutable(runtimeDir: string, platform = process.platform): string {
  if (platform === 'win32') return join(runtimeDir, 'bin', 'javaw.exe')
  if (platform === 'darwin') return join(runtimeDir, 'jre.bundle', 'Contents', 'Home', 'bin', 'java')
  return join(runtimeDir, 'bin', 'java')
}

export interface JavaInstallOptions {
  verify?: VerifyMode
  onProgress?: (p: DownloadProgress) => void
  signal?: AbortSignal
}

/** Installe (ou vérifie) le Java fourni par Mojang et renvoie le chemin de l'exécutable. */
export async function ensureJava(paths: GamePaths, component: string, opts: JavaInstallOptions = {}): Promise<string> {
  const key = runtimePlatformKey()
  const dir = join(paths.runtime, component)
  const stamp = join(dir, '.manifest-sha1')

  const index = await fetchJson<RuntimeIndex>(RUNTIME_INDEX_URL)
  const entry = index[key]?.[component]?.[0]
  if (!entry) throw new Error(`Aucun Java « ${component} » disponible pour ${key}`)

  const previous = await readFile(stamp, 'utf8').catch(() => '')
  const java = javaExecutable(dir)
  if (previous === entry.manifest.sha1 && opts.verify !== 'hash' && (await fileSize(java))) return java

  const manifest = await fetchJson<RuntimeManifest>(entry.manifest.url)
  const targets: DownloadTarget[] = []
  const executables: string[] = []
  const links: { path: string; target: string }[] = []
  for (const [rel, file] of Object.entries(manifest.files)) {
    const path = safeJoin(dir, rel)
    if (file.type === 'directory') await mkdir(path, { recursive: true })
    else if (file.type === 'link') links.push({ path, target: file.target })
    else {
      const { url, sha1, size } = file.downloads.raw
      targets.push({ url, sha1, size, path })
      if (file.executable) executables.push(path)
    }
  }

  await downloadAll(targets, { verify: opts.verify ?? 'size', onProgress: opts.onProgress, signal: opts.signal })

  if (process.platform !== 'win32') {
    for (const p of executables) await chmod(p, 0o755)
    for (const { path, target } of links) {
      await mkdir(dirname(path), { recursive: true })
      await unlink(path).catch(() => undefined)
      await symlink(target, path).catch(() => undefined)
    }
  }
  await writeFile(stamp, entry.manifest.sha1)
  return java
}
