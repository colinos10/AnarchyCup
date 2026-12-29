import crypto from 'crypto';
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
  type ButtonInteraction, type ChatInputCommandInteraction, type Client, type ModalSubmitInteraction, type TextChannel,
  type ThreadChannel, type Message
} from 'discord.js';
import { pool, requireDb } from '../db/index.js';
import { LeagueError } from '../db/league.repository.js';
import { getCurrentSeason, getMatch, findOpenMatchForCaptain, type LeagueMatch } from '../db/league-matches.repository.js';
import { TOURNAMENT_CONFIG } from '../config/constants.js';
import { errorMessage, isLeagueAdmin } from '../league/discord-helpers.js';
import {
  dueActions, drawGame, seriesState, mapPool, championPool, povStreamId, povPushUrl, povViewUrl,
  CHECKIN_OPEN_MIN, CHECKIN_CLOSE_MIN, type DayMatch
} from '../league/match-day.js';
import { MAP_IMAGES, MAP_TRANSLATIONS_FR } from './mapban.service.js';
import { teamsService } from './teams.service.js';
import { LoggerService } from './logger.js';
import { matchOverlayService } from './match.service.js';

// ==========================================
// 🎮 Jour de match sur Discord
//  - un fil privé par match (24 h avant), avec les joueurs des deux équipes
//  - check-in des capitaines : ouvre 30 min avant, ferme 15 min avant
//  - /tirage : carte, 2 bans du bot, équipe qui bannit en premier
//  - résultat de chaque manche (points de capture) par boutons
//  - liens POV (VDO.Ninja) pour les joueurs et les casters
// Le salon où créer les fils : MATCH_CHANNEL_ID. Sans lui, rien de tout ça ne tourne.
// ==========================================

const CHANNEL_ID = () => process.env.MATCH_CHANNEL_ID || '';
const ADMIN_ROLE_ID = () => process.env.LEAGUE_ADMIN_ROLE_ID || '';
const CASTER_ROLE_ID = () => process.env.CASTER_ROLE_ID || '';

let client: Client | null = null;
let running = false;

export function startMatchDay(c: Client): void {
  client = c;
  if (!pool) return;
  if (!CHANNEL_ID()) {
    LoggerService.warn('MATCH_CHANNEL_ID absent : pas de fils de match ni de check-in automatiques.', 'MATCH');
    return;
  }
  setTimeout(() => void tick(), 15_000);
  setInterval(() => void tick(), 60_000);
}

const ts = (d: Date | string, style: 'F' | 'R' | 't' = 'F') => `<t:${Math.floor(new Date(d).getTime() / 1000)}:${style}>`;
/** Partie personnalisée : nom et mot de passe stables pour le match (le fil est privé). */
function lobby(match: LeagueMatch, secret: string) {
  const code = parseInt(crypto.createHmac('sha256', secret).update('lobby').digest('hex').slice(0, 8), 16) % 10000;
  return { name: `AC ${match.teamA!.tag} vs ${match.teamB!.tag}`, password: `ac${String(code).padStart(4, '0')}` };
}

/** Bandeau du match (overlay /match) : équipes et score de la série. */
function syncOverlay(match: LeagueMatch, winsA: number, winsB: number) {
  matchOverlayService.setMatch({
    matchId: match.shortId,
    round: match.divisionTier ? `D${match.divisionTier} · J${match.round}` : match.round,
    tournamentName: 'Anarchy Cup',
    team1: { name: `[${match.teamA!.tag}] ${match.teamA!.name}`, score: winsA },
    team2: { name: `[${match.teamB!.tag}] ${match.teamB!.name}`, score: winsB }
  });
}

const mapLabel = (map: string) => (MAP_TRANSLATIONS_FR[map] ? `${MAP_TRANSLATIONS_FR[map]} (${map})` : map);

function roster(tag: string) {
  return teamsService.findTeam(tag)?.players.filter((p) => p.discordId) || [];
}

function sideOf(match: LeagueMatch, discordId: string): { side: 'A' | 'B'; captain: boolean } | null {
  for (const side of ['A', 'B'] as const) {
    const team = side === 'A' ? match.teamA : match.teamB;
    if (!team) continue;
    if (team.captainDiscordId === discordId) return { side, captain: true };
    if (roster(team.tag).some((p) => p.discordId === discordId)) return { side, captain: false };
  }
  return null;
}

