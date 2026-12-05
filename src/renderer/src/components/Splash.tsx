import type { UpdateState } from '../../../shared/ipc'
import mark from '../assets/buildev-mark.png'

/**
 * Écran de démarrage : monogramme Buildev, nom du studio et barre de chargement animée.
 * Pendant une mise à jour du launcher, la barre montre la progression du téléchargement.
 */
export default function Splash({ leaving, update }: { leaving: boolean; update: UpdateState | null }) {
  const downloading = update?.status === 'downloading'
  const installing = update?.status === 'installing'
  return (
    <div className={`splash-screen${leaving ? ' leaving' : ''}`} aria-busy="true" aria-label="Chargement du launcher">
      <div className="splash-inner">
        <img className="splash-mark" src={mark} alt="" />
        <div className="splash-name">
          <span>Buildev</span>
          <small>Studios</small>
        </div>
        <div className={`splash-bar${downloading ? ' determinate' : ''}`}>
          <div style={downloading ? { width: `${Math.max(2, update.percent)}%` } : undefined} />
        </div>
        <div className="splash-status" aria-live="polite">
          {downloading && (
            <>
              Mise à jour vers la version {update.version}
              <span className="splash-percent">{update.percent} %</span>
            </>
          )}
          {installing && <>Installation de la version {update.version}… Le launcher va redémarrer.</>}
        </div>
      </div>
    </div>
  )
}
