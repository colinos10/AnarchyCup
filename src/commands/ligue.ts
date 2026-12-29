import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  AutocompleteInteraction,
  EmbedBuilder,
  PermissionFlagsBits
} from 'discord.js';
import { teamsService } from '../services/teams.service.js';
import { TOURNAMENT_CONFIG } from '../config/constants.js';
import { pool } from '../db/index.js';
import {
  getCurrentSeason, setSeasonStatus, startNextSeason, listDivisions, ensureDivisions, assignTeamToDivision,
  generateDivisionSchedule, deleteDivisionSchedule, listMatches, adminSetResult, adminForfeit, divisionTeams,
  type SeasonStatus
} from '../db/league-matches.repository.js';
import { isValidDate, isValidTime, weekday, formatParis, parisToDate } from '../league/time.js';
import { matchLabel, matchLine } from '../league/format.js';
import { ensureLeagueDb, errorMessage } from '../league/discord-helpers.js';
import { LoggerService } from '../services/logger.js';
import { forceThread } from '../services/match-day.service.js';
import { hirezEnabled, syncRanks } from '../services/hirez.service.js';

// ==========================================
// 🛠️ /ligue : gestion de la saison par les admins
// ==========================================

const STATUS_CHOICES: { name: string; value: SeasonStatus }[] = [
  { name: 'Inscriptions ouvertes', value: 'registration' },
  { name: 'Seeding', value: 'seeding' },
  { name: 'Phase de division', value: 'division' },
  { name: 'Playoffs', value: 'playoffs' },
  { name: 'Barrages', value: 'barrages' },
  { name: 'Terminée', value: 'finished' }
];
const STATUS_LABEL = Object.fromEntries(STATUS_CHOICES.map((c) => [c.value, c.name])) as Record<string, string>;

