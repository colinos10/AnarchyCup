import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
  type ButtonInteraction, type ModalSubmitInteraction, type TextChannel
} from 'discord.js';
import { pool, requireDb } from '../db/index.js';
import { LeagueError } from '../db/league.repository.js';
import { getMatch } from '../db/league-matches.repository.js';
import { TOURNAMENT_CONFIG } from '../config/constants.js';
import { errorMessage, isLeagueAdmin } from '../league/discord-helpers.js';
import { notify } from './team-site.service.js';
import { discordClient, sendDm } from './discord-sync.service.js';
import { LoggerService } from './logger.js';

// ==========================================
// 🎫 « Contacter le staff » : un joueur ouvre un ticket sur le site,
// le bot le poste dans le salon du staff (STAFF_CHANNEL_ID, sinon LOGS_CHANNEL_ID)
// avec les boutons « Je m'en occupe » et « Clore ». Le joueur est prévenu à chaque étape.
// ==========================================

export const TICKET_CATEGORIES: Record<string, string> = {
  match: 'Match ou litige',
  equipe: 'Équipe ou roster',
  compte: 'Compte ou site',
  signalement: 'Signalement d\'un joueur',
  autre: 'Autre'
};

const staffChannelId = () => process.env.STAFF_CHANNEL_ID || process.env.LOGS_CHANNEL_ID || '';

function clean(value: unknown, max: number): string | null {
  const s = String(value ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim();
  return s ? s.slice(0, max) : null;
}

const STATUS_LABEL: Record<string, string> = { open: 'Ouvert', resolved: 'Résolu', closed: 'Fermé' };

export async function listMyTickets(profileId: string) {
  const res = await requireDb().query(
    `select t.id, t.category, t.subject, t.reason, t.status, t.resolution, t.created_at, t.resolved_at,
            coalesce(c.paladins_ign, c.display_name, c.discord_username) as claimed_by_name, t.match_id
     from public.tickets t left join public.profiles c on c.id = t.claimed_by
     where t.opened_by = $1 order by t.created_at desc limit 20`,
    [profileId]
  );
  return res.rows.map((r) => ({
    id: r.id,
    shortId: String(r.id).slice(0, 8),
    category: r.category ? TICKET_CATEGORIES[r.category] || r.category : 'Score contesté',
    subject: r.subject || (r.match_id ? 'Score contesté' : 'Ticket'),
    message: r.reason,
    status: r.status,
    claimedBy: r.claimed_by_name || null,
    resolution: r.resolution,
    createdAt: r.created_at,
    resolvedAt: r.resolved_at
  }));
}

export async function createTicket(profileId: string, input: Record<string, unknown>) {
  const category = TICKET_CATEGORIES[String(input.category)] ? String(input.category) : null;
  if (!category) throw new LeagueError('Choisis le sujet de ta demande.');
  const subject = clean(input.subject, 120);
  if (!subject || subject.length < 5) throw new LeagueError('Donne un titre à ta demande (5 caractères minimum).');
  const message = clean(input.message, 2000);
  if (!message || message.length < 20) throw new LeagueError('Explique ta demande en quelques phrases (20 caractères minimum).');

  let matchId: string | null = null;
  if (input.matchId) {
    const m = await getMatch(String(input.matchId));
    if (!m) throw new LeagueError('Match introuvable.');
    matchId = m.id;
  }

  const open = await requireDb().query<{ n: string }>(`select count(*) as n from public.tickets where opened_by = $1 and status = 'open'`, [profileId]);
  if (Number(open.rows[0].n) >= 3) throw new LeagueError('Tu as déjà 3 demandes en cours : attends une réponse du staff.');
  const today = await requireDb().query<{ n: string }>(
    `select count(*) as n from public.tickets where opened_by = $1 and created_at > now() - interval '1 day'`, [profileId]
  );
  if (Number(today.rows[0].n) >= 5) throw new LeagueError('Tu as ouvert beaucoup de demandes aujourd\'hui : réessaie demain.');

  const res = await requireDb().query<{ id: string }>(
    `insert into public.tickets (match_id, opened_by, reason, category, subject) values ($1, $2, $3, $4, $5) returning id`,
    [matchId, profileId, message, category, subject]
  );
  const id = res.rows[0].id;
  await postToStaff(id).catch((err) => LoggerService.error('Ticket non posté sur Discord', err, 'STAFF'));
  return { id };
}

async function ticketRow(id: string) {
  const res = await requireDb().query(
    `select t.*, p.discord_id, coalesce(p.paladins_ign, p.display_name, p.discord_username) as author_name,
            c.discord_id as claimed_discord
     from public.tickets t left join public.profiles p on p.id = t.opened_by left join public.profiles c on c.id = t.claimed_by
     where t.id = $1`,
    [id]
  );
  if (!res.rows[0]) throw new LeagueError('Ticket introuvable.');
  return res.rows[0];
}

async function ticketEmbed(t: any) {
  const match = t.match_id ? await getMatch(t.match_id) : null;
  const embed = new EmbedBuilder()
    .setColor(t.status === 'open' ? (t.claimed_by ? TOURNAMENT_CONFIG.COLORS.PRIMARY : TOURNAMENT_CONFIG.COLORS.WARNING) : TOURNAMENT_CONFIG.COLORS.SUCCESS)
    .setTitle(`🎫 ${t.subject || 'Ticket'}`)
    .setDescription(String(t.reason).slice(0, 4000))
    .addFields(
      { name: 'De', value: t.discord_id ? `<@${t.discord_id}> (${t.author_name})` : t.author_name || 'Inconnu', inline: true },
      { name: 'Sujet', value: TICKET_CATEGORIES[t.category] || t.category || 'Score contesté', inline: true }
    )
    .setFooter({ text: `Ticket ${String(t.id).slice(0, 8)} · ouvert depuis le site` })
    .setTimestamp(new Date(t.created_at));
  if (match?.teamA && match.teamB) embed.addFields({ name: 'Match', value: `[${match.teamA.tag}] vs [${match.teamB.tag}] · ${match.shortId}`, inline: true });
  if (t.claimed_discord && t.status === 'open') embed.addFields({ name: 'Pris en charge par', value: `<@${t.claimed_discord}>`, inline: true });
  if (t.status !== 'open') embed.addFields({ name: 'Résolution', value: String(t.resolution || '—').slice(0, 1024) });
  return embed;
}

function ticketButtons(id: string, status: string, claimed: boolean) {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`league_ticket_claim_${id}`).setLabel('Je m\'en occupe').setStyle(ButtonStyle.Primary).setDisabled(status !== 'open' || claimed),
    new ButtonBuilder().setCustomId(`league_ticket_close_${id}`).setLabel('Clore').setStyle(ButtonStyle.Success).setDisabled(status !== 'open')
  );
}

