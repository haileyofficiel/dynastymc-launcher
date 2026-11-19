import { BrowserWindow, app, safeStorage, session } from 'electron'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import {
  AuthError,
  MS_REDIRECT_URI,
  buildAuthorizeUrl,
  createPkce,
  exchangeCode,
  loginMinecraft,
  refreshMicrosoft,
  type MinecraftSession
} from '../core/auth/microsoft'
import { offlineAccount } from '../core/auth/offline'
import { HttpError } from '../core/http'
import type { GameAccount } from '../core/launch'
import type { AccountInfo } from '../shared/ipc'
import { config, devOfflineAllowed, microsoftConfigured } from './config'

interface StoredAccount {
  type: 'microsoft' | 'offline'
  uuid: string
  name: string
  xuid?: string
  /** Jetons chiffrés avec le trousseau du système (safeStorage). */
  refreshToken?: string
  mcToken?: string
  mcExpiresAt?: number
}

const file = () => join(app.getPath('userData'), 'account.json')
let current: StoredAccount | null | undefined

function encrypt(value: string): string | undefined {
  if (!safeStorage.isEncryptionAvailable()) return undefined
  return safeStorage.encryptString(value).toString('base64')
}

function decrypt(value: string | undefined): string | undefined {
  if (!value || !safeStorage.isEncryptionAvailable()) return undefined
  try {
    return safeStorage.decryptString(Buffer.from(value, 'base64'))
  } catch {
    return undefined
  }
}

function load(): StoredAccount | null {
  if (current !== undefined) return current
  try {
    current = JSON.parse(readFileSync(file(), 'utf8')) as StoredAccount
    // Un compte hors-ligne enregistré pendant le développement n'est jamais réutilisé ailleurs.
    if (current.type === 'offline' && !devOfflineAllowed()) current = null
  } catch {
    current = null
  }
  return current
}

async function save(account: StoredAccount | null): Promise<void> {
  current = account
  if (!account) {
    await rm(file(), { force: true })
    return
  }
  await mkdir(dirname(file()), { recursive: true })
  await writeFile(file(), JSON.stringify(account, null, 2), { mode: 0o600 })
}

function info(a: StoredAccount): AccountInfo {
  return { uuid: a.uuid, name: a.name, type: a.type }
}

export function currentAccount(): AccountInfo | null {
  const a = load()
  return a ? info(a) : null
}

async function storeMicrosoft(session: MinecraftSession, refreshToken: string): Promise<AccountInfo> {
  const account: StoredAccount = {
    type: 'microsoft',
    uuid: session.uuid,
    name: session.name,
    xuid: session.xuid,
    refreshToken: encrypt(refreshToken),
    mcToken: encrypt(session.accessToken),
    mcExpiresAt: session.expiresAt
  }
  await save(account)
  return info(account)
}

/** Ouvre la fenêtre de connexion Microsoft et attend le code d'autorisation. */
function askMicrosoftCode(parent: BrowserWindow | null, url: string, state: string): Promise<string> {
  return new Promise((resolve, reject) => {
    // Session temporaire : rien n'est gardé, ce qui permet de changer de compte facilement.
    const partition = `msauth-${Date.now()}`
    const win = new BrowserWindow({
      parent: parent ?? undefined,
      modal: Boolean(parent),
      width: 520,
      height: 700,
      title: 'Connexion Microsoft',
      autoHideMenuBar: true,
      backgroundColor: '#ffffff',
      webPreferences: { partition, sandbox: true, contextIsolation: true, nodeIntegration: false }
    })
    let settled = false
    const done = (err: Error | null, code?: string) => {
      if (settled) return
      settled = true
      win.destroy()
      session.fromPartition(partition).clearStorageData().catch(() => undefined)
      if (err) reject(err)
      else resolve(code!)
    }
    const check = (target: string) => {
      if (!target.startsWith(MS_REDIRECT_URI)) return false
      const params = new URL(target).searchParams
      if (params.get('error')) {
        const desc = params.get('error_description') ?? params.get('error')
        done(new AuthError(params.get('error') === 'access_denied' ? 'Connexion annulée.' : `Erreur Microsoft : ${desc}`, 'ms_error'))
      } else if (params.get('state') !== state) {
        done(new AuthError('Réponse de connexion invalide.', 'state'))
      } else {
        done(null, params.get('code')!)
      }
      return true
    }
    win.webContents.on('will-redirect', (e, target) => {
      if (check(target)) e.preventDefault()
    })
    win.webContents.on('will-navigate', (e, target) => {
      if (check(target)) e.preventDefault()
    })
    win.webContents.on('did-navigate', (_e, target) => check(target))
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.on('closed', () => done(new AuthError('Connexion annulée.', 'cancelled')))
    win.loadURL(url).catch(() => undefined)
  })
}

export async function loginWithMicrosoft(parent: BrowserWindow | null): Promise<AccountInfo> {
  if (!microsoftConfigured()) {
    throw new AuthError(
      "La connexion Microsoft n'est pas encore configurée : renseigne « microsoftClientId » dans launcher.config.json.",
      'not_configured'
    )
  }
  const pkce = createPkce()
  const state = randomBytes(16).toString('hex')
  const code = await askMicrosoftCode(parent, buildAuthorizeUrl(config.microsoftClientId, pkce, state), state)
  const tokens = await exchangeCode(config.microsoftClientId, code, pkce.verifier)
  const mc = await loginMinecraft(tokens.accessToken)
  return storeMicrosoft(mc, tokens.refreshToken)
}

export async function loginOffline(name: string): Promise<AccountInfo> {
  if (!devOfflineAllowed()) throw new AuthError('Le mode hors-ligne est réservé au développement.', 'forbidden')
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) throw new AuthError('Pseudo invalide (3 à 16 lettres, chiffres ou _).', 'invalid_name')
  const a = offlineAccount(name)
  const account: StoredAccount = { type: 'offline', uuid: a.uuid, name }
  await save(account)
  return info(account)
}

export async function logout(): Promise<void> {
  await save(null)
}

/** Renvoie un compte prêt à lancer le jeu, en renouvelant le jeton Minecraft si besoin. */
export async function gameAccount(): Promise<GameAccount> {
  const a = load()
  if (!a) throw new AuthError('Tu dois te connecter.', 'no_account')
  if (a.type === 'offline') return offlineAccount(a.name)

  const token = decrypt(a.mcToken)
  if (token && a.mcExpiresAt && a.mcExpiresAt - Date.now() > 10 * 60 * 1000) {
    return { name: a.name, uuid: a.uuid, accessToken: token, xuid: a.xuid, userType: 'msa' }
  }

  const refresh = decrypt(a.refreshToken)
  if (!refresh) {
    await save(null)
    throw new AuthError('Ta session a expiré, reconnecte-toi.', 'expired')
  }
  let tokens
  try {
    tokens = await refreshMicrosoft(config.microsoftClientId, refresh)
  } catch (err) {
    // 400/401 : jeton révoqué ou trop ancien. Les autres erreurs (réseau…) ne déconnectent pas.
    if (err instanceof HttpError && (err.status === 400 || err.status === 401)) {
      await save(null)
      throw new AuthError('Ta session a expiré, reconnecte-toi.', 'expired')
    }
    throw err
  }
  const mc = await loginMinecraft(tokens.accessToken)
  await storeMicrosoft(mc, tokens.refreshToken)
  return { name: mc.name, uuid: mc.uuid, accessToken: mc.accessToken, xuid: mc.xuid, userType: 'msa' }
}
