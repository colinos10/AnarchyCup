import type pg from 'pg';
import { requireDb, withTransaction } from './index.js';
import { LeagueError } from './league.repository.js';
import { roundRobin, roundDates } from '../league/schedule.js';
import { parisToDate } from '../league/time.js';
import { computeStandings, type FinishedMatch, type StandingRow } from '../league/standings.js';

// ==========================================
// 🗓️ Saison, divisions, calendrier, résultats et classement
// ==========================================

export type SeasonStatus = 'draft' | 'registration' | 'seeding' | 'division' | 'playoffs' | 'barrages' | 'finished';

export interface Season {
  id: string;
  number: number;
  name: string;
  status: SeasonStatus;
}

export interface Division {
  id: string;
  tier: number;
  name: string;
  teamCount: number;
}

export interface LeagueMatch {
  id: string;
  shortId: string;
  phase: string;
  round: number;
  bestOf: number;
  divisionTier: number | null;
  scheduledAt: Date | null;
  status: string;
  teamA: { id: string; tag: string; name: string; captainDiscordId: string | null } | null;
  teamB: { id: string; tag: string; name: string; captainDiscordId: string | null } | null;
  scoreA: number | null;
  scoreB: number | null;
  winnerId: string | null;
}

export interface MatchReport {
  id: string;
  matchId: string;
  reportingTeamId: string;
  scoreA: number;
  scoreB: number;
  status: string;
  screenshots: string[];
}

type Db = pg.Pool | pg.PoolClient;

// ------------------------------------------
// Saison
// ------------------------------------------
export async function getCurrentSeason(db: Db = requireDb()): Promise<Season> {
  const res = await db.query<Season>(
    `select id, number, name, status from public.seasons
     order by (status not in ('draft', 'finished')) desc, number desc limit 1`
  );
  if (!res.rows[0]) throw new LeagueError('Aucune saison n\'existe. Lance « npm run db:migrate ».');
  return res.rows[0];
}

export async function setSeasonStatus(status: SeasonStatus): Promise<Season> {
  const season = await getCurrentSeason();
  try {
    const res = await requireDb().query<Season>(
      `update public.seasons set status = $2 where id = $1 returning id, number, name, status`,
      [season.id, status]
    );
    return res.rows[0];
  } catch (err: any) {
    if (err?.constraint === 'one_active_season') throw new LeagueError('Une autre saison est déjà en cours.');
    throw err;
  }
}

/** Termine la saison en cours et ouvre la suivante (inscriptions). */
export async function startNextSeason(): Promise<Season> {
  return withTransaction(async (client) => {
    const current = await getCurrentSeason(client);
    await client.query(`update public.seasons set status = 'finished', ends_at = coalesce(ends_at, now()) where id = $1`, [current.id]);
    const res = await client.query<Season>(
      `insert into public.seasons (number, name, status) values ($1, $2, 'registration')
       returning id, number, name, status`,
      [current.number + 1, `Saison ${current.number + 1}`]
    );
    return res.rows[0];
  });
}

// ------------------------------------------
// Divisions
// ------------------------------------------
export async function listDivisions(): Promise<Division[]> {
  const season = await getCurrentSeason();
  const res = await requireDb().query<{ id: string; tier: number; name: string; team_count: number }>(
    `select d.id, d.tier, d.name, count(st.team_id)::int as team_count
     from public.divisions d
     left join public.season_teams st on st.division_id = d.id and st.disqualified_at is null
     where d.season_id = $1
     group by d.id order by d.tier`,
    [season.id]
  );
  return res.rows.map((r) => ({ id: r.id, tier: r.tier, name: r.name, teamCount: r.team_count }));
}

/** Crée les divisions D1…Dn manquantes de la saison en cours. */
export async function ensureDivisions(count: number): Promise<Division[]> {
  if (!Number.isInteger(count) || count < 1 || count > 10) throw new LeagueError('Nombre de divisions : entre 1 et 10.');
  const season = await getCurrentSeason();
  for (let tier = 1; tier <= count; tier++) {
    await requireDb().query(
      `insert into public.divisions (season_id, tier, name) values ($1, $2, $3) on conflict (season_id, tier) do nothing`,
      [season.id, tier, `Division ${tier}`]
    );
  }
  return listDivisions();
}