export const data = new SlashCommandBuilder()
  .setName('ligue')
  .setDescription('Gestion de la ligue (admins)')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .setDMPermission(false)
  .addSubcommand((s) => s.setName('infos').setDescription('État de la saison, des divisions et des équipes non placées'))
  .addSubcommand((s) =>
    s.setName('statut').setDescription('Change le statut de la saison en cours')
      .addStringOption((o) => o.setName('statut').setDescription('Nouveau statut').setRequired(true).addChoices(...STATUS_CHOICES))
  )
  .addSubcommand((s) => s.setName('nouvelle-saison').setDescription('Termine la saison en cours et ouvre les inscriptions de la suivante'))
  .addSubcommand((s) =>
    s.setName('divisions').setDescription('Crée les divisions de la saison (D1, D2…)')
      .addIntegerOption((o) => o.setName('nombre').setDescription('Nombre de divisions').setRequired(true).setMinValue(1).setMaxValue(10))
  )
  .addSubcommand((s) =>
    s.setName('placer').setDescription('Place une équipe dans une division')
      .addStringOption((o) => o.setName('equipe').setDescription('Tag de l\'équipe').setRequired(true).setAutocomplete(true))
      .addIntegerOption((o) => o.setName('division').setDescription('Numéro de division (1 = D1)').setRequired(true).setMinValue(1).setMaxValue(10))
  )
  .addSubcommand((s) =>
    s.setName('calendrier').setDescription('Génère les matchs de division (chaque équipe affronte une fois les autres)')
      .addIntegerOption((o) => o.setName('division').setDescription('Numéro de division').setRequired(true).setMinValue(1).setMaxValue(10))
      .addStringOption((o) => o.setName('debut').setDescription('Date de la journée 1, ex : 2027-01-09').setRequired(true))
      .addStringOption((o) => o.setName('heure').setDescription('Heure des matchs (heure de Paris), ex : 20:30').setRequired(true))
      .addIntegerOption((o) => o.setName('format').setDescription('Format des matchs').setRequired(false)
        .addChoices({ name: 'Bo1', value: 1 }, { name: 'Bo3', value: 3 }, { name: 'Bo5', value: 5 }))
      .addStringOption((o) => o.setName('rythme').setDescription('Fréquence des journées').setRequired(false)
        .addChoices({ name: '2 journées par week-end (samedi + dimanche)', value: 'weekend' }, { name: '1 journée par semaine', value: 'hebdo' }))
  )
  .addSubcommand((s) =>
    s.setName('calendrier-supprimer').setDescription('Supprime le calendrier d\'une division (si aucun résultat)')
      .addIntegerOption((o) => o.setName('division').setDescription('Numéro de division').setRequired(true).setMinValue(1).setMaxValue(10))
  )
  .addSubcommand((s) =>
    s.setName('forcer-resultat').setDescription('Fixe le résultat officiel d\'un match (litige, oubli…)')
      .addStringOption((o) => o.setName('match').setDescription('Le match').setRequired(true).setAutocomplete(true))
      .addIntegerOption((o) => o.setName('score_a').setDescription('Manches gagnées par la 1re équipe du match').setRequired(true).setMinValue(0).setMaxValue(3))
      .addIntegerOption((o) => o.setName('score_b').setDescription('Manches gagnées par la 2e équipe du match').setRequired(true).setMinValue(0).setMaxValue(3))
  )
  .addSubcommand((s) =>
    s.setName('forfait').setDescription('Déclare une équipe forfait pour un match')
      .addStringOption((o) => o.setName('match').setDescription('Le match').setRequired(true).setAutocomplete(true))
      .addStringOption((o) => o.setName('equipe').setDescription('Tag de l\'équipe forfait').setRequired(true).setAutocomplete(true))
  )
  .addSubcommand((s) =>
    s.setName('echeance').setDescription('Compte à rebours de l\'accueil du site (ex. « Début du seeding »)')
      .addStringOption((o) => o.setName('libelle').setDescription('Ce qui commence, ex : Début du seeding').setRequired(false).setMaxLength(60))
      .addStringOption((o) => o.setName('date').setDescription('Date, ex : 2027-02-06').setRequired(false))
      .addStringOption((o) => o.setName('heure').setDescription('Heure de Paris, ex : 14:00').setRequired(false))
      .addBooleanOption((o) => o.setName('effacer').setDescription('Retirer le compte à rebours').setRequired(false))
  )
  .addSubcommand((s) => s.setName('rangs').setDescription('Relit tout de suite les rangs des joueurs dans Paladins'))
  .addSubcommand((s) =>
    s.setName('fil').setDescription('Crée tout de suite le fil Discord d\'un match (sinon : 24 h avant)')
      .addStringOption((o) => o.setName('match').setDescription('Le match').setRequired(true).setAutocomplete(true))
  );

