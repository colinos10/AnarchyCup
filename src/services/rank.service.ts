import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, type ButtonInteraction, type TextChannel
} from 'discord.js';
import { pool, requireDb } from '../db/index.js';
import { LeagueError } from '../db/league.repository.js';
import { TOURNAMENT_CONFIG } from '../config/constants.js';
import { errorMessage, isLeagueAdmin } from '../league/discord-helpers.js';
import { isRank, rankIndex, rankLabel } from '../league/ranks.js';
import { notify } from './team-site.service.js';
import { discordClient, sendDm } from './discord-sync.service.js';
import { LoggerService } from './logger.js';

// ==========================================
// 🏅 Rang classé : le joueur le déclare sur le site (avec une capture en option),
// un admin le valide ou le refuse depuis le salon du staff.
// Modifier son rang retire la vérification.
// ==========================================

const staffChannelId = () => process.env.STAFF_CHANNEL_ID || process.env.LOGS_CHANNEL_ID || '';
const uploadsPrefix = () => `${(process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || process.env.SERVER_PORT || process.env.OVERLAY_PORT || 3000}`).replace(/\/+$/, '')}/uploads/`;

export async function updateMyRank(profileId: string, input: Record<string, unknown>) {
  const current = input.rankCurrent ? String(input.rankCurrent) : null;
  const best = input.rankBest ? String(input.rankBest) : null;
  const proof = input.rankProofUrl ? String(input.rankProofUrl) : null;
  if (current && !isRank(current)) throw new LeagueError('Rang inconnu.');
  if (best && !isRank(best)) throw new LeagueError('Meilleur rang inconnu.');
  if (current && best && rankIndex(best) < rankIndex(current)) throw new LeagueError('Ton meilleur rang ne peut pas être plus bas que ton rang actuel.');
  if (proof && !proof.startsWith(uploadsPrefix())) throw new LeagueError('La capture doit être envoyée depuis le site.');

  const before = await requireDb().query(`select rank_current, rank_best, rank_proof_url from public.profiles where id = $1`, [profileId]);
  const b = before.rows[0];
  if (!b) throw new LeagueError('Profil introuvable.');
  const changed = b.rank_current !== current || b.rank_best !== best || b.rank_proof_url !== proof;
  if (!changed) return { changed: false };

  await requireDb().query(
    `update public.profiles set rank_current = $2, rank_best = $3, rank_proof_url = $4, rank_updated_at = now(),
            rank_verified_at = null, rank_verified_by = null, rank_source = 'declared', rank_tp = null
     where id = $1`,
    [profileId, current, best, proof]
  );
  // Une capture → demande de vérification au staff
  if (current && proof) await askStaff(profileId).catch((err) => LoggerService.error('Demande de vérification de rang', err, 'RANG'));
  return { changed: true };
}

function rankButtons(profileId: string, disabled = false) {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`league_rank_ok_${profileId}`).setLabel('Valider le rang').setStyle(ButtonStyle.Success).setDisabled(disabled),
    new ButtonBuilder().setCustomId(`league_rank_no_${profileId}`).setLabel('Refuser').setStyle(ButtonStyle.Danger).setDisabled(disabled)
  );
}

async function profileRow(profileId: string) {
  const r = await requireDb().query(
    `select id, discord_id, coalesce(paladins_ign, display_name, discord_username) as name, paladins_id,
            rank_current, rank_best, rank_proof_url, rank_verified_at
     from public.profiles where id = $1`,
    [profileId]
  );
  if (!r.rows[0]) throw new LeagueError('Profil introuvable.');
  return r.rows[0];
}

function rankEmbed(p: any, status?: string) {
  const embed = new EmbedBuilder()
    .setColor(status ? (status.startsWith('✅') ? TOURNAMENT_CONFIG.COLORS.SUCCESS : TOURNAMENT_CONFIG.COLORS.ERROR) : TOURNAMENT_CONFIG.COLORS.WARNING)
    .setTitle(`🏅 Rang à vérifier : ${p.name}`)
    .addFields(
      { name: 'Joueur', value: p.discord_id ? `<@${p.discord_id}>` : p.name, inline: true },
      { name: 'Rang actuel', value: rankLabel(p.rank_current), inline: true },
      { name: 'Meilleur rang', value: rankLabel(p.rank_best), inline: true }
    )
    .setFooter({ text: 'Compare avec la capture de l\'écran de classé' });
  if (p.paladins_id) embed.addFields({ name: 'ID Paladins', value: String(p.paladins_id), inline: true });
  if (p.rank_proof_url) embed.setImage(p.rank_proof_url);
  if (status) embed.addFields({ name: 'Décision', value: status });
  return embed;
}

async function askStaff(profileId: string) {
  const client = discordClient();
  if (!client || !staffChannelId()) return;
  const channel = await client.channels.fetch(staffChannelId()).catch(() => null) as TextChannel | null;
  if (!channel || !('send' in channel)) return;
  const p = await profileRow(profileId);
  await channel.send({ embeds: [rankEmbed(p)], components: [rankButtons(profileId)] });
}

export async function decideRank(profileId: string, adminDiscordId: string, accept: boolean) {
  const p = await profileRow(profileId);
  if (!p.rank_current) throw new LeagueError('Ce joueur n\'a plus de rang déclaré.');
  const admin = await requireDb().query<{ id: string }>(`select id from public.profiles where discord_id = $1`, [adminDiscordId]);
  if (accept) {
    await requireDb().query(`update public.profiles set rank_verified_at = now(), rank_verified_by = $2 where id = $1`, [profileId, admin.rows[0]?.id || null]);
  } else {
    await requireDb().query(`update public.profiles set rank_verified_at = null, rank_verified_by = null, rank_proof_url = null where id = $1`, [profileId]);
  }
  await notify(profileId, 'rang', { accepted: accept, rank: p.rank_current });
  if (p.discord_id) {
    void sendDm(p.discord_id, accept
      ? `🏅 Ton rang **${rankLabel(p.rank_current)}** est vérifié par le staff de l'Anarchy Cup.`
      : `🏅 Le staff n'a pas pu vérifier ton rang **${rankLabel(p.rank_current)}**. Envoie une capture plus claire de ton écran de classé depuis ton profil sur le site.`);
  }
  return profileRow(profileId);
}

export function isRankInteraction(customId: string) {
  return /^league_rank_(ok|no)_/.test(customId);
}

export async function handleRankButton(interaction: ButtonInteraction) {
  if (!pool) { await interaction.reply({ content: '❌ Base de la ligue non configurée.', ephemeral: true }); return; }
  if (!isLeagueAdmin(interaction.member)) { await interaction.reply({ content: '❌ Réservé aux admins.', ephemeral: true }); return; }
  const m = interaction.customId.match(/^league_rank_(ok|no)_([0-9a-f-]{36})$/);
  if (!m) return;
  try {
    const accept = m[1] === 'ok';
    const p = await decideRank(m[2], interaction.user.id, accept);
    const status = accept ? `✅ Validé par ${interaction.user}` : `❌ Refusé par ${interaction.user} (capture retirée)`;
    await interaction.update({ embeds: [rankEmbed({ ...p, rank_proof_url: accept ? p.rank_proof_url : null }, status)], components: [rankButtons(m[2], true)] });
  } catch (err) {
    await interaction.reply({ content: errorMessage(err), ephemeral: true }).catch(() => null);
  }
}
