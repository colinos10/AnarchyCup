import { 
  SlashCommandBuilder, 
  ChatInputCommandInteraction, 
  PermissionFlagsBits 
} from 'discord.js';
import { PredictionService } from '../services/prediction.service.js';

export const data = new SlashCommandBuilder()
  .setName('prediction')
  .setDescription('Gérer les prédictions Twitch Shotcall')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand(subcommand =>
    subcommand
      .setName('start')
      .setDescription('Lancer une nouvelle question sur Twitch')
      .addStringOption(option =>
        option.setName('question')
          .setDescription('La question à poser')
          .setRequired(true)
      )
      .addStringOption(option =>
        option.setName('option1')
          .setDescription('Première option')
          .setRequired(true)
      )
      .addStringOption(option =>
        option.setName('option2')
          .setDescription('Deuxième option')
          .setRequired(true)
      )
      .addIntegerOption(option =>
        option.setName('duree')
          .setDescription('Durée du vote en secondes (défaut: 60)')
          .setRequired(false)
      )
  )
  .addSubcommand(subcommand =>
    subcommand
      .setName('resolve')
      .setDescription('Valider le résultat de la question en cours')
      .addIntegerOption(option =>
        option.setName('gagnant')
          .setDescription('Index gagnant (1 pour Option 1, 2 pour Option 2)')
          .setRequired(true)
          .addChoices(
            { name: 'Option 1', value: 0 },
            { name: 'Option 2', value: 1 }
          )
      )
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const subcommand = interaction.options.getSubcommand();

  if (subcommand === 'start') {
    const question = interaction.options.getString('question', true);
    const opt1 = interaction.options.getString('option1', true);
    const opt2 = interaction.options.getString('option2', true);
    const duree = interaction.options.getInteger('duree') || 60;

    await PredictionService.startPrediction(question, [opt1, opt2], duree);
    await interaction.reply({ 
      content: `🎯 **Prédiction lancée sur Twitch !**\n❓ **${question}**\n1️⃣ ${opt1}\n2️⃣ ${opt2}\n⏳ Temps: ${duree}s`, 
      ephemeral: true 
    });
  } 
  else if (subcommand === 'resolve') {
    const winningIndex = interaction.options.getInteger('gagnant', true);

    await PredictionService.resolvePrediction(winningIndex);
    await interaction.reply({ 
      content: `✅ **Résultat validé sur Twitch !** (Option ${winningIndex + 1} gagnante)`, 
      ephemeral: true 
    });
  }
}