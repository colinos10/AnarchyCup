import { requireDb } from '../db/index.js';
import { LeagueError, normalizeRole } from '../db/league.repository.js';
import { teamOfProfile, requireCaptain, notify, invitePlayer } from './team-site.service.js';
import { sendDm } from './discord-sync.service.js';

// ==========================================
// 📣 Recrutement : annonces « Je cherche une équipe » (lft) et « On recrute » (lfp)
// Une seule annonce ouverte par joueur (lft) et par équipe (lfp).
// Les annonces de plus de 30 jours disparaissent de la liste.
// ==========================================

const REGIONS = ['EU', 'NA', 'BR', 'LATAM', 'SEA', 'OCE', 'OTHER'];
const MAX_AGE_DAYS = 30;

export interface PostFilters { type?: string; role?: string; region?: string; tier?: string; q?: string }

function clean(value: unknown, max: number): string | null {
  const s = String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  return s ? s.slice(0, max) : null;
}

function twitch(value: unknown): string | null {
  const s = clean(value, 200);
  if (!s) return null;
  const m = s.match(/^(?:https?:\/\/)?(?:www\.)?twitch\.tv\/([a-zA-Z0-9_]{3,25})\/?$/) || s.match(/^([a-zA-Z0-9_]{3,25})$/);
  if (!m) throw new LeagueError('Lien Twitch invalide : mets https://twitch.tv/tonpseudo ou juste ton pseudo.');
  return `https://www.twitch.tv/${m[1]}`;
}

function tierOf(value: unknown): number | null {
  if (value === null || value === undefined || value === '' || value === 'aucune') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 10) throw new LeagueError('Division visée invalide.');
  return n;
}

export async function listPosts(filters: PostFilters, viewerId?: string) {
  const where = [`rp.status = 'open'`, `rp.created_at > now() - interval '${MAX_AGE_DAYS} days'`];
  const args: unknown[] = [];
  const add = (sql: string, v: unknown) => { args.push(v); where.push(sql.replace('?', `$${args.length}`)); };

  if (filters.type === 'lft' || filters.type === 'lfp') add('rp.type = ?', filters.type);
  if (filters.role) {
    const role = normalizeRole(filters.role);
    if (role) add('rp.role = ?', role);
  }
  if (filters.region && REGIONS.includes(filters.region)) add('rp.region = ?', filters.region);
  if (filters.tier === 'aucune') where.push('rp.target_tier is null');
  else if (filters.tier && /^\d+$/.test(filters.tier)) add('rp.target_tier = ?', Number(filters.tier));
  const q = clean(filters.q, 60)?.replace(/[%_\\]/g, '');
  if (q) add(`(rp.description ilike ? or coalesce(p.paladins_ign, p.display_name, p.discord_username) ilike $${args.length + 1} or t.name ilike $${args.length + 1} or t.tag ilike $${args.length + 1})`, `%${q}%`);

  const res = await requireDb().query(
    `select rp.id, rp.type, rp.role, rp.target_tier, rp.region, rp.availability, rp.description, rp.twitch_url,
            rp.created_at, rp.author_id,
            coalesce(p.paladins_ign, p.display_name, p.discord_username) as author_name, p.avatar_url,
            p.rank_current, p.rank_verified_at,
            t.tag as team_tag, t.name as team_name, t.logo_url as team_logo
     from public.recruitment_posts rp
     join public.profiles p on p.id = rp.author_id
     left join public.teams t on t.id = rp.team_id
     where ${where.join(' and ')}
     order by rp.created_at desc
     limit 60`,
    args
  );

  let contacted = new Set<string>();
  if (viewerId && res.rows.length) {
    const c = await requireDb().query<{ post: string }>(
      `select payload->>'postId' as post from public.notifications
       where type = 'contact' and payload->>'fromId' = $1 and created_at > now() - interval '${MAX_AGE_DAYS} days'`,
      [viewerId]
    );
    contacted = new Set(c.rows.map((r) => r.post));
  }

  // Réponses reçues sur mes annonces
  const responses = new Map<string, unknown[]>();
  const mineIds = res.rows.filter((r) => viewerId && r.author_id === viewerId).map((r) => r.id);
  if (mineIds.length) {
    const rr = await requireDb().query(
      `select payload, created_at from public.notifications
       where profile_id = $1 and type = 'contact' and payload->>'postId' = any($2::text[]) order by created_at desc`,
      [viewerId, mineIds]
    );
    for (const r of rr.rows) {
      const list = responses.get(r.payload.postId) || [];
      list.push({ from: r.payload.from, discord: r.payload.discord, team: r.payload.team, message: r.payload.message, createdAt: r.created_at });
      responses.set(r.payload.postId, list);
    }
  }

  return res.rows.map((r) => ({
    id: r.id,
    type: r.type,
    role: r.role,
    targetTier: r.target_tier,
    region: r.region,
    availability: r.availability,
    description: r.description,
    twitchUrl: r.twitch_url,
    createdAt: r.created_at,
    author: { name: r.author_name, avatarUrl: r.avatar_url, rank: r.rank_current, rankVerified: !!r.rank_verified_at },
    team: r.team_tag ? { tag: r.team_tag, name: r.team_name, logoUrl: r.team_logo } : null,
    mine: viewerId ? r.author_id === viewerId : false,
    contacted: contacted.has(r.id),
    responses: responses.get(r.id) || []
  }));
}

