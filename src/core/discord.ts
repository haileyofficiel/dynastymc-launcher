import { randomUUID } from 'node:crypto'
import { connect, type Socket } from 'node:net'
import { posix } from 'node:path'

/**
 * Discord Rich Presence : affiche « Joue à … » sur le profil Discord du joueur.
 * Discord écoute en local (tube nommé sous Windows, socket Unix ailleurs) ; aucun réseau n'est utilisé.
 */

export interface Activity {
  details?: string
  state?: string
  startTimestamp?: number
  largeImage?: string
  largeText?: string
  smallImage?: string
  smallText?: string
  buttons?: { label: string; url: string }[]
}

const OP_HANDSHAKE = 0
const OP_FRAME = 1
const OP_CLOSE = 2
const OP_PING = 3
const OP_PONG = 4

export function encodeFrame(op: number, payload: unknown): Buffer {
  const json = Buffer.from(JSON.stringify(payload), 'utf8')
  const header = Buffer.alloc(8)
  header.writeInt32LE(op, 0)
  header.writeInt32LE(json.length, 4)
  return Buffer.concat([header, json])
}

/** Découpe les trames reçues ; renvoie les trames complètes et le reste. */
export function decodeFrames(buf: Buffer): { frames: { op: number; data: unknown }[]; rest: Buffer } {
  const frames: { op: number; data: unknown }[] = []
  let offset = 0
  while (buf.length - offset >= 8) {
    const op = buf.readInt32LE(offset)
    const len = buf.readInt32LE(offset + 4)
    if (buf.length - offset - 8 < len) break
    const body = buf.subarray(offset + 8, offset + 8 + len).toString('utf8')
    let data: unknown = null
    try {
      data = JSON.parse(body)
    } catch {
      data = body
    }
    frames.push({ op, data })
    offset += 8 + len
  }
  return { frames, rest: buf.subarray(offset) }
}

/** Emplacements possibles du point de connexion de Discord (y compris Flatpak et Snap sous Linux). */
export function ipcPaths(platform = process.platform, env = process.env): string[] {
  const out: string[] = []
  for (let i = 0; i < 10; i++) {
    if (platform === 'win32') {
      out.push(`\\\\?\\pipe\\discord-ipc-${i}`)
    } else {
      const base = env.XDG_RUNTIME_DIR || env.TMPDIR || env.TMP || env.TEMP || '/tmp'
      for (const sub of ['', 'app/com.discordapp.Discord', 'snap.discord', '.flatpak/com.discordapp.Discord/xdg-run']) {
        out.push(posix.join(base, sub, `discord-ipc-${i}`))
      }
    }
  }
  return out
}

function toPayload(a: Activity | null) {
  if (!a) return null
  const assets: Record<string, string> = {}
  if (a.largeImage) assets.large_image = a.largeImage
  if (a.largeText) assets.large_text = a.largeText
  if (a.smallImage) assets.small_image = a.smallImage
  if (a.smallText) assets.small_text = a.smallText
  return {
    details: a.details?.slice(0, 128),
    state: a.state?.slice(0, 128),
    timestamps: a.startTimestamp ? { start: Math.floor(a.startTimestamp / 1000) } : undefined,
    assets: Object.keys(assets).length ? assets : undefined,
    buttons: a.buttons?.slice(0, 2).map((b) => ({ label: b.label.slice(0, 32), url: b.url })),
    instance: false
  }
}

export class DiscordPresence {
  private socket: Socket | null = null
  private ready = false
  private activity: Activity | null = null
  private retry: NodeJS.Timeout | null = null
  private stopped = false

  constructor(
    private readonly clientId: string,
    private readonly paths: string[] = ipcPaths()
  ) {}

  start(): void {
    this.stopped = false
    void this.connect()
  }

  stop(): void {
    this.stopped = true
    if (this.retry) clearTimeout(this.retry)
    this.retry = null
    if (this.socket) {
      if (this.ready) this.socket.write(encodeFrame(OP_FRAME, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: null }, nonce: randomUUID() }))
      this.socket.end()
    }
    this.socket = null
    this.ready = false
  }

  /** Met à jour l'activité (null pour l'effacer). Envoyée dès que Discord est disponible. */
  setActivity(activity: Activity | null): void {
    this.activity = activity
    this.send()
  }

  get connected(): boolean {
    return this.ready
  }

  private send(): void {
    if (!this.socket || !this.ready) return
    this.socket.write(
      encodeFrame(OP_FRAME, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: toPayload(this.activity) }, nonce: randomUUID() })
    )
  }

  private scheduleRetry(): void {
    if (this.stopped || this.retry) return
    // Discord n'est peut-être pas lancé : on réessaie tranquillement.
    this.retry = setTimeout(() => {
      this.retry = null
      void this.connect()
    }, 30_000)
  }

  private async connect(): Promise<void> {
    if (this.stopped || this.socket) return
    for (const path of this.paths) {
      const socket = await new Promise<Socket | null>((resolve) => {
        const s = connect(path)
        s.once('connect', () => resolve(s))
        s.once('error', () => resolve(null))
      })
      if (!socket) continue
      this.attach(socket)
      return
    }
    this.scheduleRetry()
  }

  private attach(socket: Socket): void {
    this.socket = socket
    let buf: Buffer = Buffer.alloc(0)
    socket.on('data', (chunk: Buffer) => {
      const { frames, rest } = decodeFrames(Buffer.concat([buf, chunk]))
      buf = rest
      for (const f of frames) {
        const data = f.data as { evt?: string } | null
        if (f.op === OP_FRAME && data?.evt === 'READY') {
          this.ready = true
          this.send()
        } else if (f.op === OP_PING) {
          socket.write(encodeFrame(OP_PONG, f.data))
        } else if (f.op === OP_CLOSE) {
          socket.destroy()
        }
      }
    })
    const lost = () => {
      if (this.socket !== socket) return
      this.socket = null
      this.ready = false
      this.scheduleRetry()
    }
    socket.on('close', lost)
    socket.on('error', lost)
    socket.write(encodeFrame(OP_HANDSHAKE, { v: 1, client_id: this.clientId }))
  }
}