// ------------------------------------------
// Boucle (chaque minute)
// ------------------------------------------
export async function tick(now = new Date()): Promise<void> {
  if (running || !client) return;
  running = true;
  try {
    const season = await getCurrentSeason();
    const res = await requireDb().query(
      `select id, scheduled_at, status, discord_thread_id, checkin_opened_at, checkin_closed_at
       from public.matches
       where season_id = $1 and team_a_id is not null and team_b_id is not null
         and status in ('scheduled', 'checkin', 'live')
         and scheduled_at between $2::timestamptz - interval '3 hours' and $2::timestamptz + make_interval(hours => $3)`,
      [season.id, now, Math.max(1, Number(process.env.MATCH_THREAD_HOURS) || 24)]
    );
    for (const r of res.rows) {
      const day: DayMatch = {
        scheduledAt: new Date(r.scheduled_at), status: r.status, threadId: r.discord_thread_id,
        checkinOpenedAt: r.checkin_opened_at, checkinClosedAt: r.checkin_closed_at
      };
      for (const action of dueActions(day, now)) {
        try {
          if (action === 'thread') await createMatchThread(r.id);
          if (action === 'open_checkin') await openCheckin(r.id);
          if (action === 'close_checkin') await closeCheckin(r.id);
        } catch (err) {
          LoggerService.error(`Jour de match ${String(r.id).slice(0, 8)} (${action})`, err, 'MATCH');
        }
      }
    }
  } catch (err) {
    LoggerService.error('Boucle des matchs', err, 'MATCH');
  } finally {
    running = false;
  }
}

async function threadOf(matchId: string): Promise<ThreadChannel | null> {
  const res = await requireDb().query<{ discord_thread_id: string | null }>(`select discord_thread_id from public.matches where id = $1`, [matchId]);
  const id = res.rows[0]?.discord_thread_id;
  if (!id || !client) return null;
  const ch = await client.channels.fetch(id).catch(() => null);
  if (!ch || !ch.isThread()) return null;
  if (ch.archived) await ch.setArchived(false).catch(() => null);
  return ch;
}

/** Poste un message dans le fil du match, s'il existe (sinon rien). */
export async function announceInThread(matchId: string, content: string): Promise<void> {
  const thread = await threadOf(matchId).catch(() => null);
  if (thread) await thread.send({ content, allowedMentions: { parse: [] } }).catch(() => null);
}

function povButtons(matchId: string) {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`league_pov_me_${matchId}`).setLabel('Mon lien POV').setEmoji('🎥').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`league_pov_casters_${matchId}`).setLabel('Liens casters').setStyle(ButtonStyle.Secondary)
  );
}

