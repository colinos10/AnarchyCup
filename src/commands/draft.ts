import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  ButtonInteraction,
  StringSelectMenuInteraction,
  ModalSubmitInteraction,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  PermissionFlagsBits
} from 'discord.js';
import {
  currentDraftState,
  updateDraftOverlay,
  CHAMPION_NAMES
} from '../services/draft.service.js';

type PickRole = 'FRONTLINE' | 'DAMAGE' | 'SUPPORT' | 'FLANK' | 'FLEX';

export const data = new SlashCommandBuilder()
  .setName('draft')
  .setDescription('Ouvrir le panneau de contrôle interactif de la Draft pour OBS')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);

// Recherche insensible à la casse du champion
function findChampionName(input: string): string {
  if (!input) return '';
  const match = CHAMPION_NAMES.find(c => c.toLowerCase() === input.trim().toLowerCase());
  return match || input.trim();
}

// Fonction générant l'embed récapitulatif du match
export function generateDraftEmbed(): EmbedBuilder {
  const state = currentDraftState;

  const t1Bans = (state.team1.bans || [])
    .map((b: string, i: number) => `**B${i + 1}:** ${b || '—'}`)
    .join(' | ');
  const t2Bans = (state.team2.bans || [])
    .map((b: string, i: number) => `**B${i + 1}:** ${b || '—'}`)
    .join(' | ');

  const t1Picks = (state.team1.picks || [])
    .map((p, i: number) => `• Slot ${i + 1} [${p?.role || 'FLEX'}] : **${p?.champion || '—'}** (${p?.player || 'Joueur'})`)
    .join('\n');
  const t2Picks = (state.team2.picks || [])
    .map((p, i: number) => `• Slot ${i + 1} [${p?.role || 'FLEX'}] : **${p?.champion || '—'}** (${p?.player || 'Joueur'})`)
    .join('\n');

  return new EmbedBuilder()
    .setTitle(`🎮 Panneau de Contrôle — Draft OBS`)
    .setDescription(
      `**Manche / Carte :** ${state.currentMap || 'Manche 1'}\n\n` +
      `🌐 **Overlay OBS :** \`http://localhost:3000/draft\`\n` +
      `🎛️ **Dashboard Web :** \`http://localhost:3000/draft/caster\``
    )
    .setColor(0x5865F2)
    .addFields(
      {
        name: `🔵 ${state.team1.name || 'Team 1'} [${state.team1.tag || 'T1'}] (${state.team1.score ?? 0})`,
        value: `**Bans :** ${t1Bans || 'Aucun'}\n\n**Picks :**\n${t1Picks || 'Aucun'}`,
        inline: true
      },
      {
        name: `🔴 ${state.team2.name || 'Team 2'} [${state.team2.tag || 'T2'}] (${state.team2.score ?? 0})`,
        value: `**Bans :** ${t2Bans || 'Aucun'}\n\n**Picks :**\n${t2Picks || 'Aucun'}`,
        inline: true
      }
    )
    .setFooter({ text: 'Utilisez les boutons et le menu ci-dessous pour piloter la draft OBS en direct.' })
    .setTimestamp();
}

// Fonction générant les boutons & menus d'actions
export function generateDraftComponents() {
  const rowButtons = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId('draft_btn_teams')
      .setLabel('⚙️ Équipes & Scores')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('draft_btn_map')
      .setLabel('🗺️ Carte / Manche')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('draft_btn_reset')
      .setLabel('🔄 Réinitialiser Draft')
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setLabel('🌐 Dashboard Web')
      .setStyle(ButtonStyle.Link)
      .setURL('http://localhost:3000/draft/caster')
  );

  const rowActionSelect = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('draft_select_action')
      .setPlaceholder('🎯 Définir un Ban ou un Pick...')
      .addOptions([
        { label: '🔵 Bannir pour Équipe 1 (Bleu)', value: 'ban_team1', emoji: '🚫', description: 'Ajouter ou remplacer un Ban Équipe 1' },
        { label: '🔴 Bannir pour Équipe 2 (Rouge)', value: 'ban_team2', emoji: '🚫', description: 'Ajouter ou remplacer un Ban Équipe 2' },
        { label: '🔵 Choisir un Pick Équipe 1 (Bleu)', value: 'pick_team1', emoji: '🛡️', description: 'Attribuer un Champion et Joueur à l\'Équipe 1' },
        { label: '🔴 Choisir un Pick Équipe 2 (Rouge)', value: 'pick_team2', emoji: '⚔️', description: 'Attribuer un Champion et Joueur à l\'Équipe 2' },
      ])
  );

  return [rowButtons, rowActionSelect];
}

// Exécution de la commande Slash /draft
export async function execute(interaction: ChatInputCommandInteraction) {
  const embed = generateDraftEmbed();
  const components = generateDraftComponents();

  await interaction.reply({
    embeds: [embed],
    components: components
  });
}

