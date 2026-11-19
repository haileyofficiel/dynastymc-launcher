import { useEffect, useState } from 'react'
import type { AccountInfo, GameState, ModpackInfo, ServerInfo } from '../../../shared/ipc'
import { avatarUrl, formatBytes } from '../util'

interface Props {
  account: AccountInfo
  state: GameState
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

export default function PlayBar({ account, state, modpack, onShowConsole }: Props) {
  const [server, setServer] = useState<ServerInfo | null>(null)
  const [avatarFailed, setAvatarFailed] = useState(false)

  useEffect(() => {
    let alive = true
    const refresh = () => window.launcher.server.status().then((s) => alive && setServer(s))
    refresh()
    const timer = setInterval(refresh, 30_000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [])

  const pct = percent(state)
  const preparing = state.status === 'preparing'
  const running = state.status === 'running'

  let detail = ''
  if (state.status === 'preparing') {
    const p = state.progress
    if (p.totalBytes) detail = `${formatBytes(p.bytes ?? 0)} / ${formatBytes(p.totalBytes)}`
    else if (p.total) detail = `${p.done ?? 0} / ${p.total} fichiers`
  }

  return (
    <footer className="playbar">
      <div className="playbar-account">
        {avatarFailed ? (
          <div className="avatar-fallback">{account.name.slice(0, 1).toUpperCase()}</div>
        ) : (
          <img src={avatarUrl(account.uuid)} alt="" onError={() => setAvatarFailed(true)} />
        )}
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
        ) : (
          <div className="server-status">
            <span className={`dot ${server?.online ? 'on' : server ? 'off' : ''}`} />
            <div>
              <strong>{modpack?.server?.name ?? modpack?.server?.address ?? 'Serveur'}</strong>
              <span className="muted">
                {server === null
                  ? 'Recherche du serveur…'
                  : server.online
                    ? `${server.players} / ${server.maxPlayers} joueurs en ligne`
                    : 'Serveur hors ligne'}
              </span>
            </div>
          </div>
        )}
      </div>

      {running ? (
        <button className="btn btn-play running" onClick={() => window.launcher.game.kill()}>
          <span>En jeu</span>
          <small>Cliquer pour fermer le jeu</small>
        </button>
      ) : preparing ? (
        <button className="btn btn-play" onClick={() => window.launcher.game.kill()}>
          <span>{pct !== null ? `${Math.floor(pct)} %` : '…'}</span>
          <small>Annuler</small>
        </button>
      ) : (
        <button className="btn btn-play" disabled={modpack === undefined} onClick={() => window.launcher.game.play()}>
          <span>Jouer</span>
          {modpack && <small>{modpack.version}</small>}
        </button>
      )}
    </footer>
  )
}
