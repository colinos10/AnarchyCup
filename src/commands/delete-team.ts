import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  AutocompleteInteraction,
  PermissionFlagsBits,
  CategoryChannel,
  ChannelType
} from 'discord.js';
import { challongeAPI, TOURNAMENT_SLUG } from '../services/challonge.js';
import { updateServerStats } from '../services/stats.service.js';
import { LoggerService } from '../services/logger.js';
import { teamsService } from '../services/teams.service.js';
import { TOURNAMENT_CONFIG } from '../config/constants.js';

const CAPTAIN_ROLE_ID = '1547995487276367974';

export const data = new SlashCommandBuilder()
  .setName('delete-team')
  .setDescription('🗑️ Supprime une équipe (catégorie, salons, rôle et Challonge)')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addStringOption(option =>
    option
      .setName('team')
      .setDescription('L\'équipe à supprimer')
      .setRequired(true)
      .setAutocomplete(true)
  );

// 1. Autocomplétion : propose les équipes existantes
export async function autocomplete(interaction: AutocompleteInteraction) {
  const focusedValue = interaction.options.getFocused().toLowerCase();
  const guild = interaction.guild;
  if (!guild) return interaction.respond([]);

  const teamRoles = guild.roles.cache.filter(role => 
    role.name.startsWith('Team ')
  );

  const filtered = teamRoles
    .filter(role => role.name.toLowerCase().includes(focusedValue))
    .first(25);

  await interaction.respond(
    filtered.map(role => ({
      name: role.name,
      value: role.id
    }))
  );
}