async function divisionByTier(db: Db, seasonId: string, tier: number): Promise<{ id: string; name: string }> {
  const res = await db.query<{ id: string; name: string }>(
    `select id, name from public.divisions where season_id = $1 and tier = $2`,
    [seasonId, tier]
  );
  if (!res.rows[0]) throw new LeagueError(`La division ${tier} n'existe pas. Crée-la avec /ligue divisions.`);
  return res.rows[0];
}

/** Place une équipe (par son tag) dans une division de la saison en cours. */
export async function assignTeamToDivision(tag: string, tier: number): Promise<{ team: string; division: string }> {
  const season = await getCurrentSeason();
  const db = requireDb();
  const division = await divisionByTier(db, season.id, tier);
  const team = await db.query<{ id: string; name: string; tag: string }>(
    `select id, name, tag from public.teams where tag = $1 and disbanded_at is null`,
    [tag.trim().toUpperCase()]
  );
  if (!team.rows[0]) throw new LeagueError(`Aucune équipe active avec le tag [${tag.toUpperCase()}].`);

  const started = await db.query(
    `select 1 from public.matches m
     where m.season_id = $1 and m.phase = 'division' and $2 in (m.team_a_id, m.team_b_id) limit 1`,
    [season.id, team.rows[0].id]
  );
  if (started.rows[0]) {
    throw new LeagueError('Cette équipe a déjà des matchs de division programmés : supprime d\'abord le calendrier de sa division.');
  }

  await db.query(
    `insert into public.season_teams (season_id, team_id, division_id) values ($1, $2, $3)
     on conflict (season_id, team_id) do update set division_id = excluded.division_id`,
    [season.id, team.rows[0].id, division.id]
  );
  return { team: `[${team.rows[0].tag}] ${team.rows[0].name}`, division: division.name };
}

export async function divisionTeams(tier: number): Promise<{ id: string; tag: string; name: string }[]> {
  const season = await getCurrentSeason();
  const db = requireDb();
  const division = await divisionByTier(db, season.id, tier);
  const res = await db.query<{ id: string; tag: string; name: string }>(
    `select t.id, t.tag, t.name from public.season_teams st
     join public.teams t on t.id = st.team_id
     where st.division_id = $1 and st.disqualified_at is null and t.disbanded_at is null
     order by t.tag`,
    [division.id]
  );
  return res.rows;
}

// ------------------------------------------
// Calendrier
// ------------------------------------------
export async function generateDivisionSchedule(options: {
  tier: number;
  startDate: string;   // AAAA-MM-JJ (journée 1)
  time: string;        // HH:MM heure de Paris
  bestOf: 1 | 3 | 5;
  rhythm: 'weekend' | 'hebdo';
}): Promise<{ matches: number; rounds: number; lastDate: string }> {
  return withTransaction(async (client) => {
    const season = await getCurrentSeason(client);
    const division = await divisionByTier(client, season.id, options.tier);

    const existing = await client.query(
      `select 1 from public.matches where division_id = $1 and phase = 'division' limit 1`,
      [division.id]
    );
    if (existing.rows[0]) {
      throw new LeagueError(`${division.name} a déjà un calendrier. Supprime-le d'abord avec /ligue calendrier-supprimer.`);
    }

    const teams = await client.query<{ id: string }>(
      `select st.team_id as id from public.season_teams st
       join public.teams t on t.id = st.team_id
       where st.division_id = $1 and st.disqualified_at is null and t.disbanded_at is null`,
      [division.id]
    );
    if (teams.rows.length < 2) throw new LeagueError(`${division.name} doit contenir au moins 2 équipes.`);

    // Ordre aléatoire pour que le calendrier ne dépende pas de l'ordre d'inscription
    const ids = teams.rows.map((r) => r.id).sort(() => Math.random() - 0.5);
    const pairings = roundRobin(ids);
    const rounds = Math.max(...pairings.map((p) => p.round));
    const dates = roundDates(options.startDate, rounds, options.rhythm);

    for (const p of pairings) {
      await client.query(
        `insert into public.matches (season_id, division_id, phase, round, best_of, team_a_id, team_b_id, scheduled_at)
         values ($1, $2, 'division', $3, $4, $5, $6, $7)`,
        [season.id, division.id, p.round, options.bestOf, p.teamA, p.teamB, parisToDate(dates[p.round - 1], options.time)]
      );
    }
    return { matches: pairings.length, rounds, lastDate: dates[dates.length - 1] };
  });
}

