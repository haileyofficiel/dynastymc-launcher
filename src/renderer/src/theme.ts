import type { CSSProperties } from 'react'

/** Couleur de texte lisible (noir ou blanc) sur une couleur de fond donnée. */
export function inkFor(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return luminance > 0.4 ? '#0a0a0a' : '#ffffff'
}

/** Variables CSS d'accent pour un serveur (blanc, la couleur du studio, par défaut). */
export function accentStyle(color?: string): CSSProperties {
  const accent = color && /^#[0-9a-f]{6}$/i.test(color) ? color : '#ffffff'
  return { '--accent': accent, '--accent-ink': inkFor(accent) } as CSSProperties
}
