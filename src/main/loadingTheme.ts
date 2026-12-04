import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileSize } from '../core/http'
import type { ServerEntry } from '../core/servers'

const THEME_ID = 'buildev'

/** Mélange une couleur d'accent avec le noir pour obtenir un fond sombre teinté. */
export function darkTint(hex: string | undefined, amount = 0.14): string {
  const base = [10, 10, 10]
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return '#0a0a0a'
  const n = parseInt(hex.slice(1), 16)
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  return `#${c.map((v, i) => Math.round(base[i] + (v - base[i]) * amount).toString(16).padStart(2, '0')).join('')}`
}

/**
 * Écran de chargement personnalisé : NeoForge lit un thème dans config/fml/theme-<id>.json.
 * On part du thème NeoForge et on remplace les couleurs et le renard par le logo Buildev Studios
 * (blanc, fond transparent), avec le nom du serveur au-dessus.
 */
export function buildTheme(server: ServerEntry, files: { studioLogo: boolean; serverIcon: boolean }): unknown {
  // Chaque élément redéfini doit garder son type, même pour être masqué.
  const decoration: Record<string, unknown> = { fox: { type: 'image', visible: false } }
  if (files.studioLogo) {
    decoration.studioLogo = {
      type: 'image',
      texture: {
        resource: 'buildev-logo.png',
        scaling: { type: 'stretch', width: 160, height: 50, linearScaling: true }
      },
      visible: true,
      maintainAspectRatio: true,
      right: 16.0,
      bottom: '1.0rem',
      centerHorizontally: false,
      centerVertically: false,
      font: 'default'
    }
  }
  decoration.serverName = {
    type: 'label',
    text: files.studioLogo ? server.name : `${server.name} - Buildev Studios`, // la police de NeoForge n'a pas le « · »
    visible: true,
    maintainAspectRatio: true,
    // Au-dessus du logo, en bas à droite (le haut de l'écran est occupé par la jauge de mémoire).
    right: 16.0,
    bottom: files.studioLogo ? 86.0 : 36.0,
    centerHorizontally: false,
    centerVertically: false,
    font: 'default'
  }
  return {
    version: 1,
    extends: 'builtin:default',
    ...(files.serverIcon ? { windowIcon: 'buildev-icon.png' } : {}),
    colorScheme: {
      screenBackground: darkTint(server.color),
      text: '#ffffff'
    },
    loadingScreen: { decoration }
  }
}

/** Active le thème dans config/fml.toml sans toucher aux autres réglages de NeoForge. */
export function withThemeSetting(toml: string): string {
  const line = `earlyLoadingScreenTheme = "${THEME_ID}"`
  if (/^\s*earlyLoadingScreenTheme\s*=.*$/m.test(toml)) return toml.replace(/^\s*earlyLoadingScreenTheme\s*=.*$/m, line)
  return `${toml.replace(/\s*$/, '')}${toml.trim() ? '\n' : ''}${line}\n`
}

/** Logo Buildev Studios (blanc, fond transparent) livré avec le launcher. */
const studioLogoPath = () => join(__dirname, '../../resources/loading-logo.png')

export async function writeLoadingTheme(gameDir: string, server: ServerEntry, iconPath?: string): Promise<void> {
  const configDir = join(gameDir, 'config')
  const fmlDir = join(configDir, 'fml')
  await mkdir(fmlDir, { recursive: true })
  const files = { studioLogo: false, serverIcon: false }
  if ((await fileSize(studioLogoPath())) !== null) {
    await copyFile(studioLogoPath(), join(fmlDir, 'buildev-logo.png'))
    files.studioLogo = true
  }
  if (iconPath && (await fileSize(iconPath)) !== null) {
    await copyFile(iconPath, join(fmlDir, 'buildev-icon.png'))
    files.serverIcon = true
  }
  await writeFile(join(fmlDir, `theme-${THEME_ID}.json`), JSON.stringify(buildTheme(server, files), null, 2))
  const tomlPath = join(configDir, 'fml.toml')
  const current = await readFile(tomlPath, 'utf8').catch(() => '')
  const next = withThemeSetting(current)
  if (next !== current) await writeFile(tomlPath, next)
}
