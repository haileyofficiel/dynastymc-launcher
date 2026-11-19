import type { Rule } from './types'

export type OsName = 'windows' | 'osx' | 'linux'

export interface Platform {
  os: OsName
  /** Architecture au format Node : x64, arm64, ia32… */
  arch: string
  version?: string
}

export function currentPlatform(): Platform {
  const os: OsName = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'osx' : 'linux'
  return { os, arch: process.arch }
}

/** Architecture telle que Mojang l'écrit dans ses règles. */
function mojangArch(arch: string): string {
  if (arch === 'ia32') return 'x86'
  if (arch === 'x64') return 'x86_64'
  return arch
}

function ruleMatches(rule: Rule, platform: Platform, features: Record<string, boolean>): boolean {
  if (rule.os) {
    if (rule.os.name && rule.os.name !== platform.os) return false
    // "x86" dans une règle désigne les systèmes 32 bits uniquement.
    if (rule.os.arch && rule.os.arch !== mojangArch(platform.arch)) return false
    if (rule.os.version && platform.version && !new RegExp(rule.os.version).test(platform.version)) return false
  }
  if (rule.features) {
    for (const [key, expected] of Object.entries(rule.features)) {
      if (Boolean(features[key]) !== expected) return false
    }
  }
  return true
}

/**
 * Applique les règles de Mojang : sans règle, c'est autorisé ; sinon la dernière règle
 * qui correspond décide, et par défaut c'est refusé.
 */
export function rulesAllow(
  rules: Rule[] | undefined,
  platform: Platform = currentPlatform(),
  features: Record<string, boolean> = {}
): boolean {
  if (!rules || rules.length === 0) return true
  let allowed = false
  for (const rule of rules) {
    if (ruleMatches(rule, platform, features)) allowed = rule.action === 'allow'
  }
  return allowed
}
