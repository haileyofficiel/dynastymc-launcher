import { createHash } from 'node:crypto'
import type { GameAccount } from '../launch'

/**
 * Compte hors-ligne, UNIQUEMENT pour le développement et les tests automatiques.
 * Le launcher ne le propose jamais dans une version publiée : les joueurs doivent
 * se connecter avec un compte Microsoft qui possède Minecraft. Un serveur en
 * « online-mode » refuse de toute façon ces comptes.
 */
export function offlineAccount(name: string): GameAccount {
  // Même calcul d'UUID que Minecraft pour les joueurs hors-ligne (UUID v3 de "OfflinePlayer:<pseudo>").
  const hash = createHash('md5').update(`OfflinePlayer:${name}`).digest()
  hash[6] = (hash[6] & 0x0f) | 0x30
  hash[8] = (hash[8] & 0x3f) | 0x80
  const hex = hash.toString('hex')
  const uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  return { name, uuid, accessToken: '0', userType: 'legacy' }
}
