import { app } from 'electron'
import { readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { totalmem } from 'node:os'
import { dirname, join } from 'node:path'
import type { Settings } from '../shared/ipc'

const file = () => join(app.getPath('userData'), 'settings.json')

export function defaultMemoryMb(): number {
  // 4 Go par défaut, sans dépasser la moitié de la RAM de la machine.
  const half = Math.floor(totalmem() / 1024 / 1024 / 2)
  return Math.max(1024, Math.min(4096, Math.floor(half / 256) * 256))
}

function defaults(): Settings {
  return {
    memoryMb: defaultMemoryMb(),
    jvmArgs: '',
    width: 1280,
    height: 720,
    fullscreen: false,
    autoConnect: true,
    onLaunch: 'hide',
    javaPath: '',
    selectedServer: ''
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
  const totalMb = Math.floor(totalmem() / 1024 / 1024)
  next.memoryMb = Math.max(1024, Math.min(next.memoryMb, totalMb - 512))
  next.width = Math.max(320, Math.round(next.width))
  next.height = Math.max(240, Math.round(next.height))
  if (!['hide', 'minimize', 'keep'].includes(next.onLaunch)) next.onLaunch = 'hide'
  cache = next
  await mkdir(dirname(file()), { recursive: true })
  await writeFile(file(), JSON.stringify(next, null, 2))
  return next
}
