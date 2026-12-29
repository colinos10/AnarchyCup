import express from 'express';
import path from 'path';
import { mapbanRouter } from './mapban.service.js';
import { draftRouter, setDraftTeamDataProvider } from './draft.service.js';
import { teamsRouter, teamsService } from './teams.service.js';
import { matchRouter } from './match.service.js';
import { predictionRouter } from './prediction.service.js';
import { leagueRouter } from './league-api.service.js';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { authRouter } from '../web/auth.router.js';
import { siteApiRouter } from '../web/site-api.router.js';
import { loadSiteUser, purgeExpiredSessions } from '../web/session.js';
import { requireAdminForWrites } from '../middleware/auth.js';
import { apiLimiter, voteLimiter, streamLimiter } from '../middleware/rate-limit.js';

const app = express();
// Sur ecloudserv, la plateforme impose le port via la variable PORT
// PORT ou SERVER_PORT (port attribué par ecloudserv / Pterodactyl), sinon OVERLAY_PORT, sinon 3000
const PORT = parseInt(process.env.PORT || process.env.SERVER_PORT || process.env.OVERLAY_PORT || '3000', 10);

// ==========================================
// 🌐 MIDDLEWARES
// ==========================================

// CORS permissif (nécessaire pour l'iFrame de l'extension Twitch et OBS Studio)
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// Parsers
// Corps JSON : 200 ko max, sauf l'envoi de captures d'écran du site (3 Mo)
const jsonSmall = express.json({ limit: '200kb' });
const jsonUpload = express.json({ limit: '3mb' });
app.use((req, res, next) => (req.path === '/api/site/uploads' ? jsonUpload : jsonSmall)(req, res, next));
app.use(express.urlencoded({ extended: true, limit: '200kb' }));

// Derrière un tunnel (Cloudflare, ngrok) qui tourne sur la même machine, l'IP réelle du viewer
// arrive dans X-Forwarded-For. 'loopback' ne fait confiance qu'à un proxy local.
// Si ton proxy est sur une autre machine, mets TRUST_PROXY=1 dans le .env.
app.set('trust proxy', process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY : 'loopback');

// 🚦 Limites de requêtes (les overlays OBS en local et le caster ne sont pas concernés)
app.use('/api/prediction/vote', voteLimiter);
app.use(['/api/prediction-stream', '/api/draft-stream', '/api/veto-stream'], streamLimiter);
app.use('/api', apiLimiter);

// 🔐 Toute écriture sur /api exige le token admin (sauf le vote viewer, vérifié par JWT Twitch)
app.use(requireAdminForWrites);

// 👤 Joueur connecté au site (cookie de session), disponible dans req.siteUser
app.use(['/api/site', '/auth'], loadSiteUser);
setInterval(purgeExpiredSessions, 6 * 60 * 60 * 1000).unref();

// ==========================================
// 📁 DISTRIBUTION DES FICHIERS STATIQUES
// ==========================================
app.use(express.static(path.join(process.cwd(), 'public')));
// Captures d'écran envoyées depuis le site (déclarations de score)
app.use('/uploads', express.static(path.join(process.cwd(), 'data', 'uploads'), { maxAge: '7d', index: false }));
app.use('/logos', express.static(path.join(process.cwd(), 'public', 'logos')));
app.use('/champions', express.static(path.join(process.cwd(), 'public', 'champions')));
app.use('/twitch', express.static(path.join(process.cwd(), 'twitch-extension')));

// ==========================================
// 🔗 LIAISONS INTER-SERVICES
// ==========================================
// Fourniture des rosters d'équipes au service de Champion Draft
setDraftTeamDataProvider(() => {
  return teamsService.getAllTeams();
});

// ==========================================
// 🛣️ ROUTES & SOUS-SERVICES MODULAIRES
// ==========================================
app.use(mapbanRouter);
app.use(draftRouter);
app.use(teamsRouter);
app.use(matchRouter);
app.use(predictionRouter);
app.use(leagueRouter);
app.use(authRouter);
app.use(siteApiRouter);

