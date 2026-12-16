import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  AutocompleteInteraction,
  ButtonInteraction,
  ModalSubmitInteraction,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type Attachment,
  type TextBasedChannel
} from 'discord.js';
import { TOURNAMENT_CONFIG } from '../config/constants.js';
import { pool } from '../db/index.js';
import {
  findOpenMatchForCaptain, createReport, confirmReport, disputeReport, listMatches, type LeagueMatch
} from '../db/league-matches.repository.js';
import { matchLabel } from '../league/format.js';
import { ensureLeagueDb, errorMessage, isLeagueAdmin } from '../league/discord-helpers.js';
import { LoggerService } from '../services/logger.js';

// ==========================================
// 📝 /resultat : le capitaine gagnant déclare le score, l'adversaire confirme
// ==========================================

export const data = new SlashCommandBuilder()
  .setName('resultat')
  .setDescription('Déclare le score de ton match (capitaine de l\'équipe gagnante)')
  .setDMPermission(false)
  .addIntegerOption((o) => o.setName('mon_equipe').setDescription('Manches gagnées par ton équipe').setRequired(true).setMinValue(0).setMaxValue(3))
  .addIntegerOption((o) => o.setName('adversaire').setDescription('Manches gagnées par l\'équipe adverse').setRequired(true).setMinValue(0).setMaxValue(3))
  .addAttachmentOption((o) => o.setName('capture1').setDescription('Capture de l\'écran de fin de la manche 1').setRequired(true))
  .addAttachmentOption((o) => o.setName('capture2').setDescription('Capture de la manche 2').setRequired(false))
  .addAttachmentOption((o) => o.setName('capture3').setDescription('Capture de la manche 3').setRequired(false))
  .addAttachmentOption((o) => o.setName('capture4').setDescription('Capture de la manche 4 (Bo5)').setRequired(false))
  .addAttachmentOption((o) => o.setName('capture5').setDescription('Capture de la manche 5 (Bo5)').setRequired(false))
  .addStringOption((o) => o.setName('match').setDescription('Le match (si ce n\'est pas ton match en cours)').setRequired(false).setAutocomplete(true));

export async function autocomplete(interaction: AutocompleteInteraction) {
  if (!pool) return interaction.respond([]).catch(() => null);
  const query = String(interaction.options.getFocused() || '').toLowerCase();
  try {
    const matches = await listMatches({ upcoming: true, limit: 200 });
    const mine = matches.filter((m) => [m.teamA?.captainDiscordId, m.teamB?.captainDiscordId].includes(interaction.user.id));
    const list = (mine.length ? mine : matches)
      .filter((m) => matchLabel(m).toLowerCase().includes(query))
      .slice(0, 25)
      .map((m) => ({ name: `${matchLabel(m)} · ${m.shortId}`.slice(0, 100), value: m.id }));
    await interaction.respond(list);
  } catch {
    await interaction.respond([]).catch(() => null);
  }
}

function isImage(a: Attachment | null): a is Attachment {
  return !!a && (a.contentType?.startsWith('image/') ?? /\.(png|jpe?g|webp|gif)$/i.test(a.name));
}

function reportEmbed(match: LeagueMatch, scoreA: number, scoreB: number, screenshots: string[], footer: string, color: number) {
  const a = match.teamA!, b = match.teamB!;
  return new EmbedBuilder()
    .setColor(color)
    .setTitle(`📝 Résultat : [${a.tag}] ${scoreA} - ${scoreB} [${b.tag}]`)
    .setDescription(
      `**${matchLabel(match)}**\n` +
      `${scoreA > scoreB ? '🏆' : '▫️'} **[${a.tag}] ${a.name}** : ${scoreA}\n` +
      `${scoreB > scoreA ? '🏆' : '▫️'} **[${b.tag}] ${b.name}** : ${scoreB}\n\n` +
      `**Captures :** ${screenshots.map((url, i) => `[manche ${i + 1}](${url})`).join(' · ')}`
    )
    .setImage(screenshots[0] || null)
    .setFooter({ text: footer })
    .setTimestamp();
}

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply();
  if (!(await ensureLeagueDb(interaction))) return;

  const myScore = interaction.options.getInteger('mon_equipe', true);
  const theirScore = interaction.options.getInteger('adversaire', true);
  const attachments = ['capture1', 'capture2', 'capture3', 'capture4', 'capture5']
    .map((n) => interaction.options.getAttachment(n))
    .filter((a) => a !== null) as Attachment[];

  if (attachments.some((a) => !isImage(a))) {
    await interaction.editReply('❌ Les captures doivent être des images (PNG, JPG, WEBP).');
    return;
  }
  if (attachments.length < myScore + theirScore) {
    await interaction.editReply(`❌ Il faut une capture de l'écran de fin pour chaque manche jouée (${myScore + theirScore} attendue(s), ${attachments.length} envoyée(s)).`);
    return;
  }

  try {
    const matchOption = interaction.options.getString('match');
    let matchId: string;
    if (matchOption) {
      matchId = matchOption;
    } else {
      const open = await findOpenMatchForCaptain(interaction.user.id);
      if (!open) {
        await interaction.editReply('❌ Aucun match en cours trouvé pour ton équipe. Tu dois être capitaine, et le match doit commencer dans moins de 3 h (sinon, choisis-le avec l\'option `match`).');
        return;
      }
      matchId = open.match.id;
    }

    const screenshots = attachments.map((a) => a.url);
    const { report, match, opponentCaptainDiscordId } = await createReport({
      matchId, reporterDiscordId: interaction.user.id, myScore, theirScore, screenshots
    });

    const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`league_confirm_${report.id}`).setLabel('Confirmer le score').setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`league_dispute_${report.id}`).setLabel('Contester').setEmoji('⚠️').setStyle(ButtonStyle.Danger)
    );

    await interaction.editReply({
      content: opponentCaptainDiscordId
        ? `<@${opponentCaptainDiscordId}>, le capitaine adverse a déclaré ce score. Confirme-le, ou conteste-le s'il est faux.`
        : '⚠️ L\'équipe adverse n\'a pas de capitaine relié à Discord : un admin doit confirmer ce score.',
      embeds: [reportEmbed(match, report.scoreA, report.scoreB, screenshots, `Déclaré par ${interaction.user.tag} · en attente de confirmation`, TOURNAMENT_CONFIG.COLORS.WARNING)],
      components: [buttons],
      allowedMentions: { users: opponentCaptainDiscordId ? [opponentCaptainDiscordId] : [] }
    });
    LoggerService.info(`Score déclaré ${match.shortId} : ${report.scoreA}-${report.scoreB} par ${interaction.user.tag}`, 'LIGUE');
  } catch (err) {
    await interaction.editReply(errorMessage(err));
  }
}

