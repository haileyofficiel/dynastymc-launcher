# DynastyMC Launcher

Launcher Minecraft du serveur **DynastyMC**. Il installe automatiquement le jeu, Java, le mod loader
et le modpack du serveur, puis connecte directement le joueur au serveur.

- Connexion avec un **compte Microsoft** (vérifie que le joueur possède Minecraft Java Edition)
- Installation automatique de **Java** (le même que le launcher officiel), rien à installer pour le joueur
- **Fabric, Quilt, NeoForge et Forge (1.13+)**
- **Synchronisation du modpack** : mods ajoutés, mis à jour ou supprimés à chaque lancement, vérification SHA1
- Connexion automatique au serveur, statut du serveur (joueurs en ligne), actualités
- Réglages : mémoire, résolution, arguments Java, bouton « Vérifier et réparer »
- Console du jeu intégrée, détection des crashs
- Mises à jour automatiques du launcher via GitHub Releases
- Windows, macOS et Linux

---

## Démarrage rapide (développement)

Il faut [Node.js 22](https://nodejs.org/).

```bash
npm install
```

```bash
npm run dev
```

Pour tester sans compte Microsoft, un **compte hors-ligne de développement** est disponible. Il n'existe
que quand on lance le launcher depuis le code avec cette variable, jamais dans une version installée :

```bash
DYNASTY_DEV_OFFLINE=1 npm run dev
```

> Sous Windows (PowerShell) : `$env:DYNASTY_DEV_OFFLINE=1; npm run dev`

Autres variables utiles en développement uniquement :

| Variable | Rôle |
| --- | --- |
| `DYNASTY_MANIFEST_URL` | Utiliser un autre manifeste de modpack (ex. servi en local) |
| `DYNASTY_NEWS_URL` | Utiliser un autre fichier d'actualités |
| `DYNASTY_DATA_DIR` | Dossier où installer le jeu |

---

## Configuration : `launcher.config.json`

| Champ | Description |
| --- | --- |
| `name` | Nom affiché dans le launcher |
| `dataFolderName` | Nom du dossier du jeu (`%APPDATA%\.dynastymc` sous Windows, `~/.dynastymc` sous Linux, `~/Library/Application Support/dynastymc` sous macOS) |
| `modpackManifestUrl` | URL du manifeste du modpack (voir plus bas) |
| `newsUrl` | URL du fichier d'actualités (JSON) |
| `microsoftClientId` | ID de l'application Azure pour la connexion Microsoft |
| `links` | Liens Discord et site web affichés dans la barre latérale |

## Connexion Microsoft (obligatoire avant la mise en ligne)

Pour qu'un launcher tiers puisse connecter des joueurs, Mojang doit approuver ton application.
**Lance cette démarche tôt** : l'approbation peut prendre plusieurs jours.

1. Va sur le [portail Azure](https://portal.azure.com) → **Microsoft Entra ID** → **Inscriptions d'applications** → **Nouvelle inscription**.
   - Nom : `DynastyMC Launcher`
   - Types de comptes : **Comptes Microsoft personnels uniquement**
   - URI de redirection : plateforme **Client public/natif (mobile et bureau)**, valeur `https://login.live.com/oauth20_desktop.srf`
2. Copie l'**ID d'application (client)** dans `microsoftClientId` de `launcher.config.json`.
3. Dans **Authentification**, active **Autoriser les flux de clients publics**.
4. Demande l'accès à l'API Minecraft avec le formulaire de Mojang : <https://aka.ms/mce-reviewappid>
   (indique ton ID d'application). Tant que ce n'est pas approuvé, la connexion échoue après l'étape Microsoft.

Côté serveur, garde **`online-mode=true`** dans `server.properties` : seuls les joueurs connectés
avec un vrai compte pourront rejoindre.

---

## Le modpack

Le launcher lit un **manifeste** (`modpack/manifest.json`) qui décrit la version du jeu, le mod loader
et la liste des fichiers. Ne l'écris pas à la main : il est généré à partir de `modpack/modpack.json`.

### 1. Décrire le modpack : `modpack/modpack.json`

```json
{
  "version": "1.0.0",
  "minecraft": "1.21.1",
  "loader": { "type": "neoforge", "version": "21.1.267" },
  "server": { "name": "DynastyMC", "address": "play.dynastymc.fr", "port": 25565 },
  "recommendedMemoryMb": 6144,
  "managedDirs": ["mods"],
  "keepExisting": ["options.txt", "config"],
  "baseUrl": "https://raw.githubusercontent.com/haileyofficiel/dynastymc-launcher/main/modpack/files",
  "remote": [
    { "path": "mods/jei.jar", "url": "https://cdn.modrinth.com/data/.../jei-1.21.1.jar" }
  ]
}
```

| Champ | Description |
| --- | --- |
| `version` | Version du modpack (affichée dans le launcher) |
| `minecraft` | Version de Minecraft |
| `loader.type` | `vanilla`, `fabric`, `quilt`, `neoforge` ou `forge` |
| `loader.version` | Version du loader (ex. `21.1.267` pour NeoForge, `0.17.2` pour Fabric, `52.0.40` pour Forge) |
| `server` | Serveur affiché et rejoint automatiquement |
| `managedDirs` | Dossiers gérés par le launcher : **tout fichier qui n'est pas dans le modpack y est supprimé** (empêche les mods de triche ajoutés à la main) |
| `keepExisting` | Fichiers ou dossiers fournis seulement s'ils n'existent pas encore, pour ne pas écraser les réglages des joueurs |
| `baseUrl` | Adresse publique où tu héberges le dossier `modpack/files` |
| `remote` | Fichiers hébergés ailleurs (Modrinth, CurseForge…) |
| `jvmArgs` | (optionnel) Arguments Java ajoutés au lancement |

### 2. Ajouter les fichiers

- Mets les fichiers à distribuer dans `modpack/files/` en respectant l'arborescence du jeu
  (`modpack/files/mods/...`, `modpack/files/config/...`, `modpack/files/options.txt`…).
- Pour les mods publiés sur Modrinth ou CurseForge, préfère `remote` avec le lien de téléchargement officiel :
  beaucoup de licences de mods interdisent de les redistribuer depuis ton propre hébergement.

### 3. Générer le manifeste

```bash
npm run modpack
```

Le script calcule les SHA1 et les tailles, puis écrit `modpack/manifest.json`. Publie ensuite le manifeste
et les fichiers (ici, en les poussant sur la branche `main` du dépôt). Les joueurs reçoivent la mise à jour
au prochain clic sur « Jouer ».

> GitHub limite les fichiers à 100 Mo et n'est pas fait pour héberger beaucoup de gros fichiers : pour un
> gros modpack, un hébergement web classique ou un CDN est préférable. Il suffit de changer `baseUrl`
> et `modpackManifestUrl`.

### Actualités : `modpack/news.json`

```json
[
  {
    "title": "Ouverture de la saison 2",
    "date": "2026-11-15",
    "body": "Nouvelle map et nouvelles factions !",
    "image": "https://exemple.fr/image.png",
    "url": "https://dynastymc.fr/saison-2"
  }
]
```

---

## Publier le launcher

1. Mets à jour `version` dans `package.json`.
2. Crée et pousse un tag :

   ```bash
   git tag v0.2.0
   ```

   ```bash
   git push origin v0.2.0
   ```

3. GitHub Actions construit les installeurs Windows (`.exe`), macOS (`.dmg`) et Linux (`.AppImage`)
   et les ajoute à une Release GitHub.
4. Les launchers déjà installés se mettent à jour automatiquement.

Pour construire en local : `npm run dist:win`, `npm run dist:mac` ou `npm run dist:linux` (résultat dans `dist/`).

**Signature du code** : sans certificat, Windows affiche un avertissement SmartScreen au premier lancement
(« Informations complémentaires » → « Exécuter quand même ») et macOS demande un clic droit → « Ouvrir ».
Un certificat de signature de code supprime ces avertissements.

---

## Personnaliser l'apparence

- Couleurs : variables en haut de `src/renderer/src/styles.css`
- Logo : `src/renderer/src/assets/logo.svg`
- Icône de l'application : `build/icon.png` (512×512) et `resources/icon.png`

## Tests

```bash
npm test
```

Test de bout en bout du cœur du launcher (installe et lance vraiment le jeu, sans interface) :

```bash
npm run smoke -- --mc 1.21.1 --loader neoforge:21.1.267 --launch
```

## Organisation du code

```
src/core/       Cœur du launcher, sans Electron (testable seul)
  install.ts      Orchestration : version → Java → jeu → loader → modpack
  version.ts      Versions Mojang et héritage (inheritsFrom)
  libraries.ts    Bibliothèques, natives, classpath
  assets.ts       Assets du jeu
  java.ts         Java fourni par Mojang
  loaders/        Fabric/Quilt et NeoForge/Forge (exécution des « processors » de l'installeur)
  modpack.ts      Manifeste et synchronisation des fichiers
  launch.ts       Ligne de commande et lancement
  auth/           Connexion Microsoft → Xbox → Minecraft
  ping.ts         Statut du serveur (Server List Ping)
src/main/       Processus principal Electron (fenêtres, IPC, comptes, réglages, mises à jour)
src/preload/    Pont sécurisé entre Electron et l'interface
src/renderer/   Interface React
modpack/        Manifeste du modpack et actualités
scripts/        Génération du manifeste, test de lancement
```
