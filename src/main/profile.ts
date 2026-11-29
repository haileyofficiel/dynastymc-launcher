import AdmZip from 'adm-zip'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fetchJson, request } from '../core/http'
import { gamePaths } from '../core/paths'
import type { PlayerStats, SkinInfo } from '../shared/ipc'
import { currentAccount, gameAccount } from './accounts'
import { dataRoot } from './config'
import { getServer } from './servers'

interface MinecraftProfile {
  skins?: { state: string; url: string; variant?: 'CLASSIC' | 'SLIM' }[]
  capes?: { state: string; url: string }[]
}

const TEXTURE_HOST = /^https?:\/\/textures\.minecraft\.net\//

async function toDataUrl(url: string): Promise<string> {
  const res = await request(url)
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length > 512 * 1024) throw new Error('Texture trop lourde')
  return `data:image/png;base64,${buf.toString('base64')}`
}

/**
 * Skin par défaut (Steve), lu dans le jeu déjà installé : rien n'est redistribué avec le launcher.
 */
async function defaultSkin(): Promise<string | null> {
  const versions = gamePaths(dataRoot()).versions
  let ids: string[] = []
  try {
    ids = await readdir(versions)
  } catch {
    return null
  }
  for (const id of ids) {
    try {
      const entry = new AdmZip(join(versions, id, `${id}.jar`)).getEntry('assets/minecraft/textures/entity/player/wide/steve.png')
      if (entry) return `data:image/png;base64,${entry.getData().toString('base64')}`
    } catch {
      // Pas de jar pour cette version (loader) : on passe à la suivante.
    }
  }
  return null
}

let cache: { uuid: string; skin: SkinInfo; at: number } | null = null

/** Skin et cape du joueur connecté, en data URL pour l'aperçu 3D. */
export async function getSkin(force = false): Promise<SkinInfo> {
  const account = currentAccount()
  if (!account) return { skin: null, slim: false, cape: null }
  if (!force && cache && cache.uuid === account.uuid && Date.now() - cache.at < 10 * 60 * 1000) return cache.skin

  let skin: SkinInfo = { skin: null, slim: false, cape: null }
  if (account.type === 'microsoft') {
    try {
      const game = await gameAccount()
      const profile = await fetchJson<MinecraftProfile>('https://api.minecraftservices.com/minecraft/profile', {
        headers: { Authorization: `Bearer ${game.accessToken}` }
      })
      const active = profile.skins?.find((s) => s.state === 'ACTIVE')
      const cape = profile.capes?.find((c) => c.state === 'ACTIVE')
      if (active && TEXTURE_HOST.test(active.url)) {
        skin = { skin: await toDataUrl(active.url), slim: active.variant === 'SLIM', cape: null }
      }
      if (cape && TEXTURE_HOST.test(cape.url)) skin.cape = await toDataUrl(cape.url)
    } catch {
      // Pas de réseau : on affiche le skin par défaut.
    }
  }
  if (!skin.skin) skin.skin = await defaultSkin()
  cache = { uuid: account.uuid, skin, at: Date.now() }
  return skin
}

/** Statistiques du joueur connecté sur un serveur (API du mod Buildev). */
export async function getStats(serverId: string): Promise<PlayerStats | null> {
  const account = currentAccount()
  const server = await getServer(serverId)
  if (!account || !server.statsUrl) return null
  const url = server.statsUrl.replace('{uuid}', account.uuid.replace(/-/g, ''))
  try {
    const raw = await fetchJson<Record<string, unknown>>(url)
    const num = (k: string) => (typeof raw[k] === 'number' ? (raw[k] as number) : 0)
    return {
      online: raw.online === true,
      lastSeen: typeof raw.lastSeen === 'string' ? raw.lastSeen : undefined,
      playTimeTicks: num('playTimeTicks'),
      deaths: num('deaths'),
      mobKills: num('mobKills'),
      playerKills: num('playerKills'),
      blocksMined: num('blocksMined'),
      distanceWalkedCm: num('distanceWalkedCm'),
      jumps: num('jumps')
    }
  } catch (err) {
    // 404 : le joueur ne s'est encore jamais connecté à ce serveur.
    if ((err as { status?: number }).status === 404) return { neverJoined: true }
    throw new Error('Statistiques indisponibles pour le moment.')
  }
}
