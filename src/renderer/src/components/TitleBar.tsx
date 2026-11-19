import mark from '../assets/buildev-mark.png'

export default function TitleBar({ name }: { name: string }) {
  return (
    <header className="titlebar">
      <div className="titlebar-brand">
        <img src={mark} alt="" />
        <span>{name}</span>
      </div>
      <div className="titlebar-buttons">
        <button aria-label="Réduire" onClick={() => window.launcher.app.minimize()}>
          <svg viewBox="0 0 12 12">
            <path d="M2 6h8" />
          </svg>
        </button>
        <button aria-label="Fermer" className="close" onClick={() => window.launcher.app.close()}>
          <svg viewBox="0 0 12 12">
            <path d="M3 3l6 6M9 3l-6 6" />
          </svg>
        </button>
      </div>
    </header>
  )
}