export async function autocomplete(interaction: AutocompleteInteraction) {
  const focused = interaction.options.getFocused(true);
  const query = String(focused.value || '').toLowerCase();

  if (focused.name === 'equipe') {
    const choices = teamsService.getAllTeams()
      .filter((t) => `${t.tag} ${t.name}`.toLowerCase().includes(query))
      .slice(0, 25)
      .map((t) => ({ name: `[${t.tag}] ${t.name}`.slice(0, 100), value: t.tag }));
    await interaction.respond(choices).catch(() => null);
    return;
  }

  if (focused.name === 'match') {
    if (!pool) return interaction.respond([]).catch(() => null);
    try {
      const matches = await listMatches({ upcoming: ['forfait', 'fil'].includes(interaction.options.getSubcommand()) ? true : undefined, limit: 200 });
      const choices = matches
        .filter((m) => matchLabel(m).toLowerCase().includes(query) || m.shortId.startsWith(query))
        .slice(0, 25)
        .map((m) => ({ name: `${matchLabel(m)} · ${m.shortId}`.slice(0, 100), value: m.id }));
      await interaction.respond(choices);
    } catch {
      await interaction.respond([]).catch(() => null);
    }
  }
}

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply({ ephemeral: true });
  if (!(await ensureLeagueDb(interaction))) return;

  const sub = interaction.options.getSubcommand();
  try {
    switch (sub) {
      case 'infos': return await showInfos(interaction);

      case 'statut': {
        const status = interaction.options.getString('statut', true) as SeasonStatus;
        const season = await setSeasonStatus(status);
        await interaction.editReply(`✅ **${season.name}** : statut passé à **${STATUS_LABEL[status]}**.`);
        LoggerService.info(`Statut de ${season.name} → ${status} (par ${interaction.user.tag})`, 'LIGUE');
        return;
      }

      case 'nouvelle-saison': {
        const season = await startNextSeason();
        await interaction.editReply(`✅ La saison précédente est terminée. **${season.name}** est créée, inscriptions ouvertes.\nPense à recréer les divisions avec \`/ligue divisions\`.`);
        LoggerService.info(`Nouvelle saison : ${season.name} (par ${interaction.user.tag})`, 'LIGUE');
        return;
      }

      case 'divisions': {
        const divisions = await ensureDivisions(interaction.options.getInteger('nombre', true));
        await interaction.editReply(`✅ Divisions de la saison : ${divisions.map((d) => `**${d.name}** (${d.teamCount} équipe(s))`).join(', ')}.\nPlace les équipes avec \`/ligue placer\`.`);
        return;
      }

      case 'placer': {
        const res = await assignTeamToDivision(interaction.options.getString('equipe', true), interaction.options.getInteger('division', true));
        await interaction.editReply(`✅ **${res.team}** est placée en **${res.division}**.`);
        return;
      }

      case 'calendrier': return await createSchedule(interaction);

      case 'calendrier-supprimer': {
        const tier = interaction.options.getInteger('division', true);
        const count = await deleteDivisionSchedule(tier);
        await interaction.editReply(count ? `🗑️ ${count} match(s) supprimé(s) en Division ${tier}.` : `Aucun match à supprimer en Division ${tier}.`);
        return;
      }

      case 'forcer-resultat': {
        const match = await adminSetResult(
          interaction.options.getString('match', true),
          interaction.options.getInteger('score_a', true),
          interaction.options.getInteger('score_b', true)
        );
        await interaction.editReply(`✅ Résultat officiel enregistré : ${matchLine(match)}`);
        LoggerService.info(`Résultat forcé ${match.shortId} ${match.scoreA}-${match.scoreB} (par ${interaction.user.tag})`, 'LIGUE');
        return;
      }

      case 'echeance': {
        const season = await getCurrentSeason();
        if (interaction.options.getBoolean('effacer')) {
          await pool!.query(`update public.seasons set milestone_label = null, milestone_at = null where id = $1`, [season.id]);
          await interaction.editReply('✅ Compte à rebours retiré de l\'accueil.');
          return;
        }
        const label = interaction.options.getString('libelle')?.trim();
        const date = interaction.options.getString('date')?.trim() || '';
        const time = interaction.options.getString('heure')?.trim() || '';
        if (!label || !isValidDate(date) || !isValidTime(time)) {
          await interaction.editReply('❌ Donne un libellé, une date (2027-02-06) et une heure de Paris (14:00). Ou `effacer:True` pour le retirer.');
          return;
        }
        const at = parisToDate(date, time);
        await pool!.query(`update public.seasons set milestone_label = $2, milestone_at = $3 where id = $1`, [season.id, label, at]);
        await interaction.editReply(`✅ Accueil du site : « ${label} » dans un compte à rebours jusqu'au <t:${Math.floor(at.getTime() / 1000)}:F>.`);
        return;
      }

      case 'rangs': {
        if (!hirezEnabled()) {
          await interaction.editReply('❌ Aucune clé : ajoute TEMPEST_API_KEY (ou HIREZ_DEV_ID et HIREZ_AUTH_KEY) dans les variables du conteneur.');
          return;
        }
        const r = await syncRanks();
        await interaction.editReply(`✅ Rangs relus : ${r.updated} mis à jour sur ${r.checked} joueurs avec un ID Paladins. ${r.hidden} profil(s) masqué(s) dans le jeu gardent leur rang déclaré.`);
        return;
      }

      case 'fil': {
        const threadId = await forceThread(interaction.options.getString('match', true));
        await interaction.editReply(`✅ Fil du match : <#${threadId}>`);
        return;
      }

      case 'forfait': {
        const { match, forfeits } = await adminForfeit(interaction.options.getString('match', true), interaction.options.getString('equipe', true));
        const tag = interaction.options.getString('equipe', true).toUpperCase();
        const warning = forfeits >= 2 ? `\n⚠️ **[${tag}] en est à ${forfeits} forfaits cette saison** : le règlement prévoit l'exclusion à partir de 2.` : '';
        await interaction.editReply(`🏳️ Forfait enregistré pour **[${tag}]** : ${matchLine(match)}${warning}`);
        LoggerService.info(`Forfait [${tag}] match ${match.shortId} (par ${interaction.user.tag})`, 'LIGUE');
        return;
      }
    }
  } catch (err) {
    await interaction.editReply(errorMessage(err));
  }
}

