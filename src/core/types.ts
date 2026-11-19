/** Structures des fichiers de version de Mojang (et des loaders qui en héritent). */

export interface Rule {
  action: 'allow' | 'disallow'
  os?: { name?: string; arch?: string; version?: string }
  features?: Record<string, boolean>
}

export type Argument = string | { rules?: Rule[]; value: string | string[] }

export interface Artifact {
  path?: string
  url: string
  sha1?: string
  size?: number
}

export interface Library {
  name: string
  url?: string
  sha1?: string
  size?: number
  downloads?: {
    artifact?: Artifact
    classifiers?: Record<string, Artifact>
  }
  natives?: Record<string, string>
  extract?: { exclude?: string[] }
  rules?: Rule[]
}

export interface VersionJson {
  id: string
  inheritsFrom?: string
  type?: string
  mainClass: string
  minecraftArguments?: string
  arguments?: { game?: Argument[]; jvm?: Argument[] }
  libraries: Library[]
  assetIndex?: { id: string; url: string; sha1: string; size: number; totalSize?: number }
  assets?: string
  downloads?: Record<string, Artifact>
  javaVersion?: { component: string; majorVersion: number }
  logging?: unknown
  jar?: string
}

export interface VersionManifest {
  latest: { release: string; snapshot: string }
  versions: { id: string; type: string; url: string; sha1: string }[]
}

export interface AssetIndex {
  objects: Record<string, { hash: string; size: number }>
  map_to_resources?: boolean
  virtual?: boolean
}
