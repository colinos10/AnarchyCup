import { Router } from 'express';
import { pool } from '../db/index.js';
import { LeagueError } from '../db/league.repository.js';
import { listPublicTeams, getMyProfile, updateMyProfile, getPlayerPage } from '../db/site.repository.js';
import { listMatches } from '../db/league-matches.repository.js';
import { playerService } from '../services/player.service.js';
import { requireLogin, requireSameOrigin } from './session.js';
import * as recruitment from '../services/recruitment.service.js';
import * as scrims from '../services/scrim.service.js';
import * as staff from '../services/staff.service.js';
import { updateMyRank } from '../services/rank.service.js';
import { hirezEnabled, syncRanks } from '../services/hirez.service.js';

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
  if (hirezEnabled() && req.body?.paladinsId) await syncRanks([req.siteUser!.id]).catch(() => null);
  // Le bot garde une copie des profils en mémoire : on la recharge
  await playerService.init().catch(() => null);
  res.json({ user: await getMyProfile(req.siteUser!.id) });
}));

siteApiRouter.put('/api/site/me/rank', requireLogin, wrap(async (req, res) => {
  await updateMyRank(req.siteUser!.id, req.body || {});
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

siteApiRouter.get('/api/site/players/:id', wrap(async (req, res) => {
  const id = String(req.params.id);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return res.status(404).json({ error: 'Joueur introuvable' });
  const player = await getPlayerPage(id);
  if (!player) return res.status(404).json({ error: 'Joueur introuvable' });
  const matches = player.team
    ? (await listMatches({ teamTag: player.team.tag, limit: 100 })).map((m) => ({
        ...m,
        teamA: m.teamA && { id: m.teamA.id, tag: m.teamA.tag, name: m.teamA.name },
        teamB: m.teamB && { id: m.teamB.id, tag: m.teamB.tag, name: m.teamB.name }
      }))
    : [];
  res.json({ player, matches });
}));

// ==========================================
// 🛡️ Gestion d'équipe (partie B)
// ==========================================
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import * as teamSite from '../services/team-site.service.js';
import { listTeamInvitations } from '../services/team-site.service.js';
import { publicUrl } from './session.js';

siteApiRouter.get('/api/site/my-team', requireLogin, wrap(async (req, res) => {
  const team = await teamSite.teamOfProfile(req.siteUser!.id);
  const me = await getMyProfile(req.siteUser!.id);
  res.json({
    team: team ? (await listPublicTeams(team.tag))[0] ?? null : null,
    isCaptain: !!me.team?.isCaptain,
    invitationsSent: team && me.team?.isCaptain ? await listTeamInvitations(team.tag) : [],
    invitationsReceived: await teamSite.listMyInvitations(req.siteUser!.id),
    matches: await teamSite.myTeamMatches(req.siteUser!.id)
  });
}));

siteApiRouter.post('/api/site/my-team', requireLogin, wrap(async (req, res) => {
  const team = await teamSite.createTeam(req.siteUser!.id, req.body || {});
  res.status(201).json({ tag: team.tag });
}));

siteApiRouter.delete('/api/site/my-team', requireLogin, wrap(async (req, res) => {
  await teamSite.disbandTeam(req.siteUser!.id);
  res.json({ success: true });
}));

siteApiRouter.post('/api/site/my-team/leave', requireLogin, wrap(async (req, res) => {
  await teamSite.leaveTeam(req.siteUser!.id);
  res.json({ success: true });
}));

siteApiRouter.post('/api/site/my-team/kick', requireLogin, wrap(async (req, res) => {
  await teamSite.kickPlayer(req.siteUser!.id, String(req.body?.player ?? ''));
  res.json({ success: true });
}));

siteApiRouter.post('/api/site/my-team/captain', requireLogin, wrap(async (req, res) => {
  await teamSite.setCaptain(req.siteUser!.id, String(req.body?.player ?? ''));
  res.json({ success: true });
}));

siteApiRouter.post('/api/site/my-team/role', requireLogin, wrap(async (req, res) => {
  await teamSite.setPlayerRole(req.siteUser!.id, String(req.body?.player ?? ''), String(req.body?.role ?? ''));
  res.json({ success: true });
}));

siteApiRouter.get('/api/site/players', requireLogin, wrap(async (req, res) => {
  res.json(await teamSite.searchFreePlayers(String(req.query.q ?? '')));
}));

siteApiRouter.post('/api/site/my-team/invitations', requireLogin, wrap(async (req, res) => {
  await teamSite.invitePlayer(req.siteUser!.id, String(req.body?.profileId ?? ''));
  res.status(201).json({ success: true });
}));

siteApiRouter.delete('/api/site/my-team/invitations/:id', requireLogin, wrap(async (req, res) => {
  await teamSite.cancelInvitation(req.siteUser!.id, String(req.params.id));
  res.json({ success: true });
}));

siteApiRouter.post('/api/site/invitations/:id/:answer', requireLogin, wrap(async (req, res) => {
  const answer = String(req.params.answer);
  if (!['accepter', 'refuser'].includes(answer)) return res.status(404).json({ error: 'Action inconnue' });
  await teamSite.answerInvitation(req.siteUser!.id, String(req.params.id), answer === 'accepter');
  res.json({ success: true });
}));

siteApiRouter.post('/api/site/matches/:id/report', requireLogin, wrap(async (req, res) => {
  const { myScore, theirScore, screenshots } = req.body || {};
  const urls = Array.isArray(screenshots) ? screenshots.filter((u: unknown) => typeof u === 'string' && u.startsWith(`${publicUrl()}/uploads/`)).slice(0, 5) : [];
  await teamSite.reportScoreFromSite(req.siteUser!.id, String(req.params.id), Number(myScore), Number(theirScore), urls);
  res.status(201).json({ success: true });
}));

siteApiRouter.post('/api/site/reports/:id/:answer', requireLogin, wrap(async (req, res) => {
  const answer = String(req.params.answer);
  if (!['confirmer', 'contester'].includes(answer)) return res.status(404).json({ error: 'Action inconnue' });
  await teamSite.answerReportFromSite(req.siteUser!.id, String(req.params.id), answer === 'confirmer', req.body?.reason);
  res.json({ success: true });
}));

siteApiRouter.get('/api/site/notifications', requireLogin, wrap(async (req, res) => {
  res.json(await teamSite.listNotifications(req.siteUser!.id));
}));

siteApiRouter.post('/api/site/notifications/read', requireLogin, wrap(async (req, res) => {
  await teamSite.markNotificationsRead(req.siteUser!.id, req.body?.scope);
  res.json({ success: true });
}));

// ------------------------------------------
// Captures d'écran de fin de manche (image envoyée en base64, déjà réduite par le navigateur)
// ------------------------------------------
export const UPLOADS_DIR = path.join(process.cwd(), 'data', 'uploads');
const MAX_UPLOAD = 2.5 * 1024 * 1024;

function imageType(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return null;
}

// Anti-abus : 20 captures par heure et par joueur (le disque du conteneur est limité)
const uploadCounts = new Map<string, { count: number; since: number }>();
function allowUpload(userId: string): boolean {
  const now = Date.now();
  const entry = uploadCounts.get(userId);
  if (!entry || now - entry.since > 3_600_000) {
    uploadCounts.set(userId, { count: 1, since: now });
    return true;
  }
  entry.count++;
  return entry.count <= 20;
}

siteApiRouter.post('/api/site/uploads', requireLogin, wrap(async (req, res) => {
  if (!allowUpload(req.siteUser!.id)) throw new LeagueError('Trop de captures envoyées : réessaie dans une heure.');
  const data = String(req.body?.data ?? '');
  const base64 = data.replace(/^data:image\/[a-z]+;base64,/, '');
  const buf = Buffer.from(base64, 'base64');
  if (buf.length === 0 || buf.length > MAX_UPLOAD) throw new LeagueError('Image trop lourde (2,5 Mo maximum).');
  const ext = imageType(buf);
  if (!ext) throw new LeagueError('Format non reconnu : envoie une image PNG, JPG ou WEBP.');
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const file = `${crypto.randomUUID()}.${ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, file), buf);
  res.status(201).json({ url: `${publicUrl()}/uploads/${file}` });
}));

// ------------------------------------------
// Recrutement
// ------------------------------------------
siteApiRouter.get('/api/site/recrutement', wrap(async (req, res) => {
  const q = req.query as Record<string, string | undefined>;
  res.json(await recruitment.listPosts({ type: q.type, role: q.role, region: q.region, tier: q.division, q: q.q }, req.siteUser?.id));
}));

siteApiRouter.post('/api/site/recrutement', requireLogin, wrap(async (req, res) => {
  res.status(201).json(await recruitment.createPost(req.siteUser!.id, req.body || {}));
}));

siteApiRouter.post('/api/site/recrutement/:id/fermer', requireLogin, wrap(async (req, res) => {
  await recruitment.closePost(req.siteUser!.id, String(req.params.id));
  res.json({ success: true });
}));

siteApiRouter.post('/api/site/recrutement/:id/contacter', requireLogin, wrap(async (req, res) => {
  await recruitment.contactPost(req.siteUser!.id, String(req.params.id), req.body?.message);
  res.json({ success: true });
}));

siteApiRouter.post('/api/site/recrutement/:id/inviter', requireLogin, wrap(async (req, res) => {
  await recruitment.inviteFromPost(req.siteUser!.id, String(req.params.id));
  res.json({ success: true });
}));

// ------------------------------------------
// Scrims
// ------------------------------------------
siteApiRouter.get('/api/site/scrims', wrap(async (req, res) => {
  res.json(await scrims.listScrims({ division: req.query.division ? String(req.query.division) : undefined }, req.siteUser?.id));
}));

siteApiRouter.post('/api/site/scrims', requireLogin, wrap(async (req, res) => {
  res.status(201).json(await scrims.createScrim(req.siteUser!.id, req.body || {}));
}));

siteApiRouter.post('/api/site/scrims/:id/accepter', requireLogin, wrap(async (req, res) => {
  await scrims.acceptScrim(req.siteUser!.id, String(req.params.id));
  res.json({ success: true });
}));

siteApiRouter.post('/api/site/scrims/:id/annuler', requireLogin, wrap(async (req, res) => {
  await scrims.cancelScrim(req.siteUser!.id, String(req.params.id));
  res.json({ success: true });
}));

// ------------------------------------------
// Contacter le staff
// ------------------------------------------
siteApiRouter.get('/api/site/tickets', requireLogin, wrap(async (req, res) => {
  res.json({ categories: staff.TICKET_CATEGORIES, tickets: await staff.listMyTickets(req.siteUser!.id) });
}));

siteApiRouter.post('/api/site/tickets', requireLogin, wrap(async (req, res) => {
  res.status(201).json(await staff.createTicket(req.siteUser!.id, req.body || {}));
}));
