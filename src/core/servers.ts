import { fetchJson } from './http'

/**
 * Liste des serveurs du studio, hébergée en ligne (servers/servers.json).
 * Ajouter un serveur à ce fichier le fait apparaître dans tous les launchers, sans mise à jour.
 */
export interface ServerEntry {
  /** Identifiant technique (dossier du jeu) : minuscules, chiffres, - et _. Ne pas le changer ensuite. */
  id: string
  name: string
  description?: string
  /** URL du manifeste du modpack de ce serveur. */
  manifestUrl: string
  /** URL des actualités de ce serveur (optionnel). */
  newsUrl?: string
  /** Icône carrée (PNG, 256×256 conseillé). */
  icon?: string
  /** Image de fond de la page du serveur (optionnel). */
  background?: string
  /** Couleur d'accent du serveur (#rrggbb). */
  color?: string
  links?: { website?: string; discord?: string }
  /**
   * API des statistiques des joueurs (mod Buildev côté serveur), avec {uuid} à la place de l'UUID.
   * Ex. http://play.dynastymc.fr:25580/stats/{uuid}
   */
  statsUrl?: string
  /** Boutons ajoutés au menu Échap du jeu (4 au maximum). */
  menuLinks?: { label: string; url: string }[]
  /** Application Discord propre au serveur pour Rich Presence (sinon celle du studio). */
  discordClientId?: string
  /** Masque le serveur sans le supprimer (ex. pendant une maintenance). */
  hidden?: boolean
}

export interface ServerList {
  servers: ServerEntry[]
}

const ID_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/
const URL_RE = /^https?:\/\//i

export function validateServerList(raw: unknown): ServerList {
  const fail = (msg: string): never => {
    throw new Error(`Liste des serveurs invalide : ${msg}`)
  }
  const list = raw as ServerList
  if (!list || !Array.isArray(list.servers)) fail('« servers » doit être une liste')
  const seen = new Set<string>()
  const servers: ServerEntry[] = []
  for (const s of list.servers) {
    if (!s || typeof s !== 'object') fail('entrée invalide')
    if (typeof s.id !== 'string' || !ID_RE.test(s.id)) fail(`identifiant invalide : ${JSON.stringify(s.id)}`)
    if (seen.has(s.id)) fail(`identifiant en double : ${s.id}`)
    seen.add(s.id)
    if (typeof s.name !== 'string' || !s.name) fail(`nom manquant pour ${s.id}`)
    if (typeof s.manifestUrl !== 'string' || !URL_RE.test(s.manifestUrl)) fail(`manifestUrl invalide pour ${s.id}`)
    for (const key of ['newsUrl', 'icon', 'background'] as const) {
      if (s[key] !== undefined && (typeof s[key] !== 'string' || !URL_RE.test(s[key]!))) fail(`${key} invalide pour ${s.id}`)
    }
    if (s.statsUrl !== undefined && (typeof s.statsUrl !== 'string' || !URL_RE.test(s.statsUrl) || !s.statsUrl.includes('{uuid}'))) {
      fail(`statsUrl invalide pour ${s.id} (doit contenir {uuid})`)
    }
    if (s.menuLinks !== undefined) {
      if (!Array.isArray(s.menuLinks) || s.menuLinks.length > 4) fail(`menuLinks invalide pour ${s.id} (4 liens au maximum)`)
      for (const l of s.menuLinks) {
        if (!l || typeof l.label !== 'string' || !l.label || l.label.length > 24 || typeof l.url !== 'string' || !/^https:\/\//i.test(l.url)) {
          fail(`lien de menu invalide pour ${s.id} (libellé de 24 caractères max, adresse en https://)`)
        }
      }
    }
    if (s.discordClientId !== undefined && !/^\d{15,25}$/.test(String(s.discordClientId))) fail(`discordClientId invalide pour ${s.id}`)
    if (s.color !== undefined && !/^#[0-9a-f]{6}$/i.test(s.color)) fail(`couleur invalide pour ${s.id} (format #rrggbb)`)
    for (const [k, v] of Object.entries(s.links ?? {})) {
      if (typeof v !== 'string' || !/^https:\/\//i.test(v)) fail(`lien ${k} invalide pour ${s.id}`)
    }
    if (!s.hidden) servers.push(s)
  }
  return { servers }
}

export async function fetchServerList(url: string): Promise<ServerList> {
  const joiner = url.includes('?') ? '&' : '?'
  return validateServerList(await fetchJson<unknown>(`${url}${joiner}t=${Date.now()}`, { headers: { 'Cache-Control': 'no-cache' } }))
}
