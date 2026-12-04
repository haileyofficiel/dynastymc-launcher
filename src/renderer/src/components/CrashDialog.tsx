import { useState } from 'react'
import type { CrashInfo } from '../../../shared/ipc'

interface Props {
  crash: CrashInfo
  serverName: string
  onRepair: () => void
  onSettings: () => void
  onConsole: () => void
  onClose: () => void
}

const DRIVERS = [
  { label: 'NVIDIA', url: 'https://www.nvidia.com/fr-fr/drivers/' },
  { label: 'AMD', url: 'https://www.amd.com/fr/support/download/drivers.html' },
  { label: 'Intel', url: 'https://www.intel.fr/content/www/fr/fr/support/detect.html' }
]

/** Assistant de crash : explique ce qui s'est passé et propose la bonne action. */
export default function CrashDialog({ crash, serverName, onRepair, onSettings, onConsole, onClose }: Props) {
  const [copied, setCopied] = useState(false)

  async function copyReport() {
    const logs = await window.launcher.game.logs()
    await navigator.clipboard.writeText([`${serverName} — ${crash.title}`, crash.evidence ?? '', '', ...logs.slice(-400)].join('\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal crash" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="crash-icon">!</div>
        <h2>{crash.title}</h2>
        <p>{crash.explanation}</p>
        {crash.evidence && <code className="crash-evidence">{crash.evidence}</code>}

        {crash.actions.includes('drivers') && (
          <div className="button-row center">
            {DRIVERS.map((d) => (
              <button key={d.label} className="btn btn-ghost btn-small" onClick={() => window.launcher.app.openExternal(d.url)}>
                Pilotes {d.label}
              </button>
            ))}
          </div>
        )}

        <div className="button-row center crash-actions">
          {crash.actions.includes('repair') && (
            <button className="btn btn-primary" onClick={onRepair}>
              Vérifier et réparer les fichiers
            </button>
          )}
          {crash.actions.includes('settings') && (
            <button className="btn btn-primary" onClick={onSettings}>
              Ouvrir les réglages
            </button>
          )}
          <button className="btn btn-ghost" onClick={onConsole}>
            Voir la console
          </button>
          <button className="btn btn-ghost" onClick={copyReport}>
            {copied ? 'Copié !' : 'Copier le rapport'}
          </button>
        </div>
        <button className="link crash-close" onClick={onClose}>
          Fermer
        </button>
      </div>
    </div>
  )
}
