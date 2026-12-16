import { 
  SlashCommandBuilder, 
  ChatInputCommandInteraction, 
  EmbedBuilder, 
  ActionRowBuilder, 
  ButtonBuilder, 
  ButtonStyle 
} from 'discord.js';
import { challongeAPI, TOURNAMENT_SLUG } from '../services/challonge.js';

export const data = new SlashCommandBuilder()
  .setName('bracket')
  .setDescription('Affiche l\'arbre du tournoi Challonge en direct');

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply();

  const challongeUrl = `https://challonge.com/${TOURNAMENT_SLUG}`;

  try {
    const res = await challongeAPI.get(`/tournaments/${TOURNAMENT_SLUG}.json`, {
      params: { include_participants: 1, include_matches: 1 }
    });

    const tournament = res.data.tournament;
    const totalParticipants = tournament.participants_count ?? tournament.participants?.length ?? 0;
    const progress = tournament.progress_meter ?? 0;
    
    // Traduction / Formatage du statut
    const statusMap: Record<string, string> = {
      pending: '🟡 Non démarré',
      underway: '🟢 En cours',
      awaiting_review: '🟠 En attente de validation',
      complete: '🏁 Terminé'
    };
    const statusLabel = statusMap[tournament.state] || tournament.state;

    const embed = new EmbedBuilder()
      .setTitle(`🏆 ${tournament.name || 'Arbre du Tournoi'}`)
      .setURL(challongeUrl)
      .setColor(tournament.state === 'underway' ? 0x00d2ff : 0x9146ff)
      .setDescription(
        tournament.description 
          ? `${tournament.description}\n\n` 
          : 'Retrouvez l\'ensemble des scores, matchs et classements ci-dessous :'
      )
      .addFields(
        { name: '📊 Statut', value: statusLabel, inline: true },
        { name: '👥 Équipes / Joueurs', value: `${totalParticipants}`, inline: true },
        { name: '📈 Progression', value: `${progress}%`, inline: true },
        { name: '🎮 Format', value: `${tournament.tournament_type?.toUpperCase() || 'STANDARD'}`, inline: true }
      )
      .setFooter({ text: 'Tournoi géré via Challonge', iconURL: 'https://challonge.com/favicon.ico' })
      .setTimestamp();

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setLabel('Voir l\'arbre sur Challonge')
        .setStyle(ButtonStyle.Link)
        .setURL(challongeUrl)
        .setEmoji('🔗')
    );

    await interaction.editReply({
      embeds: [embed],
      components: [row]
    });

  } catch (error) {
    console.error('Erreur récupération Challonge:', error);

    // Fallback minimaliste en cas de souci d'API
    const fallbackEmbed = new EmbedBuilder()
      .setTitle('🏆 Arbre du Tournoi')
      .setURL(challongeUrl)
      .setColor(0x9146ff)
      .setDescription(`Cliquez ci-dessous pour accéder au tableau du tournoi :\n🔗 [${challongeUrl}](${challongeUrl})`);

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setLabel('Ouvrir Challonge')
        .setStyle(ButtonStyle.Link)
        .setURL(challongeUrl)
        .setEmoji('🔗')
    );

    await interaction.editReply({
      embeds: [fallbackEmbed],
      components: [row]
    });
  }
}