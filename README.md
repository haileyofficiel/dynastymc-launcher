# Buildev Studios Launcher

Launcher Minecraft de **Buildev Studios**. Le joueur choisit un serveur du studio (DynastyMC,
et les suivants), et le launcher installe automatiquement le jeu, Java, le mod loader et le modpack
de ce serveur, puis l'y connecte directement.

- **Plusieurs serveurs** : chaque serveur a sa page, sa couleur, son modpack, ses actualités et son propre
  dossier de jeu. Ajouter un serveur ne demande **pas** de nouvelle version du launcher.
- Connexion avec un **compte Microsoft** (vérifie que le joueur possède Minecraft Java Edition)
- Installation automatique de **Java**, rien à installer pour le joueur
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
BUILDEV_DEV_OFFLINE=1 npm run dev
```

> Sous Windows (PowerShell) : `$env:BUILDEV_DEV_OFFLINE=1; npm run dev`

Autres variables utiles en développement uniquement :

| Variable | Rôle |
| --- | --- |
| `BUILDEV_SERVERS_URL` | Utiliser une autre liste de serveurs (ex. servie en local) |
| `BUILDEV_DATA_DIR` | Dossier où installer le jeu |

---

## Configuration : `launcher.config.json`

| Champ | Description |
| --- | --- |
| `name` | Nom affiché dans le launcher |
| `dataFolderName` | Nom du dossier du jeu (`%APPDATA%\.buildevstudios` sous Windows, `~/.buildevstudios` sous Linux, `~/Library/Application Support/buildevstudios` sous macOS) |
| `serversUrl` | URL de la liste des serveurs (`servers/servers.json`) |
| `microsoftClientId` | ID de l'application Azure pour la connexion Microsoft |
| `links` | Site web et Discord du studio (affichés dans la barre latérale s'ils sont remplis, en `https://`) |

## Connexion Microsoft (obligatoire avant la mise en ligne)

Pour qu'un launcher tiers puisse connecter des joueurs, Mojang doit approuver ton application.
**Lance cette démarche tôt** : l'approbation peut prendre plusieurs jours.

