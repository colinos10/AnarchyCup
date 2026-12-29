import { requireDb, withTransaction } from '../db/index.js';
import { LeagueError, normalizeRole, type RoleType } from '../db/league.repository.js';
import {
  getCurrentSeason, getMatch, createReport, confirmReport, disputeReport, type LeagueMatch
} from '../db/league-matches.repository.js';
import { teamsService, type RosterTeam } from './teams.service.js';
import {
  ensureTeamOnDiscord, syncTeamRoles, removeTeamFromDiscord, sendDm, sendReportToOpponent
} from './discord-sync.service.js';
import { LoggerService } from './logger.js';

// ==========================================
// 🛡️ Gestion d'équipe depuis le site
// Toutes les modifications de roster passent par teamsService (base + cache du bot),
// puis sont reportées sur Discord (rôles, salons) en arrière-plan.
// ==========================================

const MAX_ROSTER = 7;
const MAX_JOKERS = 2;

interface ProfileRow {
  id: string;
  discord_id: string | null;
  name: string;
  main_role: string | null;
  paladins_ign: string | null;
  is_admin: boolean;
}

async function profile(profileId: string): Promise<ProfileRow> {
  const res = await requireDb().query<ProfileRow>(
    `select id, discord_id, coalesce(paladins_ign, display_name, discord_username, 'Joueur') as name,
            main_role, paladins_ign, is_admin
     from public.profiles where id = $1`,
    [profileId]
  );
  if (!res.rows[0]) throw new LeagueError('Profil introuvable.');
  return res.rows[0];
}

/** Équipe de la saison en cours d'un joueur (ou null). */
export async function teamOfProfile(profileId: string): Promise<RosterTeam | null> {
  const season = await getCurrentSeason();
  const res = await requireDb().query<{ tag: string }>(
    `select t.tag from public.roster_entries re join public.teams t on t.id = re.team_id
     where re.profile_id = $1 and re.season_id = $2 and re.left_at is null and t.disbanded_at is null`,
    [profileId, season.id]
  );
  return res.rows[0] ? teamsService.findTeam(res.rows[0].tag) || null : null;
}

export async function requireCaptain(profileId: string): Promise<{ team: RosterTeam; me: ProfileRow }> {
  const me = await profile(profileId);
  const team = await teamOfProfile(profileId);
  if (!team) throw new LeagueError('Tu n\'es dans aucune équipe.');
  const captain = team.players.find((p) => p.isCaptain);
  if (!captain || captain.discordId !== me.discord_id) throw new LeagueError('Seul le capitaine peut faire ça.');
  return { team, me };
}

/** Règles de changement de roster selon la phase de la saison. */
async function rosterChangePolicy(teamTag: string, adding: boolean): Promise<{ useJoker: boolean }> {
  const season = await getCurrentSeason();
  if (['barrages', 'finished'].includes(season.status)) {
    throw new LeagueError('Les rosters sont gelés pendant les barrages et après la fin de la saison (le mercato a lieu entre deux saisons).');
  }
  if (!adding || ['draft', 'registration', 'seeding'].includes(season.status)) return { useJoker: false };

  const res = await requireDb().query<{ jokers_used: number }>(
    `select st.jokers_used from public.season_teams st join public.teams t on t.id = st.team_id
     where st.season_id = $1 and t.tag = $2`,
    [season.id, teamTag]
  );
  const used = res.rows[0]?.jokers_used ?? 0;
  if (used >= MAX_JOKERS) {
    throw new LeagueError(`Ton équipe a déjà utilisé ses ${MAX_JOKERS} jokers : plus aucun ajout de joueur possible cette saison.`);
  }
  return { useJoker: true };
}

async function consumeJoker(teamTag: string): Promise<void> {
  const season = await getCurrentSeason();
  await requireDb().query(
    `update public.season_teams st set jokers_used = jokers_used + 1
     from public.teams t where t.id = st.team_id and st.season_id = $1 and t.tag = $2`,
    [season.id, teamTag]
  );
}

