import { downloadFile, isUpToDate, type DownloadTarget, type VerifyMode } from './http'

export interface DownloadProgress {
  /** Fichiers terminés (ou déjà à jour). */
  done: number
  total: number
  /** Octets téléchargés pour les fichiers qui manquaient. */
  bytes: number
  /** Octets à télécharger au total (connu après la vérification). */
  totalBytes: number
}

export interface DownloadAllOptions {
  concurrency?: number
  verify?: VerifyMode
  onProgress?: (p: DownloadProgress) => void
  signal?: AbortSignal
}

/** Exécute `worker` sur chaque élément avec au plus `concurrency` tâches en parallèle. */
export async function runPool<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
  signal?: AbortSignal
): Promise<void> {
  let index = 0
  let failure: unknown
  const lanes = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (index < items.length && failure === undefined) {
      if (signal?.aborted) throw signal.reason ?? new Error('Annulé')
      const item = items[index++]
      try {
        await worker(item)
      } catch (err) {
        failure ??= err
      }
    }
  })
  await Promise.all(lanes)
  if (failure !== undefined) throw failure
}

/** Supprime les doublons (même chemin de destination). */
export function dedupeTargets(targets: readonly DownloadTarget[]): DownloadTarget[] {
  const seen = new Map<string, DownloadTarget>()
  for (const t of targets) if (!seen.has(t.path)) seen.set(t.path, t)
  return [...seen.values()]
}

/**
 * Vérifie puis télécharge tous les fichiers manquants ou invalides.
 * Retourne le nombre de fichiers réellement téléchargés.
 */
export async function downloadAll(targets: readonly DownloadTarget[], opts: DownloadAllOptions = {}): Promise<number> {
  const { concurrency = 16, verify = 'size', onProgress, signal } = opts
  const list = dedupeTargets(targets)
  const progress: DownloadProgress = { done: 0, total: list.length, bytes: 0, totalBytes: 0 }
  let lastEmit = 0
  const emit = (force = false) => {
    const now = Date.now()
    if (force || now - lastEmit > 100) {
      lastEmit = now
      onProgress?.({ ...progress })
    }
  }

  // 1. Vérification des fichiers existants.
  const missing: DownloadTarget[] = []
  await runPool(
    list,
    verify === 'hash' ? 8 : 64,
    async (t) => {
      if (await isUpToDate(t, verify)) {
        progress.done++
      } else {
        missing.push(t)
        progress.totalBytes += t.size ?? 0
      }
      emit()
    },
    signal
  )
  // Si une taille est inconnue, le total en octets n'a pas de sens : on se basera sur le nombre de fichiers.
  if (missing.some((t) => t.size === undefined)) progress.totalBytes = 0
  emit(true)

  // 2. Téléchargement de ce qui manque.
  await runPool(
    missing,
    concurrency,
    async (t) => {
      await downloadFile(t, (n) => {
        progress.bytes += n
        emit()
      })
      progress.done++
      emit()
    },
    signal
  )
  emit(true)
  return missing.length
}