// 2. Exécution de la suppression
export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply({ ephemeral: true });

  const guild = interaction.guild;
  if (!guild) {
    await interaction.editReply('❌ Commande utilisable uniquement sur un serveur.');
    return;
  }

  const roleId = interaction.options.getString('team');
  const role = roleId ? await guild.roles.fetch(roleId).catch(() => null) : null;

  if (!role) {
    await interaction.editReply('❌ Équipe ou Rôle introuvable.');
    return;
  }

  const teamNameRaw = role.name; // Ex: "Team REVITAL"
  const cleanTeamName = teamNameRaw.replace(/^Team\s+/i, '').trim(); // Ex: "REVITAL"
  const normalizedName = cleanTeamName.toLowerCase();

  try {
    // 1. Suppression sur Challonge
    let challongeDeleted = false;
    try {
      const res = await challongeAPI.get(`/tournaments/${TOURNAMENT_SLUG}/participants.json`);
      const participants = res.data || [];

      const participantObj = participants.find((item: any) => {
        const p = item.participant || item;
        const pName = (p.name || '').toLowerCase();
        return (
          pName.includes(normalizedName) ||
          pName === teamNameRaw.toLowerCase() ||
          pName.endsWith(`] ${normalizedName}`)
        );
      });

      if (participantObj) {
        const participantId = participantObj.participant?.id || participantObj.id;
        await challongeAPI.delete(`/tournaments/${TOURNAMENT_SLUG}/participants/${participantId}.json`);
        challongeDeleted = true;
        LoggerService.info(`Équipe "${teamNameRaw}" supprimée de Challonge (ID: ${participantId})`, 'CHALLONGE');
      }
    } catch (err: any) {
      LoggerService.error('Erreur Challonge lors de la suppression', err.response?.data || err.message, 'CHALLONGE');
    }

    // 2. Nettoyage des membres du rôle (Surnom + Rôle Capitaine)
    const membersWithRole = Array.from(role.members.values());
    for (const member of membersWithRole) {
      // Nettoyer le tag du pseudo si présent [TAG] Pseudo -> Pseudo
      if (member.displayName.startsWith('[')) {
        const cleanPseudo = member.displayName.replace(/^\[.*?\]\s*/, '');
        await member.setNickname(cleanPseudo).catch(() => null);
      }

      // Si le membre n'a pas d'autre rôle d'équipe, on peut lui retirer le rôle capitaine
      const hasOtherTeam = member.roles.cache.some(r => r.id !== role.id && r.name.startsWith('Team '));
      if (!hasOtherTeam) {
        await member.roles.remove(CAPTAIN_ROLE_ID).catch(() => null);
      }
    }

    // 3. Suppression des Catégories et Salons associés
    const channels = await guild.channels.fetch();
    let channelsDeletedCount = 0;
    let deferredCurrentChannel: any = null;

    // A. Trouver et supprimer les catégories correspondantes
    const categoriesToDelete = channels.filter((c): c is CategoryChannel => 
      c !== null &&
      c.type === ChannelType.GuildCategory &&
      (
        c.name.toUpperCase() === `🛡️ TEAM ${cleanTeamName.toUpperCase()}` ||
        c.name.toUpperCase().includes(cleanTeamName.toUpperCase())
      )
    );

    for (const [_, category] of categoriesToDelete) {
      for (const [_, child] of category.children.cache) {
        if (child.id === interaction.channelId) {
          deferredCurrentChannel = child;
        } else {
          await child.delete().catch(() => null);
          channelsDeletedCount++;
        }
      }
      await category.delete().catch(() => null);
    }

    // B. Balayage des salons orphelins résiduels
    const formattedChannelPattern = cleanTeamName.toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    for (const [_, ch] of channels) {
      if (!ch || ch.type === ChannelType.GuildCategory) continue;
      if (ch.name.includes(formattedChannelPattern)) {
        if (ch.id === interaction.channelId) {
          deferredCurrentChannel = ch;
        } else {
          await ch.delete().catch(() => null);
          channelsDeletedCount++;
        }
      }
    }

    // 4. Suppression du Rôle Discord
    await role.delete(`Suppression demandée par ${interaction.user.tag}`);

    // 4 bis. Dissolution dans la base de la ligue (l'historique des matchs est conservé)
    const tagInRole = cleanTeamName.match(/\[(.*?)\]/)?.[1];
    const leagueTeam =
      (tagInRole && teamsService.findTeam(tagInRole)) ||
      teamsService.findTeam(cleanTeamName.replace(/\[.*?\]\s*/, '').trim()) ||
      teamsService.findTeam(cleanTeamName);
    let leagueRemoved = false;
    if (leagueTeam) {
      try {
        leagueRemoved = await teamsService.deleteTeam(leagueTeam.id);
      } catch (err: any) {
        LoggerService.warn(`Équipe [${leagueTeam.tag}] non retirée de la base : ${err.message}`, 'TEAM_DELETE');
      }
    }

    // 5. Mise à jour des stats du serveur
    await updateServerStats(guild);

    // 6. Log Console & Salon Logs
    LoggerService.info(`Équipe "${teamNameRaw}" supprimée par ${interaction.user.tag}`, 'TEAM_DELETE');

    await LoggerService.logToDiscord(
      '🗑️ Suppression d\'Équipe',
      `L'équipe **${teamNameRaw}** a été dissoute par <@${interaction.user.id}>.`,
      TOURNAMENT_CONFIG.COLORS.ERROR || 0xED4245,
      [
        { name: '🎭 Équipe', value: `\`${teamNameRaw}\``, inline: true },
        { name: '📁 Salons supprimés', value: `${channelsDeletedCount}`, inline: true },
        { name: '🏆 Challonge', value: challongeDeleted ? '✅ Retiré' : '⚠️ Non trouvé', inline: true },
        { name: '🗄️ Ligue', value: leagueRemoved ? '✅ Équipe dissoute' : '⚠️ Non trouvée', inline: true }
      ]
    );

    // 7. Réponse finale à l'administrateur
    await interaction.editReply({
      content: [
        `✅ **Équipe supprimée avec succès !**`,
        `🎭 **Équipe :** \`${teamNameRaw}\``,
        `📁 **Salons supprimés :** ${channelsDeletedCount}`,
        `🏆 **Challonge :** ${challongeDeleted ? 'Retiré du tournoi' : '⚠️ Non trouvé sur Challonge'}`
      ].join('\n')
    });

    // 8. Suppression différée si la commande a été exécutée dans un salon supprimé
    if (deferredCurrentChannel) {
      setTimeout(async () => {
        await deferredCurrentChannel.delete().catch(() => null);
      }, 2000);
    }

  } catch (error: any) {
    LoggerService.error('Erreur lors de la suppression de l\'équipe', error, 'TEAM_DELETE');
    await interaction.editReply(`❌ Erreur lors de la suppression : ${error.message}`).catch(() => null);
  }
}