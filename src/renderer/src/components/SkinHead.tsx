import { useEffect, useRef } from 'react'

/** Tête du joueur (visage + couche du chapeau), découpée dans son skin. */
export default function SkinHead({ skin, name, size = 40 }: { skin: string | null; name: string; size?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const c = canvas.current
    if (!c || !skin) return
    const img = new Image()
    img.onload = () => {
      const ctx = c.getContext('2d')
      if (!ctx) return
      ctx.imageSmoothingEnabled = false
      ctx.clearRect(0, 0, c.width, c.height)
      ctx.drawImage(img, 8, 8, 8, 8, 0, 0, c.width, c.height)
      ctx.drawImage(img, 40, 8, 8, 8, 0, 0, c.width, c.height)
    }
    img.src = skin
  }, [skin])

  if (!skin) {
    return (
      <div className="avatar-fallback" style={{ width: size, height: size }}>
        {name.slice(0, 1).toUpperCase()}
      </div>
    )
  }
  return <canvas ref={canvas} className="skin-head" width={size * 2} height={size * 2} style={{ width: size, height: size }} />
}
