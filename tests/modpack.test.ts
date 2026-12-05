import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { createServer as createTcpServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { downloadAll } from '../src/core/downloader'
import { downloadFile } from '../src/core/http'
import { planSync, syncModpack, validateManifest, type ModpackManifest } from '../src/core/modpack'
import { safeJoin } from '../src/core/paths'
import { pingServer, readVarInt, writeVarInt } from '../src/core/ping'

const sha1 = (s: string) => createHash('sha1').update(s).digest('hex')

const FILES: Record<string, string> = {
  '/mods/a.jar': 'contenu du mod A',
  '/mods/b.jar': 'contenu du mod B',
  '/options.txt': 'lang:fr_fr'
}

let server: Server
let base: string
let dir: string

beforeAll(async () => {
  server = createServer((req, res) => {
    const body = FILES[req.url ?? '']
    if (body === undefined) {
      res.statusCode = 404
      res.end()
    } else res.end(body)
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const addr = server.address() as { port: number }
  base = `http://127.0.0.1:${addr.port}`
  dir = await mkdtemp(join(tmpdir(), 'buildev-test-'))
})

afterAll(async () => {
  server.close()
  await rm(dir, { recursive: true, force: true })
})

function manifest(): ModpackManifest {
  return {
    version: '1',
    minecraft: '1.21.1',
    managedDirs: ['mods'],
    files: [
      { path: 'mods/a.jar', url: `${base}/mods/a.jar`, sha1: sha1(FILES['/mods/a.jar']), size: FILES['/mods/a.jar'].length },
      { path: 'mods/b.jar', url: `${base}/mods/b.jar`, sha1: sha1(FILES['/mods/b.jar']), size: FILES['/mods/b.jar'].length },
      { path: 'options.txt', url: `${base}/options.txt`, sha1: sha1(FILES['/options.txt']), size: 10, overwrite: false }
    ]
  }
}

describe('sécurité des chemins', () => {
  it('refuse de sortir du dossier de jeu', () => {
    expect(() => safeJoin('/jeu', '../evil.jar')).toThrow()
    expect(() => safeJoin('/jeu', 'mods/../../evil.jar')).toThrow()
    expect(() => safeJoin('/jeu', '/etc/passwd')).toThrow()
    expect(() => safeJoin('/jeu', 'C:\\Windows\\evil.dll')).toThrow()
    expect(() => safeJoin('/jeu', '')).toThrow()
    expect(safeJoin('/jeu', 'mods/a.jar')).toBe(resolve('/jeu', 'mods', 'a.jar'))
  })

  it('refuse un manifeste dont un fichier sort du dossier', async () => {
    const m = manifest()
    m.files.push({ path: '../../.bashrc', url: `${base}/x`, sha1: sha1('x'), size: 1 })
    await expect(planSync(dir, m)).rejects.toThrow(/Chemin refusé/)
  })
})

describe('validation du manifeste', () => {
  it('accepte un manifeste correct', () => {
    expect(validateManifest(manifest()).files).toHaveLength(3)
  })
  it('rejette les manifestes invalides avec un message clair', () => {
    expect(() => validateManifest({})).toThrow(/minecraft/)
    expect(() => validateManifest({ ...manifest(), loader: { type: 'optifine', version: '1' } })).toThrow(/loader/)
    expect(() => validateManifest({ ...manifest(), files: [{ path: 'a', url: 'ftp://x', sha1: 'a'.repeat(40), size: 1 }] })).toThrow()
    expect(() => validateManifest({ ...manifest(), files: [{ path: 'a', url: 'https://x', sha1: 'pas-un-sha1', size: 1 }] })).toThrow(/SHA1/)
  })
})

describe('synchronisation du modpack', () => {
  it('télécharge les mods, supprime les mods en trop et préserve les fichiers du joueur', async () => {
    const game = join(dir, 'game1')
    await mkdir(join(game, 'mods'), { recursive: true })
    await writeFile(join(game, 'mods', 'ancien.jar'), 'vieux mod')
    await writeFile(join(game, 'mods', 'b.jar'), 'version modifiée !!')
    await writeFile(join(game, 'options.txt'), 'réglages perso du joueur')
    await mkdir(join(game, 'saves'), { recursive: true })
    await writeFile(join(game, 'saves', 'monde.dat'), 'monde')

    const plan = await syncModpack(game, manifest())
    expect(plan.deletions.map((p) => p.replace(game, ''))).toEqual([join('/mods', 'ancien.jar')])
    expect(await readFile(join(game, 'mods', 'a.jar'), 'utf8')).toBe(FILES['/mods/a.jar'])
    // Fichier géré modifié : remplacé par la bonne version.
    expect(await readFile(join(game, 'mods', 'b.jar'), 'utf8')).toBe(FILES['/mods/b.jar'])
    // overwrite: false → on ne touche pas aux réglages du joueur.
    expect(await readFile(join(game, 'options.txt'), 'utf8')).toBe('réglages perso du joueur')
    // Hors des dossiers gérés : intact.
    expect(await readFile(join(game, 'saves', 'monde.dat'), 'utf8')).toBe('monde')
  })

  it('crée les fichiers optionnels absents', async () => {
    const game = join(dir, 'game2')
    await syncModpack(game, manifest())
    expect(await readFile(join(game, 'options.txt'), 'utf8')).toBe('lang:fr_fr')
  })
})

describe('téléchargements', () => {
  it('rejette un fichier dont le SHA1 ne correspond pas, sans laisser de fichier', async () => {
    const path = join(dir, 'dl', 'a.jar')
    await expect(downloadFile({ url: `${base}/mods/a.jar`, path, sha1: 'f'.repeat(40) })).rejects.toThrow(/corrompu/)
    await expect(readFile(path)).rejects.toThrow()
  })

  it('ne retélécharge pas un fichier déjà à jour', async () => {
    const t = { url: `${base}/mods/a.jar`, path: join(dir, 'dl2', 'a.jar'), sha1: sha1(FILES['/mods/a.jar']), size: FILES['/mods/a.jar'].length }
    expect(await downloadAll([t])).toBe(1)
    expect(await downloadAll([t], { verify: 'hash' })).toBe(0)
  })

  it('refuse les URL non HTTP', async () => {
    await expect(downloadFile({ url: 'file:///etc/passwd', path: join(dir, 'x') })).rejects.toThrow(/URL refusée/)
  })
})

describe('ping du serveur', () => {
  it('encode et décode les VarInt', () => {
    for (const n of [0, 1, 127, 128, 255, 25565, 2097151, 2147483647]) {
      expect(readVarInt(writeVarInt(n))).toEqual({ value: n, size: writeVarInt(n).length })
    }
    expect(writeVarInt(-1)).toHaveLength(5)
    expect(readVarInt(Buffer.from([0x80]))).toBeNull()
  })

  it('lit le statut d’un serveur Minecraft', async () => {
    const pack = (id: number, payload: Buffer) => {
      const body = Buffer.concat([writeVarInt(id), payload])
      return Buffer.concat([writeVarInt(body.length), body])
    }
    const tcp = createTcpServer((sock) => {
      let first = true
      sock.on('data', (d) => {
        if (first) {
          first = false
          const json = Buffer.from(
            JSON.stringify({
              version: { name: '1.21.1', protocol: 767 },
              players: { online: 12, max: 100 },
              description: { text: '§6Dynasty', extra: [{ text: 'MC' }] }
            })
          )
          sock.write(pack(0, Buffer.concat([writeVarInt(json.length), json])))
        } else sock.write(pack(1, d.subarray(d.length - 8)))
      })
    })
    await new Promise<void>((r) => tcp.listen(0, '127.0.0.1', r))
    const port = (tcp.address() as { port: number }).port
    const status = await pingServer('127.0.0.1', port)
    tcp.close()
    expect(status.players).toMatchObject({ online: 12, max: 100 })
    expect(status.motd).toBe('DynastyMC')
    expect(status.version.name).toBe('1.21.1')
    expect(status.latencyMs).toBeGreaterThanOrEqual(0)
  })

  it('échoue proprement si le serveur est éteint', async () => {
    await expect(pingServer('127.0.0.1', 1, 2000)).rejects.toThrow()
  })
})
