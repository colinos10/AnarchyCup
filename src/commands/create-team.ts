import { 
  SlashCommandBuilder, 
  ChatInputCommandInteraction, 
  ChannelType, 
  PermissionFlagsBits, 
  EmbedBuilder, 
  ActionRowBuilder, 
  ButtonBuilder, 
  ButtonStyle,
  Role,
  CategoryChannel
} from 'discord.js';
import { challongeAPI, TOURNAMENT_SLUG } from '../services/challonge.js';
import { updateServerStats } from '../services/stats.service.js';
import { LoggerService } from '../services/logger.js';
import { TOURNAMENT_CONFIG } from '../config/constants.js';
import { downloadTeamLogo } from '../services/image.service.js';
import { teamsService } from '../services/teams.service.js';

// IDs fixes des rôles globaux
const CAPTAIN_ROLE_ID = '1547995487276367974';
const PLAYER_ROLE_ID  = '1547995519434100877';

export const data = new SlashCommandBuilder()
  .setName('create-team')
  .setDescription('Inscrit ton équipe au tournoi Paladins')
  .addStringOption(opt => 
    opt.setName('nom')
      .setDescription('Nom complet de l\'équipe (ex: REVITAL)')
      .setMaxLength(30)
      .setRequired(true)
  )
  .addStringOption(opt => 
    opt.setName('tag')
      .setDescription('Tag court (ex: RVL, 2 à 6 caractères)')
      .setMinLength(2)
      .setMaxLength(6)
      .setRequired(true)
  )
  .addStringOption(opt => 
    opt.setName('challonge_user')
      .setDescription('Ton pseudo ou email de compte Challonge (pour gérer l\'équipe sur le site)')
      .setRequired(false)
  )
  .addAttachmentOption(opt => 
    opt.setName('logo_fichier')
      .setDescription('Importer un fichier image pour le logo')
      .setRequired(false)
  )
  .addStringOption(opt => 
    opt.setName('logo_url')
      .setDescription('OU lien direct vers le logo (https://...)')
      .setRequired(false)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply();

  const guild = interaction.guild;
  if (!guild) {
    await interaction.editReply('❌ Cette commande doit être exécutée sur un serveur.');
    return;
  }

  const member = await guild.members.fetch(interaction.user.id);
  const nom = interaction.options.getString('nom', true).trim();
  const tag = interaction.options.getString('tag', true).toUpperCase().trim();
  const challongeUserInput = interaction.options.getString('challonge_user')?.trim();

  // 0. Validation du tag : lettres et chiffres uniquement (il sert aussi de nom de fichier et d'ID)
  if (!/^[A-Z0-9]{2,6}$/.test(tag)) {
    await interaction.editReply('❌ Le tag doit contenir uniquement des lettres et des chiffres (2 à 6 caractères, ex : RVL).');
    return;
  }

  // 1. Vérification : Le joueur est-il déjà capitaine ?
  if (member.roles.cache.has(CAPTAIN_ROLE_ID)) {
    await interaction.editReply('❌ Tu es déjà capitaine d\'une équipe inscrite. Supprime ton équipe actuelle ou quitte ton rôle avant d\'en créer une autre.');
    return;
  }

  // 2. Vérification : Le nom d'équipe existe-t-il déjà ?
  const existingRole = guild.roles.cache.find(
    r => r.name.toLowerCase() === `team ${nom.toLowerCase()}` || r.name.toLowerCase() === `team [${tag}]`
  );
  if (existingRole) {
    await interaction.editReply(`❌ Une équipe nommée **${nom}** ou avec le tag **[${tag}]** existe déjà.`);
    return;
  }

  // 3. Vérification dans la base de la ligue (tag, nom, joueur déjà dans une équipe)
  const takenTeam = teamsService.findTeam(tag) || teamsService.getAllTeams().find((t) => t.name.toLowerCase() === nom.toLowerCase());
  if (takenTeam) {
    await interaction.editReply(`❌ Le tag **[${takenTeam.tag}]** ou le nom **${takenTeam.name}** est déjà utilisé par une équipe inscrite.`);
    return;
  }
  const currentTeam = teamsService.getAllTeams().find((t) => t.players.some((p) => p.discordId === interaction.user.id));
  if (currentTeam) {
    await interaction.editReply(`❌ Tu fais déjà partie de l'équipe **[${currentTeam.tag}] ${currentTeam.name}** cette saison. Quitte-la avant d'en créer une autre.`);
    return;
  }

  const cleanChannelName = nom.toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/-+/g, '-');
  const logoAttachment = interaction.options.getAttachment('logo_fichier');
  const logoUrlInput = interaction.options.getString('logo_url');

  // 📸 Gestion du Logo
  let rawLogoUrl = 'https://i.imgur.com/8Qz99yC.png';
  if (logoAttachment?.url) {
    rawLogoUrl = logoAttachment.url;
  } else if (logoUrlInput && logoUrlInput.startsWith('http')) {
    rawLogoUrl = logoUrlInput;
  }

  let localLogoPath = rawLogoUrl;
  try {
    if (logoAttachment?.url || (logoUrlInput && logoUrlInput.startsWith('http'))) {
      localLogoPath = await downloadTeamLogo(rawLogoUrl, tag);
    }
  } catch (e: any) {
    LoggerService.warn(`Échec téléchargement local du logo (${e.message}), utilisation du lien distant`, 'LOGO');
  }

  const fullTeamName = `[${tag}] ${nom}`;

  // Variables pour le rollback en cas d'erreur
  let createdRole: Role | null = null;
  let createdCategory: CategoryChannel | null = null;
  let challongeId = '';

  try {
    // 3. Inscription Challonge avec rattachement de compte
    try {
      const participantPayload: any = {
        name: fullTeamName
      };

      if (challongeUserInput) {
        if (challongeUserInput.includes('@')) {
          participantPayload.email = challongeUserInput;
        } else {
          participantPayload.challonge_username = challongeUserInput;
        }
      }

      const res = await challongeAPI.post(`/tournaments/${TOURNAMENT_SLUG}/participants.json`, {
        participant: participantPayload
      });
      challongeId = `${res.data.participant.id}`;
      LoggerService.info(`Équipe "${fullTeamName}" inscrite sur Challonge (ID: ${challongeId}${challongeUserInput ? `, Gestionnaire: ${challongeUserInput}` : ''})`, 'CHALLONGE');
    } catch (e: any) {
      LoggerService.error('Erreur inscription Challonge', e.response?.data || e.message, 'CHALLONGE');
    }

    // 4. Création du rôle spécifique de l'équipe
    createdRole = await guild.roles.create({
      name: `Team ${nom}`,
      color: 0xE67E22,
      hoist: true,
      mentionable: true,
      reason: `Création de l'équipe ${fullTeamName}`
    });

    // 5. Attribution des rôles au Capitaine (Joueur + Capitaine + Rôle Équipe)
    try {
      const rolesToAdd: string[] = [createdRole.id];
      if (!member.roles.cache.has(CAPTAIN_ROLE_ID)) rolesToAdd.push(CAPTAIN_ROLE_ID);
      if (!member.roles.cache.has(PLAYER_ROLE_ID)) rolesToAdd.push(PLAYER_ROLE_ID);

      await member.roles.add(rolesToAdd);
    } catch (e: any) {
      LoggerService.warn(`Impossible d'assigner les rôles au capitaine (Vérifier la position du rôle du bot) : ${e.message}`, 'ROLES');
    }

    // 6. Renommer le capitaine [TAG] Pseudo
    try {
      const cleanBaseName = member.displayName.replace(/^\[.*?\]\s*/, '');
      await member.setNickname(`[${tag}] ${cleanBaseName}`.slice(0, 32));
    } catch (e: any) {
      LoggerService.warn(`Impossible de modifier le surnom de ${member.user.tag} : ${e.message}`, 'NICKNAME');
    }

    // 7. Création de la catégorie privée
    const botMember = guild.members.me;
    createdCategory = await guild.channels.create({
      name: `🛡️ TEAM ${nom.toUpperCase()}`,
      type: ChannelType.GuildCategory,
      permissionOverwrites: [
        { 
          id: guild.id, 
          deny: [PermissionFlagsBits.ViewChannel] 
        },
        { 
          id: createdRole.id, 
          allow: [
            PermissionFlagsBits.ViewChannel, 
            PermissionFlagsBits.SendMessages, 
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.Connect, 
            PermissionFlagsBits.Speak,
            PermissionFlagsBits.AttachFiles,
            PermissionFlagsBits.EmbedLinks
          ] 
        },
        ...(botMember ? [{
          id: botMember.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ManageChannels,
            PermissionFlagsBits.ManageMessages
          ]
        }] : [])
      ]
    });

    // 8. Salons texte & vocal dans la catégorie
    const textChannel = await guild.channels.create({
      name: `💬-${cleanChannelName}-team`,
      type: ChannelType.GuildText,
      parent: createdCategory.id
    });

    const voiceChannel = await guild.channels.create({
      name: `🔊 Team ${nom}`,
      type: ChannelType.GuildVoice,
      parent: createdCategory.id
    });

    // 9. Roster initial (Embed de bienvenue)
    const rosterList = [
      `👑 **Capitaine :** <@${interaction.user.id}>`,
      `⚔️ **J2 :** *Non assigné*`,
      `⚔️ **J3 :** *Non assigné*`,
      `⚔️ **J4 :** *Non assigné*`,
      `⚔️ **J5 :** *Non assigné*`
    ].join('\n');

    const embed = new EmbedBuilder()
      .setTitle(`🛡️ Équipe : ${fullTeamName}`)
      .setThumbnail(rawLogoUrl)
      .setColor(TOURNAMENT_CONFIG.COLORS.WARNING)
      .addFields(
        { name: '👥 Roster Actuel', value: rosterList, inline: true },
        { 
          name: 'ℹ️ Informations', 
          value: `🆔 **Challonge :** ${challongeId ? `\`${challongeId}\`` : '❌ *Non lié*'}\n` +
                 `🌐 **Compte Challonge :** ${challongeUserInput ? `\`${challongeUserInput}\`` : '*Non renseigné*'}\n` +
                 `📊 **Statut :** ⚠️ *Incomplète (1/5)*\n` +
                 `🏷️ **Rôle :** ${createdRole}`,
          inline: true 
        }
      )
      .setFooter({ text: 'Tournoi Paladins • Gère ton équipe via les boutons ci-dessous ou directement sur Challonge' })
      .setTimestamp();

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`team_edit_${tag}`)
        .setLabel('Modifier les Joueurs')
        .setEmoji('✏️')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`team_sync_${tag}`)
        .setLabel('Relier Challonge')
        .setEmoji('🔄')
        .setStyle(ButtonStyle.Secondary)
    );

    await textChannel.send({ embeds: [embed], components: [row] });

    // 10. Sauvegarde locale dans teamsService
    try {
      const captainName = member.displayName.replace(/^\[.*?\]\s*/, '');
      await teamsService.setTeam({
        id: tag.toLowerCase(),
        name: nom,
        tag: tag,
        logo: localLogoPath,
        challongeParticipantId: challongeId || undefined,
        players: [
          {
            name: captainName,
            discordId: interaction.user.id,
            role: 'FRONTLINE',
            isCaptain: true
          }
        ]
      });
      LoggerService.info(`Données de l'équipe [${tag}] enregistrées dans la base de la ligue`, 'TEAMS_STORE');
    } catch (e: any) {
      LoggerService.warn(`Impossible d'enregistrer l'équipe [${tag}] dans la base : ${e.message}`, 'TEAMS_STORE');
      await interaction.followUp({
        content: `⚠️ Les salons et rôles de l'équipe ont été créés, mais l'inscription dans la base de la ligue a échoué : ${e.message}\nPréviens un admin.`,
        ephemeral: true
      }).catch(() => null);
    }

    // 11. Logs & Mise à jour Stats
    LoggerService.info(`Équipe "${fullTeamName}" créée par ${interaction.user.tag}`, 'TEAM_CREATE');

    await LoggerService.logToDiscord(
      '📝 Nouvelle Inscription d\'Équipe',
      `L'équipe **${fullTeamName}** vient d'être enregistrée avec succès.`,
      TOURNAMENT_CONFIG.COLORS.SUCCESS,
      [
        { name: '👑 Capitaine', value: `<@${interaction.user.id}>`, inline: true },
        { name: '🏷️ Tag', value: `\`${tag}\``, inline: true },
        { name: '🆔 Challonge ID', value: challongeId ? `\`${challongeId}\`` : '*Non synchronisé*', inline: true },
        { name: '🌐 Compte Challonge', value: challongeUserInput ? `\`${challongeUserInput}\`` : '*Aucun*', inline: true },
        { name: '📁 Salons créés', value: `${textChannel} • ${voiceChannel}`, inline: false }
      ]
    );

    await updateServerStats(guild);

    await interaction.editReply(
      `✅ Équipe **${fullTeamName}** créée avec succès !\n` +
      `📁 Catégorie : **🛡️ TEAM ${nom.toUpperCase()}**\n` +
      `Salons : ${textChannel} & ${voiceChannel}\n` +
      (challongeUserInput ? `🌐 Compte Challonge associé : **${challongeUserInput}**` : `💡 *Astuce : Tu peux inviter tes joueurs via Discord avec le bouton dans ton salon d'équipe.*`)
    );

  } catch (error) {
    LoggerService.error('Erreur création équipe', error, 'TEAM_CREATE');

    // Rollback sécurisé en cas d'échec
    if (createdRole) await createdRole.delete().catch(() => null);
    if (createdCategory) {
      try {
        const fetchedCategory = await guild.channels.fetch(createdCategory.id);
        if (fetchedCategory && fetchedCategory.type === ChannelType.GuildCategory) {
          for (const channel of fetchedCategory.children.cache.values()) {
            await channel.delete().catch(() => null);
          }
        }
        await createdCategory.delete().catch(() => null);
      } catch (e) {
        // Ignorer les erreurs de nettoyage
      }
    }

    await interaction.editReply('❌ Une erreur est survenue lors de la création de l\'équipe. Les modifications ont été annulées.');
  }
}