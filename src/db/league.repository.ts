import type pg from 'pg';
import { requireDb, withTransaction } from './index.js';

// ==========================================
// 🗄️ Accès à la base pour les équipes, rosters et profils joueurs
// ==========================================
// Les services (teams.service.ts, player.service.ts) gardent une copie en mémoire
// et passent par ces fonctions pour lire et écrire dans PostgreSQL.

export type RoleType = 'FRONTLINE' | 'DAMAGE' | 'FLANK' | 'SUPPORT' | 'FLEX';
const ROLES: RoleType[] = ['FRONTLINE', 'DAMAGE', 'FLANK', 'SUPPORT', 'FLEX'];

export function normalizeRole(raw: unknown): RoleType {
  const upper = String(raw ?? '').trim().toUpperCase();
  return (ROLES as string[]).includes(upper) ? (upper as RoleType) : 'FLEX';
}

export interface DbPlayerInfo {
  name: string;
  discordId?: string;
  role: RoleType;
  isCaptain?: boolean;
}

export interface DbTeam {
  dbId: string;
  name: string;
  tag: string;
  logoUrl?: string;
  challongeParticipantId?: string;
  players: DbPlayerInfo[];
}

export interface DbPlayerProfile {
  discordId: string;
  ign: string;
  platform: string;
  mainRole?: string | null;
  updatedAt: string;
}

/** Erreur « métier » dont le message peut être montré tel quel à l'utilisateur. */
export class LeagueError extends Error {
  name = 'LeagueError';
}

// ------------------------------------------
// Saison en cours
// ------------------------------------------
async function currentSeasonId(client: pg.PoolClient | pg.Pool): Promise<string> {
  const active = await client.query<{ id: string }>(
    `select id from public.seasons
     where status not in ('draft', 'finished')
     order by number desc limit 1`
  );
  if (active.rows[0]) return active.rows[0].id;

  const latest = await client.query<{ id: string }>(`select id from public.seasons order by number desc limit 1`);
  if (latest.rows[0]) return latest.rows[0].id;

  throw new LeagueError('Aucune saison n\'existe encore. Lance « npm run db:migrate ».');
}

// ------------------------------------------
// Lecture
// ------------------------------------------
export async function loadActiveTeams(): Promise<DbTeam[]> {
  const db = requireDb();
  const seasonId = await currentSeasonId(db);

  const teams = await db.query<{
    id: string; name: string; tag: string; logo_url: string | null;
    challonge_participant_id: string | null; captain_id: string | null;
  }>(
    `select id, name, tag, logo_url, challonge_participant_id, captain_id
     from public.teams where disbanded_at is null order by created_at`
  );

  const roster = await db.query<{
    team_id: string; profile_id: string; role: RoleType; discord_id: string | null;
    display_name: string | null; paladins_ign: string | null; discord_username: string | null;
  }>(
    `select re.team_id, re.profile_id, re.role, p.discord_id, p.display_name, p.paladins_ign, p.discord_username
     from public.roster_entries re
     join public.profiles p on p.id = re.profile_id
     where re.season_id = $1 and re.left_at is null
     order by re.is_substitute, re.joined_at`,
    [seasonId]
  );

  return teams.rows.map((t) => ({
    dbId: t.id,
    name: t.name,
    tag: t.tag,
    logoUrl: t.logo_url || undefined,
    challongeParticipantId: t.challonge_participant_id || undefined,
    players: roster.rows
      .filter((r) => r.team_id === t.id)
      .map((r) => ({
        name: r.display_name || r.paladins_ign || r.discord_username || 'Joueur',
        discordId: r.discord_id || undefined,
        role: r.role,
        isCaptain: r.profile_id === t.captain_id
      }))
  }));
}

export async function countActiveTeams(): Promise<number> {
  const res = await requireDb().query<{ n: number }>(`select count(*)::int as n from public.teams where disbanded_at is null`);
  return res.rows[0].n;
}

// ------------------------------------------
// Écriture d'une équipe et de son roster (tout ou rien)
// ------------------------------------------
async function upsertProfileForPlayer(
  client: pg.PoolClient,
  player: DbPlayerInfo,
  currentByName: Map<string, string>
): Promise<string> {
  if (player.discordId) {
    const res = await client.query<{ id: string }>(
      `insert into public.profiles (discord_id, display_name)
       values ($1, $2)
       on conflict (discord_id) do update set display_name = excluded.display_name
       returning id`,
      [player.discordId, player.name]
    );
    return res.rows[0].id;
  }

  // Joueur sans Discord : on réutilise sa fiche s'il était déjà dans ce roster (même nom)
  const existing = currentByName.get(player.name.trim().toLowerCase());
  if (existing) return existing;

  const res = await client.query<{ id: string }>(
    `insert into public.profiles (display_name) values ($1) returning id`,
    [player.name]
  );
  return res.rows[0].id;
}