export async function createPost(profileId: string, input: Record<string, unknown>) {
  const type = input.type === 'lfp' ? 'lfp' : input.type === 'lft' ? 'lft' : null;
  if (!type) throw new LeagueError('Choisis le type d\'annonce.');
  const description = clean(input.description, 2000);
  if (!description || description.length < 20) throw new LeagueError('Décris ce que tu cherches en quelques phrases (20 caractères minimum).');
  const role = input.role ? normalizeRole(String(input.role)) : null;
  if (input.role && !role) throw new LeagueError('Rôle invalide.');
  const region = REGIONS.includes(String(input.region)) ? String(input.region) : 'EU';
  const availability = clean(input.availability, 200);
  const twitchUrl = twitch(input.twitchUrl);
  const targetTier = tierOf(input.targetTier);

  let teamId: string | null = null;
  if (type === 'lft') {
    if (await teamOfProfile(profileId)) throw new LeagueError('Tu as déjà une équipe : quitte-la avant de chercher ailleurs.');
  } else {
    const { team } = await requireCaptain(profileId).catch(() => {
      throw new LeagueError('Seul le capitaine d\'une équipe peut publier une annonce de recrutement.');
    });
    if (team.players.length >= 7) throw new LeagueError('Ton roster est déjà complet (7 joueurs).');
    const t = await requireDb().query<{ id: string }>(`select id from public.teams where tag = $1`, [team.tag]);
    teamId = t.rows[0].id;
  }

  // L'ancienne annonce du même joueur (ou de la même équipe) est remplacée
  await requireDb().query(
    `update public.recruitment_posts set status = 'closed', updated_at = now()
     where status = 'open' and type = $1 and (($1 = 'lft' and author_id = $2) or ($1 = 'lfp' and team_id = $3))`,
    [type, profileId, teamId]
  );
  const res = await requireDb().query<{ id: string }>(
    `insert into public.recruitment_posts (type, author_id, team_id, role, target_tier, region, availability, description, twitch_url)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
    [type, profileId, teamId, role, targetTier, region, availability, description, twitchUrl]
  );
  return { id: res.rows[0].id };
}

async function getPost(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new LeagueError('Annonce introuvable.');
  const res = await requireDb().query(
    `select rp.*, p.discord_id as author_discord, t.tag as team_tag, t.name as team_name
     from public.recruitment_posts rp join public.profiles p on p.id = rp.author_id
     left join public.teams t on t.id = rp.team_id where rp.id = $1`,
    [id]
  );
  if (!res.rows[0]) throw new LeagueError('Annonce introuvable.');
  return res.rows[0];
}

export async function closePost(profileId: string, id: string) {
  const post = await getPost(id);
  const admin = await requireDb().query<{ is_admin: boolean }>(`select is_admin from public.profiles where id = $1`, [profileId]);
  if (post.author_id !== profileId && !admin.rows[0]?.is_admin) throw new LeagueError('Ce n\'est pas ton annonce.');
  await requireDb().query(`update public.recruitment_posts set status = 'closed', updated_at = now() where id = $1`, [id]);
}

/** « Contacter » : notification sur le site + MP Discord avec le pseudo Discord de l'expéditeur. */
export async function contactPost(profileId: string, id: string, message: unknown) {
  const post = await getPost(id);
  if (post.status !== 'open') throw new LeagueError('Cette annonce est fermée.');
  if (post.author_id === profileId) throw new LeagueError('C\'est ton annonce.');
  const text = clean(message, 500);
  if (!text || text.length < 5) throw new LeagueError('Écris un petit message (5 caractères minimum).');

  const already = await requireDb().query(
    `select 1 from public.notifications where type = 'contact' and payload->>'postId' = $1 and payload->>'fromId' = $2`,
    [id, profileId]
  );
  if (already.rowCount) throw new LeagueError('Tu as déjà contacté cette annonce.');
  const recent = await requireDb().query<{ n: string }>(
    `select count(*) as n from public.notifications where type = 'contact' and payload->>'fromId' = $1 and created_at > now() - interval '1 day'`,
    [profileId]
  );
  if (Number(recent.rows[0].n) >= 15) throw new LeagueError('Tu as envoyé beaucoup de messages aujourd\'hui : réessaie demain.');

  const me = await requireDb().query(
    `select coalesce(paladins_ign, display_name, discord_username) as name, discord_username, discord_id from public.profiles where id = $1`,
    [profileId]
  );
  const sender = me.rows[0];
  const myTeam = await teamOfProfile(profileId);
  await notify(post.author_id, 'contact', {
    postId: id, fromId: profileId, from: sender.name, discord: sender.discord_username,
    team: myTeam ? `[${myTeam.tag}] ${myTeam.name}` : null, message: text
  });
  if (post.author_discord) {
    const who = myTeam ? `**${sender.name}** (capitaine ou joueur de **[${myTeam.tag}] ${myTeam.name}**)` : `**${sender.name}**`;
    void sendDm(post.author_discord,
      `📣 ${who} a répondu à ton annonce de recrutement de l'Anarchy Cup :\n> ${text.replace(/\n/g, '\n> ')}\n\n` +
      (sender.discord_id ? `Réponds-lui sur Discord : <@${sender.discord_id}>` : ''));
  }
}

/** Pour un capitaine : inviter directement l'auteur d'une annonce « Je cherche une équipe ». */
export async function inviteFromPost(profileId: string, id: string) {
  const post = await getPost(id);
  if (post.type !== 'lft' || post.status !== 'open') throw new LeagueError('On ne peut inviter que depuis une annonce de joueur ouverte.');
  await invitePlayer(profileId, post.author_id);
}

/** Ferme les annonces devenues sans objet (joueur entré dans une équipe, roster complet). */
export async function closeStalePosts(): Promise<void> {
  await requireDb().query(
    `update public.recruitment_posts rp set status = 'closed', updated_at = now()
     where rp.status = 'open' and rp.type = 'lft' and exists (
       select 1 from public.roster_entries re join public.seasons s on s.id = re.season_id
       where re.profile_id = rp.author_id and re.left_at is null and s.status <> 'finished')`
  );
}
