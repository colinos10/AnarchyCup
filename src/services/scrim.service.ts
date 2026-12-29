import { requireDb } from '../db/index.js';
import { LeagueError } from '../db/league.repository.js';
import { getCurrentSeason } from '../db/league-matches.repository.js';
import { parisToDate, isValidDate, isValidTime } from '../league/time.js';
import { teamOfProfile, requireCaptain, notify } from './team-site.service.js';
import { teamsService } from './teams.service.js';
import { sendDm } from './discord-sync.service.js';

// ==========================================
// 🤝 Scrims : un capitaine propose un créneau d'entraînement, un autre capitaine l'accepte.
// Les deux capitaines sont prévenus sur le site et en MP Discord.
// ==========================================

const MAX_OPEN_PER_TEAM = 5;
const MAX_DAYS_AHEAD = 60;

const siteLink = (path: string) =>
  process.env.PUBLIC_URL ? `${process.env.PUBLIC_URL.replace(/\/+$/, '')}${path}` : `le site de la ligue (page ${path})`;

function clean(value: unknown, max: number): string | null {
  const s = String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  return s ? s.slice(0, max) : null;
}

const fmt = (d: Date) => new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit'
}).format(d);

export async function listScrims(filters: { division?: string }, viewerId?: string) {
  const season = await getCurrentSeason();
  const args: unknown[] = [season.id];
  let tierFilter = '';
  if (filters.division && /^\d+$/.test(filters.division)) {
    args.push(Number(filters.division));
    tierFilter = `and d.tier = $${args.length}`;
  }
  const res = await requireDb().query(
    `select s.id, s.scheduled_at, s.best_of, s.note, s.status, s.created_at,
            t.id as team_id, t.tag, t.name, t.logo_url, d.tier,
            o.id as opp_id, o.tag as opp_tag, o.name as opp_name, o.logo_url as opp_logo
     from public.scrims s
     join public.teams t on t.id = s.team_id and t.disbanded_at is null
     left join public.season_teams st on st.team_id = t.id and st.season_id = s.season_id
     left join public.divisions d on d.id = st.division_id
     left join public.teams o on o.id = s.opponent_team_id
     where s.season_id = $1 and s.status <> 'cancelled' and s.scheduled_at > now() - interval '2 hours' ${tierFilter}
     order by s.scheduled_at
     limit 100`,
    args
  );

  const myTeam = viewerId ? await teamOfProfile(viewerId) : null;
  const myCaptain = myTeam ? myTeam.players.find((p) => p.isCaptain) : null;
  let viewerDiscord: string | null = null;
  if (viewerId) {
    const r = await requireDb().query<{ discord_id: string | null }>(`select discord_id from public.profiles where id = $1`, [viewerId]);
    viewerDiscord = r.rows[0]?.discord_id ?? null;
  }
  const iAmCaptain = !!myCaptain && myCaptain.discordId === viewerDiscord;

  return res.rows
    .map((r) => {
      const mine = !!myTeam && r.tag === myTeam.tag;
      const involved = mine || (!!myTeam && r.opp_tag === myTeam.tag);
      return {
        id: r.id,
        scheduledAt: r.scheduled_at,
        bestOf: r.best_of,
        note: r.note,
        status: r.status as 'open' | 'booked',
        divisionTier: r.tier ?? null,
        team: { tag: r.tag, name: r.name, logoUrl: r.logo_url },
        opponent: r.opp_tag ? { tag: r.opp_tag, name: r.opp_name, logoUrl: r.opp_logo } : null,
        mine,
        involved,
        canAccept: r.status === 'open' && iAmCaptain && !mine,
        canCancel: iAmCaptain && involved
      };
    })
    // Les scrims déjà réservés ne regardent que les deux équipes
    .filter((s) => s.status === 'open' || s.involved);
}

export async function createScrim(profileId: string, input: Record<string, unknown>) {
  const { team } = await requireCaptain(profileId).catch(() => {
    throw new LeagueError('Seul le capitaine d\'une équipe peut proposer un scrim.');
  });
  const date = String(input.date ?? '');
  const time = String(input.time ?? '');
  if (!isValidDate(date) || !isValidTime(time)) throw new LeagueError('Choisis une date et une heure valides.');
  const at = parisToDate(date, time);
  const now = Date.now();
  if (at.getTime() < now + 30 * 60_000) throw new LeagueError('Le scrim doit commencer dans au moins 30 minutes.');
  if (at.getTime() > now + MAX_DAYS_AHEAD * 86_400_000) throw new LeagueError(`On ne peut pas proposer un scrim à plus de ${MAX_DAYS_AHEAD} jours.`);
  const bestOf = [1, 3, 5].includes(Number(input.bestOf)) ? Number(input.bestOf) : 3;
  const note = clean(input.note, 300);

  const season = await getCurrentSeason();
  const teamRow = await requireDb().query<{ id: string }>(`select id from public.teams where tag = $1`, [team.tag]);
  const open = await requireDb().query<{ n: string }>(
    `select count(*) as n from public.scrims where team_id = $1 and status = 'open' and scheduled_at > now()`,
    [teamRow.rows[0].id]
  );
  if (Number(open.rows[0].n) >= MAX_OPEN_PER_TEAM) throw new LeagueError(`Ton équipe a déjà ${MAX_OPEN_PER_TEAM} scrims proposés : annules-en un d'abord.`);

  const res = await requireDb().query<{ id: string }>(
    `insert into public.scrims (season_id, team_id, created_by, scheduled_at, best_of, note) values ($1, $2, $3, $4, $5, $6) returning id`,
    [season.id, teamRow.rows[0].id, profileId, at, bestOf, note]
  );
  return { id: res.rows[0].id };
}

