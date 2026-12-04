/**
 * Assistant de crash : reconnaît les erreurs courantes dans les logs du jeu
 * et les explique simplement, avec l'action à faire.
 */

export type CrashAction = 'repair' | 'settings' | 'console' | 'drivers'

export interface CrashDiagnosis {
  id: string
  title: string
  explanation: string
  actions: CrashAction[]
  /** Ligne du log qui a permis le diagnostic. */
  evidence?: string
}

interface Rule {
  id: string
  pattern: RegExp
  title: string
  explanation: string | ((m: RegExpMatchArray) => string)
  actions: CrashAction[]
}

// Les règles les plus précises en premier.
const RULES: Rule[] = [
  {
    id: 'jvm_option',
    pattern: /Unrecognized VM option '([^']+)'|Error: Could not create the Java Virtual Machine|Invalid maximum heap size|Improperly specified VM option/,
    title: 'Argument Java invalide',
    explanation: (m) =>
      `Java a refusé un des arguments de lancement${m[1] ? ` (« ${m[1]} »)` : ''}. Vérifie les « Arguments Java supplémentaires » dans les réglages, ou vide ce champ.`,
    actions: ['settings']
  },
  {
    id: 'heap_reserve',
    pattern: /Could not reserve enough space for (?:object heap|\d+KB object heap)|There is insufficient memory for the Java Runtime Environment/,
    title: 'Pas assez de mémoire disponible',
    explanation:
      "L'ordinateur n'a pas assez de mémoire libre pour la quantité allouée au jeu. Baisse la mémoire dans les réglages (ou choisis le profil « PC modeste ») et ferme les autres applications.",
    actions: ['settings']
  },
  {
    id: 'out_of_memory',
    pattern: /java\.lang\.OutOfMemoryError(?:: ([^\n]+))?/,
    title: 'Le jeu a manqué de mémoire',
    explanation:
      "Minecraft a utilisé toute la mémoire qui lui était allouée. Augmente la mémoire dans les réglages (6 Go conseillés pour ce modpack si ton ordinateur le permet).",
    actions: ['settings']
  },
  {
    id: 'java_version',
    pattern: /UnsupportedClassVersionError|has been compiled by a more recent version of the Java Runtime|Unsupported class file major version/,
    title: 'Mauvaise version de Java',
    explanation:
      "Le jeu a démarré avec une version de Java incompatible. Si tu as indiqué un « Java personnalisé » dans les réglages, vide ce champ pour utiliser le Java fourni par le launcher.",
    actions: ['settings']
  },
  {
    id: 'graphics_driver',
    pattern:
      /Pixel format not accelerated|GLFW error 65542|WGL: The driver does not appear to support OpenGL|No OpenGL context|Failed to create the GLFW window|Couldn't set pixel format|EXCEPTION_ACCESS_VIOLATION[\s\S]{0,4000}(?:atio6axx|atioglxx|nvoglv|ig\d+icd|ig9icd)|OpenGL [\d.]+ (?:is )?not supported|GL_ARB_\w+ is not supported/,
    title: 'Problème de carte graphique',
    explanation:
      "Les pilotes de ta carte graphique sont trop anciens ou mal installés. Mets-les à jour depuis le site du fabricant (NVIDIA, AMD ou Intel), puis relance le jeu. Sur un PC portable, vérifie que le jeu utilise la carte graphique dédiée.",
    actions: ['drivers']
  },
  {
    id: 'corrupted_files',
    pattern: /java\.util\.zip\.ZipException|invalid LOC header|invalid CEN header|zip END header not found|Error reading JAR|FileSystemException.*\.jar|is not a valid mod file|Mod file .* is corrupt/i,
    title: 'Fichiers du jeu abîmés',
    explanation: 'Certains fichiers du jeu sont corrompus (téléchargement interrompu, antivirus…). Lance « Vérifier et réparer les fichiers » : le launcher les retéléchargera.',
    actions: ['repair']
  },
  {
    id: 'disk_full',
    pattern: /No space left on device|There is not enough space on the disk|ENOSPC/,
    title: 'Disque plein',
    explanation: "Il n'y a plus de place sur le disque. Libère de l'espace, puis relance le jeu.",
    actions: []
  },
  {
    id: 'mod_error',
    pattern: /(?:Mod (?:File|file) |mod ')([\w.-]+)'? (?:has failed to load|failed to load)|Failed to create mod instance\. ModID: ([\w-]+)|Mixin apply for mod ([\w-]+) failed|Exception caught during firing event[\s\S]{0,200}?Mod ID: '([\w-]+)'/,
    title: 'Un mod a planté au démarrage',
    explanation: (m) => {
      const mod = m[1] ?? m[2] ?? m[3] ?? m[4]
      return `Le mod « ${mod} » n'a pas pu se charger. Lance « Vérifier et réparer les fichiers ». Si le problème continue, préviens l'équipe du serveur en leur envoyant la console.`
    },
    actions: ['repair', 'console']
  },
  {
    id: 'missing_dependency',
    pattern: /Missing or unsupported mandatory dependencies|requires .* or above, but .* is installed|Mod .* requires/,
    title: 'Mods incompatibles',
    explanation: "Il manque un mod ou une version ne correspond pas. Lance « Vérifier et réparer les fichiers » pour remettre le modpack d'origine.",
    actions: ['repair']
  }
]

/** Analyse le texte des logs (et du rapport de crash) et renvoie un diagnostic. */
export function analyzeCrash(text: string, exitCode: number | null): CrashDiagnosis {
  for (const rule of RULES) {
    const m = text.match(rule.pattern)
    if (m) {
      const start = text.lastIndexOf('\n', m.index ?? 0) + 1
      const line = text.slice(start).split(/\r?\n/)[0].trim().slice(0, 300)
      return {
        id: rule.id,
        title: rule.title,
        explanation: typeof rule.explanation === 'function' ? rule.explanation(m) : rule.explanation,
        actions: rule.actions,
        evidence: line
      }
    }
  }
  return {
    id: 'unknown',
    title: "Le jeu s'est arrêté de façon inattendue",
    explanation: `Le jeu s'est fermé avec le code ${exitCode ?? '?'}. Essaie « Vérifier et réparer les fichiers ». Si ça continue, envoie le contenu de la console à l'équipe du serveur.`,
    actions: ['repair', 'console']
  }
}
