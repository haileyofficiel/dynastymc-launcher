import { useState } from 'react'
import type { ServerSummary } from '../../../shared/ipc'
import { accentStyle } from '../theme'

/** Icône d'un serveur, avec son initiale sur sa propre couleur si l'image est absente ou ne charge pas. */
export default function ServerIcon({ server, size = 44 }: { server: ServerSummary; size?: number }) {
  const [failed, setFailed] = useState(false)
  if (server.icon && !failed) {
    return <img className="server-icon" src={server.icon} alt="" width={size} height={size} onError={() => setFailed(true)} />
  }
  return (
    <div className="server-icon server-icon-fallback" style={{ ...accentStyle(server.color), width: size, height: size, fontSize: size * 0.42 }}>
      {server.name.slice(0, 1).toUpperCase()}
    </div>
  )
}
