import { PermissionFlagsBits } from 'discord.js';
import { requireDb } from '../db/index.js';
import { LeagueError, normalizeRole } from '../db/league.repository.js';
import {
  getCurrentSeason, setSeasonStatus, startNextSeason, listDivisions, ensureDivisions, assignTeamToDivision,
  generateDivisionSchedule, deleteDivisionSchedule, listMatches, adminSetResult, adminForfeit, divisionTeams, getMatch,
  type SeasonStatus
} from '../db/league-matches.repository.js';
import { isValidDate, isValidTime, weekday, parisToDate } from '../league/time.js';
import { teamsService } from './teams.service.js';
import { discordClient, syncTeamRoles, removeTeamFromDiscord, sendDm } from './discord-sync.service.js';
import { forceThread, announceInThread } from './match-day.service.js';
import { decideRank } from './rank.service.js';
import { claimTicket, closeTicket, refreshTicketMessage, TICKET_CATEGORIES } from './staff.service.js';
import { hirezEnabled, syncRanks } from './hirez.service.js';
import { LoggerService } from './logger.js';

// ==========================================
// 🛠️ Espace admin du site : les mêmes actions que /ligue et le salon staff,
// avec les mêmes règles (mêmes fonctions de base de données).
// Accès : permission « Gérer le serveur » ou rôle LEAGUE_ADMIN_ROLE_ID sur le serveur Discord,
// ou is_admin en base.
// ==========================================

export interface AdminUser { profileId: string; discordId: string; name: string }

const cache = new Map<string, { admin: boolean; at: number }>();
const CACHE_MS = 2 * 60_000;

