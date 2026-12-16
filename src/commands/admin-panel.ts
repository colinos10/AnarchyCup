import { 
  SlashCommandBuilder, 
  ChatInputCommandInteraction, 
  PermissionFlagsBits, 
  ActionRowBuilder, 
  ButtonBuilder, 
  ButtonStyle, 
  EmbedBuilder,
  ButtonInteraction,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ModalSubmitInteraction,
  StringSelectMenuBuilder,
  StringSelectMenuInteraction,
  StringSelectMenuOptionBuilder
} from 'discord.js';
import { challongeAPI, TOURNAMENT_SLUG } from '../services/challonge.js';
import { updateServerStats } from '../services/stats.service.js';

interface ChallongeTournament {
  tournament: {
    name: string;
    state: 'pending' | 'underway' | 'awaiting_review' | 'complete';
    participants_count: number;
    full_challonge_url: string;
  };
}

interface ChallongeParticipant {
  participant: {
    id: number;
    name: string;
    display_name?: string;
  };
}

interface ChallongeMatch {
  match: {
    id: number;
    state: 'open' | 'pending' | 'complete';
    round: number;
    player1_id: number | null;
    player2_id: number | null;
    identifier: string;
  };
}

export const data = new SlashCommandBuilder()
  .setName('admin-panel')
  .setDescription('⚙️ Ouvre le centre de contrôle et d\'administration du tournoi')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

// 1. Commande principale : Génère l'embed d'administration
export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply({ ephemeral: true });

  try {
    const resTourney = await challongeAPI.get<ChallongeTournament>(`/tournaments/${TOURNAMENT_SLUG}.json`);
    const tourney = resTourney.data.tournament;

    const stateLabels: Record<string, string> = {
      pending: '🟡 En attente de lancement',
      underway: '🟢 En cours',
      awaiting_review: '🟠 En attente de validation',
      complete: '🏁 Terminé'
    };

    const hasEnoughTeams = tourney.participants_count >= 2;

    const embed = new EmbedBuilder()
      .setTitle(`⚙️ Centre d'Administration — ${tourney.name}`)
      .setColor(0x5865F2)
      .setDescription(
        `Gérez le déroulement du tournoi Challonge directement depuis Discord.\n🔗 **[Voir le Bracket Challonge](${tourney.full_challonge_url})**`
      )
      .addFields(
        { name: '📊 État du tournoi', value: `\`${stateLabels[tourney.state] || tourney.state}\``, inline: true },
        { name: '👥 Participants', value: `\`${tourney.participants_count}\` équipe(s)`, inline: true }
      )
      .setFooter({ text: 'Panel réservé aux Administrateurs' })
      .setTimestamp();

    const row1 = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId('admin_shuffle_seeds')
        .setLabel('Mélanger les Seeds')
        .setEmoji('🎲')
        .setStyle(ButtonStyle.Secondary)
        // Désactivé si pas en attente OU s'il n'y a pas au moins 2 équipes
        .setDisabled(tourney.state !== 'pending' || !hasEnoughTeams),
      new ButtonBuilder()
        .setCustomId('admin_start_tourney')
        .setLabel('Lancer le Tournoi')
        .setEmoji('🚀')
        .setStyle(ButtonStyle.Success)
        // Désactivé si pas en attente OU s'il n'y a pas au moins 2 équipes
        .setDisabled(tourney.state !== 'pending' || !hasEnoughTeams),
      new ButtonBuilder()
        .setCustomId('admin_set_score')
        .setLabel('Entrer un Score')
        .setEmoji('✏️')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(tourney.state !== 'underway')
    );

    const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId('admin_sync_stats')
        .setLabel('Sync Stats Discord')
        .setEmoji('🔄')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('admin_reset_tourney')
        .setLabel('Reset Tournoi')
        .setEmoji('⚠️')
        .setStyle(ButtonStyle.Danger)
        .setDisabled(tourney.state === 'pending')
    );

    await interaction.editReply({ embeds: [embed], components: [row1, row2] });
  } catch (error) {
    console.error('Erreur admin-panel:', error);
    await interaction.editReply({ content: '❌ Impossible de contacter l\'API Challonge.' });
  }
}

