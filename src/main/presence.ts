import { DiscordPresence, type Activity } from '../core/discord'
import type { ServerEntry } from '../core/servers'
import type { GameState } from '../shared/ipc'
import { config } from './config'
import { getSettings } from './settings'

/**
 * Discord Rich Presence : « Joue à Buildev Studios — Sur DynastyMC » sur le profil Discord du joueur.
 * Nécessite une application Discord (discordClientId dans launcher.config.json ou servers.json).
 */
let presence: DiscordPresence | null = null
let presenceClientId: string | null = null
const launcherStartedAt = Date.now()

function clientIdFor(server: ServerEntry | null): string | null {
  const id = server?.discordClientId || config.discordClientId
  return id && /^\d{15,25}$/.test(id) ? id : null
}

function buttonsFor(server: ServerEntry | null): Activity['buttons'] {
  const out: { label: string; url: string }[] = []
  if (server?.links?.discord) out.push({ label: 'Rejoindre le Discord', url: server.links.discord })
  if (server?.links?.website) out.push({ label: 'Site du serveur', url: server.links.website })
  if (out.length === 0 && config.links.website) out.push({ label: 'Buildev Studios', url: config.links.website })
  return out.length ? out : undefined
}

function activityFor(state: GameState, server: ServerEntry | null): Activity {
  const image = server?.icon ?? 'logo'
  const base = { largeImage: image, largeText: server?.name ?? config.name, buttons: buttonsFor(server) }
  if (state.status === 'running') {
    return { ...base, details: `Joue sur ${server?.name ?? 'un serveur'}`, state: 'En jeu', startTimestamp: state.startedAt }
  }
  if (state.status === 'preparing') {
    return { ...base, details: `Lance ${server?.name ?? 'le jeu'}`, state: 'Préparation de la partie…', startTimestamp: launcherStartedAt }
  }
  return { ...base, details: 'Dans le launcher', state: server ? `Serveur : ${server.name}` : undefined, startTimestamp: launcherStartedAt }
}

/** Met à jour l'activité Discord selon l'état du jeu et le serveur concerné. */
export function updatePresence(state: GameState, server: ServerEntry | null): void {
  const clientId = getSettings().discordPresence ? clientIdFor(server) : null
  if (!clientId) {
    stopPresence()
    return
  }
  if (presenceClientId !== clientId) {
    stopPresence()
    presence = new DiscordPresence(clientId)
    presenceClientId = clientId
    presence.start()
  }
  presence?.setActivity(activityFor(state, server))
}

export function stopPresence(): void {
  presence?.stop()
  presence = null
  presenceClientId = null
}
