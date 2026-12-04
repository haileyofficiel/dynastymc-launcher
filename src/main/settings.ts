import { app } from 'electron'
import { readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { availableParallelism, totalmem } from 'node:os'
import { dirname, join } from 'node:path'
import { presetMemoryMb, suggestPreset } from '../core/performance'
import type { Settings } from '../shared/ipc'

const file = () => join(app.getPath('userData'), 'settings.json')

export const totalMemoryMb = () => Math.floor(totalmem() / 1024 / 1024)

function defaults(): Settings {
  // Profil de performance choisi selon la machine au premier lancement.
  const preset = suggestPreset(totalMemoryMb(), availableParallelism())
  return {
    perfPreset: preset,
    memoryMb: presetMemoryMb(preset, totalMemoryMb()),
    jvmArgs: '',
    width: 1280,
    height: 720,
    fullscreen: false,
    onLaunch: 'hide',
    javaPath: '',
    selectedServer: '',
    backgroundUpdates: true,
    discordPresence: true,
    closeToTray: true
  }
}

let cache: Settings | null = null

export function getSettings(): Settings {
  if (cache) return cache
  try {
    cache = { ...defaults(), ...(JSON.parse(readFileSync(file(), 'utf8')) as Partial<Settings>) }
  } catch {
    cache = defaults()
  }
  return cache
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = getSettings()
  const next: Settings = { ...current }
  // On ne garde que les clés connues, avec le bon type.
  for (const key of Object.keys(current) as (keyof Settings)[]) {
    if (key in patch && typeof patch[key] === typeof current[key]) (next as unknown as Record<string, unknown>)[key] = patch[key]
  }
  const totalMb = totalMemoryMb()
  next.memoryMb = Math.max(1024, Math.min(next.memoryMb, totalMb - 512))
  next.width = Math.max(320, Math.round(next.width))
  next.height = Math.max(240, Math.round(next.height))
  if (!['hide', 'minimize', 'keep'].includes(next.onLaunch)) next.onLaunch = 'hide'
  if (!['low', 'balanced', 'high', 'custom'].includes(next.perfPreset)) next.perfPreset = 'balanced'
  cache = next
  await mkdir(dirname(file()), { recursive: true })
  await writeFile(file(), JSON.stringify(next, null, 2))
  return next
}