1. Va sur le [portail Azure](https://portal.azure.com) → **Microsoft Entra ID** → **Inscriptions d'applications** → **Nouvelle inscription**.
   - Types de comptes : **Comptes Microsoft personnels uniquement**
   - URI de redirection : plateforme **Client public/natif (mobile et bureau)**, valeur `https://login.live.com/oauth20_desktop.srf`
2. Copie l'**ID d'application (client)** dans `microsoftClientId` de `launcher.config.json`.
3. Dans **Authentification**, active **Autoriser les flux de clients publics**.
4. Demande l'accès à l'API Minecraft avec le formulaire de Mojang : <https://aka.ms/mce-reviewappid>.
   Tant que ce n'est pas approuvé, la connexion échoue après l'étape Microsoft.

> Erreur « Property api.requestedAccessTokenVersion is invalid » en changeant le type de comptes :
> dans **Manifeste**, mets `"requestedAccessTokenVersion": 2`, enregistre, puis recommence.

Sur chaque serveur, garde **`online-mode=true`** dans `server.properties` : seuls les joueurs connectés
avec un vrai compte pourront rejoindre.

---

## Les serveurs

Tout se trouve dans le dossier `servers/` :

```
servers/
  servers.json            Liste des serveurs affichés dans le launcher
  dynastymc/
    modpack.json          Description du modpack (à modifier)
    manifest.json         Généré par « npm run modpack -- dynastymc »
    news.json             Actualités du serveur
    icon.png              Icône (256×256)
    files/                Fichiers distribués (mods, config, options.txt…)
```

### `servers/servers.json`

```json
{
  "servers": [
    {
      "id": "dynastymc",
      "name": "DynastyMC",
      "description": "Le serveur moddé de Buildev Studios.",
      "manifestUrl": "https://…/servers/dynastymc/manifest.json",
      "newsUrl": "https://…/servers/dynastymc/news.json",
      "icon": "https://…/servers/dynastymc/icon.png",
      "background": "https://…/servers/dynastymc/fond.jpg",
      "color": "#e8b64c",
      "links": { "website": "https://…", "discord": "https://discord.gg/…" }
    }
  ]
}
```

| Champ | Description |
| --- | --- |
| `id` | Identifiant technique (minuscules, chiffres, `-`, `_`). Il donne le nom du dossier de jeu du serveur : **ne le change plus ensuite** |
| `name`, `description` | Affichés sur la page du serveur |
| `manifestUrl` | Manifeste du modpack du serveur |
| `newsUrl` | (optionnel) Actualités du serveur |
| `icon` | (optionnel) Icône carrée ; sinon l'initiale du serveur sur sa couleur |
| `background` | (optionnel) Image de fond de la page du serveur |
| `color` | (optionnel) Couleur d'accent `#rrggbb` (page du serveur et bouton « Jouer ») ; blanc par défaut |
| `links` | (optionnel) Site et Discord du serveur, en `https://` |
| `hidden` | (optionnel) `true` pour masquer le serveur sans le supprimer |

### Ajouter un serveur

1. Copie `servers/dynastymc/` vers `servers/<nouveau-serveur>/` et adapte `modpack.json`, `news.json`, `icon.png`.
2. Génère son manifeste : `npm run modpack -- <nouveau-serveur>`.
3. Ajoute une entrée dans `servers/servers.json`.
4. Publie (push sur `main`). Le serveur apparaît dans tous les launchers au prochain démarrage.

Les fichiers lourds du jeu (bibliothèques, assets, Java) sont partagés entre les serveurs ; chaque serveur
a son propre dossier de jeu (`instances/<id>`), donc mondes, mods et réglages restent séparés.

### Le modpack d'un serveur : `servers/<id>/modpack.json`

```json
{
  "version": "1.0.0",
  "minecraft": "1.21.1",
  "loader": { "type": "neoforge", "version": "21.1.267" },
  "server": { "name": "DynastyMC", "address": "play.dynastymc.fr", "port": 25565 },
  "recommendedMemoryMb": 6144,
  "managedDirs": ["mods"],
  "keepExisting": ["options.txt", "config"],
  "baseUrl": "https://raw.githubusercontent.com/haileyofficiel/dynastymc-launcher/main/servers/dynastymc/files",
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
| `loader.version` | Version du loader (ex. `21.1.267` pour NeoForge, `0.17.2` pour Fabric) |
| `server` | Adresse du serveur Minecraft, rejoint automatiquement au lancement |
| `managedDirs` | Dossiers gérés par le launcher : **tout fichier qui n'est pas dans le modpack y est supprimé** (empêche les mods de triche ajoutés à la main) |
| `keepExisting` | Fichiers ou dossiers fournis seulement s'ils n'existent pas encore, pour ne pas écraser les réglages des joueurs |
| `baseUrl` | Adresse publique du dossier `files/` du serveur |
| `remote` | Fichiers hébergés ailleurs (Modrinth, CurseForge…) |
| `jvmArgs` | (optionnel) Arguments Java ajoutés au lancement |

Mets les fichiers à distribuer dans `servers/<id>/files/` en respectant l'arborescence du jeu, puis :

```bash
npm run modpack -- dynastymc
```

Le script calcule les SHA1 et les tailles et écrit `servers/dynastymc/manifest.json`.

> Pour les mods publiés sur Modrinth ou CurseForge, préfère `remote` avec le lien officiel :
> beaucoup de licences de mods interdisent de les redistribuer depuis ton propre hébergement.
> GitHub limite aussi les fichiers à 100 Mo : pour un gros modpack, un hébergement web ou un CDN est préférable.

### Actualités : `servers/<id>/news.json`

```json
[
  {
    "title": "Ouverture de la saison 2",
    "date": "2026-11-15",
    "body": "Nouvelle map et nouvelles factions !",
    "image": "https://exemple.fr/image.png",
    "url": "https://exemple.fr/saison-2"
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

---

## Personnaliser l'apparence

- Couleurs : variables en haut de `src/renderer/src/styles.css`
- Logo du studio : `src/renderer/src/assets/buildev-mark.png` (monogramme) et `buildev-wordmark.png` (logo complet)
- Icône de l'application : `build/icon.png` et `resources/icon.png` (1024×1024)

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
  servers.ts      Liste des serveurs du studio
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
servers/        Liste des serveurs, modpacks et actualités
scripts/        Génération des manifestes, test de lancement
```
