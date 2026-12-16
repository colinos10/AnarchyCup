# Anarchy Cup — Bot Discord & overlays

Bot Discord (TypeScript, discord.js) de la ligue Paladins **Anarchy Cup** : équipes, draft, veto de maps, prédictions, overlays OBS et extension Twitch.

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

## Overlays

| Adresse | Contenu |
|---|---|
| `/draft/caster?key=ADMIN_API_TOKEN` | Tableau de bord caster (la clé est mémorisée après la première ouverture) |
| `/veto` | Veto de maps |
| `/bracket` | Arbre du tournoi |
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