// 2. Gestion des clics sur les boutons du panel
export async function handleAdminButtons(interaction: ButtonInteraction) {
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    return interaction.reply({ content: '⛔ Accès refusé.', ephemeral: true });
  }

  const { customId, guild } = interaction;

  // Lancer le tournoi
  if (customId === 'admin_start_tourney') {
    await interaction.deferReply({ ephemeral: true });
    try {
      const resTourney = await challongeAPI.get<ChallongeTournament>(`/tournaments/${TOURNAMENT_SLUG}.json`);
      if (resTourney.data.tournament.participants_count < 2) {
        await interaction.editReply('❌ **Impossible de lancer le tournoi :** Il faut au moins 2 équipes inscrites.');
        return;
      }

      await challongeAPI.post(`/tournaments/${TOURNAMENT_SLUG}/start.json`);
      if (guild) await updateServerStats(guild);
      await interaction.editReply('🚀 **Le tournoi a été démarré avec succès sur Challonge !** Les matchs sont désormais ouverts.');
    } catch {
      await interaction.editReply('❌ Erreur : Impossible de démarrer le tournoi.');
    }
  }

  // Mélanger les graines (Seeds)
  if (customId === 'admin_shuffle_seeds') {
    await interaction.deferReply({ ephemeral: true });
    try {
      const resTourney = await challongeAPI.get<ChallongeTournament>(`/tournaments/${TOURNAMENT_SLUG}.json`);
      const count = resTourney.data.tournament.participants_count;

      if (count === 0) {
        await interaction.editReply('ℹ️ **Aucune équipe inscrite.** Le mélange des seeds est inutile.');
        return;
      }
      if (count < 2) {
        await interaction.editReply('ℹ️ **Une seule équipe inscrite.** Il faut au moins 2 équipes pour mélanger les seeds.');
        return;
      }

      await challongeAPI.post(`/tournaments/${TOURNAMENT_SLUG}/participants/randomize.json`);
      await interaction.editReply(`🎲 **Les ${count} équipes ont été mélangées aléatoirement avec succès !**`);
    } catch {
      await interaction.editReply('❌ Impossible de mélanger les équipes.');
    }
  }

  // Synchroniser les stats Discord
  if (customId === 'admin_sync_stats') {
    await interaction.deferReply({ ephemeral: true });
    if (guild) {
      await updateServerStats(guild);
      await interaction.editReply('🔄 **Statistiques et salons vocaux synchronisés avec succès !**');
    } else {
      await interaction.editReply('❌ Impossible de synchroniser les salons.');
    }
  }

  // Remettre à zéro le tournoi
  if (customId === 'admin_reset_tourney') {
    await interaction.deferReply({ ephemeral: true });
    try {
      await challongeAPI.post(`/tournaments/${TOURNAMENT_SLUG}/reset.json`);
      if (guild) await updateServerStats(guild);
      await interaction.editReply('⚠️ **Le tournoi a été réinitialisé !** Les matchs précédents ont été annulés.');
    } catch {
      await interaction.editReply('❌ Impossible de réinitialiser le tournoi.');
    }
  }

  // Sélectionner un match pour entrer un score
  if (customId === 'admin_set_score') {
    await interaction.deferReply({ ephemeral: true });

    try {
      const [matchesRes, partsRes] = await Promise.all([
        challongeAPI.get<ChallongeMatch[]>(`/tournaments/${TOURNAMENT_SLUG}/matches.json?state=open`),
        challongeAPI.get<ChallongeParticipant[]>(`/tournaments/${TOURNAMENT_SLUG}/participants.json`)
      ]);

      const openMatches = matchesRes.data.map(m => m.match);
      const participantsMap = new Map<number, string>(
        partsRes.data.map(p => [p.participant.id, p.participant.name || p.participant.display_name || 'Inconnu'])
      );

      if (openMatches.length === 0) {
        await interaction.editReply('ℹ️ Aucun match n\'est actuellement en cours ou prêt à être scoré.');
        return;
      }

      const selectMenu = new StringSelectMenuBuilder()
        .setCustomId('admin_select_match_score')
        .setPlaceholder('👉 Choisissez le match à scorer')
        .addOptions(
          openMatches.slice(0, 25).map(m => {
            const team1 = m.player1_id ? participantsMap.get(m.player1_id) || 'TBD' : 'TBD';
            const team2 = m.player2_id ? participantsMap.get(m.player2_id) || 'TBD' : 'TBD';
            return new StringSelectMenuOptionBuilder()
              .setLabel(`Match ${m.identifier} : ${team1} vs ${team2}`.slice(0, 100))
              .setValue(`${m.id}:${m.player1_id || 0}:${m.player2_id || 0}`)
              .setDescription(`Round ${m.round} • ID: ${m.id}`);
          })
        );

      const row = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(selectMenu);
      await interaction.editReply({ content: 'Sélectionnez un match :', components: [row] });
    } catch (error) {
      console.error(error);
      await interaction.editReply('❌ Impossible de récupérer les matchs ouverts.');
    }
  }
}

