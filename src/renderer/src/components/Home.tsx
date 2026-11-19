import { useEffect, useState } from 'react'
import type { AccountInfo, ModpackInfo, NewsItem } from '../../../shared/ipc'
import { formatDate } from '../util'

interface Props {
  account: AccountInfo
  modpack: ModpackInfo | null | undefined
}

export default function Home({ account, modpack }: Props) {
  const [news, setNews] = useState<NewsItem[] | null>(null)

  useEffect(() => {
    window.launcher.news.list().then(setNews)
  }, [])

  return (
    <div className="page home">
      <div className="hero">
        <p className="eyebrow">Bon retour parmi nous</p>
        <h2>{account.name}</h2>
        {modpack ? (
          <div className="chips">
            <span className="chip">Modpack {modpack.version}</span>
            <span className="chip">Minecraft {modpack.minecraft}</span>
            <span className="chip chip-loader">{modpack.loader}</span>
          </div>
        ) : modpack === null ? (
          <p className="error">Impossible de récupérer les informations du modpack. Vérifie ta connexion internet.</p>
        ) : null}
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