function translateDbError(err: any, players: DbPlayerInfo[]): Error {
  if (err instanceof LeagueError) return err;
  if (err?.code === '23505' && err?.constraint === 'roster_one_team_per_season') {
    return new LeagueError('Un des joueurs est déjà dans une autre équipe cette saison. Retire-le d\'abord de son équipe actuelle.');
  }
  if (err?.code === '23505' && err?.constraint === 'teams_name_unique') {
    return new LeagueError('Ce nom d\'équipe est déjà pris.');
  }
  if (err?.code === '23505' && err?.constraint === 'teams_tag_unique') {
    return new LeagueError('Ce tag est déjà utilisé par une autre équipe.');
  }
  if (err?.code === '23514' && String(err?.constraint || '').startsWith('teams_tag')) {
    return new LeagueError('Le tag doit contenir uniquement des lettres majuscules et des chiffres (2 à 6 caractères).');
  }
  if (err?.code === '23514' && String(err?.constraint || '').startsWith('teams_name')) {
    return new LeagueError('Le nom d\'équipe doit faire entre 2 et 40 caractères.');
  }
  if (String(err?.message || '').includes('Roster complet')) {
    return new LeagueError(`Roster complet : 7 joueurs maximum par équipe (${players.length} demandés).`);
  }
  return err;
}

export async function saveTeam(team: {
  name: string; tag: string; logoUrl?: string; challongeParticipantId?: string | number; players: DbPlayerInfo[];
}): Promise<DbTeam> {
  const tag = team.tag.trim().toUpperCase();
  const players = team.players.filter((p) => p && p.name && p.name.trim());

  try {
    return await withTransaction(async (client) => {
      const seasonId = await currentSeasonId(client);

      // 1. Équipe (retrouvée par son tag parmi les équipes actives)
      const found = await client.query<{ id: string }>(
        `select id from public.teams where tag = $1 and disbanded_at is null for update`,
        [tag]
      );

      let teamId: string;
      if (found.rows[0]) {
        teamId = found.rows[0].id;
        await client.query(
          `update public.teams
           set name = $2, logo_url = coalesce($3, logo_url),
               challonge_participant_id = coalesce($4, challonge_participant_id)
           where id = $1`,
          [teamId, team.name.trim(), team.logoUrl || null, team.challongeParticipantId != null ? String(team.challongeParticipantId) : null]
        );
      } else {
        const inserted = await client.query<{ id: string }>(
          `insert into public.teams (name, tag, logo_url, challonge_participant_id)
           values ($1, $2, $3, $4) returning id`,
          [team.name.trim(), tag, team.logoUrl || null, team.challongeParticipantId != null ? String(team.challongeParticipantId) : null]
        );
        teamId = inserted.rows[0].id;
      }

      // 2. Inscription à la saison en cours
      await client.query(
        `insert into public.season_teams (season_id, team_id) values ($1, $2) on conflict do nothing`,
        [seasonId, teamId]
      );

      // 3. Roster : on compare l'actuel au voulu
      const current = await client.query<{ entry_id: string; profile_id: string; discord_id: string | null; display_name: string | null }>(
        `select re.id as entry_id, re.profile_id, p.discord_id, p.display_name
         from public.roster_entries re join public.profiles p on p.id = re.profile_id
         where re.season_id = $1 and re.team_id = $2 and re.left_at is null`,
        [seasonId, teamId]
      );
      const currentByName = new Map<string, string>();
      for (const row of current.rows) {
        if (!row.discord_id && row.display_name) currentByName.set(row.display_name.trim().toLowerCase(), row.profile_id);
      }

      const wanted: { profileId: string; role: RoleType; isSubstitute: boolean; isCaptain: boolean }[] = [];
      for (const [index, player] of players.entries()) {
        const profileId = await upsertProfileForPlayer(client, player, currentByName);
        if (wanted.some((w) => w.profileId === profileId)) continue; // doublon dans la liste
        wanted.push({ profileId, role: normalizeRole(player.role), isSubstitute: index >= 5, isCaptain: !!player.isCaptain });
      }

      const wantedIds = new Set(wanted.map((w) => w.profileId));

      // Départs d'abord (libère des places avant les arrivées)
      for (const row of current.rows) {
        if (!wantedIds.has(row.profile_id)) {
          await client.query(`update public.roster_entries set left_at = now() where id = $1`, [row.entry_id]);
        }
      }

      const currentIds = new Map(current.rows.map((r) => [r.profile_id, r.entry_id]));
      for (const w of wanted) {
        const entryId = currentIds.get(w.profileId);
        if (entryId) {
          await client.query(
            `update public.roster_entries set role = $2, is_substitute = $3 where id = $1`,
            [entryId, w.role, w.isSubstitute]
          );
        } else {
          await client.query(
            `insert into public.roster_entries (season_id, team_id, profile_id, role, is_substitute)
             values ($1, $2, $3, $4, $5)`,
            [seasonId, teamId, w.profileId, w.role, w.isSubstitute]
          );
        }
      }

      // 4. Capitaine
      const captain = wanted.find((w) => w.isCaptain) || wanted[0];
      await client.query(`update public.teams set captain_id = $2 where id = $1`, [teamId, captain?.profileId || null]);

      const saved = await client.query<{ name: string; tag: string; logo_url: string | null; challonge_participant_id: string | null }>(
        `select name, tag, logo_url, challonge_participant_id from public.teams where id = $1`,
        [teamId]
      );

      return {
        dbId: teamId,
        name: saved.rows[0].name,
        tag: saved.rows[0].tag,
        logoUrl: saved.rows[0].logo_url || undefined,
        challongeParticipantId: saved.rows[0].challonge_participant_id || undefined,
        players: players.map((p, i) => ({
          name: p.name.trim(),
          discordId: p.discordId,
          role: normalizeRole(p.role),
          isCaptain: wanted[i] ? wanted[i].profileId === captain?.profileId : false
        }))
      };
    });
  } catch (err) {
    throw translateDbError(err, players);
  }
}

