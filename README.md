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
- **Profil du joueur** : aperçu 3D du skin (et de la cape), statistiques de jeu par serveur
- **Jeu verrouillé** sur le serveur du studio grâce au mod Buildev (voir plus bas)
- **Assistant de crash** : reconnaît les erreurs courantes (mémoire, pilotes graphiques, fichiers abîmés, mod en panne…) et explique quoi faire
- **Profils de performance** (PC modeste, Équilibré, Performant) : mémoire et réglages Java adaptés à l'ordinateur
- **Mises à jour en arrière-plan** : le modpack se télécharge pendant que le launcher est ouvert, « Jouer » est instantané
- **Zone de notification** : le launcher reste disponible près de l'horloge et prévient (mise à jour prête, serveur de nouveau en ligne, crash)
- **Discord Rich Presence** : « Joue à Buildev Studios — Sur DynastyMC » sur le profil Discord du joueur
- Console du jeu intégrée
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
| `discordClientId` | ID de l'application Discord pour Rich Presence (vide = désactivé) |
| `links` | Site web et Discord du studio (affichés dans la barre latérale s'ils sont remplis, en `https://`) |

## Discord Rich Presence

1. Va sur le [portail développeur Discord](https://discord.com/developers/applications) → **New Application**.
   Le nom de l'application est ce qui s'affiche sur le profil des joueurs (« Joue à **Buildev Studios** »).
2. Copie l'**Application ID** dans `discordClientId` de `launcher.config.json`.
3. L'icône du serveur (`icon` dans `servers.json`) est utilisée comme image. Les boutons affichés sont les
   liens `discord` et `website` du serveur.

Pour qu'un serveur s'affiche sous son propre nom (« Joue à **DynastyMC** »), crée une seconde application
et mets son ID dans `discordClientId` de ce serveur, dans `servers.json`.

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
| `color` | (optionnel) Couleur `#rrggbb` du serveur. Réservée pour plus tard : l'interface est volontairement en noir et blanc |
| `links` | (optionnel) Site et Discord du serveur, en `https://` |
| `menuLinks` | (optionnel) Jusqu'à 4 boutons ajoutés au menu Échap du jeu : `[{ "label": "Discord", "url": "https://…" }]` |
| `discordClientId` | (optionnel) Application Discord propre au serveur (« Joue à DynastyMC ») au lieu de celle du studio |
| `statsUrl` | (optionnel) API des statistiques du mod Buildev, avec `{uuid}` (ex. `http://play.dynastymc.fr:25580/stats/{uuid}`) |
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

## Le mod Buildev (NeoForge)

Le dossier `mod/` contient un mod NeoForge, **à installer côté joueur (dans le modpack) et côté serveur**.
Il est déjà inclus dans le modpack DynastyMC (`servers/dynastymc/files/mods/buildev-1.0.0.jar`).

**Chez le joueur** (le launcher lui transmet le serveur, le nom et l'icône) :
- le jeu rejoint directement le serveur : pas de menu principal, de solo, de multijoueur ni de Realms ;
- dans le menu Échap, « Se déconnecter » devient « Quitter le jeu » ;
- après une déconnexion ou une expulsion, un écran propose seulement « Se reconnecter », « Options » ou « Quitter » ;
- la fenêtre du jeu porte le nom et l'icône du serveur ;
- le menu Échap affiche les liens `menuLinks` du serveur (Discord, site, boutique…).

L'**écran de chargement** du jeu est remplacé par un fond noir avec le logo Buildev Studios en grand, au centre
(sans barres de progression ni textes). Le mod prolonge cet écran pendant la **connexion au serveur et le
chargement du terrain** : même logo, au même endroit, avec l'étape en cours en dessous (« CONNEXION AU SERVEUR »,
« CHARGEMENT DU TERRAIN »…, police Montserrat) et une fine barre animée. Les voyages par portail gardent
l'animation de Minecraft. L'écran rouge de Mojang (rechargement des ressources : pack de ressources du
serveur, changement de langue, F3+T…) est lui aussi remplacé par le fond noir et le logo Buildev. Le launcher écrit pour cela un thème NeoForge dans `config/fml/` avant chaque lancement. La police Montserrat est
sous licence SIL Open Font License (incluse dans le mod).

**Sur le serveur** (Arclight/NeoForge), mets le même fichier dans le dossier `mods/` du serveur. Au premier
démarrage, il crée `config/buildev-server.properties` :

| Réglage | Par défaut | Rôle |
| --- | --- | --- |
| `require-mod` | `true` | Refuse les joueurs qui n'ont pas le mod, donc qui ne passent pas par le launcher |
| `stats.enabled` | `true` | Publie les statistiques des joueurs pour le launcher |
| `stats.port` | `25580` | Port de l'API des statistiques (**à ouvrir** dans le pare-feu / chez l'hébergeur) |

L'adresse de l'API se déclare dans `servers/servers.json` (`statsUrl`), par exemple
`http://play.dynastymc.fr:25580/stats/{uuid}`. L'API est en lecture seule et ne donne que des statistiques
de jeu (temps de jeu, morts, éliminations, blocs minés, distance, sauts).

### Interface des royaumes et des villes (Towny)

Le mod ajoute une interface plein écran, sobre, en noir et blanc, pour les royaumes (nations) et les villes
de **Towny**. Elle s'ouvre avec la touche **K** (modifiable dans les contrôles), ou avec les commandes
**`/royaumes`** et **`/villes`**.

- **Accueil** : ta ville, ton royaume, ton solde, tes invitations (accepter / refuser) et les actions utiles
  (fonder une ville ou un royaume, aller à ta ville, quitter…), plus les chiffres du monde.
- **Royaumes** et **Villes** : listes avec recherche (il suffit de taper au clavier) et tri (population,
  taille, nom).
- **Fiches** : roi ou maire, capitale, date de fondation, trésor, statut, description, villes du royaume,
  alliés et ennemis, habitants, point de téléportation… et les boutons pour **rejoindre**, **quitter**,
  **se téléporter**, faire entrer sa ville dans un royaume. Chaque action demande une confirmation.
- Le résultat de chaque action (et les messages de Towny) s'affiche en notification dans l'interface.

Les boutons exécutent **les vraies commandes Towny au nom du joueur** : les permissions, les coûts et les
règles de Towny s'appliquent donc normalement. Au premier démarrage du serveur, le mod crée
`config/buildev-kingdoms.properties` :

| Réglage | Par défaut | Rôle |
| --- | --- | --- |
| `enabled` | `true` | Active l'interface |
| `provider` | `auto` | `auto` (Towny s'il est installé), `towny`, `demo` (royaumes fictifs pour tester sans Towny), `none` |
| `command.*` | commandes Towny | Commande lancée pour chaque bouton (`{name}` = ville ou royaume visé), ex. `command.town_join=town join {name}` |

> À vérifier sur ton serveur : les commandes par défaut sont celles de Towny (`town join`, `nation join`,
> `invite accept`…). Si ta version de Towny ou tes alias diffèrent, adapte les lignes `command.*`.
> Le mode `demo` permet de voir l'interface sans Towny (ses données sont dans `config/buildev-kingdoms-demo.json`).

Pour recompiler le mod (Java 21) :

```bash
cd mod
```

```bash
./gradlew build
```

Le fichier produit est `mod/build/libs/buildev-<version>.jar`. La CI le construit aussi à chaque modification
(artefact **buildev-mod** dans l'onglet Actions).

> La version de NeoForge du modpack (`loader.version`) doit correspondre à celle de ton serveur Arclight.

---

## Publier le launcher (et le mettre à jour chez les joueurs)

1. Change `version` dans `package.json` (par exemple `0.2.0` → `0.3.0`).
2. Pousse la modification sur `main`.

C'est tout : le workflow **Release** (onglet Actions) construit les installeurs Windows (`.exe`), macOS (`.dmg`)
et Linux (`.AppImage`), puis publie une Release GitHub `v0.3.0`. Les autres modifications (modpack, actualités,
serveurs…) ne déclenchent pas de publication. Il peut aussi être lancé à la main depuis l'onglet Actions
(« Run workflow »). Si la Release existe déjà, il ne fait rien.

**Mise à jour automatique** : à chaque démarrage, l'écran de chargement du launcher vérifie la dernière Release
GitHub. S'il existe une version plus récente, il la télécharge (progression affichée), l'installe sans assistant
et redémarre tout seul sur la nouvelle version. Sans connexion, ou si GitHub ne répond pas en 10 secondes, le
launcher démarre normalement. Si une version sort pendant qu'il est ouvert, elle se télécharge en arrière-plan :
un bandeau propose de redémarrer, et elle s'installe de toute façon à la fermeture.

> Sur macOS, la mise à jour automatique exige une application signée (certificat Apple) : sans signature,
> les joueurs Mac doivent télécharger la nouvelle version à la main. Windows et Linux ne sont pas concernés.

Pour construire en local : `npm run dist:win`, `npm run dist:mac` ou `npm run dist:linux` (résultat dans `dist/`).

**Signature du code** : sans certificat, Windows affiche un avertissement SmartScreen au premier lancement
(« Informations complémentaires » → « Exécuter quand même »). Sous Windows 11 avec **Smart App Control**
activé, une application non signée est bloquée sans possibilité de passer outre.

Sur macOS, l'application est signée « ad-hoc » (sans certificat Apple). Au premier lancement, macOS indique
qu'il ne peut pas vérifier l'application : ouvre **Réglages Système → Confidentialité et sécurité**, puis
**« Ouvrir quand même »** en bas de la page (sur les anciennes versions de macOS : clic droit sur l'app → « Ouvrir »).
Si macOS dit encore que l'application est « endommagée », cette commande dans le Terminal la débloque :

```bash
xattr -cr "/Applications/Buildev Studios Launcher.app"
```

---

## Personnaliser l'apparence

- Couleurs et animations : variables et réglages en haut de `src/renderer/src/styles.css` (noir et blanc ;
  les animations sont désactivées si le système demande de réduire les animations)
- Logo du studio : `src/renderer/src/assets/buildev-mark.png` (monogramme) et `buildev-wordmark.png` (logo complet)
- Icône de l'application : `build/icon.png` et `resources/icon.png` (1024×1024)
- Logo de l'écran de chargement du jeu : `resources/loading-logo.png` (blanc, fond transparent)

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
