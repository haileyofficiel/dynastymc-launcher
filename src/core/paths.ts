import { isAbsolute, join, relative, resolve } from 'node:path'

/**
 * Organisation du dossier du launcher :
 *   <root>/versions, libraries, assets, runtime  → fichiers du jeu partagés entre les serveurs
 *   <root>/instances/<serveur>                   → dossier de jeu d'un serveur (mods, config, saves…)
 */
export interface GamePaths {
  root: string
  versions: string
  libraries: string
  assets: string
  runtime: string
  natives: string
  game: string
}

export function gamePaths(root: string, instance = 'default'): GamePaths {
  if (!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(instance)) throw new Error(`Identifiant d'instance invalide : ${instance}`)
  return {
    root,
    versions: join(root, 'versions'),
    libraries: join(root, 'libraries'),
    assets: join(root, 'assets'),
    runtime: join(root, 'runtime'),
    natives: join(root, 'natives'),
    game: join(root, 'instances', instance)
  }
}

/**
 * Résout `rel` à l'intérieur de `base` et refuse tout chemin qui en sortirait
 * (« ../ », chemin absolu…). Indispensable pour les chemins venant d'un manifeste distant.
 */
export function safeJoin(base: string, rel: string): string {
  if (!rel || isAbsolute(rel) || /^[a-zA-Z]:/.test(rel) || rel.includes('\0')) {
    throw new Error(`Chemin refusé : ${rel}`)
  }
  const target = resolve(base, rel)
  const r = relative(resolve(base), target)
  if (!r || r.startsWith('..') || isAbsolute(r)) throw new Error(`Chemin refusé : ${rel}`)
  return target
}
