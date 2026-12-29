import { SlashCommandBuilder, type AutocompleteInteraction, type ChatInputCommandInteraction } from 'discord.js';
import { ensureLeagueDb } from '../league/discord-helpers.js';
import { runDraw } from '../services/match-day.service.js';
import { autocomplete as matchAutocomplete } from './resultat.js';

// ==========================================
// 🎲 /tirage : carte, 2 champions bannis par le bot et équipe qui bannit en premier, pour la manche suivante
// ==========================================

export const data = new SlashCommandBuilder()
  .setName('tirage')
  .setDescription('Tire la carte et les bans du bot pour la prochaine manche de ton match')
  .setDMPermission(false)
  .addStringOption((o) => o.setName('match').setDescription('Le match (inutile dans le fil du match)').setRequired(false).setAutocomplete(true))
  .addBooleanOption((o) => o.setName('refaire').setDescription('Admin : refaire le dernier tirage (manche pas encore jouée)').setRequired(false));

export async function autocomplete(interaction: AutocompleteInteraction) {
  return matchAutocomplete(interaction);
}

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!(await ensureLeagueDb(interaction))) return;
  await runDraw(interaction);
}
