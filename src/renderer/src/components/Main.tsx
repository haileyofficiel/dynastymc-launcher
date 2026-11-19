import { useEffect, useState, type ReactNode } from 'react'
import type { AccountInfo, AppInfo, GameState, ModpackInfo, UpdateState } from '../../../shared/ipc'
import Console from './Console'
import Home from './Home'
import PlayBar from './PlayBar'
import SettingsPage from './Settings'

type Page = 'home' | 'settings' | 'console'

interface Props {
  info: AppInfo
  account: AccountInfo
  onLogout: () => void
}

const NAV: { id: Page; label: string; icon: ReactNode }[] = [
  {
    id: 'home',
    label: 'Accueil',
    icon: <path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />
  },
  {
    id: 'settings',
    label: 'Réglages',
    icon: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
      </>
    )
  },
  {
    id: 'console',
    label: 'Console',
    icon: <path d="M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm3 4l3 3-3 3m5 0h5" />
  }
]

export default function Main({ info, account, onLogout }: Props) {
  const [page, setPage] = useState<Page>('home')
  const [state, setState] = useState<GameState>({ status: 'idle' })
  const [modpack, setModpack] = useState<ModpackInfo | null | undefined>(undefined)
  const [update, setUpdate] = useState<UpdateState>({ status: 'none' })

  useEffect(() => {
    window.launcher.game.state().then(setState)
    window.launcher.game.modpack().then(setModpack)
    const offState = window.launcher.game.onState(setState)
    const offUpdate = window.launcher.updates.onState(setUpdate)
    return () => {
      offState()
      offUpdate()
    }
  }, [])

  async function logout() {
    await window.launcher.auth.logout()
    onLogout()
  }

  return (
    <div className="main">
      <nav className="sidebar">
        {NAV.map((n) => (
          <button key={n.id} className={page === n.id ? 'active' : ''} onClick={() => setPage(n.id)} title={n.label}>
            <svg viewBox="0 0 24 24">{n.icon}</svg>
            <span>{n.label}</span>
          </button>
        ))}
        <div className="sidebar-spacer" />
        {info.links.discord && (
          <button onClick={() => window.launcher.app.openExternal(info.links.discord)} title="Discord">
            <svg viewBox="0 0 24 24">
              <path d="M8 17c-3 0-5-1-5-1s0-6 2.5-10C7 5 9 4.5 9 4.5l.5 1h5l.5-1s2 .5 3.5 1.5C21 10 21 16 21 16s-2 1-5 1l-1-2m-6 0l1-2" />
              <circle cx="9" cy="12" r="1" />
              <circle cx="15" cy="12" r="1" />
            </svg>
            <span>Discord</span>
          </button>
        )}
        {info.links.website && (
          <button onClick={() => window.launcher.app.openExternal(info.links.website)} title="Site web">
            <svg viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" />
            </svg>
            <span>Site web</span>
          </button>
        )}
      </nav>

      <section className="content">
        {update.status === 'ready' && (
          <div className="banner">
            La version {update.version} du launcher est prête.
            <button className="btn btn-small" onClick={() => window.launcher.updates.install()}>
              Redémarrer
            </button>
          </div>
        )}
        {page === 'home' && <Home account={account} modpack={modpack} />}
        {page === 'settings' && <SettingsPage info={info} account={account} modpack={modpack} busy={state.status !== 'idle' && state.status !== 'error'} onLogout={logout} />}
        {page === 'console' && <Console />}
      </section>

      <PlayBar account={account} state={state} modpack={modpack} onShowConsole={() => setPage('console')} />
    </div>
  )
}
