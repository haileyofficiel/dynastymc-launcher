import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rename, rm, stat } from 'node:fs/promises'
import { dirname } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

type FetchFn = typeof globalThis.fetch

let fetchImpl: FetchFn = (...args) => globalThis.fetch(...args)

/**
 * Le processus principal d'Electron remplace fetch par `net.fetch`, qui respecte
 * les proxys système des joueurs. Le reste du code (tests, scripts) utilise le fetch de Node.
 */
export function setFetch(fn: FetchFn): void {
  fetchImpl = fn
}

export const USER_AGENT = 'BuildevStudios-Launcher'

export class HttpError extends Error {
  constructor(
    readonly url: string,
    readonly status: number,
    readonly body?: string
  ) {
    super(`HTTP ${status} pour ${url}`)
  }
}

export async function request(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  if (!headers.has('User-Agent')) headers.set('User-Agent', USER_AGENT)
  const res = await fetchImpl(url, { ...init, headers })
  if (!res.ok) {
    const body = await res.text().catch(() => undefined)
    throw new HttpError(url, res.status, body)
  }
  return res
}

export async function fetchJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await withRetry(() => request(url, init), isRetryable)
  return (await res.json()) as T
}

export async function postJson<T>(url: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
    body: JSON.stringify(body)
  })
  return (await res.json()) as T
}

function isRetryable(err: unknown): boolean {
  if (err instanceof HttpError) return err.status >= 500 || err.status === 429 || err.status === 408
  return true // erreurs réseau
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  shouldRetry: (err: unknown) => boolean = isRetryable,
  attempts = 4
): Promise<T> {
  let lastErr: unknown
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn()
    } catch (err) {
      lastErr = err
      if (i === attempts - 1 || !shouldRetry(err)) break
      await new Promise((r) => setTimeout(r, 500 * 2 ** i))
    }
  }
  throw lastErr
}

export async function sha1File(path: string): Promise<string> {
  const hash = createHash('sha1')
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex')
}

export async function fileSize(path: string): Promise<number | null> {
  try {
    const s = await stat(path)
    return s.isFile() ? s.size : null
  } catch {
    return null
  }
}

export interface DownloadTarget {
  url: string
  path: string
  sha1?: string
  size?: number
}

/** Mode de vérification des fichiers déjà présents sur le disque. */
export type VerifyMode = 'size' | 'hash'

/** Indique si le fichier local correspond déjà à la cible (et peut donc être ignoré). */
export async function isUpToDate(target: DownloadTarget, mode: VerifyMode): Promise<boolean> {
  const size = await fileSize(target.path)
  if (size === null) return false
  if (target.size !== undefined && size !== target.size) return false
  if (mode === 'hash' && target.sha1) return (await sha1File(target.path)) === target.sha1.toLowerCase()
  // Sans taille ni hash connus, un fichier présent est considéré valide.
  return true
}

/**
 * Télécharge un fichier dans un fichier temporaire, vérifie sa taille et son SHA1,
 * puis le déplace à sa place finale. Un fichier corrompu n'écrase donc jamais un bon fichier.
 */
export async function downloadFile(target: DownloadTarget, onBytes?: (n: number) => void): Promise<void> {
  if (!/^https?:\/\//i.test(target.url)) throw new Error(`URL refusée : ${target.url}`)
  await mkdir(dirname(target.path), { recursive: true })
  const tmp = `${target.path}.${process.pid}.part`
  await withRetry(async () => {
    let received = 0
    try {
      const res = await request(target.url)
      if (!res.body) throw new Error(`Réponse vide pour ${target.url}`)
      const hash = createHash('sha1')
      const body = Readable.fromWeb(res.body as import('node:stream/web').ReadableStream)
      body.on('data', (chunk: Buffer) => {
        hash.update(chunk)
        received += chunk.length
        onBytes?.(chunk.length)
      })
      await pipeline(body, createWriteStream(tmp))
      if (target.size !== undefined && received !== target.size) {
        throw new Error(`Taille incorrecte pour ${target.url} (${received} au lieu de ${target.size})`)
      }
      const digest = hash.digest('hex')
      if (target.sha1 && digest !== target.sha1.toLowerCase()) {
        throw new Error(`Fichier corrompu : ${target.url} (SHA1 ${digest} au lieu de ${target.sha1})`)
      }
      await rename(tmp, target.path)
    } catch (err) {
      // On retire les octets comptés pour cet essai afin que la progression reste juste.
      if (received) onBytes?.(-received)
      await rm(tmp, { force: true })
      throw err
    }
  })
}
