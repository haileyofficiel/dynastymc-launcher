import { resolveSrv } from 'node:dns/promises'
import { connect } from 'node:net'

/** Statut d'un serveur via le protocole « Server List Ping » de Minecraft. */
export interface ServerStatus {
  online: true
  players: { online: number; max: number; sample?: { name: string; id: string }[] }
  version: { name: string; protocol: number }
  motd: string
  favicon?: string
  latencyMs: number
}

export function writeVarInt(value: number): Buffer {
  const bytes: number[] = []
  let v = value >>> 0
  do {
    let b = v & 0x7f
    v >>>= 7
    if (v !== 0) b |= 0x80
    bytes.push(b)
  } while (v !== 0)
  return Buffer.from(bytes)
}

/** Lit un VarInt ; renvoie null si le tampon ne contient pas encore assez d'octets. */
export function readVarInt(buf: Buffer, offset = 0): { value: number; size: number } | null {
  let value = 0
  for (let i = 0; i < 5; i++) {
    if (offset + i >= buf.length) return null
    const b = buf[offset + i]
    value |= (b & 0x7f) << (7 * i)
    if ((b & 0x80) === 0) return { value, size: i + 1 }
  }
  throw new Error('VarInt trop long')
}

function packet(id: number, payload: Buffer): Buffer {
  const body = Buffer.concat([writeVarInt(id), payload])
  return Buffer.concat([writeVarInt(body.length), body])
}

function mcString(s: string): Buffer {
  const b = Buffer.from(s, 'utf8')
  return Buffer.concat([writeVarInt(b.length), b])
}

/** Convertit le MOTD (texte ou composant JSON) en texte brut. */
export function motdToText(description: unknown): string {
  if (typeof description === 'string') return description.replace(/§./g, '')
  if (!description || typeof description !== 'object') return ''
  const d = description as { text?: string; extra?: unknown[] }
  return ((d.text ?? '') + (d.extra ?? []).map(motdToText).join('')).replace(/§./g, '')
}

async function resolveAddress(host: string, port?: number): Promise<{ host: string; port: number }> {
  if (port) return { host, port }
  try {
    const [srv] = await resolveSrv(`_minecraft._tcp.${host}`)
    if (srv) return { host: srv.name, port: srv.port }
  } catch {
    // Pas d'enregistrement SRV : on garde l'adresse telle quelle.
  }
  return { host, port: 25565 }
}

export async function pingServer(address: string, port?: number, timeoutMs = 5000): Promise<ServerStatus> {
  const target = await resolveAddress(address, port)
  return new Promise((resolve, reject) => {
    const socket = connect(target.port, target.host)
    let buf = Buffer.alloc(0)
    let sentAt = 0
    let status: Omit<ServerStatus, 'latencyMs'> | null = null
    const timer = setTimeout(() => {
      socket.destroy()
      reject(new Error('Le serveur ne répond pas'))
    }, timeoutMs)
    const finish = (err?: Error, value?: ServerStatus) => {
      clearTimeout(timer)
      socket.destroy()
      if (err) reject(err)
      else resolve(value!)
    }

    socket.on('connect', () => {
      const handshake = Buffer.concat([
        writeVarInt(-1), // -1 : « n'importe quelle version », convention pour un simple ping
        mcString(address),
        Buffer.from([(target.port >> 8) & 0xff, target.port & 0xff]),
        writeVarInt(1) // état suivant : statut
      ])
      socket.write(packet(0x00, handshake))
      socket.write(packet(0x00, Buffer.alloc(0)))
    })

    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk])
      for (;;) {
        const len = readVarInt(buf)
        if (!len || buf.length < len.size + len.value) return
        const body = buf.subarray(len.size, len.size + len.value)
        buf = buf.subarray(len.size + len.value)
        const id = readVarInt(body)!
        if (id.value === 0x00 && !status) {
          const strLen = readVarInt(body, id.size)!
          const json = JSON.parse(body.subarray(id.size + strLen.size, id.size + strLen.size + strLen.value).toString('utf8'))
          status = {
            online: true,
            players: { online: json.players?.online ?? 0, max: json.players?.max ?? 0, sample: json.players?.sample },
            version: { name: json.version?.name ?? '?', protocol: json.version?.protocol ?? 0 },
            motd: motdToText(json.description),
            favicon: json.favicon
          }
          const ping = Buffer.alloc(8)
          ping.writeBigInt64BE(BigInt(Date.now()))
          sentAt = Date.now()
          socket.write(packet(0x01, ping))
        } else if (id.value === 0x01 && status) {
          finish(undefined, { ...status, latencyMs: Date.now() - sentAt })
        }
      }
    })
    socket.on('error', (err) => finish(err))
    socket.on('close', () => {
      // Certains serveurs ferment sans répondre au ping : on renvoie le statut sans latence.
      if (status) finish(undefined, { ...status, latencyMs: -1 })
    })
  })
}
