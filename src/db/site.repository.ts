import { requireDb } from './index.js';
import { LeagueError, normalizeRole } from './league.repository.js';
import { getCurrentSeason } from './league-matches.repository.js';

// ==========================================
// 🌐 Données pour le site : profils et équipes publiques
// ==========================================

const REGIONS = ['EU', 'NA', 'BR', 'LATAM', 'SEA', 'OCE', 'OTHER'] as const;

export interface PublicPlayer {
  id: string;
  name: string;
  role: string;
  isCaptain: boolean;
  isSubstitute: boolean;
  avatarUrl: string | null;
  paladinsIgn: string | null;
  region: string;
  rank: string | null;
  rankVerified: boolean;
}

export interface PublicTeam {
  tag: string;
  name: string;
  logoUrl: string | null;
  region: string;
  divisionTier: number | null;
  players: PublicPlayer[];
}

export async function listPublicTeams(tag?: string): Promise<PublicTeam[]> {
  const season = await getCurrentSeason();
  const db = requireDb();
  const params: unknown[] = [season.id];
  let filter = '';
  if (tag) { params.push(tag.toUpperCase()); filter = `and t.tag = $2`; }

  const teams = await db.query<{ id: string; tag: string; name: string; logo_url: string | null; region: string; captain_id: string | null; tier: number | null }>(
    `select t.id, t.tag, t.name, t.logo_url, t.region, t.captain_id, d.tier
     from public.teams t
     left join public.season_teams st on st.team_id = t.id and st.season_id = $1
     left join public.divisions d on d.id = st.division_id
     where t.disbanded_at is null ${filter}
     order by d.tier nulls last, t.name`,
    params
  );
  if (teams.rows.length === 0) return [];

  const roster = await db.query<{
    team_id: string; profile_id: string; role: string; is_substitute: boolean;
    display_name: string | null; discord_username: string | null; paladins_ign: string | null; avatar_url: string | null; region: string;
    rank_current: string | null; rank_verified_at: string | null;
  }>(
    `select re.team_id, re.profile_id, re.role, re.is_substitute,
            p.display_name, p.discord_username, p.paladins_ign, p.avatar_url, p.region, p.rank_current, p.rank_verified_at
     from public.roster_entries re join public.profiles p on p.id = re.profile_id
     where re.season_id = $1 and re.left_at is null and re.team_id = any($2::uuid[])
     order by re.is_substitute, re.joined_at`,
    [season.id, teams.rows.map((t) => t.id)]
  );

  return teams.rows.map((t) => ({
    tag: t.tag,
    name: t.name,
    logoUrl: t.logo_url,
    region: t.region,
    divisionTier: t.tier,
    players: roster.rows
      .filter((r) => r.team_id === t.id)
      .map((r) => ({
        id: r.profile_id,
        name: r.paladins_ign || r.display_name || r.discord_username || 'Joueur',
        role: r.role,
        isCaptain: r.profile_id === t.captain_id,
        isSubstitute: r.is_substitute,
        avatarUrl: r.avatar_url,
        paladinsIgn: r.paladins_ign,
        region: r.region,
        rank: r.rank_current,
        rankVerified: !!r.rank_verified_at
      }))
  }));
}

export interface PlayerPage {
  id: string;
  name: string;
  avatarUrl: string | null;
  paladinsIgn: string | null;
  region: string;
  platform: string | null;
  mainRole: string | null;
  twitchUrl: string | null;
  memberSince: string;
  rank: string | null;
  rankBest: string | null;
  rankVerified: boolean;
  rankSource: string | null;
  rankTp: number | null;
  team: { tag: string; name: string; logoUrl: string | null; role: string; isCaptain: boolean; isSubstitute: boolean } | null;
  history: { season: number; tag: string; name: string; isSubstitute: boolean; current: boolean }[];
}

/** Fiche publique d'un joueur. Rien de privé : ni ID Discord, ni ID Paladins, ni capture de preuve. */
export async function getPlayerPage(profileId: string): Promise<PlayerPage | null> {
  const db = requireDb();
  const season = await getCurrentSeason();
  const p = (await db.query(
    `select id, coalesce(paladins_ign, display_name, discord_username, 'Joueur') as name, avatar_url, paladins_ign, region, platform,
            main_role, twitch_url, created_at, rank_current, rank_best, rank_verified_at, rank_source, rank_tp
     from public.profiles where id = $1`, [profileId])).rows[0];
  if (!p) return null;
  const cur = (await db.query(
    `select t.tag, t.name, t.logo_url, re.role, re.is_substitute, t.captain_id = re.profile_id as is_captain
     from public.roster_entries re join public.teams t on t.id = re.team_id
     where re.profile_id = $1 and re.season_id = $2 and re.left_at is null and t.disbanded_at is null limit 1`, [profileId, season.id])).rows[0];
  const hist = (await db.query(
    `select s.number, t.tag, t.name, re.is_substitute, (re.left_at is null and s.id = $2) as current
     from public.roster_entries re join public.teams t on t.id = re.team_id join public.seasons s on s.id = re.season_id
     where re.profile_id = $1 order by s.number desc, re.joined_at desc`, [profileId, season.id])).rows;
  return {
    id: p.id, name: p.name, avatarUrl: p.avatar_url, paladinsIgn: p.paladins_ign, region: p.region, platform: p.platform,
    mainRole: p.main_role, twitchUrl: /^https:\/\/(www\.)?twitch\.tv\//.test(p.twitch_url || '') ? p.twitch_url : null,
    memberSince: p.created_at, rank: p.rank_current, rankBest: p.rank_best, rankVerified: !!p.rank_verified_at,
    rankSource: p.rank_source, rankTp: p.rank_tp,
    team: cur ? { tag: cur.tag, name: cur.name, logoUrl: cur.logo_url, role: cur.role, isCaptain: !!cur.is_captain, isSubstitute: cur.is_substitute } : null,
    history: hist.map((h) => ({ season: h.number, tag: h.tag, name: h.name, isSubstitute: h.is_substitute, current: !!h.current }))
  };
}