export async function createMatchThread(matchId: string): Promise<ThreadChannel | null> {
  if (!client) return null;
  const match = await getMatch(matchId);
  if (!match?.teamA || !match.teamB || !match.scheduledAt) return null;
  const channel = await client.channels.fetch(CHANNEL_ID()).catch(() => null) as TextChannel | null;
  if (!channel || channel.type !== ChannelType.GuildText) {
    LoggerService.warn('MATCH_CHANNEL_ID ne désigne pas un salon textuel accessible au bot.', 'MATCH');
    return null;
  }

  const day = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit' }).format(match.scheduledAt);
  const name = `${match.teamA.tag} vs ${match.teamB.tag} · ${day}`;
  let thread: ThreadChannel;
  try {
    thread = await channel.threads.create({
      name, type: ChannelType.PrivateThread, invitable: false, autoArchiveDuration: 1440,
      reason: `Match ${match.shortId}`
    });
  } catch {
    thread = await channel.threads.create({ name, autoArchiveDuration: 1440, reason: `Match ${match.shortId}` });
  }

  const saved = await requireDb().query<{ pov_secret: string }>(
    `update public.matches set discord_thread_id = $2, pov_secret = coalesce(pov_secret, $3)
     where id = $1 and discord_thread_id is null returning pov_secret`,
    [match.id, thread.id, crypto.randomBytes(24).toString('hex')]
  );
  if (!saved.rowCount) {
    await thread.delete().catch(() => null);
    return null;
  }

  const members = [...roster(match.teamA.tag), ...roster(match.teamB.tag)];
  for (const p of members) await thread.members.add(p.discordId!).catch(() => null);

  const toWin = Math.floor(match.bestOf / 2) + 1;
  const room = lobby(match, saved.rows[0].pov_secret);
  const embed = new EmbedBuilder()
    .setColor(TOURNAMENT_CONFIG.COLORS.PRIMARY)
    .setTitle(`[${match.teamA.tag}] ${match.teamA.name}  vs  [${match.teamB.tag}] ${match.teamB.name}`)
    .setDescription(
      `**${ts(match.scheduledAt)}** (${ts(match.scheduledAt, 'R')}) · Bo${match.bestOf}, ${toWin} manche${toWin > 1 ? 's' : ''} gagnante${toWin > 1 ? 's' : ''}` +
      (match.divisionTier ? ` · Division ${match.divisionTier}, journée ${match.round}` : '')
    )
    .addFields(
      { name: 'Partie personnalisée', value: `Nom : \`${room.name}\` · mot de passe : \`${room.password}\`\nLe capitaine de **[${match.teamA.tag}]** crée la partie.` },
      { name: '1. Check-in', value: `Les capitaines cliquent sur **Je suis là** entre ${CHECKIN_OPEN_MIN} et ${CHECKIN_CLOSE_MIN} min avant le match. Le message arrive ici.` },
      { name: '2. Tirage', value: 'Avant chaque manche, un capitaine lance `/tirage` dans ce fil : carte, 2 champions bannis par le bot, équipe qui bannit en premier.' },
      { name: '3. Résultat de chaque manche', value: 'Sous le tirage, cliquez sur l\'équipe gagnante et indiquez les points de capture du perdant.' },
      { name: '4. Score final', value: 'Le capitaine gagnant déclare le score avec `/resultat` (captures de fin de manche) ou sur le site. L\'adversaire confirme.' },
      { name: '🎥 POV', value: 'Pas de stream ? **Mon lien POV** donne un lien de partage d\'écran pour les casters : ouvre-le dans Chrome ou Edge sur ton PC de jeu.' }
    )
    .setFooter({ text: `Match ${match.shortId}` });
  await thread.send({ content: members.map((p) => `<@${p.discordId}>`).join(' ') || undefined, embeds: [embed], components: [povButtons(match.id)] });
  LoggerService.info(`Fil créé pour ${match.teamA.tag} vs ${match.teamB.tag}`, 'MATCH');
  return thread;
}

// ------------------------------------------
// Check-in
// ------------------------------------------
async function checkinState(matchId: string) {
  const match = await getMatch(matchId);
  const res = await requireDb().query<{ team_id: string }>(`select team_id from public.match_checkins where match_id = $1`, [matchId]);
  const done = new Set(res.rows.map((r) => r.team_id));
  return { match: match!, a: done.has(match!.teamA!.id), b: done.has(match!.teamB!.id) };
}

function checkinEmbed(match: LeagueMatch, a: boolean, b: boolean, closed: boolean) {
  const line = (ok: boolean, t: NonNullable<LeagueMatch['teamA']>) => `${ok ? '✅' : '⏳'} **[${t.tag}]** ${t.name}${ok ? ' est là' : ''}`;
  return new EmbedBuilder()
    .setColor(a && b ? TOURNAMENT_CONFIG.COLORS.SUCCESS : closed ? TOURNAMENT_CONFIG.COLORS.ERROR : TOURNAMENT_CONFIG.COLORS.WARNING)
    .setTitle(closed ? 'Check-in fermé' : 'Check-in ouvert')
    .setDescription(`${line(a, match.teamA!)}\n${line(b, match.teamB!)}` +
      (closed ? '' : `\n\nFermeture ${ts(new Date(match.scheduledAt!.getTime() - CHECKIN_CLOSE_MIN * 60_000), 'R')}. Seuls les capitaines peuvent cliquer.`));
}

function checkinRow(matchId: string, disabled: boolean) {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`league_checkin_${matchId}`).setLabel('Je suis là').setEmoji('✅').setStyle(ButtonStyle.Success).setDisabled(disabled)
  );
}

