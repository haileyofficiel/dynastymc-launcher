import mark from '../assets/buildev-mark.png'

/** Écran de démarrage : monogramme Buildev, nom du studio et barre de chargement animée. */
export default function Splash({ leaving }: { leaving: boolean }) {
  return (
    <div className={`splash-screen${leaving ? ' leaving' : ''}`} aria-busy="true" aria-label="Chargement du launcher">
      <div className="splash-inner">
        <img className="splash-mark" src={mark} alt="" />
        <div className="splash-name">
          <span>Buildev</span>
          <small>Studios</small>
        </div>
        <div className="splash-bar">
          <div />
        </div>
      </div>
    </div>
  )
}