/** L'utilisateur du site est-il admin de la ligue ? (vérifié sur Discord, mis en cache 2 minutes) */
export async function isSiteAdmin(user: { id: string; discordId: string | null; isAdmin?: boolean } | null): Promise<boolean> {
  if (!user) return false;
  if (user.isAdmin) return true;
  if (!user.discordId) return false;
  const hit = cache.get(user.discordId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.admin;

  let admin = false;
  const client = discordClient();
  const guildId = process.env.GUILD_ID;
  if (client && guildId) {
    const guild = client.guilds.cache.get(guildId) || (await client.guilds.fetch(guildId).catch(() => null));
    const member = guild ? await guild.members.fetch(user.discordId).catch(() => null) : null;
    if (member) {
      const roleId = process.env.LEAGUE_ADMIN_ROLE_ID;
      admin = member.permissions.has(PermissionFlagsBits.ManageGuild)
        || member.permissions.has(PermissionFlagsBits.Administrator)
        || (!!roleId && member.roles.cache.has(roleId));
    }
  }
  cache.set(user.discordId, { admin, at: Date.now() });
  return admin;
}
export function forgetAdminCache() { cache.clear(); }

const log = (admin: AdminUser, what: string) => LoggerService.info(`${what} (par ${admin.name} depuis le site)`, 'ADMIN');

// ------------------------------------------
// Vue d'ensemble
// ------------------------------------------
export async function overview() {
  const db = requireDb();
  const season = await getCurrentSeason();
  const extra = (await db.query(`select max_teams, milestone_label, milestone_at from public.seasons where id = $1`, [season.id])).rows[0];
  const divisions = [];
  const placed = new Set<string>();
  for (const d of await listDivisions()) {
    const teams = await divisionTeams(d.tier);
    teams.forEach((t) => placed.add(t.tag));
    const matches = await listMatches({ tier: d.tier, limit: 200 });
    divisions.push({
      tier: d.tier, name: d.name,
      teams: teams.map((t) => ({ tag: t.tag, name: t.name })),
      matchCount: matches.length,
      played: matches.filter((m) => ['confirmed', 'forfeit'].includes(m.status)).length
    });
  }
  const unplaced = teamsService.getAllTeams().filter((t) => !placed.has(t.tag.toUpperCase())).map((t) => ({ tag: t.tag, name: t.name }));
  const counts = (await db.query(
    `select (select count(*) from public.profiles where rank_current is not null and rank_verified_at is null and rank_proof_url is not null)::int as ranks,
            (select count(*) from public.tickets where status = 'open')::int as tickets,
            (select count(*) from public.matches where season_id = $1 and status = 'disputed')::int as disputes`,
    [season.id]
  )).rows[0];
  return {
    season: { ...season, maxTeams: extra?.max_teams ?? null },
    milestone: extra?.milestone_label && extra?.milestone_at ? { label: extra.milestone_label, at: extra.milestone_at } : null,
    divisions, unplaced,
    pending: { ranks: counts.ranks, tickets: counts.tickets, disputes: counts.disputes },
    ranksApi: hirezEnabled()
  };
}

// ------------------------------------------
// Saison et divisions
// ------------------------------------------
const STATUSES: SeasonStatus[] = ['registration', 'seeding', 'division', 'playoffs', 'barrages', 'finished'];

export async function adminSetStatus(admin: AdminUser, status: string) {
  if (!STATUSES.includes(status as SeasonStatus)) throw new LeagueError('Statut inconnu.');
  const season = await setSeasonStatus(status as SeasonStatus);
  log(admin, `Statut de ${season.name} → ${status}`);
}

export async function adminNewSeason(admin: AdminUser) {
  const season = await startNextSeason();
  log(admin, `Nouvelle saison : ${season.name}`);
  return season;
}

export async function adminDivisions(admin: AdminUser, count: number) {
  if (!Number.isInteger(count) || count < 1 || count > 10) throw new LeagueError('Entre 1 et 10 divisions.');
  await ensureDivisions(count);
  log(admin, `Divisions : ${count}`);
}

export async function adminPlace(admin: AdminUser, tag: string, tier: number) {
  const res = await assignTeamToDivision(String(tag), Number(tier));
  log(admin, `[${res.team}] placée en ${res.division}`);
  return res;
}

export async function adminSchedule(admin: AdminUser, input: Record<string, unknown>) {
  const tier = Number(input.tier);
  const startDate = String(input.startDate ?? '').trim();
  const time = String(input.time ?? '').trim();
  const bestOf = Number(input.bestOf ?? 3);
  const rhythm = input.rhythm === 'hebdo' ? 'hebdo' : 'weekend';
  if (![1, 3, 5].includes(bestOf)) throw new LeagueError('Format inconnu.');
  if (!isValidDate(startDate)) throw new LeagueError('Date de début invalide.');
  if (!isValidTime(time)) throw new LeagueError('Heure invalide.');
  if (rhythm === 'weekend' && weekday(startDate) !== 6) throw new LeagueError('Avec 2 journées par week-end, la date de début doit être un samedi.');
  const res = await generateDivisionSchedule({ tier, startDate, time, bestOf: bestOf as 1 | 3 | 5, rhythm });
  log(admin, `Calendrier D${tier} généré : ${res.matches} matchs`);
  return res;
}

export async function adminDeleteSchedule(admin: AdminUser, tier: number) {
  const count = await deleteDivisionSchedule(Number(tier));
  log(admin, `Calendrier D${tier} supprimé (${count} matchs)`);
  return count;
}

export async function adminMilestone(admin: AdminUser, input: Record<string, unknown>) {
  const season = await getCurrentSeason();
  if (input.clear) {
    await requireDb().query(`update public.seasons set milestone_label = null, milestone_at = null where id = $1`, [season.id]);
    return;
  }
  const label = String(input.label ?? '').trim().slice(0, 60);
  const date = String(input.date ?? '').trim();
  const time = String(input.time ?? '').trim();
  if (!label || !isValidDate(date) || !isValidTime(time)) throw new LeagueError('Donne un libellé, une date et une heure de Paris.');
  await requireDb().query(`update public.seasons set milestone_label = $2, milestone_at = $3 where id = $1`, [season.id, label, parisToDate(date, time)]);
  log(admin, `Compte à rebours : ${label}`);
}

export async function adminSyncRanks(admin: AdminUser) {
  if (!hirezEnabled()) throw new LeagueError('Aucune clé Paladins configurée (TEMPEST_API_KEY ou HIREZ_DEV_ID / HIREZ_AUTH_KEY).');
  log(admin, 'Relecture des rangs');
  return syncRanks();
}

// ------------------------------------------
// Matchs
// ------------------------------------------
export async function adminMatches(filter: { tier?: number; team?: string; state?: string }) {
  const all = await listMatches({ tier: filter.tier || undefined, teamTag: filter.team || undefined, limit: 200 });
  const state = filter.state;
  return all.filter((m) =>
    !state ? true
      : state === 'upcoming' ? !['confirmed', 'forfeit', 'cancelled'].includes(m.status)
      : state === 'done' ? ['confirmed', 'forfeit'].includes(m.status)
      : state === 'problems' ? ['disputed', 'reported', 'postponed'].includes(m.status)
      : true
  ).map((m) => ({
    ...m,
    teamA: m.teamA && { id: m.teamA.id, tag: m.teamA.tag, name: m.teamA.name },
    teamB: m.teamB && { id: m.teamB.id, tag: m.teamB.tag, name: m.teamB.name }
  }));
}

export async function adminResult(admin: AdminUser, matchId: string, scoreA: number, scoreB: number) {
  if (!Number.isInteger(scoreA) || !Number.isInteger(scoreB)) throw new LeagueError('Score invalide.');
  const match = await adminSetResult(matchId, scoreA, scoreB);
  log(admin, `Résultat forcé ${match.shortId} ${scoreA}-${scoreB}`);
  void announceInThread(match.id, `🛠️ Résultat officiel fixé par un admin : **${match.teamA?.tag} ${scoreA} – ${scoreB} ${match.teamB?.tag}**.`);
  return match;
}

export async function adminMatchForfeit(admin: AdminUser, matchId: string, tag: string) {
  const res = await adminForfeit(matchId, tag);
  log(admin, `Forfait [${String(tag).toUpperCase()}] match ${res.match.shortId}`);
  void announceInThread(res.match.id, `🏳️ Forfait enregistré par un admin pour **[${String(tag).toUpperCase()}]**.`);
  return res;
}

/** Déplace un match pas encore joué ; le check-in repartira de zéro à la nouvelle heure. */
export async function adminReschedule(admin: AdminUser, matchId: string, date: string, time: string) {
  const match = await getMatch(matchId);
  if (!match || !match.teamA || !match.teamB) throw new LeagueError('Match introuvable.');
  if (['confirmed', 'forfeit', 'cancelled', 'live', 'reported', 'disputed'].includes(match.status)) {
    throw new LeagueError('Ce match est déjà joué ou en cours : il ne peut plus être déplacé.');
  }
  if (!isValidDate(date) || !isValidTime(time)) throw new LeagueError('Date ou heure invalide.');
  const at = parisToDate(date, time);
  if (at.getTime() < Date.now()) throw new LeagueError('La nouvelle date est déjà passée.');
  await requireDb().query(
    `update public.matches set scheduled_at = $2, status = 'scheduled', checkin_opened_at = null, checkin_closed_at = null where id = $1`,
    [match.id, at]
  );
  const when = `<t:${Math.floor(at.getTime() / 1000)}:F>`;
  for (const t of [match.teamA, match.teamB]) {
    if (t.captainDiscordId) void sendDm(t.captainDiscordId, `📅 Le match **[${match.teamA.tag}] vs [${match.teamB.tag}]** est déplacé au ${when} par le staff.`);
  }
  void announceInThread(match.id, `📅 Match déplacé par le staff au ${when}. Le check-in rouvrira 30 minutes avant.`);
  log(admin, `Match ${match.shortId} déplacé au ${date} ${time}`);
}

export async function adminThread(admin: AdminUser, matchId: string) {
  const id = await forceThread(matchId);
  log(admin, `Fil créé pour le match ${matchId.slice(0, 8)}`);
  return id;
}

// ------------------------------------------
// Équipes et joueurs
// ------------------------------------------
export async function adminTeams() {
  const season = await getCurrentSeason();
  const extra = (await requireDb().query(
    `select t.tag, t.logo_url, d.tier, st.forfeits, st.jokers_used
     from public.teams t
     left join public.season_teams st on st.team_id = t.id and st.season_id = $1
     left join public.divisions d on d.id = st.division_id
     where t.disbanded_at is null`,
    [season.id]
  )).rows;
  const byTag = new Map(extra.map((r) => [r.tag, r]));
  const profiles = (await requireDb().query(`select id, discord_id from public.profiles where discord_id is not null`)).rows;
  const idOf = new Map(profiles.map((p) => [p.discord_id, p.id]));
  return teamsService.getAllTeams().map((t) => {
    const e = byTag.get(t.tag.toUpperCase()) || {};
    return {
      tag: t.tag, name: t.name, logoUrl: e.logo_url ?? t.logoUrl ?? null,
      divisionTier: e.tier ?? null, forfeits: e.forfeits ?? 0, jokersUsed: e.jokers_used ?? 0,
      players: t.players.map((p) => ({ name: p.name, role: p.role, isCaptain: !!p.isCaptain, profileId: p.discordId ? idOf.get(p.discordId) ?? null : null }))
    };
  }).sort((a, b) => (a.divisionTier ?? 99) - (b.divisionTier ?? 99) || a.name.localeCompare(b.name));
}

function teamOrThrow(tag: string) {
  const team = teamsService.findTeam(String(tag));
  if (!team) throw new LeagueError('Équipe introuvable.');
  return team;
}

export async function adminKick(admin: AdminUser, tag: string, playerName: string) {
  const team = teamOrThrow(tag);
  const target = team.players.find((p) => p.name === playerName);
  if (!target) throw new LeagueError('Ce joueur n\'est pas dans le roster.');
  if (target.isCaptain && team.players.length > 1) throw new LeagueError('Nomme d\'abord un autre capitaine avant de retirer celui-ci.');
  if (team.players.length === 1) throw new LeagueError('C\'est le dernier joueur : dissous plutôt l\'équipe.');
  await teamsService.setTeam({ ...team, players: team.players.filter((p) => p !== target) });
  void syncTeamRoles(team.tag, target.discordId ? [target.discordId] : []);
  if (target.discordId) void sendDm(target.discordId, `Le staff t'a retiré du roster de **[${team.tag}] ${team.name}**.`);
  log(admin, `${target.name} retiré de [${team.tag}]`);
}

export async function adminCaptain(admin: AdminUser, tag: string, playerName: string) {
  const team = teamOrThrow(tag);
  const target = team.players.find((p) => p.name === playerName);
  if (!target) throw new LeagueError('Ce joueur n\'est pas dans le roster.');
  if (!target.discordId) throw new LeagueError('Ce joueur doit avoir un compte Discord relié pour être capitaine.');
  await teamsService.setTeam({ ...team, players: team.players.map((p) => ({ ...p, isCaptain: p === target })) });
  void syncTeamRoles(team.tag);
  void sendDm(target.discordId, `👑 Le staff t'a nommé capitaine de **[${team.tag}] ${team.name}**.`);
  log(admin, `${target.name} capitaine de [${team.tag}]`);
}

export async function adminRole(admin: AdminUser, tag: string, playerName: string, role: string) {
  const team = teamOrThrow(tag);
  if (!team.players.some((p) => p.name === playerName)) throw new LeagueError('Ce joueur n\'est pas dans le roster.');
  await teamsService.setTeam({ ...team, players: team.players.map((p) => (p.name === playerName ? { ...p, role: normalizeRole(role) } : p)) });
  log(admin, `Rôle de ${playerName} ([${team.tag}]) → ${role}`);
}

/** Dissout une équipe à n'importe quel moment de la saison (l'historique des matchs est conservé). */
export async function adminDisband(admin: AdminUser, tag: string) {
  const team = teamOrThrow(tag);
  const role = await requireDb().query<{ discord_role_id: string | null }>(`select discord_role_id from public.teams where tag = $1 and disbanded_at is null`, [team.tag]);
  const memberIds = team.players.map((p) => p.discordId).filter(Boolean) as string[];
  await requireDb().query(`update public.team_invitations i set status = 'cancelled' from public.teams t where t.id = i.team_id and t.tag = $1 and i.status = 'pending'`, [team.tag]);
  await teamsService.deleteTeam(team.id);
  void removeTeamFromDiscord({ tag: team.tag, name: team.name, discordRoleId: role.rows[0]?.discord_role_id ?? null }, memberIds);
  for (const id of memberIds) void sendDm(id, `L'équipe **[${team.tag}] ${team.name}** a été dissoute par le staff.`);
  log(admin, `[${team.tag}] dissoute`);
}

// ------------------------------------------
// Rangs à vérifier
// ------------------------------------------
export async function pendingRanks() {
  const res = await requireDb().query(
    `select id, coalesce(paladins_ign, display_name, discord_username, 'Joueur') as name, avatar_url, rank_current, rank_best, rank_proof_url, rank_updated_at
     from public.profiles
     where rank_current is not null and rank_verified_at is null and coalesce(rank_source, 'declared') = 'declared'
     order by rank_proof_url is null, rank_updated_at nulls last
     limit 100`
  );
  return res.rows.map((r) => ({
    profileId: r.id, name: r.name, avatarUrl: r.avatar_url, rank: r.rank_current, rankBest: r.rank_best,
    proofUrl: r.rank_proof_url, updatedAt: r.rank_updated_at
  }));
}

export async function adminDecideRank(admin: AdminUser, profileId: string, accept: boolean) {
  await decideRank(profileId, admin.discordId, accept);
  log(admin, `Rang ${accept ? 'validé' : 'refusé'} (${profileId.slice(0, 8)})`);
}

// ------------------------------------------
// Tickets « Contacter le staff »
// ------------------------------------------
export async function adminTickets(state: 'open' | 'closed') {
  const res = await requireDb().query(
    `select t.id, t.category, t.subject, t.reason, t.status, t.resolution, t.created_at, t.resolved_at, t.match_id,
            coalesce(p.paladins_ign, p.display_name, p.discord_username) as author, t.opened_by,
            coalesce(c.paladins_ign, c.display_name, c.discord_username) as claimed_by
     from public.tickets t
     left join public.profiles p on p.id = t.opened_by
     left join public.profiles c on c.id = t.claimed_by
     where ${state === 'open' ? `t.status = 'open'` : `t.status <> 'open'`}
     order by t.created_at ${state === 'open' ? 'asc' : 'desc'} limit 100`
  );
  return res.rows.map((r) => ({
    id: r.id, shortId: String(r.id).slice(0, 8),
    category: r.category ? TICKET_CATEGORIES[r.category] || r.category : 'Score contesté',
    subject: r.subject || (r.match_id ? 'Score contesté' : 'Ticket'),
    message: r.reason, status: r.status, resolution: r.resolution,
    author: r.author || 'Inconnu', authorId: r.opened_by, claimedBy: r.claimed_by,
    matchId: r.match_id, createdAt: r.created_at, resolvedAt: r.resolved_at
  }));
}

export async function adminClaimTicket(admin: AdminUser, id: string) {
  await claimTicket(id, admin.discordId);
  void refreshTicketMessage(id);
}

export async function adminCloseTicket(admin: AdminUser, id: string, resolution: string) {
  await closeTicket(id, admin.discordId, resolution);
  void refreshTicketMessage(id);
  log(admin, `Ticket ${id.slice(0, 8)} clos`);
}
