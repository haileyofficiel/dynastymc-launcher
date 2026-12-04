import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileSize } from '../core/http'
import type { ServerEntry } from '../core/servers'

const THEME_ID = 'buildev'

/**
 * Écran de chargement personnalisé : NeoForge lit un thème dans config/fml/theme-<id>.json.
 * On part du thème NeoForge et on ne garde qu'un fond noir avec le logo Buildev Studios en grand,
 * au centre : barres de progression, jauge de mémoire, textes et renard sont masqués.
 */
export function buildTheme(_server: ServerEntry, files: { studioLogo: boolean; serverIcon: boolean }): unknown {
  // Chaque décoration redéfinie doit garder son type, même pour être masquée.
  const decoration: Record<string, unknown> = {
    fox: { type: 'image', visible: false },
    version: { type: 'label', visible: false }
  }
  if (files.studioLogo) {
    decoration.studioLogo = {
      type: 'image',
      texture: {
        resource: 'buildev-logo.png',
        scaling: { type: 'stretch', width: 400, height: 126, linearScaling: true }
      },
      visible: true,
      maintainAspectRatio: true,
      centerHorizontally: true,
      centerVertically: true,
      font: 'default'
    }
  }
  return {
    version: 1,
    extends: 'builtin:default',
    ...(files.serverIcon ? { windowIcon: 'buildev-icon.png' } : {}),
    colorScheme: {
      screenBackground: '#000000',
      text: '#ffffff'
    },
    loadingScreen: {
      performance: { visible: false },
      progressBars: { visible: false },
      startupLog: { visible: false },
      mojangLogo: { visible: false },
      decoration
    }
  }
}

/** Active le thème dans config/fml.toml sans toucher aux autres réglages de NeoForge. */
export function withThemeSetting(toml: string): string {
  const setting = `earlyLoadingScreenTheme = "${THEME_ID}"`
  // On garde les fins de ligne du fichier (\r\n sous Windows, \n ailleurs).
  const eol = toml.includes('\r\n') ? '\r\n' : '\n'
  // Découper aussi sur les \r isolés répare les fichiers abîmés par une ancienne version du launcher,
  // où le réglage s'était retrouvé collé au commentaire précédent.
  const lines = toml.split(/\r\n|\r|\n/)
  if (lines.length && lines[lines.length - 1] === '') lines.pop()
  let found = false
  const out = lines.map((line) => {
    if (/^[ \t]*earlyLoadingScreenTheme[ \t]*=/.test(line)) {
      found = true
      return setting
    }
    return line
  })
  if (!found) out.push(setting)
  return out.join(eol) + eol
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
