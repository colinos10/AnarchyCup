import { 
  SlashCommandBuilder, 
  ChatInputCommandInteraction, 
  ActionRowBuilder, 
  ButtonBuilder, 
  ButtonStyle, 
  EmbedBuilder,
  ComponentType,
  PermissionFlagsBits,
  GuildMember
} from 'discord.js';
import { 
  updateVetoOverlay, 
  MAP_IMAGES,
  MAP_TRANSLATIONS_FR,
  VetoState, 
  VetoHistoryItem, 
  VetoMapPoolItem 
} from '../services/mapban.service.js';
import { challongeAPI, TOURNAMENT_SLUG } from '../services/challonge.js';

// 🗺️ Pool complet des 14 maps Paladins (Siège)
export const MAP_POOL = Object.keys(MAP_IMAGES);

export const data = new SlashCommandBuilder()
  .setName('veto')
  .setDescription('Lancer une phase de Pick & Ban de cartes avec l\'équipe adverse')
  .addUserOption(opt => 
    opt.setName('adversaire')
      .setDescription('Le capitaine ou joueur de l\'équipe adverse')
      .setRequired(true)
  )
  .addStringOption(opt =>
    opt.setName('format')
      .setDescription('Format de la rencontre')
      .setRequired(true)
      .addChoices(
        { name: 'BO1 (1 Map)', value: 'BO1' },
        { name: 'BO3 (3 Maps)', value: 'BO3' },
        { name: 'BO5 (5 Maps)', value: 'BO5' }
      )
  );

// IDs fixes des rôles Capitaine et Joueur génériques
const IGNORED_ROLE_IDS = [
  '1547995487276367974', // Capitaine
  '1547995519434100877'  // Joueur
];

// Mots-clés stricts à exclure (Staff, Rôles in-game Paladins, Rangs)
const IGNORED_ROLE_KEYWORDS = [
  'everyone', 'bo1', 'bo3', 'bo5', 'caster', 'streamer', 'bot', 'tournoi',
  'organisateur', 'admin', 'administrateur', 'moderateur', 'modérateur', 'staff', 'capitaine', 'joueur',
  'frontline', 'tank', 'damage', 'dps', 'flank', 'flanc', 'support', 'heal', 'soigneur',
  'bronze', 'silver', 'argent', 'gold', 'or', 'platine', 'platinum', 
  'diamant', 'diamond', 'master', 'maitre', 'maître', 'grandmaster', 'gm', 'unranked'
];

interface ChallongeParticipantItem {
  participant: {
    id: number;
    name: string;
    display_name?: string;
  };
}

// Dictionnaire de traductions pour Discord
const I18N = {
  fr: {
    selfError: '❌ Vous ne pouvez pas lancer un veto contre vous-même ou contre un bot.',
    coinFlip: '🪙 *Tirage au sort :* **{team}** ({user}) commence.',
    historyTitle: '📜 Déroulement',
    historyEmpty: '_Aucune action pour le moment._',
    bannedBy: '🚫 **{team}** a banni `{map}`',
    pickedBy: '✅ **{team}** a choisi `{map}`',
    deciderMap: '👑 **{map}** sera la carte décisive',
    expiredTitle: '⏱️ Expiré',
    expiredText: '❌ Le temps imparti pour le veto est écoulé.',
    turnTitle: '⏳ Tour actuel',
    turnText: '👉 À **{team}** ({user}) de **{action}**',
    actBan: 'BANNIR 🚫',
    actPick: 'CHOISIR ✅',
    summaryTitle: '🏆 Cartes sélectionnées pour le match',
    game: 'Game {idx} :',
    decider: 'Décideur',
    pickOf: 'Pick {team}',
    notYourTurn: '⛔ Ce n\'est pas votre tour ! C\'est au tour de **{team}** ({user}).',
    notAdmin: '⛔ Seul un Administrateur peut réinitialiser le veto.',
    restartLabel: '🔄 Recommencer',
    langButtonLabel: '🇬🇧 English'
  },
  en: {
    selfError: '❌ You cannot start a veto against yourself or a bot.',
    coinFlip: '🪙 *Coin flip:* **{team}** ({user}) starts.',
    historyTitle: '📜 History',
    historyEmpty: '_No action yet._',
    bannedBy: '🚫 **{team}** banned `{map}`',
    pickedBy: '✅ **{team}** picked `{map}`',
    deciderMap: '👑 **{map}** will be the decider map',
    expiredTitle: '⏱️ Expired',
    expiredText: '❌ The veto timed out.',
    turnTitle: '⏳ Current Turn',
    turnText: '👉 Up to **{team}** ({user}) to **{action}**',
    actBan: 'BAN 🚫',
    actPick: 'PICK ✅',
    summaryTitle: '🏆 Selected Maps for the Match',
    game: 'Game {idx}:',
    decider: 'Decider',
    pickOf: 'Pick {team}',
    notYourTurn: '⛔ It is not your turn! It is **{team}** ({user})\'s turn.',
    notAdmin: '⛔ Only an Administrator can restart the veto.',
    restartLabel: '🔄 Restart',
    langButtonLabel: '🇫🇷 Français'
  }
};

