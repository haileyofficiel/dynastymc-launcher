import { useEffect, useRef, useState } from 'react'

const MAX_LINES = 3000

function lineClass(line: string): string {
  if (/\b(ERROR|FATAL)\b|Exception|^\s+at /.test(line)) return 'log-error'
  if (/\bWARN\b/.test(line)) return 'log-warn'
  if (line.startsWith('[Launcher]') || line.startsWith('[Installeur]')) return 'log-launcher'
  return ''
}

// Retire les codes couleur ANSI qu'affichent certains mod loaders.
const stripAnsi = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, '')

export default function Console() {
  const [lines, setLines] = useState<string[]>([])
  const [follow, setFollow] = useState(true)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    window.launcher.game.logs().then((l) => setLines(l.slice(-MAX_LINES).map(stripAnsi)))
    return window.launcher.game.onLog((line) =>
      setLines((prev) => {
        const next = prev.length >= MAX_LINES ? prev.slice(-MAX_LINES + 1) : prev.slice()
        next.push(stripAnsi(line))
        return next
      })
    )
  }, [])

  useEffect(() => {
    if (follow && box.current) box.current.scrollTop = box.current.scrollHeight
  }, [lines, follow])

  return (
    <div className="page console">
      <div className="page-header">
        <h2>Console</h2>
        <div className="button-row">
          <label className="toggle">
            <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
            Défilement automatique
          </label>
          <button className="btn btn-ghost btn-small" onClick={() => navigator.clipboard.writeText(lines.join('\n'))}>
            Copier
          </button>
          <button className="btn btn-ghost btn-small" onClick={() => setLines([])}>
            Effacer
          </button>
        </div>
      </div>
      <div className="log" ref={box}>
        {lines.length === 0 ? (
          <p className="muted">Les messages du jeu apparaîtront ici.</p>
        ) : (
          lines.map((l, i) => (
            <div key={i} className={lineClass(l)}>
              {l}
            </div>
          ))
        )}
      </div>
    </div>
  )
}
