import { Router } from 'express';
import { pool } from '../db/index.js';
import { getCurrentSeason, listDivisions, getDivisionStandings, listMatches } from '../db/league-matches.repository.js';

// ==========================================
// 🌐 API publique de la ligue (lecture seule) : pour le futur site et les overlays
//   GET /api/league/season
//   GET /api/league/standings            → toutes les divisions
//   GET /api/league/standings/:tier      → une division
//   GET /api/league/matches?division=1&equipe=RVL&statut=a-venir|termines
// ==========================================
export const leagueRouter = Router();

leagueRouter.use('/api/league', (_req, res, next) => {
  if (!pool) return res.status(503).json({ error: 'Base de la ligue non configurée' });
  next();
});

const wrap = (fn: (req: any, res: any) => Promise<unknown>) => (req: any, res: any) =>
  fn(req, res).catch((err) => {
    if (err?.name === 'LeagueError' || err?.constructor?.name === 'LeagueError') return res.status(404).json({ error: err.message });
    console.error('[API LIGUE]', err);
    res.status(500).json({ error: 'Erreur interne' });
  });

leagueRouter.get('/api/league/season', wrap(async (_req, res) => {
  const season = await getCurrentSeason();
  const extra = await pool!.query(
    `select s.milestone_label, s.milestone_at, s.max_teams,
            (select count(*)::int from public.season_teams st join public.teams t on t.id = st.team_id
             where st.season_id = s.id and t.disbanded_at is null) as team_count
     from public.seasons s where s.id = $1`,
    [season.id]
  );
  const e = extra.rows[0];
  const milestone = e?.milestone_at && new Date(e.milestone_at).getTime() > Date.now() - 3_600_000
    ? { label: e.milestone_label || 'Prochaine étape', at: e.milestone_at } : null;
  res.json({ season, divisions: await listDivisions(), milestone, teamCount: e?.team_count ?? 0, maxTeams: e?.max_teams ?? null });
}));

leagueRouter.get('/api/league/standings', wrap(async (_req, res) => {
  const divisions = await listDivisions();
  const all = [];
  for (const d of divisions) all.push({ tier: d.tier, ...(await getDivisionStandings(d.tier)) });
  res.json(all);
}));

leagueRouter.get('/api/league/standings/:tier', wrap(async (req, res) => {
  const tier = parseInt(req.params.tier, 10);
  if (!Number.isInteger(tier)) return res.status(400).json({ error: 'Numéro de division invalide' });
  res.json({ tier, ...(await getDivisionStandings(tier)) });
}));

leagueRouter.get('/api/league/matches', wrap(async (req, res) => {
  const tier = req.query.division ? parseInt(String(req.query.division), 10) : undefined;
  const teamTag = req.query.equipe ? String(req.query.equipe).slice(0, 6) : undefined;
  const statut = String(req.query.statut || '');
  const upcoming = statut === 'a-venir' ? true : statut === 'termines' ? false : undefined;
  const matches = await listMatches({ tier: Number.isInteger(tier) ? tier : undefined, teamTag, upcoming, limit: 200 });
  // On n'expose pas les identifiants Discord des capitaines
  res.json(matches.map((m) => ({
    ...m,
    teamA: m.teamA && { id: m.teamA.id, tag: m.teamA.tag, name: m.teamA.name },
    teamB: m.teamB && { id: m.teamB.id, tag: m.teamB.tag, name: m.teamB.name }
  })));
}));