// ==========================================
// 🖥️ SITE DE LA LIGUE (web/dist, construit par « npm run build:web »)
// Les overlays (/veto, /rosters, /match, /draft/caster…) sont déclarés avant
// et restent prioritaires ; tout le reste affiche le site.
// ==========================================
// On cherche le site à côté du code compilé (dist/services → ../../web/dist) puis dans le dossier courant
const WEB_DIR_CANDIDATES = [
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'web', 'dist'),
  path.join(process.cwd(), 'web', 'dist')
];
function webDir(): string {
  return WEB_DIR_CANDIDATES.find((d) => fs.existsSync(path.join(d, 'index.html'))) || WEB_DIR_CANDIDATES[0];
}
app.use((req, res, next) => express.static(webDir(), { index: false, maxAge: '1h' })(req, res, next));
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path.startsWith('/auth/')) return next();
  const indexFile = path.join(webDir(), 'index.html');
  if (!fs.existsSync(indexFile)) {
    return res.status(503).send('Le site n\'est pas encore construit : redémarre le bot et regarde l\'étape « Construction du site » dans la console.');
  }
  res.setHeader('Cache-Control', 'no-cache');
  // Les aperçus de lien (Discord…) veulent une adresse d'image complète
  const base = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
  const html = fs.readFileSync(indexFile, 'utf8').replace('content="/og-image.jpg"', `content="${base}/og-image.jpg"`);
  res.type('html').send(html);
});

// ==========================================
// 🚀 DÉMARRAGE DU SERVEUR
// ==========================================
export function startOverlayServer(): void {
  app.listen(PORT, () => {
    console.log(`\x1b[32m[OBS / TWITCH] Serveur overlay & API actif sur le port ${PORT}\x1b[0m`);
    const site = WEB_DIR_CANDIDATES.find((d) => fs.existsSync(path.join(d, 'index.html')));
    console.log(site ? `\x1b[32m 🌐 Site de la ligue : ${site}\x1b[0m` : `\x1b[31m 🌐 Site de la ligue introuvable (cherché dans ${WEB_DIR_CANDIDATES.join(' et ')})\x1b[0m`);
    // L'adresse publique (PUBLIC_URL) si elle est connue : « localhost » ne marche que sur la machine du bot
    const base = (process.env.PUBLIC_URL || '').replace(/\/+$/, '') || `http://localhost:${PORT}`;
    if (!process.env.PUBLIC_URL) {
      console.log(`\x1b[33m ⚠️ PUBLIC_URL absent : les adresses ci-dessous ne marchent que sur la machine du bot. Sur un hébergeur, utilise l'adresse et le port de l'onglet Réseau.\x1b[0m`);
    }
    console.log(`\x1b[36m 👉 Map Pick & Ban    : ${base}/veto\x1b[0m`);
    console.log(`\x1b[36m 👉 Champion Draft OBS: ${base}/draft\x1b[0m`);
    console.log(`\x1b[36m 👉 Match Rosters OBS : ${base}/rosters\x1b[0m`);
    console.log(`\x1b[36m 👉 Match Banner OBS  : ${base}/match\x1b[0m`);
    console.log(`\x1b[35m 👉 Caster Dashboard  : ${base}/draft/caster\x1b[0m`);
    console.log(`\x1b[33m 🟣 Twitch Overlay Test: ${base}/twitch/viewer.html\x1b[0m`);
    console.log(`\x1b[35m 🎯 Prediction Stream : ${base}/api/prediction-stream\x1b[0m`);
  });
}

// ==========================================
// 📦 RÉ-EXPORTS GLOBAUX
// ==========================================
export { mapbanRouter } from './mapban.service.js';
export { draftRouter, updateDraftOverlay, setDraftTeamDataProvider } from './draft.service.js';
export { teamsService, teamsRouter, type RosterTeam, type PlayerInfo, type RoleType } from './teams.service.js';
export { matchRouter, matchOverlayService, type ActiveMatchState } from './match.service.js';
export { predictionRouter, predictionService } from './prediction.service.js';