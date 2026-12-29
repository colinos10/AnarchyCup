import express from 'express';
import path from 'path';
import { mapbanRouter } from './mapban.service.js';
import { bracketRouter } from './bracket.service.js';
import { draftRouter, setDraftTeamDataProvider } from './draft.service.js';
import { teamsRouter, teamsService } from './teams.service.js';
import { matchRouter } from './match.service.js';
import { predictionRouter } from './prediction.service.js';
import { leagueRouter } from './league-api.service.js';
import fs from 'fs';
import { authRouter } from '../web/auth.router.js';
import { siteApiRouter } from '../web/site-api.router.js';
import { loadSiteUser, purgeExpiredSessions } from '../web/session.js';
import { requireAdminForWrites } from '../middleware/auth.js';
import { apiLimiter, voteLimiter, streamLimiter } from '../middleware/rate-limit.js';

const app = express();
// Sur ecloudserv, la plateforme impose le port via la variable PORT
const PORT = parseInt(process.env.PORT || process.env.OVERLAY_PORT || '3000', 10);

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
app.use(bracketRouter);
app.use(draftRouter);
app.use(teamsRouter);
app.use(matchRouter);
app.use(predictionRouter);
app.use(leagueRouter);
app.use(authRouter);
app.use(siteApiRouter);

// ==========================================
// 🖥️ SITE DE LA LIGUE (web/dist, construit par « npm run build:web »)
// Les overlays (/veto, /bracket, /rosters, /match, /draft/caster…) sont déclarés avant
// et restent prioritaires ; tout le reste affiche le site.
// ==========================================
const WEB_DIR = path.join(process.cwd(), 'web', 'dist');
app.use(express.static(WEB_DIR, { index: false, maxAge: '1h' }));
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path.startsWith('/auth/')) return next();
  const indexFile = path.join(WEB_DIR, 'index.html');
  if (!fs.existsSync(indexFile)) {
    return res.status(503).send('Le site n\'est pas encore construit (npm run build:web).');
  }
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(indexFile);
});

// ==========================================
// 🚀 DÉMARRAGE DU SERVEUR
// ==========================================
export function startOverlayServer(): void {
  app.listen(PORT, () => {
    console.log(`\x1b[32m[OBS / TWITCH] Serveur overlay & API actif sur le port ${PORT}\x1b[0m`);
    console.log(`\x1b[36m 👉 Map Pick & Ban    : http://localhost:${PORT}/veto\x1b[0m`);
    console.log(`\x1b[36m 👉 Bracket Tournoi   : http://localhost:${PORT}/bracket\x1b[0m`);
    console.log(`\x1b[36m 👉 Champion Draft OBS: http://localhost:${PORT}/draft\x1b[0m`);
    console.log(`\x1b[36m 👉 Match Rosters OBS : http://localhost:${PORT}/rosters\x1b[0m`);
    console.log(`\x1b[36m 👉 Match Banner OBS  : http://localhost:${PORT}/match\x1b[0m`);
    console.log(`\x1b[35m 👉 Caster Dashboard  : http://localhost:${PORT}/draft/caster\x1b[0m`);
    console.log(`\x1b[33m 🟣 Twitch Overlay Test: http://localhost:${PORT}/twitch/viewer.html\x1b[0m`);
    console.log(`\x1b[35m 🎯 Prediction Stream : http://localhost:${PORT}/api/prediction-stream\x1b[0m`);
  });
}

// ==========================================
// 📦 RÉ-EXPORTS GLOBAUX
// ==========================================
export { mapbanRouter } from './mapban.service.js';
export { bracketRouter } from './bracket.service.js';
export { draftRouter, updateDraftOverlay, setDraftTeamDataProvider } from './draft.service.js';
export { teamsService, teamsRouter, type RosterTeam, type PlayerInfo, type RoleType } from './teams.service.js';
export { matchRouter, matchOverlayService, type ActiveMatchState } from './match.service.js';
export { predictionRouter, predictionService } from './prediction.service.js';