export async function notify(profileId: string, type: string, payload: Record<string, unknown>): Promise<void> {
  await requireDb().query(`insert into public.notifications (profile_id, type, payload) values ($1, $2, $3)`, [profileId, type, payload]);
}

function withPlayers(team: RosterTeam, players: RosterTeam['players']): RosterTeam {
  return { ...team, players };
}

// ------------------------------------------
// Création / dissolution
// ------------------------------------------
export async function createTeam(profileId: string, input: { name?: string; tag?: string; logoUrl?: string }): Promise<RosterTeam> {
  const me = await profile(profileId);
  if (!me.discord_id) throw new LeagueError('Connecte-toi avec Discord pour créer une équipe.');
  if (!me.paladins_ign) throw new LeagueError('Renseigne d\'abord ton pseudo Paladins dans ton profil.');
  if (await teamOfProfile(profileId)) throw new LeagueError('Tu fais déjà partie d\'une équipe cette saison.');

  const season = await getCurrentSeason();
  if (!['draft', 'registration', 'seeding'].includes(season.status) && !me.is_admin) {
    throw new LeagueError('Les inscriptions sont fermées pour cette saison. Contacte un admin.');
  }

  const name = String(input.name ?? '').trim().replace(/\s+/g, ' ');
  const tag = String(input.tag ?? '').trim().toUpperCase();
  if (name.length < 2 || name.length > 40) throw new LeagueError('Le nom de l\'équipe doit faire entre 2 et 40 caractères.');
  if (!/^[A-Z0-9]{2,6}$/.test(tag)) throw new LeagueError('Le tag doit contenir 2 à 6 lettres ou chiffres (ex. RVL).');
  const logo = String(input.logoUrl ?? '').trim();
  if (logo && !/^https:\/\/\S+$/.test(logo)) throw new LeagueError('Le logo doit être un lien https vers une image.');

  const seats = await requireDb().query<{ n: number; max: number }>(
    `select count(*)::int as n, (select max_teams from public.seasons where id = $1) as max
     from public.season_teams where season_id = $1 and disqualified_at is null`,
    [season.id]
  );
  if (seats.rows[0].n >= seats.rows[0].max && !me.is_admin) {
    throw new LeagueError(`Les ${seats.rows[0].max} places de la saison sont prises.`);
  }

  const team = await teamsService.setTeam({
    id: tag.toLowerCase(),
    name,
    tag,
    logo: logo || undefined,
    players: [{ name: me.name, discordId: me.discord_id, role: normalizeRole(me.main_role), isCaptain: true }]
  });
  LoggerService.info(`Équipe [${tag}] ${name} créée sur le site par ${me.name}`, 'SITE');
  void ensureTeamOnDiscord(tag);
  return team;
}

export async function disbandTeam(profileId: string): Promise<void> {
  const { team } = await requireCaptain(profileId);
  const season = await getCurrentSeason();
  if (!['draft', 'registration'].includes(season.status)) {
    throw new LeagueError('La saison a commencé : seul un admin peut dissoudre une équipe.');
  }
  const role = await requireDb().query<{ discord_role_id: string | null }>(`select discord_role_id from public.teams where tag = $1 and disbanded_at is null`, [team.tag]);
  const memberIds = team.players.map((p) => p.discordId).filter(Boolean) as string[];
  await requireDb().query(`update public.team_invitations i set status = 'cancelled' from public.teams t where t.id = i.team_id and t.tag = $1 and i.status = 'pending'`, [team.tag]);
  await teamsService.deleteTeam(team.id);
  void removeTeamFromDiscord({ tag: team.tag, name: team.name, discordRoleId: role.rows[0]?.discord_role_id ?? null }, memberIds);
}

