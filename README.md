# Anarchy Cup — Bot Discord, site & overlays

Bot Discord (TypeScript, discord.js) et site web de la ligue Paladins **Anarchy Cup** : équipes, calendrier, résultats, classement, draft, veto de maps, prédictions, overlays OBS et extension Twitch. Le site est servi par le bot lui-même et partage sa base de données.

## Installation

```bash
npm install
cp .env.example .env   # puis remplir les valeurs
npm run db:migrate     # crée les tables de la ligue dans PostgreSQL
npm run dev            # développement (redémarre à chaque modification)
```

En production :

```bash
npm run build
npm start
```

## Configuration (`.env`)

Toutes les variables sont décrites dans `.env.example`. Les principales :

| Variable | Rôle |
|---|---|
| `DISCORD_TOKEN`, `CLIENT_ID`, `GUILD_ID` | Connexion du bot à Discord |
| `DATABASE_URL` | Base PostgreSQL de la ligue |
| `ADMIN_API_TOKEN` | Clé exigée pour toute modification via l'API (tableau de bord caster) |
| `TWITCH_EXTENSION_SECRET` | Vérifie l'identité des viewers qui votent |
| `OVERLAY_PORT` | Port du serveur des overlays (3000 par défaut) |

Ne jamais publier le fichier `.env` : il est exclu par le `.gitignore`.

## Hébergement sur ecloudserv

Le conteneur Node.js d'ecloudserv installe les dépendances (`npm install`) puis lance le fichier indiqué dans **Main file**. Le fichier `start.js` s'occupe du reste : il compile le bot, met la base à jour, puis le démarre.

1. Créer une base **PostgreSQL** (serveur dédié) et copier son URL de connexion.
2. Créer un conteneur **Node.js** (image Nodejs 22).
3. Onglet **Paramètres** du conteneur : **Main file** = `start.js`, et activer le redémarrage automatique.
4. Onglet **Variables et secrets** : les variables du `.env` (dont `DATABASE_URL`), plus `TRUST_PROXY=1`. Ne pas définir `NODE_ENV=production` (la compilation a besoin des outils de développement).
5. **Projets → Nouveau projet** : dépôt `colinos10/AnarchyCup`, branche `main`, conteneur cible, déploiement automatique activé. Les champs Installation et Construction peuvent rester vides : `start.js` s'en charge au démarrage.

## Site de la ligue

Le site (dossier `web/`, React + Vite) est construit par `start.js` et servi par le bot à la racine de son adresse : accueil, matchs, classement, équipes, règlement et profil joueur (connexion Discord).

- Développement : lancer le bot (`npm run dev`), puis `npm run dev:web` et ouvrir http://localhost:5173
- Construction manuelle : `npm run build:web`
- Connexion Discord : renseigner `PUBLIC_URL` et `DISCORD_CLIENT_SECRET`, et ajouter `PUBLIC_URL/auth/discord/callback` dans le portail développeur Discord (OAuth2 → Redirects).
- Le règlement affiché se modifie dans `web/src/pages/Rules.tsx`.
- Langues : français, anglais, espagnol, portugais, russe (menu dans l'en-tête). Le texte français sert de clé : `t('Matchs')` dans le code, et sa traduction dans `web/src/locales/en.ts`, `es.ts`, `pt.ts`, `ru.ts`. Après avoir ajouté ou modifié un texte, `npm run i18n:check` liste ce qui manque. Un texte sans traduction s'affiche en français.

## Jour de match (Discord)

Renseigner `MATCH_CHANNEL_ID` (salon où le bot crée un fil privé par match). Le bot a besoin des permissions « Créer des fils privés », « Envoyer des messages dans les fils » et « Gérer les fils ».

- 24 h avant : fil privé avec les joueurs des deux équipes (`/ligue fil` pour le créer tout de suite).
- 30 → 15 min avant : check-in des capitaines (bouton « Je suis là »). Une équipe absente : les admins sont prévenus (`LEAGUE_ADMIN_ROLE_ID`).
- `/tirage` avant chaque manche : carte, 2 bans du bot, équipe qui bannit en premier. Résultat de la manche par boutons, avec les points de capture.
- POV : bouton « Mon lien POV » (lien VDO.Ninja de partage d'écran pour le joueur) et « Liens casters » (liens à mettre en source navigateur dans OBS, réservés aux admins et au rôle `CASTER_ROLE_ID`).

## Overlays

| Adresse | Contenu |
|---|---|
| `/draft/caster?key=ADMIN_API_TOKEN` | Tableau de bord caster (la clé est mémorisée après la première ouverture) |
| `/veto` | Veto de maps |
| `/rosters` | Rosters du match en cours |
| `/match` | Bandeau du match |
| `/twitch/viewer.html` | Test de l'extension Twitch |

## Structure

```
src/
  commands/     commandes slash
  events/       événements Discord
  services/     overlays, draft, veto, prédictions, équipes
  middleware/   sécurité de l'API (clé admin, JWT Twitch, limites de requêtes)
  db/           connexion PostgreSQL et migrations
  utils/        écriture sûre des fichiers JSON
db/migrations/  schéma SQL de la ligue
twitch-extension/
public/         images des champions et logos
```

## Espace admin du site

Page `/admin` (lien « Admin » dans l'en-tête), réservée aux membres du serveur Discord qui ont la permission
« Gérer le serveur » ou le rôle `LEAGUE_ADMIN_ROLE_ID` (nécessite `GUILD_ID`). On y retrouve tout ce que font
`/ligue` et les boutons du salon staff : statut de la saison, divisions, placement des équipes, calendrier,
compte à rebours, résultats forcés, forfaits, déplacement d'un match, fil Discord, rosters (rôle, capitaine,
retrait, dissolution), rangs à vérifier avec la capture, et demandes « Contacter le staff ».
Chaque action est notée dans les logs du bot avec le nom de l'admin.
