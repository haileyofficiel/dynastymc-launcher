import { useEffect, useState, type CSSProperties } from 'react'
import type { AccountInfo, ModpackInfo, NewsItem, ServerSummary } from '../../../shared/ipc'
import { formatDate } from '../util'
import ServerIcon from './ServerIcon'

interface Props {
  server: ServerSummary
  account: AccountInfo
  modpack: ModpackInfo | null | undefined
}

export default function ServerPage({ server, account, modpack }: Props) {
  const [news, setNews] = useState<NewsItem[] | null>(null)

  useEffect(() => {
    let alive = true
    window.launcher.news.list(server.id).then((n) => alive && setNews(n))
    return () => {
      alive = false
    }
  }, [server.id])

  return (
    <div className="page server-page">
      <div className="hero" style={server.background ? { backgroundImage: `linear-gradient(90deg, rgba(10,10,10,.92) 30%, rgba(10,10,10,.35)), url("${server.background}")` } : undefined}>
        <div className="hero-head">
          <ServerIcon server={server} size={64} />
          <div>
            <p className="eyebrow">Bon retour, {account.name}</p>
            <h2>{server.name}</h2>
          </div>
        </div>
        {server.description && <p className="hero-description">{server.description}</p>}
        {modpack ? (
          <div className="chips">
            <span className="chip">Modpack {modpack.version}</span>
            <span className="chip">Minecraft {modpack.minecraft}</span>
            <span className="chip chip-strong">{modpack.loader}</span>
          </div>
        ) : modpack === null ? (
          <p className="error">Impossible de récupérer les informations du modpack. Vérifie ta connexion internet.</p>
        ) : null}
        {(server.links?.website || server.links?.discord) && (
          <div className="hero-links">
            {server.links.website && (
              <button className="btn btn-ghost btn-small" onClick={() => window.launcher.app.openExternal(server.links!.website!)}>
                Site du serveur
              </button>
            )}
            {server.links.discord && (
              <button className="btn btn-ghost btn-small" onClick={() => window.launcher.app.openExternal(server.links!.discord!)}>
                Discord
              </button>
            )}
          </div>
        )}
      </div>

      <h3 className="section-title">Actualités</h3>
      {news === null ? (
        <div className="news-grid">
          {[0, 1].map((i) => (
            <div key={i} className="news-card skeleton" />
          ))}
        </div>
      ) : news.length === 0 ? (
        <p className="muted">Aucune actualité pour le moment.</p>
      ) : (
        <div className="news-grid">
          {news.map((n, i) => (
            <article
              key={i}
              className={`news-card${n.url ? ' clickable' : ''}`}
              style={{ '--i': i } as CSSProperties}
              onClick={() => n.url && window.launcher.app.openExternal(n.url)}
            >
              {n.image && <img src={n.image} alt="" loading="lazy" />}
              <div className="news-body">
                {n.date && <time>{formatDate(n.date)}</time>}
                <h4>{n.title}</h4>
                <p>{n.body}</p>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