export async function openCheckin(matchId: string): Promise<void> {
  const res = await requireDb().query(
    `update public.matches set status = 'checkin', checkin_opened_at = now()
     where id = $1 and status = 'scheduled' and checkin_opened_at is null returning id`,
    [matchId]
  );
  if (!res.rowCount) return;
  const thread = await threadOf(matchId);
  if (!thread) return;
  const { match, a, b } = await checkinState(matchId);
  const captains = [match.teamA?.captainDiscordId, match.teamB?.captainDiscordId].filter(Boolean).map((id) => `<@${id}>`).join(' ');
  await thread.send({ content: `${captains} le check-in est ouvert.`, embeds: [checkinEmbed(match, a, b, false)], components: [checkinRow(matchId, false)] });
}

async function lastCheckinMessage(thread: ThreadChannel, matchId: string): Promise<Message | null> {
  const msgs = await thread.messages.fetch({ limit: 30 }).catch(() => null);
  return msgs?.find((m) => m.author.id === client?.user?.id &&
    m.components.some((row: any) => row.components?.some((c: any) => c.customId === `league_checkin_${matchId}`))) || null;
}

export async function closeCheckin(matchId: string): Promise<void> {
  const res = await requireDb().query(
    `update public.matches set checkin_closed_at = now() where id = $1 and checkin_closed_at is null returning id`,
    [matchId]
  );
  if (!res.rowCount) return;
  const { match, a, b } = await checkinState(matchId);
  if (a && b) await requireDb().query(`update public.matches set status = 'live' where id = $1 and status = 'checkin'`, [matchId]);

  const thread = await threadOf(matchId);
  if (!thread) return;
  const msg = await lastCheckinMessage(thread, matchId);
  await msg?.edit({ embeds: [checkinEmbed(match, a, b, true)], components: [checkinRow(matchId, true)] }).catch(() => null);

  if (a && b) {
    await thread.send('✅ Les deux équipes sont présentes. Lancez `/tirage` ici pour la première manche. Bon match !');
    return;
  }
  const missing = [!a && match.teamA, !b && match.teamB].filter(Boolean).map((t: any) => `**[${t.tag}] ${t.name}**`).join(' et ');
  const admins = ADMIN_ROLE_ID() ? `<@&${ADMIN_ROLE_ID()}> ` : '';
  await thread.send({
    content: `⚠️ ${admins}${missing} ${!a && !b ? 'n\'ont' : 'n\'a'} pas fait le check-in à temps. Les admins décident de la suite (attente, report ou forfait).`,
    allowedMentions: { roles: ADMIN_ROLE_ID() ? [ADMIN_ROLE_ID()] : [] }
  });
  LoggerService.warn(`Check-in manqué : ${missing.replace(/\*/g, '')} (match ${match.shortId})`, 'MATCH');
}

async function handleCheckin(interaction: ButtonInteraction, matchId: string): Promise<void> {
  await interaction.deferReply({ ephemeral: true });
  const row = await requireDb().query(`select status, checkin_closed_at from public.matches where id = $1`, [matchId]);
  if (!row.rows[0] || row.rows[0].status !== 'checkin' || row.rows[0].checkin_closed_at) {
    await interaction.editReply('❌ Le check-in de ce match est fermé.');
    return;
  }
  const match = (await getMatch(matchId))!;
  const me = sideOf(match, interaction.user.id);
  if (!me) { await interaction.editReply('❌ Tu ne joues pas ce match.'); return; }
  if (!me.captain) { await interaction.editReply('❌ C\'est ton capitaine qui fait le check-in.'); return; }
  const team = me.side === 'A' ? match.teamA! : match.teamB!;
  const profile = await requireDb().query<{ id: string }>(`select id from public.profiles where discord_id = $1`, [interaction.user.id]);
  await requireDb().query(
    `insert into public.match_checkins (match_id, team_id, checked_by) values ($1, $2, $3) on conflict do nothing`,
    [matchId, team.id, profile.rows[0]?.id || null]
  );
  const { a, b } = await checkinState(matchId);
  await interaction.message.edit({ embeds: [checkinEmbed(match, a, b, false)] }).catch(() => null);
  await interaction.editReply(`✅ Check-in fait pour **[${team.tag}]**.`);
  if (a && b && interaction.channel && 'send' in interaction.channel) {
    await interaction.channel.send('Les deux capitaines sont là. Le tirage de la première manche se fait avec `/tirage`.').catch(() => null);
  }
}