export async function execute(interaction: ChatInputCommandInteraction) {
  // ✅ 1. Accuser réception immédiatement pour éviter l'erreur DiscordAPIError[10062]
  await interaction.deferReply();

  const cap1 = interaction.user;
  const cap2 = interaction.options.getUser('adversaire', true);
  const format = interaction.options.getString('format', true);

  let currentLang: 'fr' | 'en' = 'fr';

  // ✅ 2. Vérification après deferReply via editReply
  if (cap2.id === cap1.id || cap2.bot) {
    return interaction.editReply({ 
      content: I18N[currentLang].selfError
    });
  }

  const getMapLabel = (mapName: string, lang: 'fr' | 'en') => {
    if (lang === 'fr') {
      return MAP_TRANSLATIONS_FR[mapName] || mapName;
    }
    return mapName;
  };

  // 3. Récupération des équipes Challonge
  let challongeTeams: string[] = [];
  try {
    const res = await challongeAPI.get<ChallongeParticipantItem[]>(
      `/tournaments/${TOURNAMENT_SLUG}/participants.json`
    );
    challongeTeams = res.data
      .map(item => (item.participant.name || item.participant.display_name || '').trim())
      .filter(name => name.length > 0);
  } catch (err) {
    console.error('Erreur récupération participants Challonge :', err);
  }

  // 4. Détection du nom d'équipe
  const findTeamName = async (userId: string, defaultName: string): Promise<string> => {
    if (!interaction.guild) return defaultName;

    try {
      const member = await interaction.guild.members.fetch(userId);

      if (challongeTeams.length > 0) {
        const challongeRole = member.roles.cache.find(r => 
          challongeTeams.some(t => {
            const cleanRole = r.name.replace(/^[^\w\s]+/, '').trim().toLowerCase();
            const cleanChallonge = t.replace(/^[^\w\s]+/, '').trim().toLowerCase();
            return cleanRole === cleanChallonge || cleanRole.includes(cleanChallonge) || cleanChallonge.includes(cleanRole);
          })
        );
        if (challongeRole) return challongeRole.name;
      }

      const teamPrefixRole = member.roles.cache.find(r => 
        r.name.toLowerCase().startsWith('team ')
      );
      if (teamPrefixRole) return teamPrefixRole.name;

      const tagMatch = member.displayName.match(/^\[(.*?)\]|^\((.*?)\)/);
      if (tagMatch) return (tagMatch[1] || tagMatch[2]).trim();

      const validTeamRole = member.roles.cache.find(r => {
        if (r.managed || IGNORED_ROLE_IDS.includes(r.id)) return false;
        const normalized = r.name.toLowerCase().replace(/^[^\w\s]+/, '').trim();
        return !IGNORED_ROLE_KEYWORDS.some(kw => normalized.includes(kw));
      });

      if (validTeamRole) return validTeamRole.name;

      return member.displayName || defaultName;
    } catch {
      return defaultName;
    }
  };

  const team1Name = await findTeamName(cap1.id, cap1.globalName || cap1.username);
  const team2Name = await findTeamName(cap2.id, cap2.globalName || cap2.username);

  // Tirage au sort
  let coinFlip = Math.random() < 0.5;
  let activeCap = coinFlip ? cap1 : cap2;
  let waitingCap = coinFlip ? cap2 : cap1;

  const getTeamNameByUserId = (userId: string) => {
    return userId === cap1.id ? team1Name : team2Name;
  };

  let availableMaps = [...MAP_POOL];
  let history: VetoHistoryItem[] = [];
  let step = 0;

  // Ordre compétitif Pick & Ban
  const getActionType = (stepIndex: number): 'BAN' | 'PICK' => {
    if (format === 'BO3') {
      if (stepIndex === 2 || stepIndex === 3) return 'PICK';
    } else if (format === 'BO5') {
      if (stepIndex >= 2 && stepIndex <= 5) return 'PICK';
    }
    return 'BAN';
  };

  // Synchronisation avec l'overlay OBS
  const syncOverlay = (isFinished = false) => {
    const poolState: VetoMapPoolItem[] = MAP_POOL.map(mapName => {
      const found = history.find(h => h.map === mapName);
      if (found) {
        let status: 'banned' | 'picked' | 'decider' = 'banned';
        if (found.action === 'PICK') status = 'picked';
        if (found.action === 'DECIDER') status = 'decider';
        return { 
          name: mapName, 
          status, 
          by: found.team, 
          image: MAP_IMAGES[mapName] 
        };
      }
      return { 
        name: mapName, 
        status: 'available', 
        image: MAP_IMAGES[mapName] 
      };
    });

    const state: VetoState = {
      team1: team1Name,
      team2: team2Name,
      format,
      activeTeam: getTeamNameByUserId(activeCap.id),
      isFinished,
      lang: currentLang,
      history,
      pool: poolState
    };

    updateVetoOverlay(state);
  };

  syncOverlay(false);

  // Construction de l'Embed Discord
  const buildEmbed = (isFinished = false, timedOut = false) => {
    const t = I18N[currentLang];
    const coinFlipText = t.coinFlip
      .replace('{team}', getTeamNameByUserId(activeCap.id))
      .replace('{user}', `<@${activeCap.id}>`);

    const embed = new EmbedBuilder()
      .setTitle(`🗺️ Veto Paladins — ${team1Name} ⚔️ ${team2Name} [${format}]`)
      .setColor(timedOut ? 0xED4245 : isFinished ? 0x2ECC71 : 0x00A8FF)
      .setDescription(
        `🔴 **${team1Name} :** <@${cap1.id}>\n` +
        `🔵 **${team2Name} :** <@${cap2.id}>\n\n` +
        coinFlipText
      );

    const historyText = history.length > 0
      ? history.map(h => {
          const mapDisplay = getMapLabel(h.map, currentLang);
          if (h.action === 'BAN') {
            return t.bannedBy.replace('{team}', h.team).replace('{map}', mapDisplay);
          } else if (h.action === 'PICK') {
            return t.pickedBy.replace('{team}', h.team).replace('{map}', mapDisplay);
          } else {
            return t.deciderMap.replace('{map}', mapDisplay);
          }
        }).join('\n')
      : t.historyEmpty;

    embed.addFields({ name: t.historyTitle, value: historyText });

    if (timedOut) {
      embed.addFields({
        name: t.expiredTitle,
        value: t.expiredText
      });
    } else if (!isFinished) {
      const currentAction = getActionType(step);
      const actionLabel = currentAction === 'BAN' ? t.actBan : t.actPick;
      embed.addFields({
        name: t.turnTitle,
        value: t.turnText
          .replace('{team}', getTeamNameByUserId(activeCap.id))
          .replace('{user}', `<@${activeCap.id}>`)
          .replace('{action}', actionLabel)
      });
    } else {
      const pickedMaps = history.filter(h => h.action === 'PICK' || h.action === 'DECIDER');
      const mapsSummary = pickedMaps.map((m, idx) => {
        const gameLabel = t.game.replace('{idx}', (idx + 1).toString());
        const sourceLabel = m.action === 'DECIDER' 
          ? t.decider 
          : t.pickOf.replace('{team}', m.team);
        const mapDisplay = getMapLabel(m.map, currentLang);
        return `**${gameLabel}** ${mapDisplay} (${sourceLabel})`;
      }).join('\n');

      embed.addFields({ name: t.summaryTitle, value: mapsSummary });

      const lastMap = pickedMaps[pickedMaps.length - 1];
      if (lastMap && MAP_IMAGES[lastMap.map]) {
        embed.setImage(MAP_IMAGES[lastMap.map]);
      }
    }

    return embed;
  };

  // Boutons des Maps + Contrôles (Langue & Restart Admin)
  const buildButtons = (disabled = false, includeControlsOnly = false) => {
    const rows: ActionRowBuilder<ButtonBuilder>[] = [];

    if (!includeControlsOnly) {
      let currentRow = new ActionRowBuilder<ButtonBuilder>();

      availableMaps.forEach((mapName, index) => {
        if (index > 0 && index % 5 === 0) {
          rows.push(currentRow);
          currentRow = new ActionRowBuilder<ButtonBuilder>();
        }

        const action = getActionType(step);
        const mapDisplay = getMapLabel(mapName, currentLang);

        currentRow.addComponents(
          new ButtonBuilder()
            .setCustomId(`veto_${mapName}`)
            .setLabel(mapDisplay)
            .setStyle(action === 'BAN' ? ButtonStyle.Danger : ButtonStyle.Success)
            .setDisabled(disabled)
        );
      });

      if (currentRow.components.length > 0) rows.push(currentRow);
    }

    // Rangée de contrôles : Langue + Restart Admin
    const controlsRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId('veto_toggle_lang')
        .setLabel(I18N[currentLang].langButtonLabel)
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('veto_restart')
        .setLabel(I18N[currentLang].restartLabel)
        .setStyle(ButtonStyle.Danger)
    );

    rows.push(controlsRow);
    return rows;
  };

  const response = await interaction.editReply({
    embeds: [buildEmbed()],
    components: buildButtons()
  });

  const collector = response.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 5 * 60 * 1000 // 5 minutes
  });

  collector.on('collect', async (btnInteraction) => {
    const t = I18N[currentLang];

    // 🔄 Gestion du Restart réservé aux Admins
    if (btnInteraction.customId === 'veto_restart') {
      const member = btnInteraction.member as GuildMember | null;
      const isAdmin = member?.permissions?.has?.(PermissionFlagsBits.Administrator) ?? false;

      if (!isAdmin) {
        return btnInteraction.reply({
          content: t.notAdmin,
          ephemeral: true
        });
      }

      availableMaps = [...MAP_POOL];
      history = [];
      step = 0;
      coinFlip = Math.random() < 0.5;
      activeCap = coinFlip ? cap1 : cap2;
      waitingCap = coinFlip ? cap2 : cap1;

      collector.resetTimer();
      syncOverlay(false);

      return btnInteraction.update({
        embeds: [buildEmbed(false)],
        components: buildButtons(false, false)
      });
    }

    // 🌐 Gestion du basculement de langue
    if (btnInteraction.customId === 'veto_toggle_lang') {
      currentLang = currentLang === 'fr' ? 'en' : 'fr';
      const isFinished = availableMaps.length === 0;
      syncOverlay(isFinished);
      return btnInteraction.update({
        embeds: [buildEmbed(isFinished)],
        components: buildButtons(false, isFinished)
      });
    }

    // Vérification du tour pour les boutons de ban/pick
    if (btnInteraction.user.id !== activeCap.id) {
      return btnInteraction.reply({ 
        content: t.notYourTurn
          .replace('{team}', getTeamNameByUserId(activeCap.id))
          .replace('{user}', `<@${activeCap.id}>`), 
        ephemeral: true 
      });
    }

    const selectedMap = btnInteraction.customId.replace('veto_', '');
    const currentAction = getActionType(step);

    history.push({
      action: currentAction,
      team: getTeamNameByUserId(btnInteraction.user.id),
      map: selectedMap
    });

    availableMaps = availableMaps.filter(m => m !== selectedMap);
    step++;

    const isFinished = availableMaps.length === 1;

    if (isFinished) {
      history.push({
        action: format === 'BO1' ? 'PICK' : 'DECIDER',
        team: currentLang === 'fr' ? 'Décideur' : 'Decider',
        map: availableMaps[0]
      });
      availableMaps = [];
      syncOverlay(true);

      await btnInteraction.update({
        embeds: [buildEmbed(true)],
        components: buildButtons(false, true)
      });
      return;
    }

    // Changement de tour
    const temp = activeCap;
    activeCap = waitingCap;
    waitingCap = temp;

    syncOverlay(false);

    await btnInteraction.update({
      embeds: [buildEmbed(false)],
      components: buildButtons()
    });
  });

  collector.on('end', async (_, reason) => {
    if (reason !== 'COMPLETED') {
      await interaction.editReply({
        embeds: [buildEmbed(false, true)],
        components: []
      }).catch(() => {});
    }
  });
}