/** Supprime le calendrier d'une division, seulement si aucun match n'a encore de résultat. */
export async function deleteDivisionSchedule(tier: number): Promise<number> {
  return withTransaction(async (client) => {
    const season = await getCurrentSeason(client);
    const division = await divisionByTier(client, season.id, tier);
    const played = await client.query(
      `select 1 from public.matches where division_id = $1 and phase = 'division'
       and status in ('reported', 'disputed', 'confirmed', 'forfeit') limit 1`,
      [division.id]
    );
    if (played.rows[0]) throw new LeagueError('Des résultats ont déjà été déclarés dans cette division : impossible de supprimer son calendrier.');
    const res = await client.query(`delete from public.matches where division_id = $1 and phase = 'division'`, [division.id]);
    return res.rowCount ?? 0;
  });
}

// ------------------------------------------
// Lecture des matchs
// ------------------------------------------
const MATCH_SELECT = `
  select m.id, m.phase, m.round, m.best_of, m.scheduled_at, m.status, m.score_a, m.score_b, m.winner_id,
         d.tier as division_tier,
         ta.id as a_id, ta.tag as a_tag, ta.name as a_name, pa.discord_id as a_captain,
         tb.id as b_id, tb.tag as b_tag, tb.name as b_name, pb.discord_id as b_captain
  from public.matches m
  left join public.divisions d on d.id = m.division_id
  left join public.teams ta on ta.id = m.team_a_id
  left join public.profiles pa on pa.id = ta.captain_id
  left join public.teams tb on tb.id = m.team_b_id
  left join public.profiles pb on pb.id = tb.captain_id
`;

function toMatch(r: any): LeagueMatch {
  return {
    id: r.id,
    shortId: String(r.id).slice(0, 8),
    phase: r.phase,
    round: r.round,
    bestOf: r.best_of,
    divisionTier: r.division_tier ?? null,
    scheduledAt: r.scheduled_at,
    status: r.status,
    teamA: r.a_id ? { id: r.a_id, tag: r.a_tag, name: r.a_name, captainDiscordId: r.a_captain } : null,
    teamB: r.b_id ? { id: r.b_id, tag: r.b_tag, name: r.b_name, captainDiscordId: r.b_captain } : null,
    scoreA: r.score_a,
    scoreB: r.score_b,
    winnerId: r.winner_id
  };
}

export async function listMatches(filter: {
  tier?: number; teamTag?: string; upcoming?: boolean; limit?: number;
} = {}): Promise<LeagueMatch[]> {
  const season = await getCurrentSeason();
  const where = ['m.season_id = $1'];
  const params: unknown[] = [season.id];
  if (filter.tier) { params.push(filter.tier); where.push(`d.tier = $${params.length}`); }
  if (filter.teamTag) { params.push(filter.teamTag.toUpperCase()); where.push(`(ta.tag = $${params.length} or tb.tag = $${params.length})`); }
  if (filter.upcoming === true) where.push(`m.status not in ('confirmed', 'forfeit', 'cancelled')`);
  if (filter.upcoming === false) where.push(`m.status in ('confirmed', 'forfeit')`);
  params.push(Math.min(filter.limit ?? 50, 200));

  const res = await requireDb().query(
    `${MATCH_SELECT} where ${where.join(' and ')}
     order by m.scheduled_at nulls last, d.tier nulls last, m.round, ta.tag
     limit $${params.length}`,
    params
  );
  return res.rows.map(toMatch);
}

