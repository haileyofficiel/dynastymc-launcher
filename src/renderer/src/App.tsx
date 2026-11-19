import { useEffect, useState } from 'react'
import type { AccountInfo, AppInfo } from '../../shared/ipc'
import Login from './components/Login'
import Main from './components/Main'
import TitleBar from './components/TitleBar'

export default function App() {
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [account, setAccount] = useState<AccountInfo | null | undefined>(undefined)

  useEffect(() => {
    window.launcher.app.info().then(setInfo)
    window.launcher.auth.current().then(setAccount)
  }, [])

  if (!info || account === undefined) {
    return (
      <div className="app">
        <TitleBar name="DynastyMC" />
        <div className="splash">
          <div className="spinner" />
        </div>
      </div>
    )
  }

  return (
    <div className="app">
      <TitleBar name={info.name} />
      {account ? (
        <Main info={info} account={account} onLogout={() => setAccount(null)} />
      ) : (
        <Login info={info} onLogin={setAccount} />
      )}
    </div>
  )
}
