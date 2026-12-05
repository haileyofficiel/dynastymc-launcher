import { useEffect, useState } from 'react'
import type { AccountInfo, AppInfo, UpdateState } from '../../shared/ipc'
import Login from './components/Login'
import Main from './components/Main'
import Splash from './components/Splash'
import TitleBar from './components/TitleBar'

/** Durée minimale de l'écran de démarrage, pour que l'animation ne clignote pas. */
const SPLASH_MIN_MS = 1500
const SPLASH_FADE_MS = 450

export default function App() {
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [account, setAccount] = useState<AccountInfo | null | undefined>(undefined)
  const [minElapsed, setMinElapsed] = useState(false)
  const [splash, setSplash] = useState<'visible' | 'leaving' | 'gone'>('visible')
  const [update, setUpdate] = useState<UpdateState | null>(null)

  // Mise à jour du launcher : l'écran de démarrage attend la vérification (et l'installation, s'il y en a une).
  useEffect(() => {
    const off = window.launcher.updates.onState(setUpdate)
    window.launcher.updates.get().then((s) => setUpdate((current) => current ?? s))
    return off
  }, [])

  useEffect(() => {
    window.launcher.app.info().then(setInfo)
    window.launcher.auth.current().then(setAccount)
    const t = setTimeout(() => setMinElapsed(true), SPLASH_MIN_MS)
    return () => clearTimeout(t)
  }, [])

  const updating = update === null || ['checking', 'downloading', 'installing'].includes(update.status)
  const ready = Boolean(info) && account !== undefined && !updating
  // 1. Tout est prêt et l'animation a eu le temps de se jouer : on lance le fondu de sortie.
  useEffect(() => {
    if (ready && minElapsed && splash === 'visible') setSplash('leaving')
  }, [ready, minElapsed, splash])

  // 2. Une fois le fondu terminé, on retire l'écran de démarrage.
  useEffect(() => {
    if (splash !== 'leaving') return
    const t = setTimeout(() => setSplash('gone'), SPLASH_FADE_MS)
    return () => clearTimeout(t)
  }, [splash])

  return (
    <div className="app">
      <TitleBar name={info?.name ?? 'Buildev Studios'} />
      <div className="app-body">
        {ready &&
          (account ? (
            <Main info={info!} account={account} onLogout={() => setAccount(null)} />
          ) : (
            <Login info={info!} onLogin={setAccount} />
          ))}
        {splash !== 'gone' && <Splash leaving={splash === 'leaving'} update={update} />}
      </div>
    </div>
  )
}