export interface MyProfile {
  discordId: string;
  username: string;
  avatarUrl: string | null;
  paladinsIgn: string | null;
  paladinsId: string | null;
  region: string;
  mainRole: string | null;
  twitchUrl: string | null;
  hasWolper: boolean;
  isAdmin: boolean;
  team: { tag: string; name: string; isCaptain: boolean } | null;
  rankCurrent: string | null;
  rankBest: string | null;
  rankProofUrl: string | null;
  rankVerified: boolean;
  rankSource: string | null;
  rankTp: number | null;
}

export async function getMyProfile(profileId: string): Promise<MyProfile> {
  const db = requireDb();
  const season = await getCurrentSeason();
  const res = await db.query(
    `select p.discord_id, coalesce(p.discord_username, p.display_name) as username, p.avatar_url, p.paladins_ign, p.paladins_id,
            p.region, p.main_role, p.twitch_url, p.has_wolper, p.is_admin,
            p.rank_current, p.rank_best, p.rank_proof_url, p.rank_verified_at, p.rank_source, p.rank_tp,
            t.tag, t.name as team_name, (t.captain_id = p.id) as is_captain
     from public.profiles p
     left join public.roster_entries re on re.profile_id = p.id and re.season_id = $2 and re.left_at is null
     left join public.teams t on t.id = re.team_id and t.disbanded_at is null
     where p.id = $1`,
    [profileId, season.id]
  );
  const r = res.rows[0];
  if (!r) throw new LeagueError('Profil introuvable.');
  return {
    discordId: r.discord_id,
    username: r.username || 'Joueur',
    avatarUrl: r.avatar_url,
    paladinsIgn: r.paladins_ign,
    paladinsId: r.paladins_id,
    region: r.region,
    mainRole: r.main_role,
    twitchUrl: r.twitch_url,
    hasWolper: r.has_wolper,
    isAdmin: r.is_admin,
    team: r.tag ? { tag: r.tag, name: r.team_name, isCaptain: !!r.is_captain } : null,
    rankCurrent: r.rank_current,
    rankBest: r.rank_best,
    rankProofUrl: r.rank_proof_url,
    rankVerified: !!r.rank_verified_at,
    rankSource: r.rank_source,
    rankTp: r.rank_tp
  };
}

export async function updateMyProfile(profileId: string, input: Record<string, unknown>): Promise<void> {
  const ign = String(input.paladinsIgn ?? '').trim();
  const pid = String(input.paladinsId ?? '').trim();
  const region = String(input.region ?? 'EU').toUpperCase();
  const mainRole = input.mainRole ? normalizeRole(input.mainRole) : null;
  const twitch = String(input.twitchUrl ?? '').trim();

  if (ign && (ign.length < 2 || ign.length > 32)) throw new LeagueError('Le pseudo Paladins doit faire entre 2 et 32 caractères.');
  if (pid && !/^\d{3,20}$/.test(pid)) throw new LeagueError('L\'ID Paladins ne contient que des chiffres.');
  if (!(REGIONS as readonly string[]).includes(region)) throw new LeagueError('Région inconnue.');
  if (twitch && !/^https:\/\/(www\.)?twitch\.tv\/[A-Za-z0-9_]{3,25}\/?$/.test(twitch)) {
    throw new LeagueError('Lien Twitch invalide (ex. https://twitch.tv/tonpseudo).');
  }

  try {
    await requireDb().query(
      `update public.profiles
       set paladins_ign = nullif($2, ''), paladins_id = nullif($3, ''), region = $4, main_role = $5,
           twitch_url = nullif($6, ''), has_wolper = $7
       where id = $1`,
      [profileId, ign, pid, region, mainRole, twitch, input.hasWolper === true]
    );
  } catch (err: any) {
    if (err?.code === '23505' && String(err?.constraint).includes('paladins_id')) {
      throw new LeagueError('Cet ID Paladins est déjà utilisé par un autre joueur.');
    }
    throw err;
  }
}