// ------------------------------------------
// Invitations
// ------------------------------------------
export async function searchFreePlayers(query: string) {
  const season = await getCurrentSeason();
  const q = `%${query.trim().replace(/[%_]/g, '')}%`;
  if (q.length < 4) return [];
  const res = await requireDb().query<{ id: string; name: string; avatar_url: string | null; main_role: string | null; region: string; rank_current: string | null; rank_verified_at: string | null }>(
    `select p.id, coalesce(p.paladins_ign, p.display_name, p.discord_username) as name, p.avatar_url, p.main_role, p.region,
            p.rank_current, p.rank_verified_at
     from public.profiles p
     where p.discord_id is not null
       and (p.paladins_ign ilike $2 or p.display_name ilike $2 or p.discord_username ilike $2)
       and not exists (select 1 from public.roster_entries re where re.profile_id = p.id and re.season_id = $1 and re.left_at is null)
     order by name limit 10`,
    [season.id, q]
  );
  return res.rows.map((r) => ({ id: r.id, name: r.name, avatarUrl: r.avatar_url, mainRole: r.main_role, region: r.region, rank: r.rank_current, rankVerified: !!r.rank_verified_at }));
}

export async function invitePlayer(profileId: string, targetProfileId: string): Promise<void> {
  const { team, me } = await requireCaptain(profileId);
  if (team.players.length >= MAX_ROSTER) throw new LeagueError('Ton roster est complet (7 joueurs maximum).');
  const target = await profile(targetProfileId);
  if (!target.discord_id) throw new LeagueError('Ce joueur ne s\'est jamais connecté avec Discord.');
  if (await teamOfProfile(targetProfileId)) throw new LeagueError(`${target.name} fait déjà partie d'une équipe.`);
  await rosterChangePolicy(team.tag, true);

  const season = await getCurrentSeason();
  try {
    await requireDb().query(
      `insert into public.team_invitations (team_id, season_id, profile_id, invited_by)
       select id, $2, $3, $4 from public.teams where tag = $1 and disbanded_at is null`,
      [team.tag, season.id, targetProfileId, profileId]
    );
  } catch (err: any) {
    if (err?.constraint === 'one_pending_invite') throw new LeagueError(`${target.name} a déjà une invitation de ton équipe en attente.`);
    throw err;
  }
  await notify(targetProfileId, 'invitation', { team: team.tag, teamName: team.name, from: me.name });
  const site = process.env.PUBLIC_URL ? `${process.env.PUBLIC_URL.replace(/\/+$/, '')}/mon-equipe` : 'le site de la ligue, page « Mon équipe »';
  void sendDm(target.discord_id, `📨 **${me.name}** t'invite à rejoindre l'équipe **[${team.tag}] ${team.name}** dans l'Anarchy Cup.\nAccepte ou refuse sur ${site}`);
}

export async function listMyInvitations(profileId: string) {
  const res = await requireDb().query(
    `select i.id, t.tag, t.name, t.logo_url, coalesce(p.paladins_ign, p.display_name, p.discord_username) as invited_by, i.created_at
     from public.team_invitations i
     join public.teams t on t.id = i.team_id and t.disbanded_at is null
     left join public.profiles p on p.id = i.invited_by
     where i.profile_id = $1 and i.status = 'pending'
     order by i.created_at desc`,
    [profileId]
  );
  return res.rows.map((r) => ({ id: r.id, team: { tag: r.tag, name: r.name, logoUrl: r.logo_url }, invitedBy: r.invited_by, createdAt: r.created_at }));
}

export async function listTeamInvitations(tag: string) {
  const res = await requireDb().query(
    `select i.id, coalesce(p.paladins_ign, p.display_name, p.discord_username) as name, p.avatar_url, i.created_at
     from public.team_invitations i
     join public.teams t on t.id = i.team_id
     join public.profiles p on p.id = i.profile_id
     where t.tag = $1 and t.disbanded_at is null and i.status = 'pending'
     order by i.created_at desc`,
    [tag]
  );
  return res.rows.map((r) => ({ id: r.id, name: r.name, avatarUrl: r.avatar_url, createdAt: r.created_at }));
}

