import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { gamePaths } from '../src/core/paths'
import { validateServerList } from '../src/core/servers'

const dynasty = {
  id: 'dynastymc',
  name: 'DynastyMC',
  manifestUrl: 'https://exemple.fr/dynastymc/manifest.json',
  newsUrl: 'https://exemple.fr/dynastymc/news.json',
  icon: 'https://exemple.fr/dynastymc/icon.png',
  color: '#e8b64c',
  links: { discord: 'https://discord.gg/abc' }
}

describe('liste des serveurs', () => {
  it('accepte une liste valide et masque les serveurs « hidden »', () => {
    const list = validateServerList({ servers: [dynasty, { ...dynasty, id: 'futur', name: 'Futur', hidden: true }] })
    expect(list.servers.map((s) => s.id)).toEqual(['dynastymc'])
  })

  it('rejette les identifiants dangereux ou en double', () => {
    expect(() => validateServerList({ servers: [{ ...dynasty, id: '../evil' }] })).toThrow(/identifiant/)
    expect(() => validateServerList({ servers: [{ ...dynasty, id: 'Dynasty' }] })).toThrow(/identifiant/)
    expect(() => validateServerList({ servers: [dynasty, dynasty] })).toThrow(/double/)
  })

  it('rejette les URL, couleurs et liens invalides', () => {
    expect(() => validateServerList({ servers: [{ ...dynasty, manifestUrl: 'file:///etc/passwd' }] })).toThrow(/manifestUrl/)
    expect(() => validateServerList({ servers: [{ ...dynasty, icon: 'javascript:alert(1)' }] })).toThrow(/icon/)
    expect(() => validateServerList({ servers: [{ ...dynasty, color: 'red' }] })).toThrow(/couleur/)
    expect(() => validateServerList({ servers: [{ ...dynasty, links: { website: 'http://pas-https.fr' } }] })).toThrow(/lien/)
    expect(() => validateServerList({})).toThrow(/servers/)
  })
})

describe('dossiers de jeu par serveur', () => {
  it('sépare les instances et partage les fichiers du jeu', () => {
    const a = gamePaths('/jeu', 'dynastymc')
    const b = gamePaths('/jeu', 'autre-serveur')
    expect(a.game).toBe(join('/jeu', 'instances', 'dynastymc'))
    expect(b.game).not.toBe(a.game)
    expect(a.libraries).toBe(b.libraries)
    expect(a.assets).toBe(b.assets)
  })

  it('refuse un identifiant d’instance invalide', () => {
    expect(() => gamePaths('/jeu', '../../etc')).toThrow()
  })
})

describe('API des statistiques', () => {
  it('exige {uuid} dans statsUrl', () => {
    expect(validateServerList({ servers: [{ ...dynasty, statsUrl: 'http://play.exemple.fr:25580/stats/{uuid}' }] }).servers).toHaveLength(1)
    expect(() => validateServerList({ servers: [{ ...dynasty, statsUrl: 'http://play.exemple.fr:25580/stats/' }] })).toThrow(/statsUrl/)
    expect(() => validateServerList({ servers: [{ ...dynasty, statsUrl: 'ftp://exemple.fr/{uuid}' }] })).toThrow(/statsUrl/)
  })
})