/** Dissout une équipe : elle sort des listes, mais son historique (matchs, rosters) est conservé. */
export async function disbandTeam(tag: string): Promise<boolean> {
  return withTransaction(async (client) => {
    const res = await client.query<{ id: string }>(
      `update public.teams set disbanded_at = now()
       where tag = $1 and disbanded_at is null returning id`,
      [tag.trim().toUpperCase()]
    );
    if (!res.rows[0]) return false;
    await client.query(
      `update public.roster_entries set left_at = now() where team_id = $1 and left_at is null`,
      [res.rows[0].id]
    );
    return true;
  });
}

// ------------------------------------------
// Profils joueurs (/link-ign)
// ------------------------------------------
export async function loadPlayerProfiles(): Promise<DbPlayerProfile[]> {
  const res = await requireDb().query<{
    discord_id: string; paladins_ign: string; platform: string | null; main_role: string | null; updated_at: Date;
  }>(
    `select discord_id, paladins_ign, platform, main_role, updated_at
     from public.profiles where discord_id is not null and paladins_ign is not null`
  );
  return res.rows.map((r) => ({
    discordId: r.discord_id,
    ign: r.paladins_ign,
    platform: r.platform || 'PC',
    mainRole: r.main_role ? r.main_role.charAt(0) + r.main_role.slice(1).toLowerCase() : null,
    updatedAt: r.updated_at.toISOString()
  }));
}

export async function savePlayerProfile(profile: {
  discordId: string; ign: string; platform: string; mainRole?: string | null;
}): Promise<DbPlayerProfile> {
  const role = profile.mainRole ? normalizeRole(profile.mainRole) : null;
  const res = await requireDb().query<{ updated_at: Date }>(
    `insert into public.profiles (discord_id, paladins_ign, platform, main_role, display_name)
     values ($1, $2, $3, $4, $2)
     on conflict (discord_id) do update
       set paladins_ign = excluded.paladins_ign,
           platform = excluded.platform,
           main_role = excluded.main_role
     returning updated_at`,
    [profile.discordId, profile.ign, profile.platform, role]
  );
  return {
    discordId: profile.discordId,
    ign: profile.ign,
    platform: profile.platform,
    mainRole: profile.mainRole ?? null,
    updatedAt: res.rows[0].updated_at.toISOString()
  };
}

export async function clearPlayerProfile(discordId: string): Promise<boolean> {
  const res = await requireDb().query(
    `update public.profiles set paladins_ign = null where discord_id = $1 and paladins_ign is not null`,
    [discordId]
  );
  return (res.rowCount ?? 0) > 0;
}
