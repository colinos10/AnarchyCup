import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  ChannelType
} from 'discord.js';
import { statsConfig, updateServerStats } from '../services/stats.service.js';

export const data = new SlashCommandBuilder()
  .setName('stats-setup')
  .setDescription('📊 Configure ou modifie le panneau de statistiques')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addIntegerOption(option =>
    option
      .setName('max_equipes')
      .setDescription('Nombre maximum d\'équipes dans le tournoi (ex: 16, 32)')
      .setRequired(false)
      .setMinValue(2)
      .setMaxValue(128)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply({ ephemeral: true });
  const guild = interaction.guild;
  if (!guild) return interaction.editReply('❌ Commande utilisable uniquement sur un serveur.');

  const maxTeamsOpt = interaction.options.getInteger('max_equipes');
  if (maxTeamsOpt) {
    statsConfig.maxTeams = maxTeamsOpt;
  }

  // 1. Chercher ou créer la catégorie "📊 STATISTIQUES"
  let category = guild.channels.cache.find(
    c => c.type === ChannelType.GuildCategory && c.name.toUpperCase().includes('STATISTIQUES')
  );

  if (!category) {
    category = await guild.channels.create({
      name: '📊 STATISTIQUES',
      type: ChannelType.GuildCategory,
      position: 0,
      permissionOverwrites: [
        {
          id: guild.id, // @everyone : peut voir mais pas se connecter
          allow: [PermissionFlagsBits.ViewChannel],
          deny: [PermissionFlagsBits.Connect]
        }
      ]
    });
  }

  // Permissions pour verrouiller les salons vocaux
  const lockPermissions = [
    {
      id: guild.id,
      allow: [PermissionFlagsBits.ViewChannel],
      deny: [PermissionFlagsBits.Connect]
    }
  ];

  // 2. Créer les salons vocaux s'ils n'existent pas encore
  let memberChannel = guild.channels.cache.find(c => c.name.includes('Membres'));
  if (!memberChannel) {
    await guild.channels.create({
      name: '👥・Membres : ...',
      type: ChannelType.GuildVoice,
      parent: category.id,
      permissionOverwrites: lockPermissions
    });
  }

  let teamChannel = guild.channels.cache.find(c => c.name.includes('Équipes'));
  if (!teamChannel) {
    await guild.channels.create({
      name: '🏆・Équipes : ...',
      type: ChannelType.GuildVoice,
      parent: category.id,
      permissionOverwrites: lockPermissions
    });
  }

  let voiceChannel = guild.channels.cache.find(c => c.name.includes('En vocal'));
  if (!voiceChannel) {
    await guild.channels.create({
      name: '🎙️・En vocal : ...',
      type: ChannelType.GuildVoice,
      parent: category.id,
      permissionOverwrites: lockPermissions
    });
  }

  // 3. Mise à jour immédiate
  await updateServerStats(guild);

  await interaction.editReply(`✅ **Statistiques configurées avec succès !**\n• Capacité max d'équipes : **${statsConfig.maxTeams}**`);
}