// ------------------------------------------
// Tirage d'une manche
// ------------------------------------------
interface GameRow {
  id: string; game_number: number; map: string; bot_bans: string[]; first_ban_team_id: string | null;
  winner_team_id: string | null; capture_points_a: number | null; capture_points_b: number | null;
}

async function games(matchId: string): Promise<GameRow[]> {
  const res = await requireDb().query<GameRow>(
    `select id, game_number, map, bot_bans, first_ban_team_id, winner_team_id, capture_points_a, capture_points_b
     from public.games where match_id = $1 order by game_number`,
    [matchId]
  );
  return res.rows;
}

async function matchForInteraction(interaction: ChatInputCommandInteraction, explicit: string | null): Promise<LeagueMatch> {
  if (explicit) {
    const m = await getMatch(explicit);
    if (!m) throw new LeagueError('Match introuvable.');
    return m;
  }
  const byThread = await requireDb().query<{ id: string }>(`select id from public.matches where discord_thread_id = $1`, [interaction.channelId]);
  if (byThread.rows[0]) return (await getMatch(byThread.rows[0].id))!;
  const mine = await findOpenMatchForCaptain(interaction.user.id);
  if (mine) return mine.match;
  throw new LeagueError('Lance `/tirage` dans le fil de ton match, ou choisis le match dans l\'option.');
}

function gameEmbed(match: LeagueMatch, g: GameRow, recordedBy?: string) {
  const firstBan = g.first_ban_team_id === match.teamA!.id ? match.teamA! : match.teamB!;
  const embed = new EmbedBuilder()
    .setColor(TOURNAMENT_CONFIG.COLORS.PRIMARY)
    .setTitle(`Manche ${g.game_number} · ${mapLabel(g.map)}`)
    .addFields(
      { name: 'Bannis par le bot', value: g.bot_bans.join(' et '), inline: true },
      { name: 'Premier ban', value: `**[${firstBan.tag}]** ${firstBan.name}`, inline: true }
    )
    .setFooter({ text: `Match ${match.shortId} · après la manche, un capitaine clique sur l'équipe gagnante` });
  if (MAP_IMAGES[g.map]) embed.setImage(MAP_IMAGES[g.map]);
  if (g.winner_team_id) {
    const win = g.winner_team_id === match.teamA!.id ? match.teamA! : match.teamB!;
    embed.setColor(TOURNAMENT_CONFIG.COLORS.SUCCESS).addFields({
      name: 'Résultat',
      value: `🏆 **[${win.tag}]** gagne ${g.capture_points_a}–${g.capture_points_b}` + (recordedBy ? ` · enregistré par ${recordedBy}` : '') +
        '\nErreur ? Un capitaine peut recliquer pour corriger.'
    });
  }
  return embed;
}

function gameRow(match: LeagueMatch, gameId: string) {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`league_game_${gameId}_A`).setLabel(`Victoire ${match.teamA!.tag}`).setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`league_game_${gameId}_B`).setLabel(`Victoire ${match.teamB!.tag}`).setStyle(ButtonStyle.Danger)
  );
}

