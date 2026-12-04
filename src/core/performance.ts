/**
 * Profils de performance : mémoire et réglages Java adaptés à l'ordinateur.
 */

export type PerfPreset = 'low' | 'balanced' | 'high' | 'custom'

export interface PresetInfo {
  id: Exclude<PerfPreset, 'custom'>
  label: string
  description: string
}

export const PRESETS: PresetInfo[] = [
  { id: 'low', label: 'PC modeste', description: 'Moins de mémoire, ramasse-miettes économe. Pour 8 Go de RAM ou moins.' },
  { id: 'balanced', label: 'Équilibré', description: 'Le bon choix pour la plupart des ordinateurs.' },
  { id: 'high', label: 'Performant', description: 'Plus de mémoire et ramasse-miettes à très faibles pauses. Pour 16 Go de RAM et plus.' }
]

// Réglages G1 éprouvés pour Minecraft (moins de saccades dues au ramasse-miettes).
const G1_BASE = ['-XX:+UseG1GC', '-XX:+ParallelRefProcEnabled', '-XX:MaxGCPauseMillis=200', '-XX:+DisableExplicitGC']
const G1_TUNED = [
  ...G1_BASE,
  '-XX:+UnlockExperimentalVMOptions',
  '-XX:G1NewSizePercent=30',
  '-XX:G1MaxNewSizePercent=40',
  '-XX:G1HeapRegionSize=8M',
  '-XX:G1ReservePercent=20',
  '-XX:G1MixedGCCountTarget=4',
  '-XX:InitiatingHeapOccupancyPercent=15'
]

/** Arguments Java du profil (le jeu tourne avec Java 21). */
export function presetJvmArgs(preset: PerfPreset): string[] {
  switch (preset) {
    case 'low':
      return [...G1_BASE, '-XX:G1HeapRegionSize=4M']
    case 'balanced':
      return G1_TUNED
    case 'high':
      // ZGC générationnel : pauses quasi nulles, idéal avec beaucoup de mémoire et de cœurs.
      return ['-XX:+UseZGC', '-XX:+ZGenerational', '-XX:+DisableExplicitGC']
    default:
      return []
  }
}

/** Mémoire conseillée pour un profil, selon la RAM de la machine et la recommandation du modpack. */
export function presetMemoryMb(preset: Exclude<PerfPreset, 'custom'>, totalMb: number, recommendedMb = 4096): number {
  const ceiling = Math.max(1024, Math.floor((totalMb - 2048) / 512) * 512) // on laisse ~2 Go au système
  const wanted = preset === 'low' ? Math.min(3072, recommendedMb) : preset === 'balanced' ? recommendedMb : Math.max(recommendedMb, 8192)
  return Math.max(1024, Math.min(wanted, ceiling))
}

/** Profil conseillé au premier lancement, selon la RAM et le nombre de cœurs. */
export function suggestPreset(totalMb: number, cpus: number): Exclude<PerfPreset, 'custom'> {
  if (totalMb <= 8 * 1024 || cpus <= 4) return 'low'
  if (totalMb >= 16 * 1024 && cpus >= 8) return 'high'
  return 'balanced'
}
