import { 
  SlashCommandBuilder, 
  ChatInputCommandInteraction, 
  PermissionFlagsBits, 
  EmbedBuilder, 
  ChannelType 
} from 'discord.js';
import { TOURNAMENT_CONFIG } from '../config/constants.js';

export const data = new SlashCommandBuilder()
  .setName('send-rules')
  .setDescription('📜 Publie le règlement officiel du tournoi dans le salon spécifié')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addChannelOption(option => 
    option
      .setName('salon')
      .setDescription('Le salon où afficher le règlement')
      .addChannelTypes(ChannelType.GuildText)
      .setRequired(false)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply({ ephemeral: true });

  const targetChannel = (interaction.options.getChannel('salon') || interaction.channel) as any;

  if (!targetChannel || !('send' in targetChannel)) {
    return interaction.editReply('❌ Impossible de poster dans ce salon.');
  }

  const embedHeader = new EmbedBuilder()
    .setTitle('🏆 RÈGLEMENT DU TOURNOI ANARCHY 🏆')
    .setDescription('Bienvenue à tous les participants ! Merci de lire attentivement les règles ci-dessous. Tout capitaine et joueur participant est considéré comme ayant accepté ce règlement dans son intégralité.')
    .setColor(TOURNAMENT_CONFIG.COLORS.PRIMARY);

  const embedSection1 = new EmbedBuilder()
    .setColor(TOURNAMENT_CONFIG.COLORS.PRIMARY)
    .addFields(
      {
        name: '📌 1. ROSTERS & JOUEURS',
        value: 
          '• **Effectif :** 5 joueurs titulaires (+ jusqu’à 2 remplaçants).\n' +
          '• **Capitaine :** Responsable de son équipe et seul interlocuteur du staff.\n' +
          '• **Multi-compte :** Interdiction stricte de jouer dans plusieurs équipes.\n' +
          '• **Pseudo :** Tout joueur doit avoir le préfixe `[TAG]` de son équipe sur le serveur.'
      },
      {
        name: '⏱️ 2. PONCTUALITÉ & VOCAL',
        value: 
          '• **Retard toléré :** 15 minutes maximum. Au-delà = Forfait (FF).\n' +
          '• **Vocaux obligatoires :** Les 5 joueurs doivent être dans le salon vocal Discord de l\'équipe pendant le match.\n' +
          '• **Pause technique :** 1 pause de 5 min max autorisée par équipe.'
      }
    );

  const embedSection2 = new EmbedBuilder()
    .setColor(TOURNAMENT_CONFIG.COLORS.WARNING)
    .addFields(
      {
        name: '🎮 3. DÉROULEMENT & SCORES',
        value: 
          '• **Arbre Challonge :** Les matchs et horaires sont disponibles sur Challonge.\n' +
          '• **Validation :** Le capitaine vainqueur doit poster un screenshot clair des scores de fin de match.\n' +
          '• En cas de litige, seuls les screens / replays officiels seront examinés.'
      },
      {
        name: '🚫 4. FAIR-PLAY & ANTICHEAT',
        value: 
          '• **Triche & Exploits :** Ban définitif et disqualification immédiate.\n' +
          '• **Toxicité :** Zéro tolérance envers les insultes, harcèlement ou comportements antijeu.\n' +
          '• **Ghosting :** Interdit de regarder le live des adversaires pendant la partie.'
      },
      {
        name: '⚖️ 5. DÉCISIONS DU STAFF',
        value: 'Les décisions des arbitres/administrateurs sont souveraines et sans appel.'
      }
    )
    .setFooter({ text: 'Tournoi Anarchy • Que la meilleure équipe gagne !' })
    .setTimestamp();

  await targetChannel.send({ embeds: [embedHeader, embedSection1, embedSection2] });

  await interaction.editReply(`✅ Règlement publié avec succès dans ${targetChannel} !`);
}