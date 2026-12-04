import { useEffect, useState, type CSSProperties } from 'react'
import type { AccountInfo, PlayerStats, ServerSummary, SkinInfo } from '../../../shared/ipc'
import { errorMessage } from '../util'
import ServerIcon from './ServerIcon'
import SkinViewer from './SkinViewer'

interface Props {
  account: AccountInfo
  skin: SkinInfo | null
  servers: ServerSummary[]
  selectedId: string | null
  onRefreshSkin: () => void
}

const nf = new Intl.NumberFormat('fr-FR')

function formatPlayTime(ticks = 0): string {
  const minutes = Math.floor(ticks / 20 / 60)
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} min`
  return `${nf.format(h)} h ${m.toString().padStart(2, '0')}`
}

function formatDistance(cm = 0): string {
  const km = cm / 100 / 1000
  return km >= 1 ? `${km.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km` : `${nf.format(Math.round(cm / 100))} m`
}

function formatLastSeen(stats: PlayerStats): string {
  if (stats.online) return 'En ligne en ce moment'
  if (!stats.lastSeen) return ''
  const d = new Date(stats.lastSeen)
  return `Vu le ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
}

export default function ProfilePage({ account, skin, servers, selectedId, onRefreshSkin }: Props) {
  const [walking, setWalking] = useState(true)
  const [serverId, setServerId] = useState<string | null>(selectedId ?? servers[0]?.id ?? null)
  const [stats, setStats] = useState<PlayerStats | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const server = servers.find((s) => s.id === serverId) ?? null

  useEffect(() => {
    if (!server?.hasStats) return
    let alive = true
    setStats(undefined)
    setError(null)
    window.launcher.profile
      .stats(server.id)
      .then((s) => alive && setStats(s))
      .catch((err) => alive && setError(errorMessage(err)))
    return () => {
      alive = false
    }
  }, [server?.id, server?.hasStats])

  const cards: { label: string; value: string }[] = stats && !stats.neverJoined
    ? [
        { label: 'Temps de jeu', value: formatPlayTime(stats.playTimeTicks) },
        { label: 'Monstres tués', value: nf.format(stats.mobKills ?? 0) },
        { label: 'Joueurs tués', value: nf.format(stats.playerKills ?? 0) },
        { label: 'Morts', value: nf.format(stats.deaths ?? 0) },
        { label: 'Blocs minés', value: nf.format(stats.blocksMined ?? 0) },
        { label: 'Distance à pied', value: formatDistance(stats.distanceWalkedCm) },
        { label: 'Sauts', value: nf.format(stats.jumps ?? 0) }
      ]
    : []

  return (
    <div className="page profile-page">
      <div className="profile-layout">
        <section className="skin-panel">
          <div className="skin-stage">{skin ? <SkinViewer skin={skin} width={260} height={360} walking={walking} /> : <div className="spinner" />}</div>
          <h2>{account.name}</h2>
          <p className="muted">{account.type === 'microsoft' ? 'Compte Microsoft' : 'Compte hors-ligne (dev)'}</p>
          <div className="button-row center">
            <button className="btn btn-ghost btn-small" onClick={() => setWalking((w) => !w)}>
              {walking ? 'Mettre en pause' : 'Animer'}
            </button>
            {account.type === 'microsoft' && (
              <button
                className="btn btn-ghost btn-small"
                onClick={() => {
                  window.launcher.app.openExternal('https://www.minecraft.net/fr-fr/msaprofile/mygames/editskin')
                }}
              >
                Changer de skin
              </button>
            )}
            <button className="btn btn-ghost btn-small" onClick={onRefreshSkin} title="Recharger le skin après l'avoir changé">
              Actualiser
            </button>
          </div>
        </section>

        <section className="stats-panel">
          <div className="page-header">
            <h2>Statistiques</h2>
            {servers.length > 1 && (
              <div className="server-tabs">
                {servers.map((s) => (
                  <button key={s.id} className={s.id === serverId ? 'active' : ''} onClick={() => setServerId(s.id)} title={s.name}>
                    <ServerIcon server={s} size={22} />
                    <span>{s.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {!server ? (
            <p className="muted">Aucun serveur.</p>
          ) : !server.hasStats ? (
            <div className="card">
              <p className="muted">{server.name} ne publie pas encore de statistiques.</p>
            </div>
          ) : error ? (
            <div className="card">
              <p className="error">{error}</p>
            </div>
          ) : stats === undefined ? (
            <div className="stats-grid">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="stat-card skeleton" />
              ))}
            </div>
          ) : !stats || stats.neverJoined ? (
            <div className="card">
              <p className="muted">Tu ne t'es encore jamais connecté à {server.name}. Clique sur « Jouer » pour commencer !</p>
            </div>
          ) : (
            <>
              <p className="muted stats-subtitle">
                <span className={`dot ${stats.online ? 'on' : ''}`} /> {formatLastSeen(stats)}
              </p>
              <div className="stats-grid">
                {cards.map((c, i) => (
                  <div key={c.label} className="stat-card" style={{ '--i': i } as CSSProperties}>
                    <span className="stat-value">{c.value}</span>
                    <span className="stat-label">{c.label}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
