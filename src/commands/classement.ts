import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from 'discord.js';
import { TOURNAMENT_CONFIG } from '../config/constants.js';
import { getCurrentSeason, listDivisions, getDivisionStandings } from '../db/league-matches.repository.js';
import { standingsTable } from '../league/format.js';
import { ensureLeagueDb, errorMessage } from '../league/discord-helpers.js';

// ==========================================
// 🏆 /classement : classement des divisions de la saison en cours
// ==========================================

export const data = new SlashCommandBuilder()
  .setName('classement')
  .setDescription('Affiche le classement de la ligue')
  .setDMPermission(false)
  .addIntegerOption((o) => o.setName('division').setDescription('Numéro de division (toutes par défaut)').setRequired(false).setMinValue(1).setMaxValue(10));

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply();
  if (!(await ensureLeagueDb(interaction))) return;

  try {
    const season = await getCurrentSeason();
    const divisions = await listDivisions();
    if (divisions.length === 0) {
      await interaction.editReply('Aucune division n\'existe encore pour cette saison.');
      return;
    }
    const lowestTier = Math.max(...divisions.map((d) => d.tier));
    const wanted = interaction.options.getInteger('division');
    const selected = wanted ? divisions.filter((d) => d.tier === wanted) : divisions.slice(0, 10);
    if (selected.length === 0) {
      await interaction.editReply(`❌ La division ${wanted} n'existe pas.`);
      return;
    }

    const embeds: EmbedBuilder[] = [];
    for (const d of selected) {
      const { rows, remaining } = await getDivisionStandings(d.tier);
      const ties = rows.filter((r) => r.tiedWith.length).map((r) => r.tag);
      const notes = [
        remaining > 0 ? `${remaining} match(s) restant(s)` : 'Phase de division terminée',
        ties.length ? `Égalité parfaite entre ${[...new Set(ties)].map((t) => `[${t}]`).join(', ')} : Bo1 d'appui ou tirage au sort` : ''
      ].filter(Boolean).join(' · ');

      embeds.push(
        new EmbedBuilder()
          .setColor(TOURNAMENT_CONFIG.COLORS.PRIMARY)
          .setTitle(`🏆 ${season.name} · ${d.name}`)
          .setDescription(rows.length ? standingsTable(rows, d.tier === lowestTier) : '*Aucune équipe dans cette division.*')
          .setFooter({
            text: `${notes}\nJ joués · V victoires · D défaites · ±M diff. de manches · ±C diff. de points de capture` +
              `\n🏅 playoffs${d.tier !== lowestTier ? ' · ⚠️ barrage · 🔻 relégation' : ''}`
          })
      );
    }
    await interaction.editReply({ embeds });
  } catch (err) {
    await interaction.editReply(errorMessage(err));
  }
}