async function postToStaff(id: string) {
  const client = discordClient();
  if (!client || !staffChannelId()) {
    LoggerService.warn('STAFF_CHANNEL_ID absent : le ticket est enregistré mais pas posté sur Discord.', 'STAFF');
    return;
  }
  const channel = await client.channels.fetch(staffChannelId()).catch(() => null) as TextChannel | null;
  if (!channel || !('send' in channel)) return;
  const t = await ticketRow(id);
  const admins = process.env.LEAGUE_ADMIN_ROLE_ID;
  const msg = await channel.send({
    content: admins ? `<@&${admins}> nouvelle demande` : undefined,
    embeds: [await ticketEmbed(t)],
    components: [ticketButtons(id, 'open', false)],
    allowedMentions: { roles: admins ? [admins] : [] }
  });
  await requireDb().query(`update public.tickets set discord_message_id = $2, discord_channel_id = $3 where id = $1`, [id, msg.id, channel.id]);
}

/** Met à jour le message du ticket dans le salon staff (après une action faite sur le site). */
export async function refreshTicketMessage(id: string): Promise<void> {
  const client = discordClient();
  const t = await ticketRow(id).catch(() => null);
  if (!client || !t?.discord_message_id || !t.discord_channel_id) return;
  const channel = await client.channels.fetch(t.discord_channel_id).catch(() => null) as TextChannel | null;
  const msg = channel && 'messages' in channel ? await channel.messages.fetch(t.discord_message_id).catch(() => null) : null;
  if (msg) await msg.edit({ embeds: [await ticketEmbed(t)], components: [ticketButtons(t.id, t.status, !!t.claimed_by)] }).catch(() => null);
}

async function adminProfile(discordId: string) {
  const r = await requireDb().query<{ id: string }>(`select id from public.profiles where discord_id = $1`, [discordId]);
  return r.rows[0]?.id ?? null;
}

