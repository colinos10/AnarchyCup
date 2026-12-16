import { 
  ButtonInteraction, 
  UserSelectMenuInteraction, 
  ActionRowBuilder, 
  UserSelectMenuBuilder, 
  EmbedBuilder 
} from 'discord.js';
import { challongeAPI, TOURNAMENT_SLUG } from '../services/challonge.js';
import { teamsService, PlayerInfo } from '../services/teams.service.js';
import { playerService } from '../services/player.service.js';
import { LoggerService } from '../services/logger.js';

// IDs fixes des rôles globaux
const CAPTAIN_ROLE_ID = '1547995487276367974';
const PLAYER_ROLE_ID  = '1547995519434100877';

// 1. Clic sur les boutons de gestion d'équipe
export async function handleTeamButtons(interaction: ButtonInteraction) {
  const { customId, guild } = interaction;
  if (!guild) return;

  // Bouton "Modifier les Joueurs" -> Ouvre le menu déroulant
  if (customId.startsWith('team_edit_')) {
    const tag = customId.replace('team_edit_', '');

    const userSelect = new UserSelectMenuBuilder()
      .setCustomId(`team_select_members_${tag}`)
      .setPlaceholder("Sélectionne jusqu'à 4 coéquipiers (hors capitaine)")
      .setMinValues(0) // Permet aussi de vider la liste si on veut retirer tout le monde
      .setMaxValues(4);

    const row = new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(userSelect);

    await interaction.reply({
      content: `👥 **Sélectionne les coéquipiers pour l'équipe [${tag}] :**\n*(Ne te sélectionne pas toi-même, tu es déjà le Capitaine)*`,
      components: [row],
      ephemeral: true
    });
    return;
  }

  // Bouton "Relier Challonge"
  if (customId.startsWith('team_sync_')) {
    await interaction.deferReply({ ephemeral: true });
    const tag = customId.replace('team_sync_', '');

    const originalMessage = interaction.message;
    const oldEmbed = originalMessage?.embeds[0];
    if (!oldEmbed) {
      await interaction.editReply("❌ Impossible de trouver le panneau d'équipe.");
      return;
    }

    const teamTitle = oldEmbed.title || `[${tag}]`;
    const cleanTeamName = teamTitle.replace(/^[^\w\[]+/, '').replace('Équipe : ', '').trim();

    try {
      let challongeId: string | number | undefined = undefined;

      // Récupérer les participants existants
      const { data: participants } = await challongeAPI.get(`/tournaments/${TOURNAMENT_SLUG}/participants.json`);

      const existingParticipant = participants.find((p: any) => {
        const pName = (p.participant.name || p.participant.display_name || '').toLowerCase();
        return pName === cleanTeamName.toLowerCase() || pName.includes(tag.toLowerCase());
      });

      if (existingParticipant) {
        challongeId = existingParticipant.participant.id;
      } else {
        const res = await challongeAPI.post(`/tournaments/${TOURNAMENT_SLUG}/participants.json`, {
          participant: { name: cleanTeamName }
        });
        challongeId = res.data.participant.id;
      }

      // Synchroniser avec teamsService
      const existingTeam = teamsService.findTeam(tag) || teamsService.findTeam(cleanTeamName);
      await teamsService.setTeam({
        id: existingTeam?.id || `team_${tag.toLowerCase()}`,
        name: existingTeam?.name || cleanTeamName,
        tag: tag.toUpperCase(),
        challongeParticipantId: challongeId,
        players: existingTeam?.players || []
      });

      // Mise à jour de l'embed
      const updatedFields = oldEmbed.fields.map(field => {
        if (field.name.includes('Informations')) {
          return {
            ...field,
            value: field.value.replace(/🆔.*Challonge.*:.*/i, `🆔 **Challonge :** \`${challongeId}\``)
          };
        }
        return field;
      });

      const updatedEmbed = EmbedBuilder.from(oldEmbed).setFields(updatedFields);
      await originalMessage.edit({ embeds: [updatedEmbed] });

      await interaction.editReply(`✅ Inscription Challonge synchronisée ! (ID : \`${challongeId}\`)`);
    } catch (e: any) {
      LoggerService.error('Erreur Challonge', e.response?.data || e.message, 'CHALLONGE');
      const errorMsg = e.response?.data?.errors ? JSON.stringify(e.response.data.errors) : e.message;
      await interaction.editReply(`❌ Échec de la liaison Challonge : ${errorMsg}`);
    }
  }
}

// 2. Traitement de la sélection des joueurs dans le menu déroulant
export async function handleTeamUserSelect(interaction: UserSelectMenuInteraction) {
  if (!interaction.customId.startsWith('team_select_members_')) return;

  await interaction.deferReply({ ephemeral: true });

  const tag = interaction.customId.replace('team_select_members_', '').toUpperCase();
  const guild = interaction.guild;
  const channel = interaction.channel;

  if (!guild || !channel || !('messages' in channel)) {
    await interaction.editReply("❌ Impossible d'accéder au salon.");
    return;
  }

  // 1. Charger les rôles du serveur
  const allRoles = await guild.roles.fetch();

  // Retrouver le message du panel d'équipe dans le salon
  const messages = await channel.messages.fetch({ limit: 10 });
  const originalMessage = messages.find(m => m.embeds.length > 0 && m.embeds[0].title?.includes(`[${tag}]`));

  if (!originalMessage || !originalMessage.embeds[0]) {
    await interaction.editReply("❌ Impossible de retrouver le panneau d'équipe.");
    return;
  }

  const oldEmbed = originalMessage.embeds[0];
  const fullTitle = oldEmbed.title || '';
  // Extrait le nom après "[TAG] " ou "Équipe : [TAG] "
  const rawNomMatch = fullTitle.match(/\[(.*?)\]\s*(.*)$/);
  const teamNom = rawNomMatch ? rawNomMatch[2].trim() : '';

  // Extraire l'ID du capitaine depuis l'ancien embed
  const rosterField = oldEmbed.fields.find(f => f.name.includes('Roster'));
  const captainMatch = rosterField?.value.match(/👑 \*\*Capitaine :\*\* <@!?(\d+)>/);
  const captainId = captainMatch ? captainMatch[1] : interaction.user.id;

  // Filtrer pour éviter que le capitaine ne se sélectionne lui-même
  const selectedUserIds = interaction.values.filter(id => id !== captainId);

  // Règle de la ligue : un joueur ne peut être que dans une seule équipe par saison.
  // On vérifie AVANT de toucher aux rôles Discord.
  const alreadyTaken = selectedUserIds
    .map((id) => ({ id, team: teamsService.getAllTeams().find((t) => t.tag.toUpperCase() !== tag && t.players.some((p) => p.discordId === id)) }))
    .filter((x) => x.team);
  if (alreadyTaken.length > 0) {
    const list = alreadyTaken.map((x) => `<@${x.id}> (déjà dans **[${x.team!.tag}]**)`).join(', ');
    await interaction.editReply(`❌ Roster non modifié : ${list}. Un joueur ne peut être que dans une seule équipe par saison.`);
    return;
  }
  if (1 + selectedUserIds.length > 7) {
    await interaction.editReply('❌ Roster non modifié : 7 joueurs maximum par équipe (5 titulaires + 2 remplaçants).');
    return;
  }

  // 2. Recherche robuste du rôle de l'équipe (par Nom, Tag ou ID stocké dans le champ)
  const roleMentionMatch = oldEmbed.fields.find(f => f.name.includes('Informations'))?.value.match(/<@&(\d+)>/);
  const storedRoleId = roleMentionMatch ? roleMentionMatch[1] : null;

  const teamRole = (storedRoleId ? allRoles.get(storedRoleId) : null) || allRoles.find(r => {
    const rName = r.name.toLowerCase();
    return (
      (teamNom && rName === `team ${teamNom.toLowerCase()}`) ||
      rName === `team ${tag.toLowerCase()}` ||
      rName.includes(`[${tag.toLowerCase()}]`)
    );
  });

  const playersForService: PlayerInfo[] = [];

  // 3. Assurer les rôles et infos du Capitaine
  try {
    const captainMember = await guild.members.fetch(captainId).catch(() => null);
    if (captainMember) {
      if (!captainMember.roles.cache.has(CAPTAIN_ROLE_ID)) {
        await captainMember.roles.add(CAPTAIN_ROLE_ID).catch(err => LoggerService.warn(`Échec ajout rôle capitaine: ${err.message}`, 'ROLES'));
      }
      if (!captainMember.roles.cache.has(PLAYER_ROLE_ID)) {
        await captainMember.roles.add(PLAYER_ROLE_ID).catch(err => LoggerService.warn(`Échec ajout rôle joueur capitaine: ${err.message}`, 'ROLES'));
      }
      if (teamRole && !captainMember.roles.cache.has(teamRole.id)) {
        await captainMember.roles.add(teamRole.id).catch(err => LoggerService.warn(`Échec ajout rôle team capitaine: ${err.message}`, 'ROLES'));
      }

      const capProfile = playerService.getPlayer(captainId);
      playersForService.push({
        name: capProfile?.ign || captainMember.displayName.replace(/^\[.*?\]\s*/, ''),
        discordId: captainId,
        role: (capProfile?.mainRole?.toUpperCase() as any) || 'FLEX',
        isCaptain: true
      });
    }
  } catch (e: any) {
    LoggerService.warn(`Impossible d’assigner les rôles au capitaine : ${e.message}`, 'ROLES');
  }

  // 4. Retirer le rôle d'équipe et nettoyer le pseudo des anciens membres NON sélectionnés
  // ✅ CORRIGÉ : On lit directement teamRole.members sans faire de guild.members.fetch() global
  if (teamRole) {
    for (const [, member] of teamRole.members) {
      if (member.id !== captainId && !selectedUserIds.includes(member.id)) {
        try {
          // Retirer rôle d'équipe
          await member.roles.remove(teamRole.id).catch(() => null);
          // Retirer rôle joueur si nécessaire
          if (member.roles.cache.has(PLAYER_ROLE_ID)) {
            await member.roles.remove(PLAYER_ROLE_ID).catch(() => null);
          }
          // Nettoyer le tag de pseudo
          const cleanName = member.displayName.replace(/^\[.*?\]\s*/, '').trim();
          await member.setNickname(cleanName).catch(() => null);
        } catch (e: any) {
          LoggerService.warn(`Impossible de nettoyer l'ancien membre ${member.user?.tag || member.id} : ${e.message}`, 'ROLES');
        }
      }
    }
  }

  // 5. Assigner les rôles et tags aux coéquipiers sélectionnés
  for (const userId of selectedUserIds) {
    try {
      const member = await guild.members.fetch(userId).catch(() => null);
      if (!member) continue;

      // Ajout du rôle Joueur Global
      if (!member.roles.cache.has(PLAYER_ROLE_ID)) {
        await member.roles.add(PLAYER_ROLE_ID).catch(err => LoggerService.warn(`Impossible d'ajouter le rôle Joueur à ${member.user?.tag || member.id}: ${err.message}`, 'ROLES'));
      }

      // Ajout du rôle Équipe Spécifique
      if (teamRole && !member.roles.cache.has(teamRole.id)) {
        await member.roles.add(teamRole.id).catch(err => LoggerService.warn(`Impossible d'ajouter le rôle Équipe à ${member.user?.tag || member.id}: ${err.message}`, 'ROLES'));
      }

      // Ajout du [TAG] dans le pseudo
      const cleanBaseName = member.displayName.replace(/^\[.*?\]\s*/, '').trim();
      if (!member.displayName.startsWith(`[${tag}]`)) {
        await member.setNickname(`[${tag}] ${cleanBaseName}`.slice(0, 32)).catch(() => null);
      }

      const playerProfile = playerService.getPlayer(userId);
      playersForService.push({
        name: playerProfile?.ign || cleanBaseName,
        discordId: userId,
        role: (playerProfile?.mainRole?.toUpperCase() as any) || 'FLEX',
        isCaptain: false
      });
    } catch (e: any) {
      LoggerService.warn(`Impossible d'ajuster le joueur ${userId} : ${e.message}`, 'ROLES');
    }
  }

  // 6. Sauvegarde immédiate dans teamsService
  const cleanTeamName = teamNom || `Team ${tag}`;
  const existingTeam = teamsService.findTeam(tag) || teamsService.findTeam(cleanTeamName);
  try {
    await teamsService.setTeam({
      id: existingTeam?.id || tag.toLowerCase(),
      name: existingTeam?.name || cleanTeamName,
      tag: tag,
      logo: existingTeam?.logo,
      challongeParticipantId: existingTeam?.challongeParticipantId,
      players: playersForService
    });
  } catch (err: any) {
    LoggerService.warn(`Roster [${tag}] non enregistré dans la base : ${err.message}`, 'TEAMS_STORE');
    await interaction.followUp({ content: `❌ Le roster n'a pas pu être enregistré : ${err.message}`, ephemeral: true }).catch(() => null);
    return;
  }

  // 7. Construction du nouveau Roster Discord
  const newRoster = [
    `👑 **Capitaine :** <@${captainId}>`,
    `⚔️ **J2 :** ${selectedUserIds[0] ? `<@${selectedUserIds[0]}>` : '*Non assigné*'}`,
    `⚔️ **J3 :** ${selectedUserIds[1] ? `<@${selectedUserIds[1]}>` : '*Non assigné*'}`,
    `⚔️ **J4 :** ${selectedUserIds[2] ? `<@${selectedUserIds[2]}>` : '*Non assigné*'}`,
    `⚔️ **J5 :** ${selectedUserIds[3] ? `<@${selectedUserIds[3]}>` : '*Non assigné*'}`
  ].join('\n');

  const totalPlayers = 1 + selectedUserIds.length;
  const isComplete = totalPlayers >= 5;

  // 8. Mise à jour de l'embed
  const updatedFields = oldEmbed.fields.map(field => {
    if (field.name.includes('Roster')) {
      return { ...field, value: newRoster };
    }
    if (field.name.includes('Informations')) {
      const statusLine = isComplete ? '✅ *Prête (5/5)*' : `⚠️ *Incomplète (${totalPlayers}/5)*`;
      return {
        ...field,
        value: field.value.replace(/📊.*Statut.*:.*/i, `📊 **Statut :** ${statusLine}`)
      };
    }
    return field;
  });

  const updatedEmbed = EmbedBuilder.from(oldEmbed)
    .setColor(isComplete ? 0x00FF88 : 0xFFA500)
    .setFields(updatedFields);

  await originalMessage.edit({ embeds: [updatedEmbed] });

  await interaction.editReply(
    `✅ **${selectedUserIds.length}** coéquipier(s) assigné(s) !\n` +
    `💾 Données enregistrées et ${teamRole ? `rôle **@${teamRole.name}** attribué.` : `⚠️ *(Rôle d'équipe introuvable)*`}`
  );
}