export async function cancelInvitation(profileId: string, invitationId: string): Promise<void> {
  const { team } = await requireCaptain(profileId);
  const res = await requireDb().query(
    `update public.team_invitations i set status = 'cancelled', answered_at = now()
     from public.teams t where t.id = i.team_id and t.tag = $2 and i.id = $1 and i.status = 'pending'`,
    [invitationId, team.tag]
  );
  if (!res.rowCount) throw new LeagueError('Invitation introuvable ou déjà traitée.');
}

export async function answerInvitation(profileId: string, invitationId: string, accept: boolean): Promise<RosterTeam | null> {
  const me = await profile(profileId);
  const inv = await requireDb().query<{ id: string; tag: string; invited_by: string | null }>(
    `select i.id, t.tag, i.invited_by from public.team_invitations i
     join public.teams t on t.id = i.team_id and t.disbanded_at is null
     where i.id = $1 and i.profile_id = $2 and i.status = 'pending'`,
    [invitationId, profileId]
  );
  const invitation = inv.rows[0];
  if (!invitation) throw new LeagueError('Invitation introuvable ou expirée.');

  if (!accept) {
    await requireDb().query(`update public.team_invitations set status = 'declined', answered_at = now() where id = $1`, [invitation.id]);
    if (invitation.invited_by) await notify(invitation.invited_by, 'invitation_declined', { team: invitation.tag, player: me.name });
    return null;
  }

  if (await teamOfProfile(profileId)) throw new LeagueError('Tu fais déjà partie d\'une équipe : quitte-la avant d\'en rejoindre une autre.');
  const team = teamsService.findTeam(invitation.tag);
  if (!team) throw new LeagueError('Cette équipe n\'existe plus.');
  if (team.players.length >= MAX_ROSTER) throw new LeagueError('Le roster de cette équipe est complet.');
  const { useJoker } = await rosterChangePolicy(team.tag, true);

  const saved = await teamsService.setTeam(withPlayers(team, [
    ...team.players,
    { name: me.name, discordId: me.discord_id || undefined, role: normalizeRole(me.main_role) as RoleType, isCaptain: false }
  ]));
  if (useJoker) await consumeJoker(team.tag);

  await withTransaction(async (client) => {
    await client.query(`update public.team_invitations set status = 'accepted', answered_at = now() where id = $1`, [invitation.id]);
    // Un joueur qui rejoint une équipe perd ses autres invitations
    await client.query(`update public.team_invitations set status = 'expired', answered_at = now() where profile_id = $1 and status = 'pending'`, [profileId]);
  });
  if (invitation.invited_by) await notify(invitation.invited_by, 'invitation_accepted', { team: team.tag, player: me.name });
  LoggerService.info(`${me.name} a rejoint [${team.tag}] depuis le site${useJoker ? ' (joker utilisé)' : ''}`, 'SITE');
  // Son annonce « Je cherche une équipe » n'a plus lieu d'être
  await requireDb().query(
    `update public.recruitment_posts set status = 'closed', updated_at = now() where author_id = $1 and type = 'lft' and status = 'open'`,
    [profileId]
  );
  void syncTeamRoles(team.tag);
  return saved;
}

// ------------------------------------------
// Roster
// ------------------------------------------
export async function leaveTeam(profileId: string): Promise<void> {
  const me = await profile(profileId);
  const team = await teamOfProfile(profileId);
  if (!team) throw new LeagueError('Tu n\'es dans aucune équipe.');
  const mine = team.players.find((p) => p.discordId === me.discord_id);
  if (mine?.isCaptain) {
    throw new LeagueError(team.players.length > 1
      ? 'Tu es capitaine : nomme d\'abord un autre capitaine avant de partir.'
      : 'Tu es le seul joueur : dissous l\'équipe plutôt que de la quitter.');
  }
  await rosterChangePolicy(team.tag, false);
  await teamsService.setTeam(withPlayers(team, team.players.filter((p) => p.discordId !== me.discord_id)));
  void syncTeamRoles(team.tag, me.discord_id ? [me.discord_id] : []);
}