export async function getMatch(idOrPrefix: string, db: Db = requireDb()): Promise<LeagueMatch | null> {
  const clean = idOrPrefix.trim().toLowerCase();
  if (!/^[0-9a-f-]{8,36}$/.test(clean)) return null;
  const res = await db.query(`${MATCH_SELECT} where m.id::text like $1 limit 2`, [`${clean}%`]);
  if (res.rows.length !== 1) return null;
  return toMatch(res.rows[0]);
}

/** Prochain match non terminé d'une équipe, à partir du Discord de l'un de ses joueurs. */
export async function findOpenMatchForCaptain(discordId: string): Promise<{ match: LeagueMatch; side: 'A' | 'B' } | null> {
  const season = await getCurrentSeason();
  const res = await requireDb().query(
    `${MATCH_SELECT}
     where m.season_id = $1
       and m.status in ('scheduled', 'checkin', 'live', 'postponed')
       and ($2 in (pa.discord_id, pb.discord_id))
       and (m.scheduled_at is null or m.scheduled_at <= now() + interval '3 hours')
     order by m.scheduled_at nulls last limit 1`,
    [season.id, discordId]
  );
  if (!res.rows[0]) return null;
  const match = toMatch(res.rows[0]);
  return { match, side: match.teamA?.captainDiscordId === discordId ? 'A' : 'B' };
}

// ------------------------------------------
// Résultats
// ------------------------------------------
function validateScore(bestOf: number, scoreA: number, scoreB: number): void {
  const toWin = Math.floor(bestOf / 2) + 1;
  const ok = Number.isInteger(scoreA) && Number.isInteger(scoreB) && scoreA >= 0 && scoreB >= 0 &&
    Math.max(scoreA, scoreB) === toWin && Math.min(scoreA, scoreB) < toWin;
  if (!ok) {
    throw new LeagueError(`Score impossible pour un Bo${bestOf} : le vainqueur doit avoir exactement ${toWin} manche(s) gagnée(s).`);
  }
}

