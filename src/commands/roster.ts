import { 
  SlashCommandBuilder, 
  ChatInputCommandInteraction, 
  AutocompleteInteraction,
  EmbedBuilder 
} from 'discord.js';
import { challongeAPI, TOURNAMENT_SLUG } from '../services/challonge.js';
import { playerService } from '../services/player.service.js';
import { teamsService } from '../services/teams.service.js';

interface ChallongeParticipantItem {
  participant: {
    id: number;
    name: string;
    display_name?: string;
  };
}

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

// 1. Autocomplétion : Récupération dynamique depuis Challonge
export async function autocomplete(interaction: AutocompleteInteraction) {
  const focusedValue = interaction.options.getFocused().toLowerCase();

  try {
    const response = await challongeAPI.get<ChallongeParticipantItem[]>(
      `/tournaments/${TOURNAMENT_SLUG}/participants.json`
    );

    const participants = response.data.map(item => item.participant);

    const filtered = participants
      .filter(p => (p.name || p.display_name || '').toLowerCase().includes(focusedValue))
      .slice(0, 25);

    await interaction.respond(
      filtered.map(p => {
        const teamName = (p.name || p.display_name || 'Équipe sans nom').trim();
        return {
          name: `🛡️ ${teamName.slice(0, 95)}`,
          value: teamName.slice(0, 100)
        };
      })
    );
  } catch (error) {
    console.error('Erreur autocomplétion roster:', error);
    await interaction.respond([]);
  }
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
  const savedTeam = teamsService.findTeam(searchClean) || teamsService.findTeam(teamInput);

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
      .setTitle(`🛡️ Équipe Challonge : [${savedTeam.tag}] ${savedTeam.name}`)
      .setDescription(playersList)
      .setFooter({ text: 'Données issues du tournoi Challonge' })
      .setTimestamp();

    await interaction.editReply({ embeds: [embed] });
    return;
  }

  // Aucun rôle Discord et aucune équipe trouvée
  await interaction.editReply({
    content: `❌ L'équipe **${teamInput}** est inscrite sur Challonge mais aucun rôle Discord ni joueur n'a encore été assigné sur le serveur.`
  });
}