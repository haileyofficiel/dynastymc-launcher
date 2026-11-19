/** Coordonnées Maven : groupe:artefact:version[:classifier][@extension] */
export interface MavenCoords {
  group: string
  artifact: string
  version: string
  classifier?: string
  extension: string
}

export function parseMaven(name: string): MavenCoords {
  let ext = 'jar'
  let coords = name
  const at = name.indexOf('@')
  if (at !== -1) {
    ext = name.slice(at + 1)
    coords = name.slice(0, at)
  }
  const parts = coords.split(':')
  if (parts.length < 3) throw new Error(`Nom Maven invalide : ${name}`)
  const [group, artifact, version, classifier] = parts
  return { group, artifact, version, classifier, extension: ext }
}

/** Chemin relatif du fichier dans un dépôt Maven, avec des « / ». */
export function mavenPath(name: string): string {
  const c = parseMaven(name)
  const file = `${c.artifact}-${c.version}${c.classifier ? `-${c.classifier}` : ''}.${c.extension}`
  return `${c.group.replace(/\./g, '/')}/${c.artifact}/${c.version}/${file}`
}

/** Clé d'identité d'une bibliothèque, sans la version (pour dédoublonner parent/enfant). */
export function libraryKey(name: string): string {
  const c = parseMaven(name)
  return `${c.group}:${c.artifact}${c.classifier ? `:${c.classifier}` : ''}`
}
