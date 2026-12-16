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

1. Créer une base **PostgreSQL** dans le panel, et copier sa chaîne de connexion dans `DATABASE_URL`.
2. Créer un conteneur **Node.js** relié à ce dépôt GitHub.
   - Installation : `npm ci && npm run build`
   - Démarrage : `npm run db:migrate:prod && npm start`
3. Renseigner les variables d'environnement du `.env` dans le panel (pas dans le dépôt).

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