export async function kickPlayer(profileId: string, playerName: string): Promise<void> {
  const { team } = await requireCaptain(profileId);
  const target = team.players.find((p) => p.name === playerName);
  if (!target) throw new LeagueError('Ce joueur n\'est pas dans ton roster.');
  if (target.isCaptain) throw new LeagueError('Tu ne peux pas t\'exclure toi-même.');
  await rosterChangePolicy(team.tag, false);
  await teamsService.setTeam(withPlayers(team, team.players.filter((p) => p !== target)));
  void syncTeamRoles(team.tag, target.discordId ? [target.discordId] : []);
  if (target.discordId) void sendDm(target.discordId, `Tu as été retiré du roster de **[${team.tag}] ${team.name}**.`);
}

export async function setCaptain(profileId: string, playerName: string): Promise<void> {
  const { team } = await requireCaptain(profileId);
  const target = team.players.find((p) => p.name === playerName);
  if (!target) throw new LeagueError('Ce joueur n\'est pas dans ton roster.');
  if (!target.discordId) throw new LeagueError('Ce joueur doit avoir un compte Discord relié pour être capitaine.');
  await teamsService.setTeam(withPlayers(team, team.players.map((p) => ({ ...p, isCaptain: p === target }))));
  void syncTeamRoles(team.tag);
  void sendDm(target.discordId, `👑 Tu es maintenant capitaine de **[${team.tag}] ${team.name}**.`);
}

export async function setPlayerRole(profileId: string, playerName: string, role: string): Promise<void> {
  const { team } = await requireCaptain(profileId);
  if (!team.players.some((p) => p.name === playerName)) throw new LeagueError('Ce joueur n\'est pas dans ton roster.');
  await teamsService.setTeam(withPlayers(team, team.players.map((p) => (p.name === playerName ? { ...p, role: normalizeRole(role) } : p))));
}

// ------------------------------------------
// Matchs et scores
// ------------------------------------------
export async function myTeamMatches(profileId: string) {
  const me = await profile(profileId);
  const team = await teamOfProfile(profileId);
  if (!team) return [];
  const season = await getCurrentSeason();
  const res = await requireDb().query<{ id: string }>(
    `select m.id from public.matches m join public.teams t on t.id in (m.team_a_id, m.team_b_id)
     where m.season_id = $1 and t.tag = $2 and m.status not in ('confirmed', 'forfeit', 'cancelled')
     order by m.scheduled_at nulls last limit 20`,
    [season.id, team.tag]
  );
  const out = [];
  for (const row of res.rows) {
    const match = (await getMatch(row.id))!;
    const report = await requireDb().query<{ id: string; reporting_team: string; score_a: number; score_b: number; screenshots: string[] }>(
      `select id, reporting_team, score_a, score_b, screenshots from public.match_reports where match_id = $1 and status = 'pending'`,
      [row.id]
    );
    const isCaptain = [match.teamA?.captainDiscordId, match.teamB?.captainDiscordId].includes(me.discord_id);
    const mySideId = match.teamA?.tag === team.tag ? match.teamA?.id : match.teamB?.id;
    const r = report.rows[0];
    out.push({
      ...publicMatch(match),
      canReport: isCaptain && ['scheduled', 'checkin', 'live', 'postponed'].includes(match.status),
      pendingReport: r ? {
        id: r.id, scoreA: r.score_a, scoreB: r.score_b, screenshots: r.screenshots,
        byMyTeam: r.reporting_team === mySideId,
        canAnswer: isCaptain && r.reporting_team !== mySideId
      } : null
    });
  }
  return out;
}

