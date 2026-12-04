import { useCallback, useEffect, useState } from 'react'
import type { AccountInfo, AppInfo, BackgroundState, GameState, ModpackInfo, ServerSummary, SkinInfo, UpdateState } from '../../../shared/ipc'
import { errorMessage } from '../util'
import Console from './Console'
import CrashDialog from './CrashDialog'
import PlayBar from './PlayBar'
import ProfilePage from './ProfilePage'
import ServerIcon from './ServerIcon'
import ServerPage from './ServerPage'
import SettingsPage from './Settings'

type Page = 'server' | 'profile' | 'settings' | 'console'

interface Props {
  info: AppInfo
  account: AccountInfo
  onLogout: () => void
}

export default function Main({ info, account, onLogout }: Props) {
  const [page, setPage] = useState<Page>('server')
  const [state, setState] = useState<GameState>({ status: 'idle' })
  const [servers, setServers] = useState<ServerSummary[] | null>(null)
  const [serversError, setServersError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [modpack, setModpack] = useState<ModpackInfo | null | undefined>(undefined)
  const [update, setUpdate] = useState<UpdateState>({ status: 'none' })
  const [skin, setSkin] = useState<SkinInfo | null>(null)
  const [background, setBackground] = useState<BackgroundState>({ status: 'idle' })
  const [crashDismissed, setCrashDismissed] = useState<GameState | null>(null)

  const loadSkin = useCallback((force = false) => {
    window.launcher.profile
      .skin(force)
      .then(setSkin)
      .catch(() => setSkin({ skin: null, slim: false, cape: null }))
  }, [])

  const loadServers = useCallback(async () => {
    setServersError(null)
    try {
      const [list, settings] = await Promise.all([window.launcher.servers.list(), window.launcher.settings.get()])
      setServers(list)
      const remembered = list.find((s) => s.id === settings.selectedServer)
      setSelectedId(remembered?.id ?? list[0]?.id ?? null)
    } catch (err) {
      setServersError(errorMessage(err))
    }
  }, [])

  useEffect(() => {
    loadServers()
    loadSkin()
    window.launcher.game.state().then(setState)
    const offState = window.launcher.game.onState(setState)
    const offUpdate = window.launcher.updates.onState(setUpdate)
    window.launcher.background.state().then(setBackground)
    const offBackground = window.launcher.background.onState(setBackground)
    return () => {
      offState()
      offUpdate()
      offBackground()
    }
  }, [loadServers, loadSkin])

  // Informations du modpack du serveur sélectionné.
  useEffect(() => {
    if (!selectedId) return
    let alive = true
    setModpack(undefined)
    window.launcher.game.modpack(selectedId).then((m) => alive && setModpack(m))
    return () => {
      alive = false
    }
  }, [selectedId])

  function selectServer(id: string) {
    setSelectedId(id)
    setPage('server')
    window.launcher.settings.set({ selectedServer: id })
  }

  async function logout() {
    await window.launcher.auth.logout()
    onLogout()
  }

  const selected = servers?.find((s) => s.id === selectedId) ?? null
  const busy = state.status === 'preparing' || state.status === 'running'

  return (
    <div className="main">
      <nav className="sidebar">
        <div className="sidebar-servers">
          {servers?.map((s) => (
            <button
              key={s.id}
              className={`sidebar-server${s.id === selectedId && page === 'server' ? ' active' : ''}${s.id === selectedId ? ' selected' : ''}`}
              onClick={() => selectServer(s.id)}
              title={s.name}
            >
              <ServerIcon server={s} />
              {busy && 'serverId' in state && state.serverId === s.id && <span className="sidebar-badge" />}
            </button>
          ))}
        </div>
        <div className="sidebar-spacer" />
        <button className={page === 'profile' ? 'active' : ''} onClick={() => setPage('profile')} title="Mon profil">
          <svg viewBox="0 0 24 24">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
          </svg>
          <span>Profil</span>
        </button>
        <button className={page === 'console' ? 'active' : ''} onClick={() => setPage('console')} title="Console">
          <svg viewBox="0 0 24 24">
            <path d="M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm3 4l3 3-3 3m5 0h5" />
          </svg>
          <span>Console</span>
        </button>
        <button className={page === 'settings' ? 'active' : ''} onClick={() => setPage('settings')} title="Réglages">
          <svg viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
          </svg>
          <span>Réglages</span>
        </button>
        {info.links.discord && (
          <button onClick={() => window.launcher.app.openExternal(info.links.discord)} title="Discord du studio">
            <svg viewBox="0 0 24 24">
              <path d="M8 17c-3 0-5-1-5-1s0-6 2.5-10C7 5 9 4.5 9 4.5l.5 1h5l.5-1s2 .5 3.5 1.5C21 10 21 16 21 16s-2 1-5 1l-1-2m-6 0l1-2" />
              <circle cx="9" cy="12" r="1" />
              <circle cx="15" cy="12" r="1" />
            </svg>
            <span>Discord</span>
          </button>
        )}
        {info.links.website && (
          <button onClick={() => window.launcher.app.openExternal(info.links.website)} title="Site du studio">
            <svg viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" />
            </svg>
            <span>Site</span>
          </button>
        )}
      </nav>

      <section className="content">
        {update.status === 'ready' && (
          <div className="banner">
            La version {update.version} du launcher est prête.
            <button className="btn btn-small btn-ghost" onClick={() => window.launcher.updates.install()}>
              Redémarrer
            </button>
          </div>
        )}
        <div className="page-transition" key={page === 'server' ? `server-${selectedId ?? ''}` : page}>
        {page === 'server' &&
          (serversError ? (
            <div className="page empty-state">
              <h2>Impossible de charger les serveurs</h2>
              <p className="muted">{serversError}</p>
              <button className="btn btn-ghost" onClick={loadServers}>
                Réessayer
              </button>
            </div>
          ) : !servers ? (
            <div className="center-loader">
              <div className="spinner" />
            </div>
          ) : !selected ? (
            <div className="page empty-state">
              <h2>Aucun serveur pour le moment</h2>
              <p className="muted">Les serveurs du studio apparaîtront ici.</p>
            </div>
          ) : (
            <ServerPage key={selected.id} server={selected} account={account} modpack={modpack} />
          ))}
        {page === 'settings' && (
          <SettingsPage info={info} account={account} server={selected} modpack={modpack} busy={busy} onLogout={logout} />
        )}
        {page === 'profile' && (
          <ProfilePage account={account} skin={skin} servers={servers ?? []} selectedId={selectedId} onRefreshSkin={() => loadSkin(true)} />
        )}
        {page === 'console' && <Console />}
        </div>
      </section>

      {state.status === 'error' && state.crash && crashDismissed !== state && (
        <CrashDialog
          crash={state.crash}
          serverName={servers?.find((s) => s.id === state.serverId)?.name ?? ''}
          onRepair={() => {
            setCrashDismissed(state)
            window.launcher.game.play(state.serverId, { repair: true })
          }}
          onSettings={() => {
            setCrashDismissed(state)
            setPage('settings')
          }}
          onConsole={() => {
            setCrashDismissed(state)
            setPage('console')
          }}
          onClose={() => setCrashDismissed(state)}
        />
      )}

      <PlayBar account={account} background={background} skin={skin?.skin ?? null} state={state} server={selected} servers={servers ?? []} modpack={modpack} onShowConsole={() => setPage('console')} />
    </div>
  )
}