export async function claimTicket(id: string, adminDiscordId: string) {
  const t = await ticketRow(id);
  if (t.status !== 'open') throw new LeagueError('Ce ticket est déjà clos.');
  if (t.claimed_by) throw new LeagueError('Un autre admin s\'en occupe déjà.');
  const admin = await adminProfile(adminDiscordId);
  await requireDb().query(`update public.tickets set claimed_by = $2 where id = $1 and claimed_by is null`, [id, admin]);
  if (t.opened_by) await notify(t.opened_by, 'ticket', { ticketId: id, event: 'pris', subject: t.subject });
  if (t.discord_id) void sendDm(t.discord_id, `🎫 Un admin s'occupe de ta demande « ${t.subject || 'ticket'} » : <@${adminDiscordId}> va te répondre.`);
  return ticketRow(id);
}

export async function closeTicket(id: string, adminDiscordId: string, resolution: string) {
  const t = await ticketRow(id);
  if (t.status !== 'open') throw new LeagueError('Ce ticket est déjà clos.');
  const text = clean(resolution, 1000);
  if (!text) throw new LeagueError('Écris la réponse ou la décision pour le joueur.');
  const admin = await adminProfile(adminDiscordId);
  await requireDb().query(
    `update public.tickets set status = 'resolved', resolution = $2, resolved_by = $3, resolved_at = now(), claimed_by = coalesce(claimed_by, $3) where id = $1`,
    [id, text, admin]
  );
  if (t.opened_by) await notify(t.opened_by, 'ticket', { ticketId: id, event: 'clos', subject: t.subject });
  if (t.discord_id) void sendDm(t.discord_id, `✅ Ta demande « ${t.subject || 'ticket'} » est close.\n> ${text.replace(/\n/g, '\n> ')}`);
  return ticketRow(id);
}

// ------------------------------------------
// Boutons et formulaire du salon staff
// ------------------------------------------
export function isStaffInteraction(customId: string): boolean {
  return /^league_ticket(close)?_/.test(customId);
}

export async function handleStaffButton(interaction: ButtonInteraction): Promise<void> {
  if (!pool) { await interaction.reply({ content: '❌ Base de la ligue non configurée.', ephemeral: true }); return; }
  if (!isLeagueAdmin(interaction.member)) { await interaction.reply({ content: '❌ Réservé aux admins.', ephemeral: true }); return; }
  const m = interaction.customId.match(/^league_ticket_(claim|close)_([0-9a-f-]{36})$/);
  if (!m) return;
  try {
    if (m[1] === 'claim') {
      const t = await claimTicket(m[2], interaction.user.id);
      await interaction.update({ embeds: [await ticketEmbed(t)], components: [ticketButtons(t.id, t.status, true)] });
      return;
    }
    const modal = new ModalBuilder().setCustomId(`league_ticketclose_${m[2]}`).setTitle('Clore le ticket').addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder().setCustomId('resolution').setLabel('Réponse envoyée au joueur').setStyle(TextInputStyle.Paragraph)
          .setRequired(true).setMaxLength(1000).setPlaceholder('Ex. Score corrigé en 2-1 après vérification des captures.')
      )
    );
    await interaction.showModal(modal);
  } catch (err) {
    await interaction.reply({ content: errorMessage(err), ephemeral: true }).catch(() => null);
  }
}

export async function handleStaffModal(interaction: ModalSubmitInteraction): Promise<void> {
  const m = interaction.customId.match(/^league_ticketclose_([0-9a-f-]{36})$/);
  if (!m) return;
  if (!isLeagueAdmin(interaction.member)) { await interaction.reply({ content: '❌ Réservé aux admins.', ephemeral: true }); return; }
  try {
    const t = await closeTicket(m[1], interaction.user.id, interaction.fields.getTextInputValue('resolution'));
    if (interaction.isFromMessage()) await interaction.update({ embeds: [await ticketEmbed(t)], components: [ticketButtons(t.id, t.status, true)] });
    else await interaction.reply({ content: '✅ Ticket clos, le joueur est prévenu.', ephemeral: true });
  } catch (err) {
    await interaction.reply({ content: errorMessage(err), ephemeral: true }).catch(() => null);
  }
}

export { STATUS_LABEL };
