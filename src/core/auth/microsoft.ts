import { createHash, randomBytes } from 'node:crypto'
import { HttpError, postJson, request } from '../http'

/**
 * Connexion Microsoft → Xbox Live → XSTS → Minecraft, puis vérification que le compte possède le jeu.
 * Nécessite une application Azure dont l'accès à l'API Minecraft a été approuvé par Mojang.
 */

export const MS_AUTHORIZE_URL = 'https://login.live.com/oauth20_authorize.srf'
export const MS_TOKEN_URL = 'https://login.live.com/oauth20_token.srf'
export const MS_REDIRECT_URI = 'https://login.live.com/oauth20_desktop.srf'
const SCOPE = 'XboxLive.signin offline_access'

export interface MicrosoftTokens {
  accessToken: string
  refreshToken: string
  expiresAt: number
}

export interface MinecraftSession {
  /** Jeton Minecraft (valable ~24 h). */
  accessToken: string
  expiresAt: number
  uuid: string
  name: string
  xuid?: string
  skinUrl?: string
}

export class AuthError extends Error {
  constructor(
    message: string,
    readonly code: string
  ) {
    super(message)
  }
}

export interface PkcePair {
  verifier: string
  challenge: string
}

export function createPkce(): PkcePair {
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  return { verifier, challenge }
}

export function buildAuthorizeUrl(clientId: string, pkce: PkcePair, state: string): string {
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: MS_REDIRECT_URI,
    scope: SCOPE,
    code_challenge: pkce.challenge,
    code_challenge_method: 'S256',
    state,
    prompt: 'select_account'
  })
  return `${MS_AUTHORIZE_URL}?${params}`
}

async function tokenRequest(params: Record<string, string>): Promise<MicrosoftTokens> {
  const res = await request(MS_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString()
  })
  const json = (await res.json()) as { access_token: string; refresh_token: string; expires_in: number }
  return { accessToken: json.access_token, refreshToken: json.refresh_token, expiresAt: Date.now() + json.expires_in * 1000 }
}

export function exchangeCode(clientId: string, code: string, verifier: string): Promise<MicrosoftTokens> {
  return tokenRequest({
    client_id: clientId,
    grant_type: 'authorization_code',
    code,
    redirect_uri: MS_REDIRECT_URI,
    code_verifier: verifier,
    scope: SCOPE
  })
}

export function refreshMicrosoft(clientId: string, refreshToken: string): Promise<MicrosoftTokens> {
  return tokenRequest({ client_id: clientId, grant_type: 'refresh_token', refresh_token: refreshToken, scope: SCOPE })
}

const XSTS_ERRORS: Record<string, string> = {
  '2148916227': 'Ce compte a été banni du Xbox Live.',
  '2148916233': "Ce compte Microsoft n'a pas de profil Xbox. Connecte-toi une fois sur minecraft.net pour le créer.",
  '2148916235': "Le Xbox Live n'est pas disponible dans ton pays.",
  '2148916236': 'Ce compte doit être vérifié comme adulte (Corée du Sud).',
  '2148916237': 'Ce compte doit être vérifié comme adulte (Corée du Sud).',
  '2148916238': "C'est un compte enfant : il doit être ajouté à une famille Microsoft par un adulte."
}

interface XboxResponse {
  Token: string
  DisplayClaims: { xui: { uhs: string; xid?: string }[] }
}

async function xboxLive(msAccessToken: string): Promise<XboxResponse> {
  return postJson<XboxResponse>('https://user.auth.xboxlive.com/user/authenticate', {
    Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: `d=${msAccessToken}` },
    RelyingParty: 'http://auth.xboxlive.com',
    TokenType: 'JWT'
  })
}

async function xsts(xblToken: string, relyingParty: string): Promise<XboxResponse> {
  try {
    return await postJson<XboxResponse>('https://xsts.auth.xboxlive.com/xsts/authorize', {
      Properties: { SandboxId: 'RETAIL', UserTokens: [xblToken] },
      RelyingParty: relyingParty,
      TokenType: 'JWT'
    })
  } catch (err) {
    if (err instanceof HttpError && err.status === 401 && err.body) {
      const code = String((JSON.parse(err.body) as { XErr?: number }).XErr ?? '')
      throw new AuthError(XSTS_ERRORS[code] ?? `Connexion Xbox refusée (code ${code}).`, `xsts_${code}`)
    }
    throw err
  }
}

/** Échange un jeton Microsoft contre une session Minecraft et vérifie la possession du jeu. */
export async function loginMinecraft(msAccessToken: string): Promise<MinecraftSession> {
  const xbl = await xboxLive(msAccessToken)
  const mcXsts = await xsts(xbl.Token, 'rp://api.minecraftservices.com/')
  const uhs = mcXsts.DisplayClaims.xui[0].uhs

  const mc = await postJson<{ access_token: string; expires_in: number }>(
    'https://api.minecraftservices.com/authentication/login_with_xbox',
    { identityToken: `XBL3.0 x=${uhs};${mcXsts.Token}` }
  )
  const auth = { Authorization: `Bearer ${mc.access_token}` }

  const entitlements = (await (await request('https://api.minecraftservices.com/entitlements/mcstore', { headers: auth })).json()) as {
    items?: { name: string }[]
  }
  const owns = entitlements.items?.some((i) => i.name === 'game_minecraft' || i.name === 'product_minecraft')

  let profile: { id: string; name: string; skins?: { state: string; url: string }[] }
  try {
    profile = (await (await request('https://api.minecraftservices.com/minecraft/profile', { headers: auth })).json()) as typeof profile
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) {
      throw new AuthError(
        owns
          ? "Ton compte possède Minecraft mais n'a pas encore de pseudo. Lance une fois le launcher officiel pour en choisir un."
          : "Ce compte Microsoft ne possède pas Minecraft Java Edition.",
        owns ? 'no_profile' : 'not_owned'
      )
    }
    throw err
  }
  if (!owns && !profile.id) throw new AuthError("Ce compte Microsoft ne possède pas Minecraft Java Edition.", 'not_owned')

  // Le XUID sert à la télémétrie de Mojang ; on l'obtient via un second XSTS.
  let xuid: string | undefined
  try {
    const xboxXsts = await xsts(xbl.Token, 'http://xboxlive.com')
    xuid = xboxXsts.DisplayClaims.xui[0].xid
  } catch {
    xuid = undefined
  }

  return {
    accessToken: mc.access_token,
    expiresAt: Date.now() + mc.expires_in * 1000,
    uuid: profile.id,
    name: profile.name,
    xuid,
    skinUrl: profile.skins?.find((s) => s.state === 'ACTIVE')?.url
  }
}
