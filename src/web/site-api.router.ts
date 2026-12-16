import { Router } from 'express';
import { pool } from '../db/index.js';
import { LeagueError } from '../db/league.repository.js';
import { listPublicTeams, getMyProfile, updateMyProfile } from '../db/site.repository.js';
import { listMatches } from '../db/league-matches.repository.js';
import { playerService } from '../services/player.service.js';
import { requireLogin, requireSameOrigin } from './session.js';

// ==========================================
// 🌐 API du site (/api/site/...)
// Lecture publique des équipes ; profil réservé au joueur connecté.
// ==========================================
export const siteApiRouter = Router();

siteApiRouter.use('/api/site', (_req, res, next) => {
  if (!pool) return res.status(503).json({ error: 'Base de la ligue non configurée' });
  next();
});
siteApiRouter.use('/api/site', requireSameOrigin);

const wrap = (fn: (req: any, res: any) => Promise<unknown>) => (req: any, res: any) =>
  fn(req, res).catch((err) => {
    if (err instanceof LeagueError) return res.status(400).json({ error: err.message });
    console.error('[API SITE]', err);
    res.status(500).json({ error: 'Erreur interne, réessaie dans un instant.' });
  });

siteApiRouter.get('/api/site/me', wrap(async (req, res) => {
  if (!req.siteUser) return res.json({ user: null });
  res.json({ user: await getMyProfile(req.siteUser.id) });
}));

siteApiRouter.put('/api/site/me', requireLogin, wrap(async (req, res) => {
  await updateMyProfile(req.siteUser!.id, req.body || {});
  // Le bot garde une copie des profils en mémoire : on la recharge
  await playerService.init().catch(() => null);
  res.json({ user: await getMyProfile(req.siteUser!.id) });
}));

siteApiRouter.get('/api/site/teams', wrap(async (_req, res) => {
  res.json(await listPublicTeams());
}));

siteApiRouter.get('/api/site/teams/:tag', wrap(async (req, res) => {
  const tag = String(req.params.tag).toUpperCase();
  if (!/^[A-Z0-9]{2,6}$/.test(tag)) return res.status(404).json({ error: 'Équipe introuvable' });
  const [team] = await listPublicTeams(tag);
  if (!team) return res.status(404).json({ error: 'Équipe introuvable' });
  const matches = (await listMatches({ teamTag: tag, limit: 100 })).map((m) => ({
    ...m,
    teamA: m.teamA && { id: m.teamA.id, tag: m.teamA.tag, name: m.teamA.name },
    teamB: m.teamB && { id: m.teamB.id, tag: m.teamB.tag, name: m.teamB.name }
  }));
  res.json({ team, matches });
}));
