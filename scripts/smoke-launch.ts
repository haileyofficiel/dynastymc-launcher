/**
 * Test de bout en bout du cœur du launcher, sans Electron :
 * installe le jeu + le mod loader dans un dossier temporaire puis lance Minecraft
 * avec un compte hors-ligne (réservé au développement).
 *
 *   npm run smoke -- --dir /tmp/mc --mc 1.21.1 --loader fabric:0.17.2 [--launch] [--seconds 90]
 *   npm run smoke -- --manifest ./modpack/manifest.json --launch
 */
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { prepareGame } from '../src/core/install'
import { launchGame, redactArgs, buildLaunchArgs, type GameAccount } from '../src/core/launch'
import { validateManifest, type LoaderType, type ModpackManifest } from '../src/core/modpack'
import { offlineAccount } from '../src/core/auth/offline'
import { gamePaths } from '../src/core/paths'

const { values } = parseArgs({
  options: {
    dir: { type: 'string', default: resolve('.smoke') },
    mc: { type: 'string', default: '1.21.1' },
    loader: { type: 'string' },
    manifest: { type: 'string' },
    launch: { type: 'boolean', default: false },
    seconds: { type: 'string', default: '120' },
    verify: { type: 'string', default: 'size' }
  }
})

async function main() {
  let manifest: ModpackManifest
  if (values.manifest) {
    manifest = validateManifest(JSON.parse(await readFile(values.manifest, 'utf8')))
  } else {
    const [type, version] = (values.loader ?? 'vanilla').split(':')
    manifest = { version: 'smoke', minecraft: values.mc!, loader: { type: type as LoaderType, version }, files: [] }
  }

  const paths = gamePaths(resolve(values.dir!))
  console.log(`Dossier : ${paths.root}`)
  let lastLine = ''
  const started = Date.now()
  const prepared = await prepareGame(paths, manifest, {
    verify: values.verify as 'size' | 'hash',
    onLog: (l) => console.log(`  [installeur] ${l}`),
    onProgress: (p) => {
      const pct = p.total ? ` ${p.done}/${p.total}` : ''
      const mb = p.totalBytes ? ` ${(p.bytes! / 1e6).toFixed(1)}/${(p.totalBytes / 1e6).toFixed(1)} Mo` : ''
      const line = `[${p.phase}] ${p.label}${pct}${mb}`
      if (line !== lastLine && (p.done === p.total || !p.total || p.done! % 500 === 0)) console.log(line)
      lastLine = line
    }
  })
  console.log(`Installé en ${((Date.now() - started) / 1000).toFixed(1)} s → ${prepared.versionId}`)
  console.log(`Java : ${prepared.java}`)
  console.log(`Classpath : ${prepared.classpath.length} entrées`)

  const account: GameAccount = offlineAccount('BuildevDev')
  const opts = {
    java: prepared.java,
    version: prepared.version,
    account,
    classpath: prepared.classpath,
    gameDir: paths.game,
    assetsDir: paths.assets,
    legacyAssetsDir: prepared.legacyAssetsDir,
    librariesDir: paths.libraries,
    nativesDir: prepared.nativesDir,
    memory: { minMb: 512, maxMb: 3072 },
    launcherName: 'BuildevStudios',
    launcherVersion: 'smoke'
  }
  const args = buildLaunchArgs(opts)
  console.log('Commande :', redactArgs(args, account.accessToken).slice(-14).join(' '))
  if (!values.launch) return

  const child = await launchGame(opts)
  const seconds = Number(values.seconds)
  let sawGame = false
  const onLine = (buf: Buffer) => {
    for (const line of buf.toString().split(/\r?\n/)) {
      if (!line.trim()) continue
      console.log(`  [jeu] ${line}`)
      if (/Setting user:|Backend library|LWJGL version|Loading Minecraft|Reloading ResourceManager/i.test(line)) sawGame = true
    }
  }
  child.stdout!.on('data', onLine)
  child.stderr!.on('data', onLine)
  const timer = setTimeout(() => child.kill(), seconds * 1000)
  const code = await new Promise<number | null>((r) => child.on('close', r))
  clearTimeout(timer)
  console.log(`Jeu arrêté (code ${code}). Démarrage détecté : ${sawGame ? 'oui' : 'non'}`)
  if (!sawGame) process.exitCode = 1
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
