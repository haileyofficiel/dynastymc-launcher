import { useEffect, useState } from 'react'
import type { AccountInfo, AppInfo, ModpackInfo, ServerSummary, Settings } from '../../../shared/ipc'

interface Props {
  info: AppInfo
  account: AccountInfo
  /** Serveur sélectionné (pour le dossier du jeu et la réparation). */
  server: ServerSummary | null
  modpack: ModpackInfo | null | undefined
  busy: boolean
  onLogout: () => void
}

export default function SettingsPage({ info, account, server, modpack, busy, onLogout }: Props) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    window.launcher.settings.get().then(setSettings)
  }, [])

  async function update(patch: Partial<Settings>) {
    setSettings((s) => (s ? { ...s, ...patch } : s))
    const next = await window.launcher.settings.set(patch)
    setSettings(next)
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
  }

  if (!settings) return <div className="page" />

  const maxMemory = Math.max(2048, Math.floor((info.totalMemoryMb - 1024) / 512) * 512)

  return (
    <div className="page settings">
      <div className="page-header">
        <h2>Réglages</h2>
        <span className={`saved${saved ? ' visible' : ''}`}>Enregistré</span>
      </div>

      <section className="card">
        <h3>Mémoire</h3>
        <p className="muted">
          Mémoire allouée au jeu. 4 à 6 Go suffisent pour la plupart des modpacks ; trop de mémoire peut provoquer des saccades.
        </p>
        <div className="slider-row">
          <input
            type="range"
            min={1024}
            max={maxMemory}
            step={512}
            value={Math.min(settings.memoryMb, maxMemory)}
            onChange={(e) => setSettings({ ...settings, memoryMb: Number(e.target.value) })}
            onMouseUp={() => update({ memoryMb: settings.memoryMb })}
            onKeyUp={() => update({ memoryMb: settings.memoryMb })}
          />
          <strong>{(settings.memoryMb / 1024).toFixed(1)} Go</strong>
        </div>
        <p className="muted small">
          Ton ordinateur a {(info.totalMemoryMb / 1024).toFixed(1)} Go de mémoire.
          {modpack?.recommendedMemoryMb && (
            <>
              {' '}
              Recommandé pour {server?.name ?? 'ce modpack'} : <strong>{(modpack.recommendedMemoryMb / 1024).toFixed(1)} Go</strong>.{' '}
              {settings.memoryMb !== modpack.recommendedMemoryMb && modpack.recommendedMemoryMb <= maxMemory && (
                <button className="link" onClick={() => update({ memoryMb: modpack.recommendedMemoryMb })}>
                  Appliquer
                </button>
              )}
            </>
          )}
        </p>
      </section>

      <section className="card">
        <h3>Jeu</h3>
        <div className="grid-2">
          <label>
            Largeur
            <input
              type="number"
              value={settings.width}
              disabled={settings.fullscreen}
              onChange={(e) => setSettings({ ...settings, width: Number(e.target.value) })}
              onBlur={() => update({ width: settings.width })}
            />
          </label>
          <label>
            Hauteur
            <input
              type="number"
              value={settings.height}
              disabled={settings.fullscreen}
              onChange={(e) => setSettings({ ...settings, height: Number(e.target.value) })}
              onBlur={() => update({ height: settings.height })}
            />
          </label>
        </div>
        <label className="toggle">
          <input type="checkbox" checked={settings.fullscreen} onChange={(e) => update({ fullscreen: e.target.checked })} />
          Plein écran
        </label>
        <label className="toggle">
          <input type="checkbox" checked={settings.autoConnect} onChange={(e) => update({ autoConnect: e.target.checked })} />
          Se connecter directement au serveur
        </label>
        <label>
          Quand le jeu démarre
          <select value={settings.onLaunch} onChange={(e) => update({ onLaunch: e.target.value as Settings['onLaunch'] })}>
            <option value="hide">Cacher le launcher</option>
            <option value="minimize">Réduire le launcher</option>
            <option value="keep">Laisser le launcher ouvert</option>
          </select>
        </label>
      </section>

      <section className="card">
        <h3>Avancé</h3>
        <label>
          Arguments Java supplémentaires
          <input
            type="text"
            value={settings.jvmArgs}
            placeholder="-XX:+UseG1GC"
            onChange={(e) => setSettings({ ...settings, jvmArgs: e.target.value })}
            onBlur={() => update({ jvmArgs: settings.jvmArgs })}
          />
        </label>
        <label>
          Java personnalisé (laisser vide pour le Java fourni)
          <input
            type="text"
            value={settings.javaPath}
            placeholder="Automatique"
            onChange={(e) => setSettings({ ...settings, javaPath: e.target.value })}
            onBlur={() => update({ javaPath: settings.javaPath })}
          />
        </label>
      </section>

      {server && (
        <section className="card">
          <h3>{server.name}</h3>
          <p className="muted">Chaque serveur a son propre dossier de jeu : mondes, captures d'écran et réglages restent séparés.</p>
          <div className="button-row">
            <button className="btn btn-ghost" onClick={() => window.launcher.app.openGameFolder(server.id)}>
              Ouvrir le dossier du jeu
            </button>
            <button className="btn btn-ghost" disabled={busy} onClick={() => window.launcher.game.play(server.id, { repair: true })}>
              Vérifier et réparer les fichiers
            </button>
          </div>
        </section>
      )}

      <section className="card">
        <h3>Compte</h3>
        <p>
          Connecté en tant que <strong>{account.name}</strong>
          {account.type === 'offline' && <span className="tag">hors-ligne (dev)</span>}
        </p>
        <button className="btn btn-danger" disabled={busy} onClick={onLogout}>
          Se déconnecter
        </button>
      </section>

      <p className="muted small version">
        {info.name} Launcher v{info.version}
      </p>
    </div>
  )
}