async function showInfos(interaction: ChatInputCommandInteraction) {
  const season = await getCurrentSeason();
  const divisions = await listDivisions();

  const placed = new Set<string>();
  const lines: string[] = [];
  for (const d of divisions) {
    const teams = await divisionTeams(d.tier);
    teams.forEach((t) => placed.add(t.tag));
    const matches = await listMatches({ tier: d.tier, limit: 200 });
    const done = matches.filter((m) => ['confirmed', 'forfeit'].includes(m.status)).length;
    lines.push(`**${d.name}** · ${teams.length} équipe(s) · ${matches.length ? `${done}/${matches.length} matchs joués` : 'pas de calendrier'}\n${teams.map((t) => `\`${t.tag}\``).join(' ') || '*vide*'}`);
  }

  const unplaced = teamsService.getAllTeams().filter((t) => !placed.has(t.tag.toUpperCase()));

  const embed = new EmbedBuilder()
    .setColor(TOURNAMENT_CONFIG.COLORS.PRIMARY)
    .setTitle(`🏆 ${season.name} · ${STATUS_LABEL[season.status] ?? season.status}`)
    .setDescription(lines.join('\n\n') || 'Aucune division. Crée-les avec `/ligue divisions`.')
    .addFields({
      name: `Équipes non placées (${unplaced.length})`,
      value: unplaced.map((t) => `\`${t.tag}\``).join(' ').slice(0, 1024) || 'Aucune'
    });
  await interaction.editReply({ embeds: [embed] });
}

async function createSchedule(interaction: ChatInputCommandInteraction) {
  const tier = interaction.options.getInteger('division', true);
  const startDate = interaction.options.getString('debut', true).trim();
  const time = interaction.options.getString('heure', true).trim();
  const bestOf = (interaction.options.getInteger('format') ?? 3) as 1 | 3 | 5;
  const rhythm = (interaction.options.getString('rythme') ?? 'weekend') as 'weekend' | 'hebdo';

  if (!isValidDate(startDate)) return interaction.editReply('❌ Date invalide. Format attendu : AAAA-MM-JJ, par exemple `2027-01-09`.');
  if (!isValidTime(time)) return interaction.editReply('❌ Heure invalide. Format attendu : HH:MM, par exemple `20:30`.');
  if (rhythm === 'weekend' && weekday(startDate) !== 6) {
    return interaction.editReply('❌ Avec 2 journées par week-end, la date de début doit être un **samedi**.');
  }

  const res = await generateDivisionSchedule({ tier, startDate, time, bestOf, rhythm });
  const first = await listMatches({ tier, limit: 6 });

  const embed = new EmbedBuilder()
    .setColor(TOURNAMENT_CONFIG.COLORS.SUCCESS)
    .setTitle(`📅 Calendrier de la Division ${tier} généré`)
    .setDescription(
      `**${res.matches} matchs** en Bo${bestOf}, répartis sur **${res.rounds} journées**, du ${formatParis(first[0]?.scheduledAt)} au ${res.lastDate}.\n\n` +
      `**Premiers matchs :**\n${first.map(matchLine).join('\n')}\n\n` +
      'Tout le monde peut voir le calendrier avec `/calendrier`.'
    );
  await interaction.editReply({ embeds: [embed] });
  LoggerService.info(`Calendrier D${tier} généré : ${res.matches} matchs (par ${interaction.user.tag})`, 'LIGUE');
}