async function getScrim(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new LeagueError('Scrim introuvable.');
  const res = await requireDb().query(
    `select s.*, t.tag, t.name, o.tag as opp_tag, o.name as opp_name
     from public.scrims s join public.teams t on t.id = s.team_id left join public.teams o on o.id = s.opponent_team_id
     where s.id = $1`,
    [id]
  );
  if (!res.rows[0]) throw new LeagueError('Scrim introuvable.');
  return res.rows[0];
}

function captainOf(tag: string | null) {
  if (!tag) return null;
  return teamsService.findTeam(tag)?.players.find((p) => p.isCaptain) || null;
}

async function profileIdOf(discordId: string | undefined) {
  if (!discordId) return null;
  const r = await requireDb().query<{ id: string }>(`select id from public.profiles where discord_id = $1`, [discordId]);
  return r.rows[0]?.id ?? null;
}

export async function acceptScrim(profileId: string, id: string) {
  const { team } = await requireCaptain(profileId).catch(() => {
    throw new LeagueError('Seul le capitaine d\'une équipe peut accepter un scrim.');
  });
  const scrim = await getScrim(id);
  if (scrim.tag === team.tag) throw new LeagueError('C\'est le scrim de ton équipe.');
  if (new Date(scrim.scheduled_at).getTime() < Date.now()) throw new LeagueError('Ce créneau est passé.');
  const mine = await requireDb().query<{ id: string }>(`select id from public.teams where tag = $1`, [team.tag]);
  const res = await requireDb().query(
    `update public.scrims set status = 'booked', opponent_team_id = $2, accepted_by = $3, updated_at = now()
     where id = $1 and status = 'open' returning id`,
    [id, mine.rows[0].id, profileId]
  );
  if (!res.rowCount) throw new LeagueError('Ce scrim vient d\'être pris par une autre équipe.');

  const when = fmt(new Date(scrim.scheduled_at));
  const host = captainOf(scrim.tag);
  const hostProfile = await profileIdOf(host?.discordId);
  const me = captainOf(team.tag);
  if (hostProfile) await notify(hostProfile, 'scrim', { scrimId: id, event: 'accepte', team: `[${team.tag}] ${team.name}`, at: scrim.scheduled_at });
  if (host?.discordId) {
    void sendDm(host.discordId,
      `🤝 **[${team.tag}] ${team.name}** accepte ton scrim du **${when}** (Bo${scrim.best_of}).\n` +
      (me?.discordId ? `Organisez-vous avec leur capitaine : <@${me.discordId}>` : '') + `\n${siteLink('/scrims')}`);
  }
  if (me?.discordId && host?.discordId) {
    void sendDm(me.discordId, `🤝 Scrim réservé contre **[${scrim.tag}] ${scrim.name}** le **${when}** (Bo${scrim.best_of}). Leur capitaine : <@${host.discordId}>`);
  }
}

export async function cancelScrim(profileId: string, id: string) {
  const { team } = await requireCaptain(profileId).catch(() => {
    throw new LeagueError('Seul un capitaine peut annuler un scrim.');
  });
  const scrim = await getScrim(id);
  if (scrim.tag !== team.tag && scrim.opp_tag !== team.tag) throw new LeagueError('Ce scrim ne concerne pas ton équipe.');
  if (scrim.status === 'cancelled') return;

  if (scrim.tag === team.tag) {
    await requireDb().query(`update public.scrims set status = 'cancelled', updated_at = now() where id = $1`, [id]);
  } else {
    // L'équipe invitée se retire : le créneau redevient ouvert pour les autres
    await requireDb().query(`update public.scrims set status = 'open', opponent_team_id = null, accepted_by = null, updated_at = now() where id = $1`, [id]);
  }

  if (scrim.status === 'booked') {
    const otherTag = scrim.tag === team.tag ? scrim.opp_tag : scrim.tag;
    const other = captainOf(otherTag);
    const otherProfile = await profileIdOf(other?.discordId);
    const when = fmt(new Date(scrim.scheduled_at));
    if (otherProfile) await notify(otherProfile, 'scrim', { scrimId: id, event: 'annule', team: `[${team.tag}] ${team.name}`, at: scrim.scheduled_at });
    if (other?.discordId) void sendDm(other.discordId, `❌ **[${team.tag}] ${team.name}** annule le scrim du **${when}**.`);
  }
}
