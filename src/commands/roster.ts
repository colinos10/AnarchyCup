import { 
  SlashCommandBuilder, 
  ChatInputCommandInteraction, 
  AutocompleteInteraction,
  EmbedBuilder 
} from 'discord.js';
import { playerService } from '../services/player.service.js';
import { teamsService } from '../services/teams.service.js';

export const data = new SlashCommandBuilder()
  .setName('roster')
  .setDescription('🔍 Afficher le roster et les pseudos Paladins d\'une équipe inscrite')
  .addStringOption(opt =>
    opt.setName('equipe')
      .setDescription('Nom de l\'équipe inscrite au tournoi')
      .setRequired(true)
      .setAutocomplete(true)
  );

const PLATFORM_ICONS: Record<string, string> = {
  'PC': '🖥️',
  'PlayStation': '🎮',
  'Xbox': '🟢',
  'Nintendo Switch': '🔴'
};

// 1. Autocomplétion : équipes de la ligue
export async function autocomplete(interaction: AutocompleteInteraction) {
  const focusedValue = interaction.options.getFocused().toLowerCase();
  const choices = teamsService.getAllTeams()
    .filter((t) => `${t.tag} ${t.name}`.toLowerCase().includes(focusedValue))
    .slice(0, 25)
    .map((t) => ({ name: `🛡️ [${t.tag}] ${t.name}`.slice(0, 100), value: `[${t.tag}] ${t.name}`.slice(0, 100) }));
  await interaction.respond(choices).catch(() => null);
}

// 2. Exécution de la commande
export async function execute(interaction: ChatInputCommandInteraction) {
  const teamInput = interaction.options.getString('equipe', true).trim();
  const guild = interaction.guild;

  if (!guild) return;

  await interaction.deferReply();

  // 🔄 Important : Charger tous les membres pour avoir `role.members` à jour
  try {
    await guild.members.fetch();
    await guild.roles.fetch();
  } catch (e) {
    console.warn('[Roster] Erreur fetch guild members:', e);
  }

  // Extraction éventuelle du tag et nom nettoyé : "[TAG] TeamName" -> tag: "TAG", clean: "TeamName"
  let searchTag = '';
  let searchClean = teamInput.toLowerCase();
  const bracketMatch = teamInput.match(/^\[(.*?)\]\s*(.*)$/i);
  if (bracketMatch) {
    searchTag = bracketMatch[1].trim().toLowerCase();
    searchClean = bracketMatch[2].trim().toLowerCase();
  }

  // Recherche souple du rôle Discord correspondant
  const role = guild.roles.cache.find(r => {
    const rName = r.name.toLowerCase();
    return (
      rName === teamInput.toLowerCase() ||
      rName === searchClean ||
      (searchTag && rName.includes(`[${searchTag}]`)) ||
      rName.includes(searchClean)
    );
  });

  // Si on a trouvé le rôle Discord et qu'il y a des membres
  if (role && role.members.size > 0) {
    const members = Array.from(role.members.values());
    let rosterDescription = '';
    let missingProfilesCount = 0;

    members.forEach((member, index) => {
      const profile = playerService.getPlayer(member.id);
      if (profile) {
        const icon = PLATFORM_ICONS[profile.platform] || '🎮';
        const roleTxt = profile.mainRole ? ` • *${profile.mainRole}*` : '';
        rosterDescription += `**${index + 1}.** <@${member.id}>\n ↳ **IGN :** \`${profile.ign}\` (${icon} ${profile.platform}${roleTxt})\n\n`;
      } else {
        missingProfilesCount++;
        rosterDescription += `**${index + 1}.** <@${member.id}>\n ↳ ⚠️ *Non enregistré (faire \`/link-ign\`)*\n\n`;
      }
    });

    const isReady = missingProfilesCount === 0;

    const embed = new EmbedBuilder()
      .setColor(isReady ? 0x00FF88 : 0xFFA500)
      .setTitle(`🛡️ Composition Discord : ${role.name}`)
      .setDescription(rosterDescription || '*Aucun membre dans cette équipe.*')
      .addFields(
        { name: '👥 Effectif', value: `${members.length} joueur(s)`, inline: true },
        { name: '📋 Statut IGN', value: `${members.length - missingProfilesCount}/${members.length} prêts`, inline: true }
      )
      .setFooter({ 
        text: isReady 
          ? '✨ Tous les joueurs ont lié leur compte Paladins.' 
          : '⚠️ Certains joueurs doivent utiliser /link-ign.' 
      })
      .setTimestamp();

    await interaction.editReply({ embeds: [embed] });
    return;
  }

  // ⚠️ Fallback : Si aucun rôle Discord n'a encore été créé/rempli, on regarde les données enregistrées dans teamsService
  const savedTeam = (searchTag && teamsService.findTeam(searchTag)) || teamsService.findTeam(searchClean) || teamsService.findTeam(teamInput);

  if (savedTeam && savedTeam.players && savedTeam.players.length > 0) {
    const playersList = savedTeam.players.map((p, idx) => {
      const isObj = typeof p === 'object' && p !== null;
      const name = isObj ? p.name : p;
      const roleTxt = isObj && p.role ? ` • *${p.role}*` : '';
      const crown = isObj && p.isCaptain ? '👑 ' : '';
      return `**${idx + 1}.** ${crown}**${name}**${roleTxt}`;
    }).join('\n');

    const embed = new EmbedBuilder()
      .setColor(0x00d2ff)
      .setTitle(`🛡️ Équipe : [${savedTeam.tag}] ${savedTeam.name}`)
      .setDescription(playersList)
      .setFooter({ text: 'Anarchy Cup' })
      .setTimestamp();

    await interaction.editReply({ embeds: [embed] });
    return;
  }

  // Aucun rôle Discord et aucune équipe trouvée
  await interaction.editReply({
    content: `❌ Aucune équipe **${teamInput}** trouvée dans la ligue.`
  });
}