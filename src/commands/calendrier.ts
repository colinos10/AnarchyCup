import { SlashCommandBuilder, ChatInputCommandInteraction, AutocompleteInteraction, EmbedBuilder } from 'discord.js';
import { TOURNAMENT_CONFIG } from '../config/constants.js';
import { teamsService } from '../services/teams.service.js';
import { getCurrentSeason, listMatches, type LeagueMatch } from '../db/league-matches.repository.js';
import { matchLine } from '../league/format.js';
import { ensureLeagueDb, errorMessage } from '../league/discord-helpers.js';

// ==========================================
// 📅 /calendrier : prochains matchs ou derniers résultats
// ==========================================

export const data = new SlashCommandBuilder()
  .setName('calendrier')
  .setDescription('Affiche les prochains matchs ou les derniers résultats de la ligue')
  .setDMPermission(false)
  .addStringOption((o) => o.setName('afficher').setDescription('Quoi afficher').setRequired(false)
    .addChoices({ name: 'Prochains matchs', value: 'a-venir' }, { name: 'Résultats', value: 'resultats' }))
  .addIntegerOption((o) => o.setName('division').setDescription('Numéro de division').setRequired(false).setMinValue(1).setMaxValue(10))
  .addStringOption((o) => o.setName('equipe').setDescription('Uniquement les matchs d\'une équipe').setRequired(false).setAutocomplete(true));

export async function autocomplete(interaction: AutocompleteInteraction) {
  const query = String(interaction.options.getFocused() || '').toLowerCase();
  const choices = teamsService.getAllTeams()
    .filter((t) => `${t.tag} ${t.name}`.toLowerCase().includes(query))
    .slice(0, 25)
    .map((t) => ({ name: `[${t.tag}] ${t.name}`.slice(0, 100), value: t.tag }));
  await interaction.respond(choices).catch(() => null);
}

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply();
  if (!(await ensureLeagueDb(interaction))) return;

  const results = interaction.options.getString('afficher') === 'resultats';
  const tier = interaction.options.getInteger('division') ?? undefined;
  const teamTag = interaction.options.getString('equipe') ?? undefined;

  try {
    const season = await getCurrentSeason();
    let matches = await listMatches({ tier, teamTag, upcoming: !results, limit: 200 });
    if (results) matches = matches.reverse(); // les plus récents d'abord
    matches = matches.slice(0, 20);

    if (matches.length === 0) {
      await interaction.editReply(results ? 'Aucun résultat pour l\'instant.' : 'Aucun match à venir.');
      return;
    }

    // Regroupement par division et journée
    const groups = new Map<string, LeagueMatch[]>();
    for (const m of matches) {
      const key = m.phase === 'division' ? `Division ${m.divisionTier} · Journée ${m.round}` : `${m.phase} · tour ${m.round}`;
      groups.set(key, [...(groups.get(key) || []), m]);
    }

    const embed = new EmbedBuilder()
      .setColor(TOURNAMENT_CONFIG.COLORS.PRIMARY)
      .setTitle(`${results ? '📊 Résultats' : '📅 Prochains matchs'} · ${season.name}${teamTag ? ` · [${teamTag.toUpperCase()}]` : ''}`)
      .setFooter({ text: 'Heures de Paris · le code à la fin de chaque ligne identifie le match' });
    for (const [key, list] of [...groups.entries()].slice(0, 25)) {
      embed.addFields({ name: key, value: list.map(matchLine).join('\n').slice(0, 1024) });
    }
    await interaction.editReply({ embeds: [embed] });
  } catch (err) {
    await interaction.editReply(errorMessage(err));
  }
}
