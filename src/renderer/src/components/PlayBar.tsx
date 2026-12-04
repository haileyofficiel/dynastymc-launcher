import { useEffect, useState } from 'react'
import type { AccountInfo, BackgroundState, GameState, ModpackInfo, ServerInfo, ServerSummary } from '../../../shared/ipc'
import { formatBytes } from '../util'
import SkinHead from './SkinHead'

interface Props {
  account: AccountInfo
  /** Mise à jour du modpack en arrière-plan. */
  background: BackgroundState
  /** Skin du joueur (data URL), pour afficher sa tête. */
  skin: string | null
  state: GameState
  /** Serveur sélectionné. */
  server: ServerSummary | null
  servers: ServerSummary[]
  modpack: ModpackInfo | null | undefined
  onShowConsole: () => void
}

function percent(state: GameState): number | null {
  if (state.status !== 'preparing') return null
  const p = state.progress
  if (p.totalBytes) return Math.min(100, ((p.bytes ?? 0) / p.totalBytes) * 100)
  if (p.total) return Math.min(100, ((p.done ?? 0) / p.total) * 100)
  return null
}

export default function PlayBar({ account, background, skin, state, server, servers, modpack, onShowConsole }: Props) {
  const [status, setStatus] = useState<ServerInfo | null>(null)

  // Statut du serveur sélectionné, rafraîchi toutes les 30 secondes.
  useEffect(() => {
    if (!server) return
    let alive = true
    setStatus(null)
    const refresh = () => window.launcher.server.status(server.id).then((s) => alive && setStatus(s))
    refresh()
    const timer = setInterval(refresh, 30_000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [server?.id])

  const pct = percent(state)
  const preparing = state.status === 'preparing'
  const running = state.status === 'running'
  const activeName = 'serverId' in state ? servers.find((s) => s.id === state.serverId)?.name : undefined

  let detail = ''
  if (state.status === 'preparing') {
    const p = state.progress
    if (p.totalBytes) detail = `${formatBytes(p.bytes ?? 0)} / ${formatBytes(p.totalBytes)}`
    else if (p.total) detail = `${p.done ?? 0} / ${p.total} fichiers`
  }

  return (
    <footer className="playbar">
      <div className="playbar-account">
        <SkinHead skin={skin} name={account.name} />
        <div>
          <strong>{account.name}</strong>
          <span className="muted">{account.type === 'microsoft' ? 'Compte Microsoft' : 'Hors-ligne (dev)'}</span>
        </div>
      </div>

      <div className="playbar-status">
        {preparing || state.status === 'error' ? (
          <div className="progress-block">
            <div className="progress-label">
              <span className={state.status === 'error' ? 'error' : ''}>
                {activeName && servers.length > 1 ? `${activeName} · ` : ''}
                {state.status === 'error' ? state.message : state.progress.label}
              </span>
              {preparing && <span className="muted">{detail}</span>}
            </div>
            {preparing && (
              <div className={`progress${pct === null ? ' indeterminate' : ''}`}>
                <div style={{ width: `${pct ?? 30}%` }} />
              </div>
            )}
            {state.status === 'error' && (
              <button className="link" onClick={onShowConsole}>
                Voir la console
              </button>
            )}
          </div>
        ) : server ? (
          <div className="server-status">
            <span className={`dot ${status?.online ? 'on' : status ? 'off' : ''}`} />
            <div>
              <strong>{server.name}</strong>
              <span className="muted">
                {status === null
                  ? 'Recherche du serveur…'
                  : status.online
                    ? `${status.players} / ${status.maxPlayers} joueurs en ligne`
                    : 'Serveur hors ligne'}
              </span>
              {'serverId' in background && background.serverId === server.id && (
                <span className={`bg-update ${background.status}`}>
                  {background.status === 'checking' && 'Recherche de mises à jour…'}
                  {background.status === 'downloading' &&
                    `Mise à jour en arrière-plan${background.percent !== null ? ` · ${background.percent} %` : '…'}`}
                  {background.status === 'ready' && `✓ Prêt à jouer · modpack ${background.version}`}
                  {background.status === 'error' && 'Mise à jour en attente (connexion ?)'}
                </span>
              )}
            </div>
          </div>
        ) : null}
      </div>

      {running ? (
        <button className="btn btn-play running" onClick={() => window.launcher.game.kill()}>
          <span>En jeu</span>
          <small>{activeName ? `${activeName} · ` : ''}cliquer pour fermer</small>
        </button>
      ) : preparing ? (
        <button className="btn btn-play preparing" onClick={() => window.launcher.game.kill()}>
          {/* Le bouton se remplit avec la progression ; le texte s'inverse là où le blanc passe. */}
          <span className={`btn-play-fill${pct === null ? ' indeterminate' : ''}`} style={{ width: `${pct ?? 35}%` }} />
          <span className="btn-play-text">{pct !== null ? `${Math.floor(pct)} %` : '…'}</span>
          <small className="btn-play-text">Annuler</small>
        </button>
      ) : (
        <button className="btn btn-play" disabled={!server || modpack === undefined} onClick={() => server && window.launcher.game.play(server.id)}>
          <span>Jouer</span>
          {server && <small>{server.name}{modpack ? ` · ${modpack.version}` : ''}</small>}
        </button>
      )}
    </footer>
  )
}