function publicMatch(m: LeagueMatch) {
  return {
    ...m,
    teamA: m.teamA && { id: m.teamA.id, tag: m.teamA.tag, name: m.teamA.name },
    teamB: m.teamB && { id: m.teamB.id, tag: m.teamB.tag, name: m.teamB.name }
  };
}

export async function reportScoreFromSite(profileId: string, matchId: string, myScore: number, theirScore: number, screenshots: string[]) {
  const me = await profile(profileId);
  if (!me.discord_id) throw new LeagueError('Compte Discord requis.');
  if (screenshots.length < myScore + theirScore) {
    throw new LeagueError(`Il faut une capture de l'écran de fin pour chaque manche jouée (${myScore + theirScore} attendue(s)).`);
  }
  const { report, match, opponentCaptainDiscordId } = await createReport({
    matchId, reporterDiscordId: me.discord_id, myScore, theirScore, screenshots
  });

  if (opponentCaptainDiscordId) {
    const opp = await requireDb().query<{ id: string }>(`select id from public.profiles where discord_id = $1`, [opponentCaptainDiscordId]);
    if (opp.rows[0]) await notify(opp.rows[0].id, 'score_to_confirm', { match: match.id, scoreA: report.scoreA, scoreB: report.scoreB });
    void sendReportToOpponent({
      discordId: opponentCaptainDiscordId,
      reportId: report.id,
      title: `📝 [${match.teamA!.tag}] ${report.scoreA} - ${report.scoreB} [${match.teamB!.tag}]`,
      description: `Score déclaré par **${me.name}**. Confirme-le s'il est juste, conteste-le sinon.`,
      screenshots
    });
  }
  LoggerService.info(`Score déclaré sur le site ${match.shortId} : ${report.scoreA}-${report.scoreB} par ${me.name}`, 'SITE');
}

export async function answerReportFromSite(profileId: string, reportId: string, accept: boolean, reason?: string) {
  const me = await profile(profileId);
  if (!me.discord_id) throw new LeagueError('Compte Discord requis.');
  if (accept) {
    await confirmReport(reportId, me.discord_id, false);
  } else {
    const text = String(reason ?? '').trim();
    if (text.length < 5) throw new LeagueError('Explique en quelques mots ce qui ne va pas dans ce score.');
    const { match, ticketId } = await disputeReport(reportId, me.discord_id, text);
    await LoggerService.logToDiscord('⚠️ Score contesté (site)', `[${match.teamA?.tag}] vs [${match.teamB?.tag}]\n**Raison :** ${text}`, 0xff3d6e,
      [{ name: 'Ticket', value: `\`${ticketId.slice(0, 8)}\``, inline: true }]).catch(() => null);
  }
}

// ------------------------------------------
// Notifications
// ------------------------------------------
export async function listNotifications(profileId: string) {
  const res = await requireDb().query(
    `select id, type, payload, read_at, created_at from public.notifications where profile_id = $1 order by created_at desc limit 30`,
    [profileId]
  );
  return res.rows.map((r) => ({ id: r.id, type: r.type, payload: r.payload, read: !!r.read_at, createdAt: r.created_at }));
}

/** scope : 'recrutement' (réponses aux annonces), 'scrims', 'contact' (tickets), 'equipe' (le reste). */
export async function markNotificationsRead(profileId: string, scope?: string): Promise<void> {
  const filter = scope === 'recrutement' ? `and type = 'contact'`
    : scope === 'scrims' ? `and type = 'scrim'`
    : scope === 'contact' ? `and type = 'ticket'`
    : scope === 'profil' ? `and type = 'rang'`
    : scope === 'equipe' ? `and type not in ('contact', 'scrim', 'ticket', 'rang')` : '';
  await requireDb().query(`update public.notifications set read_at = now() where profile_id = $1 and read_at is null ${filter}`, [profileId]);
}