export async function runDraw(interaction: ChatInputCommandInteraction): Promise<void> {
  await interaction.deferReply();
  try {
    const match = await matchForInteraction(interaction, interaction.options.getString('match'));
    if (!match.teamA || !match.teamB) throw new LeagueError('Les deux équipes de ce match ne sont pas encore connues.');
    const admin = isLeagueAdmin(interaction.member);
    const me = sideOf(match, interaction.user.id);
    if (!admin && !me?.captain) throw new LeagueError('Seuls les capitaines des deux équipes (ou un admin) lancent le tirage.');
    if (['confirmed', 'forfeit', 'cancelled', 'reported', 'disputed'].includes(match.status)) throw new LeagueError('Ce match est terminé ou son score est déjà déclaré.');
    if (!admin && match.scheduledAt && Date.now() < match.scheduledAt.getTime() - CHECKIN_OPEN_MIN * 60_000) {
      throw new LeagueError(`Le tirage s'ouvre avec le check-in, ${CHECKIN_OPEN_MIN} minutes avant le match.`);
    }

    let list = await games(match.id);
    const redo = interaction.options.getBoolean('refaire') === true;
    const last = list[list.length - 1];
    if (redo) {
      if (!admin) throw new LeagueError('Seul un admin peut refaire un tirage.');
      if (!last || last.winner_team_id) throw new LeagueError('Il n\'y a pas de tirage en attente de résultat à refaire.');
      await requireDb().query(`delete from public.games where id = $1`, [last.id]);
      list = list.slice(0, -1);
    } else if (last && !last.winner_team_id) {
      throw new LeagueError(`La manche ${last.game_number} (${mapLabel(last.map)}) attend encore son résultat : cliquez sur l'équipe gagnante sous son tirage.`);
    }

    const state = seriesState(list.map((g) => ({ winnerTeamId: g.winner_team_id })), match.bestOf, match.teamA.id, match.teamB.id);
    if (state.winnerId) throw new LeagueError('La série est déjà terminée. Le capitaine gagnant déclare le score avec `/resultat`.');
    const gameNumber = list.length + 1;

    const draw = drawGame({
      maps: mapPool(), usedMaps: list.map((g) => g.map), champions: championPool(),
      teamAId: match.teamA.id, teamBId: match.teamB.id, previousWinnerId: list[list.length - 1]?.winner_team_id ?? null
    });
    let game: GameRow;
    try {
      const res = await requireDb().query<GameRow>(
        `insert into public.games (match_id, game_number, map, bot_bans, first_ban_team_id) values ($1, $2, $3, $4, $5)
         returning id, game_number, map, bot_bans, first_ban_team_id, winner_team_id, capture_points_a, capture_points_b`,
        [match.id, gameNumber, draw.map, draw.bans, draw.firstBanTeamId]
      );
      game = res.rows[0];
    } catch (err: any) {
      if (err?.code === '23505') throw new LeagueError('Le tirage de cette manche vient d\'être fait par l\'autre capitaine.');
      throw err;
    }
    if (match.status === 'scheduled' || match.status === 'checkin') {
      await requireDb().query(`update public.matches set status = 'live' where id = $1 and status in ('scheduled', 'checkin')`, [match.id]);
    }
    syncOverlay(match, state.winsA, state.winsB);
    await interaction.editReply({ embeds: [gameEmbed(match, game)], components: [gameRow(match, game.id)] });
  } catch (err) {
    await interaction.editReply({ content: errorMessage(err), embeds: [], components: [] });
  }
}

async function gameAndMatch(gameId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(gameId)) throw new LeagueError('Manche introuvable.');
  const res = await requireDb().query<GameRow & { match_id: string }>(
    `select id, match_id, game_number, map, bot_bans, first_ban_team_id, winner_team_id, capture_points_a, capture_points_b
     from public.games where id = $1`,
    [gameId]
  );
  if (!res.rows[0]) throw new LeagueError('Manche introuvable.');
  const match = await getMatch(res.rows[0].match_id);
  if (!match?.teamA || !match.teamB) throw new LeagueError('Match introuvable.');
  if (['confirmed', 'forfeit', 'cancelled'].includes(match.status)) throw new LeagueError('Ce match a déjà son résultat officiel.');
  return { game: res.rows[0], match };
}

async function handleGameButton(interaction: ButtonInteraction, gameId: string, side: 'A' | 'B'): Promise<void> {
  try {
    const { match } = await gameAndMatch(gameId);
    if (!isLeagueAdmin(interaction.member) && !sideOf(match, interaction.user.id)?.captain) {
      throw new LeagueError('Seuls les capitaines (ou un admin) enregistrent le résultat d\'une manche.');
    }
    const loser = side === 'A' ? match.teamB! : match.teamA!;
    const modal = new ModalBuilder()
      .setCustomId(`league_gamemodal_${gameId}_${side}`)
      .setTitle(`Victoire de ${side === 'A' ? match.teamA!.tag : match.teamB!.tag}`)
      .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder().setCustomId('points').setLabel(`Points de capture de ${loser.tag} (0 à 3)`)
          .setStyle(TextInputStyle.Short).setMinLength(1).setMaxLength(1).setRequired(true).setPlaceholder('Ex. 2')
      ));
    await interaction.showModal(modal);
  } catch (err) {
    await interaction.reply({ content: errorMessage(err), ephemeral: true });
  }
}

