import { join } from 'node:path'
import { assetTargets, loadAssetIndex, materializeLegacyAssets } from './assets'
import { downloadAll, type DownloadProgress } from './downloader'
import type { DownloadTarget, VerifyMode } from './http'
import { ensureJava, requiredRuntime } from './java'
import { clientJarPath, clientJarTarget, extractNatives, needsClientJarOnClasspath, resolveLibraries } from './libraries'
import { installFabric } from './loaders/fabric'
import { installForge } from './loaders/forge'
import { syncModpack, type ModpackManifest } from './modpack'
import type { GamePaths } from './paths'
import type { VersionJson } from './types'
import { fetchVanillaVersion, resolveVersion } from './version'

export type InstallPhase = 'version' | 'java' | 'game' | 'loader' | 'modpack' | 'done'

export interface InstallProgress extends Partial<DownloadProgress> {
  phase: InstallPhase
  label: string
}

export interface PrepareOptions {
  /** 'hash' pour une vérification complète (bouton « Réparer »). */
  verify?: VerifyMode
  onProgress?: (p: InstallProgress) => void
  onLog?: (line: string) => void
  signal?: AbortSignal
  /** Utiliser cet exécutable Java au lieu de celui de Mojang. */
  javaOverride?: string
}

export interface PreparedGame {
  versionId: string
  version: VersionJson
  java: string
  classpath: string[]
  nativesDir: string
  legacyAssetsDir?: string
}

/**
 * Installe ou met à jour tout ce qu'il faut pour lancer le modpack :
 * version vanilla, Java, bibliothèques, assets, mod loader et fichiers du modpack.
 */
export async function prepareGame(paths: GamePaths, manifest: ModpackManifest, opts: PrepareOptions = {}): Promise<PreparedGame> {
  const { verify = 'size', signal } = opts
  const report = (phase: InstallPhase, label: string) => (p?: DownloadProgress) => opts.onProgress?.({ phase, label, ...p })

  report('version', 'Récupération de la version du jeu…')()
  const vanilla = await fetchVanillaVersion(paths, manifest.minecraft)

  const javaLabel = 'Installation de Java…'
  report('java', javaLabel)()
  const java =
    opts.javaOverride ?? (await ensureJava(paths, requiredRuntime(vanilla), { verify, signal, onProgress: report('java', javaLabel) }))

  // Jeu vanilla : jar du client, bibliothèques, assets.
  const gameLabel = 'Téléchargement de Minecraft…'
  report('game', gameLabel)()
  const index = await loadAssetIndex(paths, vanilla)
  const vanillaLibs = resolveLibraries({ ...vanilla, jar: vanilla.id }, paths)
  const client = clientJarTarget(paths, { ...vanilla, jar: vanilla.id })
  const targets: DownloadTarget[] = [...(client ? [client] : []), ...vanillaLibs.downloads, ...assetTargets(paths, index)]
  await downloadAll(targets, { verify, signal, onProgress: report('game', gameLabel) })

  // Mod loader.
  let versionId = vanilla.id
  const loader = manifest.loader
  if (loader && loader.type !== 'vanilla') {
    const label = `Installation de ${loader.type === 'neoforge' ? 'NeoForge' : loader.type[0].toUpperCase() + loader.type.slice(1)}…`
    report('loader', label)()
    if (loader.type === 'fabric' || loader.type === 'quilt') {
      versionId = await installFabric(paths, manifest.minecraft, loader.version, loader.type)
    } else {
      versionId = await installForge(paths, loader.type, manifest.minecraft, loader.version, {
        java,
        verify,
        signal,
        onLog: opts.onLog,
        onProgress: report('loader', label),
        onStatus: (text) => report('loader', text)()
      })
    }
  }

  const version = await resolveVersion(paths, versionId)
  const libs = resolveLibraries(version, paths)
  if (versionId !== vanilla.id) {
    report('loader', 'Vérification des bibliothèques…')()
    await downloadAll(libs.downloads, { verify, signal, onProgress: report('loader', 'Vérification des bibliothèques…') })
  }

  const nativesDir = join(paths.natives, versionId)
  if (libs.nativeArchives.length) await extractNatives(libs.nativeArchives, nativesDir)
  const legacyAssetsDir = index.virtual || index.map_to_resources ? await materializeLegacyAssets(paths, index, version.assetIndex!.id) : undefined

  // Fichiers du modpack.
  const packLabel = 'Synchronisation du modpack…'
  report('modpack', packLabel)()
  await syncModpack(paths.game, manifest, { signal, onProgress: report('modpack', packLabel) })

  report('done', 'Prêt !')()
  return {
    versionId,
    version,
    java,
    classpath: needsClientJarOnClasspath(version) ? [...libs.classpath, clientJarPath(paths, version)] : libs.classpath,
    nativesDir,
    legacyAssetsDir
  }
}
