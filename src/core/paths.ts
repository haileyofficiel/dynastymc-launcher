import { isAbsolute, join, relative, resolve } from 'node:path'

/**
 * Organisation du dossier du launcher :
 *   <root>/versions, libraries, assets, runtime  → fichiers partagés du jeu
 *   <root>/game                                  → dossier de jeu (mods, config, saves…)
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

export function gamePaths(root: string): GamePaths {
  return {
    root,
    versions: join(root, 'versions'),
    libraries: join(root, 'libraries'),
    assets: join(root, 'assets'),
    runtime: join(root, 'runtime'),
    natives: join(root, 'natives'),
    game: join(root, 'game')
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
