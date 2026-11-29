import { useEffect, useRef, useState } from 'react'
import { IdleAnimation, SkinViewer as Viewer, WalkingAnimation } from 'skinview3d'
import type { SkinInfo } from '../../../shared/ipc'

interface Props {
  skin: SkinInfo
  width: number
  height: number
  walking: boolean
}

/**
 * Aperçu 3D du skin : rotation à la souris, animation de marche ou de repos.
 * Si la 3D (WebGL) n'est pas disponible sur l'ordinateur, le skin est affiché à plat, de face.
 */
export default function SkinViewer(props: Props) {
  const [webglFailed, setWebglFailed] = useState(false)
  if (webglFailed) return <FlatSkin skin={props.skin} height={props.height} />
  return <Skin3D {...props} onFail={() => setWebglFailed(true)} />
}

function Skin3D({ skin, width, height, walking, onFail }: Props & { onFail: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const viewer = useRef<Viewer | null>(null)

  useEffect(() => {
    if (!canvas.current) return
    let v: Viewer
    try {
      v = new Viewer({ canvas: canvas.current, width, height, zoom: 0.85, fov: 45 })
    } catch {
      onFail()
      return
    }
    v.autoRotate = true
    v.autoRotateSpeed = 0.6
    v.controls.enableZoom = false
    v.controls.enablePan = false
    v.globalLight.intensity = 3
    v.cameraLight.intensity = 0.6
    viewer.current = v
    return () => {
      v.dispose()
      viewer.current = null
    }
  }, [])

  useEffect(() => {
    viewer.current?.setSize(width, height)
  }, [width, height])

  useEffect(() => {
    const v = viewer.current
    if (!v) return
    if (skin.skin) v.loadSkin(skin.skin, { model: skin.slim ? 'slim' : 'default' })
    else v.resetSkin()
    if (skin.cape) v.loadCape(skin.cape)
    else v.resetCape()
  }, [skin.skin, skin.slim, skin.cape])

  useEffect(() => {
    const v = viewer.current
    if (!v) return
    v.animation = walking ? new WalkingAnimation() : new IdleAnimation()
    if (v.animation instanceof WalkingAnimation) v.animation.speed = 0.7
  }, [walking])

  return <canvas ref={canvas} className="skin-canvas" />
}

/** Vue de face en 2D (repli sans WebGL), couches de vêtements comprises. */
function FlatSkin({ skin, height }: { skin: SkinInfo; height: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const scale = Math.floor((height * 0.82) / 32)

  useEffect(() => {
    const c = canvas.current
    if (!c || !skin.skin) return
    const img = new Image()
    img.onload = () => {
      const ctx = c.getContext('2d')
      if (!ctx) return
      ctx.imageSmoothingEnabled = false
      ctx.clearRect(0, 0, c.width, c.height)
      const modern = img.height >= 64
      const arm = skin.slim ? 3 : 4
      const ox = (16 - (8 + arm * 2)) / 2 // centrage horizontal
      // [sx, sy, w, h, dx, dy] en pixels de skin ; le joueur regarde vers nous.
      const parts: number[][] = [
        [8, 8, 8, 8, arm, 0], // tête
        [20, 20, 8, 12, arm, 8], // corps
        [44, 20, arm, 12, 0, 8], // bras droit (à gauche à l'écran)
        modern ? [36, 52, arm, 12, arm + 8, 8] : [44, 20, arm, 12, arm + 8, 8], // bras gauche
        [4, 20, 4, 12, arm, 20], // jambe droite
        modern ? [20, 52, 4, 12, arm + 4, 20] : [4, 20, 4, 12, arm + 4, 20] // jambe gauche
      ]
      const overlays: number[][] = modern
        ? [
            [40, 8, 8, 8, arm, 0],
            [20, 36, 8, 12, arm, 8],
            [44, 36, arm, 12, 0, 8],
            [52, 52, arm, 12, arm + 8, 8],
            [4, 36, 4, 12, arm, 20],
            [4, 52, 4, 12, arm + 4, 20]
          ]
        : [[40, 8, 8, 8, arm, 0]]
      for (const [sx, sy, w, h, dx, dy] of [...parts, ...overlays]) {
        ctx.drawImage(img, sx, sy, w, h, (dx + ox) * scale, dy * scale, w * scale, h * scale)
      }
    }
    img.src = skin.skin
  }, [skin.skin, skin.slim, scale])

  return <canvas ref={canvas} className="skin-flat" width={16 * scale} height={32 * scale} />
}
