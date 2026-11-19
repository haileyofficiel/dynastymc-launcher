import { useState, type FormEvent } from 'react'
import type { AccountInfo, AppInfo } from '../../../shared/ipc'
import wordmark from '../assets/buildev-wordmark.png'
import { errorMessage } from '../util'

interface Props {
  info: AppInfo
  onLogin: (a: AccountInfo) => void
}

export default function Login({ info, onLogin }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [devName, setDevName] = useState('')

  async function run(fn: () => Promise<AccountInfo>) {
    setBusy(true)
    setError(null)
    try {
      onLogin(await fn())
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  function submitDev(e: FormEvent) {
    e.preventDefault()
    run(() => window.launcher.auth.loginOffline(devName.trim()))
  }

  return (
    <main className="login">
      <div className="login-card">
        <img className="login-wordmark" src={wordmark} alt={info.name} />
        <p className="muted">
          Connecte-toi avec le compte Microsoft qui possède Minecraft : Java Edition pour rejoindre les serveurs du studio.
        </p>

        <button className="btn btn-microsoft" disabled={busy} onClick={() => run(() => window.launcher.auth.loginMicrosoft())}>
          <svg viewBox="0 0 21 21" aria-hidden="true">
            <rect x="1" y="1" width="9" height="9" fill="#f25022" />
            <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
            <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
            <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
          </svg>
          {busy ? 'Connexion…' : 'Se connecter avec Microsoft'}
        </button>

        {!info.microsoftConfigured && (
          <p className="notice">
            Connexion Microsoft non configurée : renseigne <code>microsoftClientId</code> dans <code>launcher.config.json</code>.
          </p>
        )}
        {error && <p className="error">{error}</p>}

        {info.devOfflineAllowed && (
          <form className="dev-login" onSubmit={submitDev}>
            <span className="tag">Développement</span>
            <input value={devName} onChange={(e) => setDevName(e.target.value)} placeholder="Pseudo" maxLength={16} />
            <button className="btn btn-ghost" disabled={busy || devName.trim().length < 3}>
              Hors-ligne
            </button>
          </form>
        )}
      </div>
      <p className="login-footer muted">
        Pas encore Minecraft ?{' '}
        <a href="https://www.minecraft.net/fr-fr/store/minecraft-java-bedrock-edition-pc" target="_blank" rel="noreferrer">
          L'acheter sur minecraft.net
        </a>
      </p>
    </main>
  )
}