// 3. Gestion du menu déroulant (sélection du match -> ouverture de la Modal)
export async function handleAdminSelectMenu(interaction: StringSelectMenuInteraction) {
  if (interaction.customId === 'admin_select_match_score') {
    const [matchId, p1Id, p2Id] = interaction.values[0].split(':');

    // Récupérer les noms des 2 participants
    const partsRes = await challongeAPI.get<ChallongeParticipant[]>(`/tournaments/${TOURNAMENT_SLUG}/participants.json`);
    const p1 = partsRes.data.find(p => p.participant.id === Number(p1Id))?.participant.name || 'Équipe 1';
    const p2 = partsRes.data.find(p => p.participant.id === Number(p2Id))?.participant.name || 'Équipe 2';

    const modal = new ModalBuilder()
      .setCustomId(`modal_score_submit_${matchId}`)
      .setTitle(`Score : Match ${matchId}`);

    const winnerInput = new TextInputBuilder()
      .setCustomId('winner_name')
      .setLabel(`Nom du Gagnant ("${p1}" ou "${p2}")`)
      .setPlaceholder(p1)
      .setValue(p1)
      .setStyle(TextInputStyle.Short)
      .setRequired(true);

    const scoreInput = new TextInputBuilder()
      .setCustomId('score_csv')
      .setLabel('Score du match (ex: 2-0, 2-1, 1-2)')
      .setPlaceholder('2-0')
      .setStyle(TextInputStyle.Short)
      .setRequired(true);

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(winnerInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(scoreInput)
    );

    await interaction.showModal(modal);
  }
}

// 4. Validation finale du score via la Modal
export async function handleAdminModal(interaction: ModalSubmitInteraction) {
  if (interaction.customId.startsWith('modal_score_submit_')) {
    const matchId = interaction.customId.replace('modal_score_submit_', '');
    const winnerNameInput = interaction.fields.getTextInputValue('winner_name').trim().toLowerCase();
    const scoreCsv = interaction.fields.getTextInputValue('score_csv').trim();

    await interaction.deferReply({ ephemeral: true });

    try {
      // Retrouver les IDs des participants
      const partsRes = await challongeAPI.get<ChallongeParticipant[]>(`/tournaments/${TOURNAMENT_SLUG}/participants.json`);
      const winner = partsRes.data.find(
        p => (p.participant.name || p.participant.display_name || '').toLowerCase() === winnerNameInput
      );

      if (!winner) {
        await interaction.editReply(`❌ Impossible de trouver l'équipe nommée \`${winnerNameInput}\`. Vérifiez l'orthographe exacte.`);
        return;
      }

      await challongeAPI.put(`/tournaments/${TOURNAMENT_SLUG}/matches/${matchId}.json`, {
        match: {
          scores_csv: scoreCsv,
          winner_id: winner.participant.id
        }
      });

      if (interaction.guild) await updateServerStats(interaction.guild);

      const embed = new EmbedBuilder()
        .setColor(0x00FF88)
        .setTitle('✅ Match Validé avec Succès')
        .setDescription(`Le score du match **#${matchId}** a été enregistré.`)
        .addFields(
          { name: '🏆 Vainqueur', value: `**${winner.participant.name}**`, inline: true },
          { name: '🔢 Score', value: `\`${scoreCsv}\``, inline: true }
        )
        .setTimestamp();

      await interaction.editReply({ embeds: [embed] });
    } catch (e) {
      console.error(e);
      await interaction.editReply('❌ Erreur lors de la validation du score sur Challonge.');
    }
  }
}