/** Enregistre le vainqueur d'une manche. Renvoie l'état de la série avant / après. */
export async function recordGame(gameId: string, side: 'A' | 'B', loserPoints: number, byDiscordId: string) {
  if (!Number.isInteger(loserPoints) || loserPoints < 0 || loserPoints > 3) throw new LeagueError('Les points de capture du perdant vont de 0 à 3.');
  const { match } = await gameAndMatch(gameId);
  const before = seriesState((await games(match.id)).map((g) => ({ winnerTeamId: g.winner_team_id })), match.bestOf, match.teamA!.id, match.teamB!.id);
  const winner = side === 'A' ? match.teamA! : match.teamB!;
  const profile = await requireDb().query<{ id: string }>(`select id from public.profiles where discord_id = $1`, [byDiscordId]);
  await requireDb().query(
    `update public.games set winner_team_id = $2, capture_points_a = $3, capture_points_b = $4, recorded_by = $5, recorded_at = now() where id = $1`,
    [gameId, winner.id, side === 'A' ? 4 : loserPoints, side === 'B' ? 4 : loserPoints, profile.rows[0]?.id || null]
  );
  const list = await games(match.id);
  const after = seriesState(list.map((g) => ({ winnerTeamId: g.winner_team_id })), match.bestOf, match.teamA!.id, match.teamB!.id);
  return { match, game: list.find((g) => g.id === gameId)!, before, after };
}

async function handleGameModal(interaction: ModalSubmitInteraction, gameId: string, side: 'A' | 'B'): Promise<void> {
  try {
    const { match: m0 } = await gameAndMatch(gameId);
    if (!isLeagueAdmin(interaction.member) && !sideOf(m0, interaction.user.id)?.captain) {
      throw new LeagueError('Seuls les capitaines (ou un admin) enregistrent le résultat d\'une manche.');
    }
    const raw = interaction.fields.getTextInputValue('points').trim();
    const { match, game, before, after } = await recordGame(gameId, side, /^\d$/.test(raw) ? Number(raw) : -1, interaction.user.id);
    const embed = gameEmbed(match, game, interaction.user.toString());
    syncOverlay(match, after.winsA, after.winsB);
    if (interaction.isFromMessage()) await interaction.update({ embeds: [embed], components: [gameRow(match, gameId)] });
    else await interaction.reply({ embeds: [embed] });

    if (after.winnerId && after.winnerId !== before.winnerId) {
      const win = after.winnerId === match.teamA!.id ? match.teamA! : match.teamB!;
      const lose = win === match.teamA ? match.teamB! : match.teamA!;
      const score = win === match.teamA ? `${after.winsA}–${after.winsB}` : `${after.winsB}–${after.winsA}`;
      await interaction.followUp(
        `🏁 **[${win.tag}] ${win.name}** remporte la série **${score}**.\n` +
        `${win.captainDiscordId ? `<@${win.captainDiscordId}>` : 'Le capitaine gagnant'}, déclare le score avec \`/resultat\` et les captures de fin de manche (ou sur le site). ` +
        `${lose.captainDiscordId ? `<@${lose.captainDiscordId}>` : 'Le capitaine adverse'} confirmera.`
      );
    } else if (!after.winnerId) {
      await interaction.followUp(`Série : **[${match.teamA!.tag}] ${after.winsA}–${after.winsB} [${match.teamB!.tag}]**. Manche suivante : \`/tirage\`.`).catch(() => null);
    }
  } catch (err) {
    const content = errorMessage(err);
    if (interaction.replied || interaction.deferred) await interaction.followUp({ content, ephemeral: true });
    else await interaction.reply({ content, ephemeral: true });
  }
}

// ------------------------------------------
// POV
// ------------------------------------------
async function povSecret(matchId: string): Promise<string> {
  const res = await requireDb().query<{ pov_secret: string }>(
    `update public.matches set pov_secret = coalesce(pov_secret, $2) where id = $1 returning pov_secret`,
    [matchId, crypto.randomBytes(24).toString('hex')]
  );
  if (!res.rows[0]) throw new LeagueError('Match introuvable.');
  return res.rows[0].pov_secret;
}

