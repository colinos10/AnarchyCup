import { 
  SlashCommandBuilder, 
  ChatInputCommandInteraction, 
  PermissionFlagsBits, 
  EmbedBuilder, 
  AutocompleteInteraction 
} from 'discord.js';
import { challongeAPI, TOURNAMENT_SLUG } from '../services/challonge.js';
import { TOURNAMENT_CONFIG } from '../config/constants.js';
import { LoggerService } from '../services/logger.js';

export const data = new SlashCommandBuilder()
  .setName('forfeit')
  .setDescription('⚖️ Déclarer un forfait (FF) ou une disqualification (DQ) pour une équipe')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addStringOption(opt =>
    opt.setName('type')
      .setDescription('Type de sanction')
      .setRequired(true)
      .addChoices(
        { name: '🏳️ Forfait (FF)', value: 'FORFEIT' },
        { name: '⛔ Disqualification (DQ)', value: 'DISQUALIFIED' }
      )
  )
  .addStringOption(opt =>
    opt.setName('equipe')
      .setDescription('Nom de l\'équipe pénalisée')
      .setRequired(true)
      .setAutocomplete(true)
  )
  .addStringOption(opt =>
    opt.setName('motif')
      .setDescription('Motif de la sanction')
      .setRequired(true)
      .addChoices(
        { name: '⏰ Retard (+15 min)', value: 'Retard supérieur à 15 minutes.' },
        { name: '👥 Roster non conforme / Joueur non inscrit', value: 'Roster non conforme ou présence d\'un joueur non éligible.' },
        { name: '🚫 Triche / Exploits de bug', value: 'Utilisation de logiciels tiers interdits ou d\'exploits de bugs.' },
        { name: '🤬 Comportement toxique / Insultes', value: 'Non-respect des règles de fair-play et propos injurieux.' },
        { name: '🏳️ Abandon volontaire', value: 'Déclaration d\'abandon volontaire par le capitaine.' },
        { name: '✏️ Autre raison (personnalisée)', value: 'CUSTOM' }
      )
  )
  .addStringOption(opt =>
    opt.setName('raison_detaillee')
      .setDescription('Précision sur la raison (obligatoire si "Autre raison" sélectionné)')
      .setRequired(false)
  );

// Autocomplétion dynamique pour trouver facilement l'équipe
export async function autocomplete(interaction: AutocompleteInteraction) {
  const focusedValue = interaction.options.getFocused().toLowerCase();
  
  try {
    const res = await challongeAPI.get(`/tournaments/${TOURNAMENT_SLUG}/participants.json`);
    const participants = res.data.map((p: any) => p.participant.name);

    const filtered = participants
      .filter((name: string) => name.toLowerCase().includes(focusedValue))
      .slice(0, 25);

    await interaction.respond(
      filtered.map((name: string) => ({ name, value: name }))
    );
  } catch {
    await interaction.respond([]);
  }
}

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply();

  const type = interaction.options.getString('type', true);
  const teamName = interaction.options.getString('equipe', true);
  const motifChoice = interaction.options.getString('motif', true);
  const customReason = interaction.options.getString('raison_detaillee');

  // Déterminer la raison finale
  let finalReason = motifChoice;
  if (motifChoice === 'CUSTOM') {
    if (!customReason || customReason.trim().length === 0) {
      return interaction.editReply('❌ Vous devez renseigner l\'option `raison_detaillee` si vous sélectionnez la raison personnalisée.');
    }
    finalReason = customReason.trim();
  } else if (customReason) {
    finalReason = `${motifChoice} (${customReason.trim()})`;
  }

  try {
    // 1. Récupération des participants pour trouver l'ID de l'équipe
    const partRes = await challongeAPI.get(`/tournaments/${TOURNAMENT_SLUG}/participants.json`);
    const participant = partRes.data.find(
      (p: any) => p.participant.name.toLowerCase() === teamName.toLowerCase()
    );

    if (!participant) {
      return interaction.editReply(`❌ L'équipe **${teamName}** est introuvable sur Challonge.`);
    }

    const teamId = participant.participant.id;

    // 2. Chercher le match "open" ou "pending" en cours pour cette équipe
    const matchRes = await challongeAPI.get(`/tournaments/${TOURNAMENT_SLUG}/matches.json?state=open`);
    const currentMatch = matchRes.data.find((m: any) => 
      m.match.player1_id === teamId || m.match.player2_id === teamId
    );

    let matchUpdated = false;
    let opponentName = 'N/A';

    if (currentMatch) {
      const isPlayer1 = currentMatch.match.player1_id === teamId;
      const winnerId = isPlayer1 ? currentMatch.match.player2_id : currentMatch.match.player1_id;
      
      // Trouver le nom de l'adversaire
      const opponent = partRes.data.find((p: any) => p.participant.id === winnerId);
      opponentName = opponent ? opponent.participant.name : 'Adversaire';

      // Valider le match avec victoire par défaut à l'adversaire (forfeit = true)
      const scoresCsv = isPlayer1 ? '0--1' : '-1-0'; // -1 indique souvent un forfait sur Challonge

      await challongeAPI.put(`/tournaments/${TOURNAMENT_SLUG}/matches/${currentMatch.match.id}.json`, {
        match: {
          winner_id: winnerId,
          scores_csv: scoresCsv,
          forfeited: true
        }
      });
      matchUpdated = true;
    }

    // 3. Construction de l'Embed de sanction
    const isDQ = type === 'DISQUALIFIED';
    const embed = new EmbedBuilder()
      .setTitle(isDQ ? '⛔ DISQUALIFICATION OFFICIELLE' : '🏳️ DÉCLARATION DE FORFAIT')
      .setColor(isDQ ? TOURNAMENT_CONFIG.COLORS.ERROR : TOURNAMENT_CONFIG.COLORS.WARNING)
      .addFields(
        { name: '👥 Équipe pénalisée', value: `**${teamName}**`, inline: true },
        { name: '⚖️ Type de sanction', value: isDQ ? '`Disqualification (DQ)`' : '`Forfait (FF)`', inline: true },
        { name: '📋 Motif & Décision', value: finalReason },
        { 
          name: '🎮 Statut du match Challonge', 
          value: matchUpdated 
            ? `✅ Match mis à jour. Victoire par forfait accordée à **${opponentName}**.`
            : `ℹ️ Aucun match ouvert trouvé sur Challonge pour cette équipe.`
        }
      )
      .setFooter({ text: `Sanction appliquée par ${interaction.user.tag}` })
      .setTimestamp();

    await interaction.editReply({ embeds: [embed] });

    // Logger l'événement
    LoggerService.info(
      `Sanction appliquée à ${teamName} (${type}) par ${interaction.user.tag}. Raison: ${finalReason}`,
      'ADMIN-FORFEIT'
    );

  } catch (error: any) {
    LoggerService.error('Erreur lors du traitement du forfait/DQ', error, 'FORFEIT');
    await interaction.editReply(`❌ Une erreur est survenue : ${error.response?.data?.errors?.[0] || error.message}`);
  }
}