// Gestionnaire d'interactions pour le panel interactif
export async function handleComponent(interaction: ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction) {
  // 1. MODAL : CONFIG ÉQUIPES & SCORES
  if (interaction.isButton() && interaction.customId === 'draft_btn_teams') {
    const modal = new ModalBuilder()
      .setCustomId('draft_modal_teams')
      .setTitle('Configuration des Équipes');

    const t1Name = new TextInputBuilder()
      .setCustomId('t1_name')
      .setLabel('Nom Équipe 1 (Bleu)')
      .setValue(currentDraftState.team1.name || '')
      .setStyle(TextInputStyle.Short)
      .setRequired(true);

    const t1Tag = new TextInputBuilder()
      .setCustomId('t1_tag')
      .setLabel('Tag Équipe 1')
      .setValue(currentDraftState.team1.tag || '')
      .setStyle(TextInputStyle.Short)
      .setRequired(false);

    const t1Score = new TextInputBuilder()
      .setCustomId('t1_score')
      .setLabel('Score Équipe 1')
      .setValue(String(currentDraftState.team1.score ?? 0))
      .setStyle(TextInputStyle.Short)
      .setRequired(true);

    const t2Name = new TextInputBuilder()
      .setCustomId('t2_name')
      .setLabel('Nom Équipe 2 (Rouge)')
      .setValue(currentDraftState.team2.name || '')
      .setStyle(TextInputStyle.Short)
      .setRequired(true);

    const t2Score = new TextInputBuilder()
      .setCustomId('t2_score')
      .setLabel('Score Équipe 2')
      .setValue(String(currentDraftState.team2.score ?? 0))
      .setStyle(TextInputStyle.Short)
      .setRequired(true);

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(t1Name),
      new ActionRowBuilder<TextInputBuilder>().addComponents(t1Tag),
      new ActionRowBuilder<TextInputBuilder>().addComponents(t1Score),
      new ActionRowBuilder<TextInputBuilder>().addComponents(t2Name),
      new ActionRowBuilder<TextInputBuilder>().addComponents(t2Score)
    );

    await interaction.showModal(modal);
    return;
  }

  // 2. MODAL : CARTE / MANCHE
  if (interaction.isButton() && interaction.customId === 'draft_btn_map') {
    const modal = new ModalBuilder()
      .setCustomId('draft_modal_map')
      .setTitle('Informations de la Manche');

    const mapInput = new TextInputBuilder()
      .setCustomId('current_map')
      .setLabel('Carte / Manche en cours')
      .setPlaceholder('Ex: Manche 1 - Jaguar Falls ou BO3 (1-0)')
      .setValue(currentDraftState.currentMap || '')
      .setStyle(TextInputStyle.Short)
      .setRequired(true);

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(mapInput)
    );

    await interaction.showModal(modal);
    return;
  }

  // 3. BOUTON : RESET
  if (interaction.isButton() && interaction.customId === 'draft_btn_reset') {
    updateDraftOverlay({
      team1: {
        ...currentDraftState.team1,
        bans: ['', '', ''],
        picks: [
          { champion: '', player: '', role: 'FRONT' as unknown as PickRole },
          { champion: '', player: '', role: 'DAMAGE' },
          { champion: '', player: '', role: 'SUPPORT' },
          { champion: '', player: '', role: 'FLANK' },
          { champion: '', player: '', role: 'FLEX' }
        ]
      },
      team2: {
        ...currentDraftState.team2,
        bans: ['', '', ''],
        picks: [
          { champion: '', player: '', role: 'FRONTLINE' },
          { champion: '', player: '', role: 'DAMAGE' },
          { champion: '', player: '', role: 'SUPPORT' },
          { champion: '', player: '', role: 'FLANK' },
          { champion: '', player: '', role: 'FLEX' }
        ]
      }
    });

    await interaction.update({
      embeds: [generateDraftEmbed()],
      components: generateDraftComponents()
    });
    return;
  }

  // 4. SELECT MENU : ACTION BAN / PICK
  if (interaction.isStringSelectMenu() && interaction.customId === 'draft_select_action') {
    const action = interaction.values[0];

    const modal = new ModalBuilder()
      .setCustomId(`draft_modal_action_${action}`)
      .setTitle(action.startsWith('ban') ? '🚫 Définir un Ban' : '🛡️ Définir un Pick');

    const slotInput = new TextInputBuilder()
      .setCustomId('slot_num')
      .setLabel('Numéro de Slot (1 à 5)')
      .setPlaceholder('1')
      .setStyle(TextInputStyle.Short)
      .setRequired(true);

    const champInput = new TextInputBuilder()
      .setCustomId('champ_name')
      .setLabel('Nom du Champion')
      .setPlaceholder('Ex: Fernando, Cassie, Jenos, Androxus...')
      .setStyle(TextInputStyle.Short)
      .setRequired(true);

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(slotInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(champInput)
    );

    if (action.startsWith('pick')) {
      const playerInput = new TextInputBuilder()
        .setCustomId('player_name')
        .setLabel('Nom du Joueur (Optionnel)')
        .setPlaceholder('Ex: Mutu')
        .setStyle(TextInputStyle.Short)
        .setRequired(false);

      const roleInput = new TextInputBuilder()
        .setCustomId('player_role')
        .setLabel('Rôle (FRONTLINE, DAMAGE, SUPPORT, FLANK, FLEX)')
        .setPlaceholder('FLEX')
        .setValue('FLEX')
        .setStyle(TextInputStyle.Short)
        .setRequired(false);

      modal.addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(playerInput),
        new ActionRowBuilder<TextInputBuilder>().addComponents(roleInput)
      );
    }

    await interaction.showModal(modal);
    return;
  }

  // 5. TRAITEMENT DES SOUMISSIONS MODALS
  if (interaction.isModalSubmit()) {
    if (interaction.customId === 'draft_modal_teams') {
      const t1Name = interaction.fields.getTextInputValue('t1_name');
      const t1Tag = interaction.fields.getTextInputValue('t1_tag');
      const t1Score = parseInt(interaction.fields.getTextInputValue('t1_score')) || 0;

      const t2Name = interaction.fields.getTextInputValue('t2_name');
      const t2Score = parseInt(interaction.fields.getTextInputValue('t2_score')) || 0;

      updateDraftOverlay({
        team1: { ...currentDraftState.team1, name: t1Name, tag: t1Tag || currentDraftState.team1.tag, score: t1Score },
        team2: { ...currentDraftState.team2, name: t2Name, score: t2Score }
      });
    } else if (interaction.customId === 'draft_modal_map') {
      const currentMap = interaction.fields.getTextInputValue('current_map');
      updateDraftOverlay({ currentMap: String(currentMap) });
    } else if (interaction.customId.startsWith('draft_modal_action_')) {
      const action = interaction.customId.replace('draft_modal_action_', '');
      const rawSlot = parseInt(interaction.fields.getTextInputValue('slot_num')) || 1;
      const slot = Math.max(0, Math.min(4, rawSlot - 1));
      const champ = findChampionName(interaction.fields.getTextInputValue('champ_name'));

      if (action === 'ban_team1') {
        const bans = [...(currentDraftState.team1.bans || [])];
        bans[slot] = champ;
        updateDraftOverlay({ team1: { ...currentDraftState.team1, bans } });
      } else if (action === 'ban_team2') {
        const bans = [...(currentDraftState.team2.bans || [])];
        bans[slot] = champ;
        updateDraftOverlay({ team2: { ...currentDraftState.team2, bans } });
      } else if (action === 'pick_team1' || action === 'pick_team2') {
        const player = interaction.fields.getTextInputValue('player_name') || '';
        const rawRole = (interaction.fields.getTextInputValue('player_role') || 'FLEX').toUpperCase();
        const validRoles: PickRole[] = ['FRONTLINE', 'DAMAGE', 'SUPPORT', 'FLANK', 'FLEX'];
        const role: PickRole = validRoles.includes(rawRole as PickRole) ? (rawRole as PickRole) : 'FLEX';

        const isT1 = action === 'pick_team1';
        const targetTeam = isT1 ? currentDraftState.team1 : currentDraftState.team2;
        const defaultPicks: { champion: string; player: string; role: PickRole }[] = [
          { champion: '', player: '', role: 'FRONTLINE' },
          { champion: '', player: '', role: 'DAMAGE' },
          { champion: '', player: '', role: 'SUPPORT' },
          { champion: '', player: '', role: 'FLANK' },
          { champion: '', player: '', role: 'FLEX' }
        ];

        const picks = [...(targetTeam.picks?.length ? targetTeam.picks : defaultPicks)];
        picks[slot] = {
          champion: champ,
          player: player || picks[slot]?.player || '',
          role: role || picks[slot]?.role || 'FLEX'
        };

        if (isT1) {
          updateDraftOverlay({ team1: { ...currentDraftState.team1, picks } });
        } else {
          updateDraftOverlay({ team2: { ...currentDraftState.team2, picks } });
        }
      }
    }

    // Mise à jour de l'affichage
    if (interaction.isFromMessage()) {
      await interaction.update({
        embeds: [generateDraftEmbed()],
        components: generateDraftComponents()
      });
    } else {
      await interaction.reply({
        content: '✅ Draft mise à jour avec succès !',
        ephemeral: true
      });
    }
  }
}