/** Le capitaine gagnant déclare le score (vu de son équipe). */
export async function createReport(options: {
  matchId: string; reporterDiscordId: string; myScore: number; theirScore: number; screenshots: string[];
}): Promise<{ report: MatchReport; match: LeagueMatch; opponentCaptainDiscordId: string | null }> {
  return withTransaction(async (client) => {
    const match = await getMatch(options.matchId, client);
    if (!match || !match.teamA || !match.teamB) throw new LeagueError('Match introuvable.');
    await client.query(`select 1 from public.matches where id = $1 for update`, [match.id]);

    if (['confirmed', 'forfeit', 'cancelled'].includes(match.status)) throw new LeagueError('Ce match a déjà un résultat officiel.');
    if (match.status === 'reported') throw new LeagueError('Un score a déjà été déclaré pour ce match : il attend la confirmation de l\'adversaire.');
    if (match.status === 'disputed') throw new LeagueError('Ce match est en litige : un admin doit trancher.');

    const side = match.teamA.captainDiscordId === options.reporterDiscordId ? 'A'
      : match.teamB.captainDiscordId === options.reporterDiscordId ? 'B' : null;
    if (!side) throw new LeagueError('Seuls les capitaines des deux équipes peuvent déclarer le score.');
    if (options.myScore <= options.theirScore) throw new LeagueError('C\'est le capitaine de l\'équipe gagnante qui déclare le score.');

    const scoreA = side === 'A' ? options.myScore : options.theirScore;
    const scoreB = side === 'A' ? options.theirScore : options.myScore;
    validateScore(match.bestOf, scoreA, scoreB);

    const reporter = await client.query<{ id: string }>(`select id from public.profiles where discord_id = $1`, [options.reporterDiscordId]);
    const reportingTeam = side === 'A' ? match.teamA.id : match.teamB.id;

    const res = await client.query<{ id: string }>(
      `insert into public.match_reports (match_id, reported_by, reporting_team, score_a, score_b, screenshots)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [match.id, reporter.rows[0]?.id || null, reportingTeam, scoreA, scoreB, options.screenshots]
    );
    await client.query(`update public.matches set status = 'reported' where id = $1`, [match.id]);

    return {
      report: { id: res.rows[0].id, matchId: match.id, reportingTeamId: reportingTeam, scoreA, scoreB, status: 'pending', screenshots: options.screenshots },
      match,
      opponentCaptainDiscordId: side === 'A' ? match.teamB.captainDiscordId : match.teamA.captainDiscordId
    };
  });
}

async function loadPendingReport(client: pg.PoolClient, reportId: string) {
  const res = await client.query<{ id: string; match_id: string; reporting_team: string; score_a: number; score_b: number; status: string }>(
    `select id, match_id, reporting_team, score_a, score_b, status from public.match_reports where id = $1 for update`,
    [reportId]
  );
  const report = res.rows[0];
  if (!report) throw new LeagueError('Déclaration introuvable.');
  if (report.status !== 'pending') throw new LeagueError('Cette déclaration a déjà été traitée.');
  const match = await getMatch(report.match_id, client);
  if (!match || !match.teamA || !match.teamB) throw new LeagueError('Match introuvable.');
  return { report, match };
}

function opponentCaptain(match: LeagueMatch, reportingTeam: string): string | null {
  return reportingTeam === match.teamA!.id ? match.teamB!.captainDiscordId : match.teamA!.captainDiscordId;
}

/** Le capitaine adverse (ou un admin) confirme : le résultat devient officiel. */
export async function confirmReport(reportId: string, byDiscordId: string, isAdmin: boolean): Promise<LeagueMatch> {
  return withTransaction(async (client) => {
    const { report, match } = await loadPendingReport(client, reportId);
    if (!isAdmin && opponentCaptain(match, report.reporting_team) !== byDiscordId) {
      throw new LeagueError('Seul le capitaine adverse (ou un admin) peut confirmer ce score.');
    }
    const by = await client.query<{ id: string }>(`select id from public.profiles where discord_id = $1`, [byDiscordId]);
    const winner = report.score_a > report.score_b ? match.teamA!.id : match.teamB!.id;

    await client.query(
      `update public.match_reports set status = 'confirmed', answered_by = $2, answered_at = now() where id = $1`,
      [report.id, by.rows[0]?.id || null]
    );
    await client.query(
      `update public.matches set status = 'confirmed', score_a = $2, score_b = $3, winner_id = $4, confirmed_at = now() where id = $1`,
      [match.id, report.score_a, report.score_b, winner]
    );
    return (await getMatch(match.id, client))!;
  });
}

/** Le capitaine adverse conteste : le match passe en litige et un ticket est ouvert. */
export async function disputeReport(reportId: string, byDiscordId: string, reason: string): Promise<{ match: LeagueMatch; ticketId: string }> {
  return withTransaction(async (client) => {
    const { report, match } = await loadPendingReport(client, reportId);
    if (opponentCaptain(match, report.reporting_team) !== byDiscordId) {
      throw new LeagueError('Seul le capitaine adverse peut contester ce score.');
    }
    const by = await client.query<{ id: string }>(`select id from public.profiles where discord_id = $1`, [byDiscordId]);
    await client.query(
      `update public.match_reports set status = 'disputed', answered_by = $2, answered_at = now() where id = $1`,
      [report.id, by.rows[0]?.id || null]
    );
    await client.query(`update public.matches set status = 'disputed' where id = $1`, [match.id]);
    const ticket = await client.query<{ id: string }>(
      `insert into public.tickets (match_id, opened_by, reason) values ($1, $2, $3) returning id`,
      [match.id, by.rows[0]?.id || null, reason.slice(0, 1000) || 'Score contesté']
    );
    return { match: (await getMatch(match.id, client))!, ticketId: ticket.rows[0].id };
  });
}

/** Résultat imposé par un admin (litige tranché, oubli de déclaration…). */
export async function adminSetResult(matchId: string, scoreA: number, scoreB: number): Promise<LeagueMatch> {
  return withTransaction(async (client) => {
    const match = await getMatch(matchId, client);
    if (!match || !match.teamA || !match.teamB) throw new LeagueError('Match introuvable.');
    validateScore(match.bestOf, scoreA, scoreB);
    const winner = scoreA > scoreB ? match.teamA.id : match.teamB.id;
    await client.query(`update public.match_reports set status = 'superseded' where match_id = $1 and status = 'pending'`, [match.id]);
    await client.query(
      `update public.matches set status = 'confirmed', score_a = $2, score_b = $3, winner_id = $4, forfeit_team_id = null, confirmed_at = now() where id = $1`,
      [match.id, scoreA, scoreB, winner]
    );
    await client.query(`update public.tickets set status = 'resolved', resolved_at = now(), resolution = coalesce(resolution, 'Résultat fixé par un admin') where match_id = $1 and status = 'open'`, [match.id]);
    return (await getMatch(match.id, client))!;
  });
}

/** Forfait : l'équipe forfait perd sur le score minimal (0-2 en Bo3), et son compteur de forfaits augmente. */
export async function adminForfeit(matchId: string, forfeitTag: string): Promise<{ match: LeagueMatch; forfeits: number }> {
  return withTransaction(async (client) => {
    const match = await getMatch(matchId, client);
    if (!match || !match.teamA || !match.teamB) throw new LeagueError('Match introuvable.');
    const tag = forfeitTag.trim().toUpperCase();
    const loserSide = match.teamA.tag === tag ? 'A' : match.teamB.tag === tag ? 'B' : null;
    if (!loserSide) throw new LeagueError(`[${tag}] ne joue pas ce match.`);
    const toWin = Math.floor(match.bestOf / 2) + 1;
    const loser = loserSide === 'A' ? match.teamA : match.teamB;
    const winner = loserSide === 'A' ? match.teamB : match.teamA;
    await client.query(`update public.match_reports set status = 'superseded' where match_id = $1 and status = 'pending'`, [match.id]);
    await client.query(
      `update public.matches set status = 'forfeit', score_a = $2, score_b = $3, winner_id = $4, forfeit_team_id = $5, confirmed_at = now() where id = $1`,
      [match.id, loserSide === 'A' ? 0 : toWin, loserSide === 'A' ? toWin : 0, winner.id, loser.id]
    );
    const season = await getCurrentSeason(client);
    const st = await client.query<{ forfeits: number }>(
      `update public.season_teams set forfeits = forfeits + 1 where season_id = $1 and team_id = $2 returning forfeits`,
      [season.id, loser.id]
    );
    return { match: (await getMatch(match.id, client))!, forfeits: st.rows[0]?.forfeits ?? 1 };
  });
}

// ------------------------------------------
// Classement
// ------------------------------------------
export async function getDivisionStandings(tier: number): Promise<{ division: string; rows: StandingRow[]; remaining: number }> {
  const season = await getCurrentSeason();
  const db = requireDb();
  const division = await divisionByTier(db, season.id, tier);

  const teams = await db.query<{ id: string; tag: string; name: string }>(
    `select t.id, t.tag, t.name from public.season_teams st join public.teams t on t.id = st.team_id
     where st.division_id = $1 and st.disqualified_at is null`,
    [division.id]
  );

  const matches = await db.query<{ team_a_id: string; team_b_id: string; score_a: number; score_b: number; winner_id: string; cap_diff: number }>(
    `select m.team_a_id, m.team_b_id, m.score_a, m.score_b, m.winner_id,
            coalesce((select sum(coalesce(g.capture_points_a, 0) - coalesce(g.capture_points_b, 0))
                      from public.games g where g.match_id = m.id), 0)::int as cap_diff
     from public.matches m
     where m.division_id = $1 and m.phase = 'division' and m.status in ('confirmed', 'forfeit')`,
    [division.id]
  );

  const remaining = await db.query<{ n: number }>(
    `select count(*)::int as n from public.matches
     where division_id = $1 and phase = 'division' and status not in ('confirmed', 'forfeit', 'cancelled')`,
    [division.id]
  );

  const finished: FinishedMatch[] = matches.rows.map((m) => ({
    teamA: m.team_a_id, teamB: m.team_b_id, scoreA: m.score_a, scoreB: m.score_b, winner: m.winner_id, captureDiffA: m.cap_diff
  }));

  return {
    division: division.name,
    rows: computeStandings(teams.rows.map((t) => ({ teamId: t.id, tag: t.tag, name: t.name })), finished),
    remaining: remaining.rows[0].n
  };
}