async function handlePov(interaction: ButtonInteraction, matchId: string, casters: boolean): Promise<void> {
  await interaction.deferReply({ ephemeral: true });
  try {
    const match = await getMatch(matchId);
    if (!match?.teamA || !match.teamB) throw new LeagueError('Match introuvable.');
    const secret = await povSecret(match.id);

    if (!casters) {
      const me = sideOf(match, interaction.user.id);
      if (!me) throw new LeagueError('Ce lien est réservé aux joueurs du match.');
      const player = roster((me.side === 'A' ? match.teamA : match.teamB).tag).find((p) => p.discordId === interaction.user.id);
      const url = povPushUrl(povStreamId(secret, interaction.user.id), player?.name || interaction.user.username);
      await interaction.editReply(
        `🎥 **Ton lien POV pour ce match** (ne le partage pas) :\n${url}\n\n` +
        '1. Ouvre-le dans **Chrome ou Edge sur le PC où tu joues**, avant le début du match.\n' +
        '2. Choisis l\'**écran entier** où tourne Paladins (le jeu en plein écran fenêtré passe mieux), puis **Partager**.\n' +
        '3. Laisse l\'onglet ouvert pendant tout le match. Le son du jeu n\'est pas envoyé.\n' +
        'Ça consomme environ 3 à 6 Mb/s en envoi. Si ton jeu rame, ferme l\'onglet : le match passe avant.'
      );
      return;
    }

    const profile = await requireDb().query<{ is_admin: boolean; is_caster: boolean }>(
      `select is_admin, is_caster from public.profiles where discord_id = $1`, [interaction.user.id]
    );
    const member: any = interaction.member;
    const hasCasterRole = !!CASTER_ROLE_ID() && (Array.isArray(member?.roles) ? member.roles.includes(CASTER_ROLE_ID()) : member?.roles?.cache?.has(CASTER_ROLE_ID()));
    if (!isLeagueAdmin(interaction.member) && !profile.rows[0]?.is_admin && !profile.rows[0]?.is_caster && !hasCasterRole) {
      throw new LeagueError('Les liens casters sont réservés aux casters et aux admins.');
    }
    const lines = (team: NonNullable<LeagueMatch['teamA']>) =>
      `**[${team.tag}] ${team.name}**\n` + (roster(team.tag).map((p) => `• ${p.name} : ${povViewUrl(povStreamId(secret, p.discordId!))}`).join('\n') || '• aucun joueur lié à Discord');
    await interaction.editReply(
      `🎬 **Liens POV à mettre en source navigateur dans OBS** (1920×1080). Une image noire = le joueur n'a pas ouvert son lien.\n\n${lines(match.teamA)}\n\n${lines(match.teamB)}`
    );
  } catch (err) {
    await interaction.editReply(errorMessage(err));
  }
}

// ------------------------------------------
// Routage des boutons et formulaires
// ------------------------------------------
export function isMatchDayInteraction(customId: string): boolean {
  return /^league_(checkin|game|gamemodal|pov)_/.test(customId);
}

export async function handleMatchDayButton(interaction: ButtonInteraction): Promise<void> {
  if (!pool) { await interaction.reply({ content: '❌ Base de la ligue non configurée.', ephemeral: true }); return; }
  const id = interaction.customId;
  let m: RegExpMatchArray | null;
  if ((m = id.match(/^league_checkin_([0-9a-f-]{36})$/))) return handleCheckin(interaction, m[1]);
  if ((m = id.match(/^league_game_([0-9a-f-]{36})_([AB])$/))) return handleGameButton(interaction, m[1], m[2] as 'A' | 'B');
  if ((m = id.match(/^league_pov_(me|casters)_([0-9a-f-]{36})$/))) return handlePov(interaction, m[2], m[1] === 'casters');
}

export async function handleMatchDayModal(interaction: ModalSubmitInteraction): Promise<void> {
  const m = interaction.customId.match(/^league_gamemodal_([0-9a-f-]{36})_([AB])$/);
  if (m) await handleGameModal(interaction, m[1], m[2] as 'A' | 'B');
}

/** Pour /ligue : crée tout de suite le fil d'un match (sans attendre les 24 h). */
export async function forceThread(matchId: string): Promise<string> {
  const existing = await threadOf(matchId);
  if (existing) return existing.id;
  const t = await createMatchThread(matchId);
  if (!t) throw new LeagueError('Impossible de créer le fil : vérifie MATCH_CHANNEL_ID et les permissions du bot (créer des fils privés).');
  return t.id;
}
