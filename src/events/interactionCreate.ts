import { Interaction } from 'discord.js';
import { handleTeamButtons, handleTeamUserSelect } from '../commands/team-management.js';
import { isMatchDayInteraction, handleMatchDayButton, handleMatchDayModal } from '../services/match-day.service.js';
import { handleLeagueButtons, handleLeagueModal } from '../commands/resultat.js';
import { handleHelpMenu } from '../commands/aide.js';
import { isStaffInteraction, handleStaffButton, handleStaffModal } from '../services/staff.service.js';
import { isRankInteraction, handleRankButton } from '../services/rank.service.js';

export async function onInteraction(interaction: Interaction, commandsMap: Map<string, any>) {
  try {
    // 1. Commandes Slash
    if (interaction.isChatInputCommand()) {
      const cmd = commandsMap.get(interaction.commandName);
      if (cmd) {
        await cmd.execute(interaction);
      } else {
        console.warn(`[COMMAND] Commande inconnue reçue : ${interaction.commandName}`);
      }
      return;
    }

    // 2. Autocomplétion (ex: /roster, /delete-team)
    if (interaction.isAutocomplete()) {
      const cmd = commandsMap.get(interaction.commandName);
      if (cmd && typeof cmd.autocomplete === 'function') {
        await cmd.autocomplete(interaction);
      }
      return;
    }

    // 3. Boutons
    if (interaction.isButton()) {
      if (interaction.customId.startsWith('team_')) {
        await handleTeamButtons(interaction);
      } else if (isMatchDayInteraction(interaction.customId)) {
        await handleMatchDayButton(interaction);
      } else if (isStaffInteraction(interaction.customId)) {
        await handleStaffButton(interaction);
      } else if (isRankInteraction(interaction.customId)) {
        await handleRankButton(interaction);
      } else if (interaction.customId.startsWith('league_')) {
        await handleLeagueButtons(interaction);
      }
      // Note: les boutons commençant par 'veto_' sont déjà gérés par leur propre Collector
      return;
    }

    // 4. Menu du guide /aide
    if (interaction.isStringSelectMenu()) {
      if (interaction.customId === 'aide_cat') await handleHelpMenu(interaction);
      return;
    }

    // 5. Menus déroulants de sélection d'utilisateurs (Gestion d'équipe)
    if (interaction.isUserSelectMenu()) {
      if (interaction.customId.startsWith('team_select_')) {
        await handleTeamUserSelect(interaction);
      }
      return;
    }

    // 6. Modals (Formulaires de score ou admin)
    if (interaction.isModalSubmit()) {
      if (isMatchDayInteraction(interaction.customId)) {
        await handleMatchDayModal(interaction);
        return;
      }
      if (isStaffInteraction(interaction.customId)) {
        await handleStaffModal(interaction);
        return;
      }
      if (interaction.customId.startsWith('league_')) {
        await handleLeagueModal(interaction);
        return;
      }
      return;
    }

  } catch (error: any) {
    // Évite de spammer la console si l'erreur est juste une expiration Discord (10062)
    if (error.code === 10062) {
      console.warn(`[INTERACTION] Interaction expirée (10062 - Unknown interaction) pour /${interaction.isChatInputCommand() ? interaction.commandName : 'composant'}`);
      return;
    }

    console.error(`[INTERACTION] Erreur lors de l'exécution d'une interaction :`, error);

    // Envoi d'un message d'erreur à l'utilisateur sans faire crasher le bot
    if (interaction.isRepliable()) {
      const errorPayload = { 
        content: '❌ Une erreur est survenue lors du traitement de cette action.', 
        ephemeral: true 
      };

      try {
        if (interaction.deferred || interaction.replied) {
          await interaction.followUp(errorPayload);
        } else {
          await interaction.reply(errorPayload);
        }
      } catch {
        // Si le token Discord a expiré entre-temps, on ignore silencieusement
      }
    }
  }
}