// ------------------------------------------
// Boutons « Confirmer » / « Contester »
// ------------------------------------------
export async function handleLeagueButtons(interaction: ButtonInteraction) {
  if (!pool) {
    await interaction.reply({ content: '❌ Base de la ligue non configurée.', ephemeral: true });
    return;
  }

  if (interaction.customId.startsWith('league_confirm_')) {
    const reportId = interaction.customId.replace('league_confirm_', '');
    await interaction.deferUpdate();
    try {
      const match = await confirmReport(reportId, interaction.user.id, isLeagueAdmin(interaction.member));
      const old = interaction.message.embeds[0];
      const embed = EmbedBuilder.from(old)
        .setColor(TOURNAMENT_CONFIG.COLORS.SUCCESS)
        .setFooter({ text: `✅ Confirmé par ${interaction.user.tag} · résultat officiel` });
      await interaction.editReply({ content: '✅ Score confirmé : le résultat est officiel.', embeds: [embed], components: [] });
      await announceResult(interaction, match);
      LoggerService.info(`Score confirmé ${match.shortId} par ${interaction.user.tag}`, 'LIGUE');
    } catch (err) {
      await interaction.followUp({ content: errorMessage(err), ephemeral: true });
    }
    return;
  }

  if (interaction.customId.startsWith('league_dispute_')) {
    const reportId = interaction.customId.replace('league_dispute_', '');
    const modal = new ModalBuilder()
      .setCustomId(`league_disputemodal_${reportId}`)
      .setTitle('Contester le score')
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId('reason')
            .setLabel('Qu\'est-ce qui ne va pas ?')
            .setPlaceholder('Ex : le score réel est 2-1 pour nous, voir notre capture de la manche 3.')
            .setStyle(TextInputStyle.Paragraph)
            .setMinLength(5)
            .setMaxLength(1000)
            .setRequired(true)
        )
      );
    await interaction.showModal(modal);
  }
}

export async function handleLeagueModal(interaction: ModalSubmitInteraction) {
  if (!interaction.customId.startsWith('league_disputemodal_')) return;
  const reportId = interaction.customId.replace('league_disputemodal_', '');
  const reason = interaction.fields.getTextInputValue('reason');

  await interaction.deferReply({ ephemeral: true });
  try {
    const { match, ticketId } = await disputeReport(reportId, interaction.user.id, reason);

    if (interaction.message) {
      const old = interaction.message.embeds[0];
      const embed = EmbedBuilder.from(old)
        .setColor(TOURNAMENT_CONFIG.COLORS.ERROR)
        .setFooter({ text: `⚠️ Contesté par ${interaction.user.tag} · un admin va trancher` });
      await interaction.message.edit({ content: '⚠️ Score contesté : le match est en litige.', embeds: [embed], components: [] }).catch(() => null);
    }

    await LoggerService.logToDiscord(
      '⚠️ Score contesté',
      `${matchLabel(match)}\n**Raison :** ${reason}\n\nTranche avec \`/ligue forcer-resultat\` ou \`/ligue forfait\`.`,
      TOURNAMENT_CONFIG.COLORS.ERROR,
      [{ name: 'Ticket', value: `\`${ticketId.slice(0, 8)}\``, inline: true }, { name: 'Contesté par', value: `<@${interaction.user.id}>`, inline: true }]
    );
    await interaction.editReply('⚠️ Ta contestation est enregistrée : les admins sont prévenus et vont trancher.');
    LoggerService.info(`Score contesté ${match.shortId} par ${interaction.user.tag}`, 'LIGUE');
  } catch (err) {
    await interaction.editReply(errorMessage(err));
  }
}

/** Publie le résultat officiel dans le salon des résultats (RESULTS_CHANNEL_ID), s'il est configuré. */
async function announceResult(interaction: ButtonInteraction, match: LeagueMatch) {
  const channelId = TOURNAMENT_CONFIG.CHANNELS.MATCH_RESULTS;
  if (!channelId || !match.teamA || !match.teamB) return;
  const channel = await interaction.client.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased() || !('send' in channel)) return;
  const winner = match.winnerId === match.teamA.id ? match.teamA : match.teamB;
  await (channel as TextBasedChannel & { send: Function }).send({
    embeds: [
      new EmbedBuilder()
        .setColor(TOURNAMENT_CONFIG.COLORS.SUCCESS)
        .setTitle(`🏆 [${match.teamA.tag}] ${match.scoreA} - ${match.scoreB} [${match.teamB.tag}]`)
        .setDescription(`${matchLabel(match)}\nVictoire de **[${winner.tag}] ${winner.name}**.\nClassement à jour avec \`/classement\`.`)
        .setTimestamp()
    ]
  }).catch(() => null);
}

