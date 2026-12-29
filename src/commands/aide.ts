import {
  SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, MessageFlags,
  type ChatInputCommandInteraction, type AutocompleteInteraction, type StringSelectMenuInteraction
} from 'discord.js';
import { TOURNAMENT_CONFIG } from '../config/constants.js';
import { isLeagueAdmin } from '../league/discord-helpers.js';
import { COMMANDS, CATEGORIES, categoriesFor, isAdminCommand, type HelpCategory } from '../help/guide.js';

// ==========================================
// 📖 /aide : guide du bot par catégories, fiche détaillée de chaque commande.
// Les parties admin ne sont montrées qu'aux admins (permission « Gérer le serveur »).
// ==========================================

export const data = new SlashCommandBuilder()
  .setName('aide')
  .setDescription('Guide du bot : à quoi sert chaque commande et dans quel ordre les utiliser')
  .setDMPermission(false)
  .addStringOption((o) => o.setName('commande').setDescription('La fiche détaillée d\'une commande').setRequired(false).setAutocomplete(true))
  .addBooleanOption((o) => o.setName('publier').setDescription('Admin : poster le guide dans ce salon (chacun l\'ouvre pour soi)').setRequired(false));

function menu(isAdmin: boolean, selected?: string) {
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('aide_cat')
      .setPlaceholder('Choisis une partie du guide')
      .addOptions(categoriesFor(isAdmin).map((c) => ({
        label: c.label, value: c.id, emoji: c.emoji, default: c.id === selected,
        description: c.intro.slice(0, 100)
      })))
  );
}

function overviewEmbed(isAdmin: boolean) {
  const lines = categoriesFor(isAdmin).map((c) => `${c.emoji} **${c.label}** : ${c.intro}`);
  return new EmbedBuilder()
    .setColor(TOURNAMENT_CONFIG.COLORS.PRIMARY)
    .setTitle('Guide du bot Anarchy Cup')
    .setDescription(`${lines.join('\n')}\n\nChoisis une partie dans le menu. Pour une commande précise : \`/aide commande:\` puis son nom.`)
    .setFooter({ text: isAdmin ? 'Tu vois aussi les parties réservées aux admins.' : 'Anarchy Cup' });
}

function categoryEmbed(cat: HelpCategory) {
  const embed = new EmbedBuilder()
    .setColor(cat.adminOnly ? TOURNAMENT_CONFIG.COLORS.WARNING : TOURNAMENT_CONFIG.COLORS.PRIMARY)
    .setTitle(`${cat.emoji} ${cat.label}`)
    .setDescription(cat.intro + (cat.steps?.length ? `\n\n${cat.steps.map((s, i) => `**${i + 1}.** ${s}`).join('\n')}` : ''));
  const list = cat.commands.map((n) => COMMANDS[n]).filter(Boolean).map((c) => `\`/${c.name}\` : ${c.summary}`).join('\n');
  if (list) embed.addFields({ name: 'Commandes', value: list.slice(0, 1024) });
  embed.setFooter({ text: 'Détail d\'une commande : /aide commande:<nom>' });
  return embed;
}

function commandEmbed(name: string) {
  const c = COMMANDS[name];
  const embed = new EmbedBuilder()
    .setColor(TOURNAMENT_CONFIG.COLORS.PRIMARY)
    .setTitle(`/${c.name}`)
    .setDescription(c.summary)
    .addFields({ name: 'Qui', value: c.who, inline: true });
  if (c.options?.length) embed.addFields({ name: 'Options (* = obligatoire)', value: c.options.map((o) => `• ${o}`).join('\n').slice(0, 1024) });
  if (c.example) embed.addFields({ name: 'Exemple', value: `\`${c.example}\`` });
  if (c.tips?.length) embed.addFields({ name: 'Bon à savoir', value: c.tips.map((t) => `• ${t}`).join('\n').slice(0, 1024) });
  return embed;
}

export async function autocomplete(interaction: AutocompleteInteraction) {
  const q = String(interaction.options.getFocused() || '').toLowerCase().replace(/^\//, '');
  const admin = isLeagueAdmin(interaction.member);
  const choices = Object.values(COMMANDS)
    .filter((c) => admin || !isAdminCommand(c.name))
    .filter((c) => c.name.includes(q) || c.summary.toLowerCase().includes(q))
    .slice(0, 25)
    .map((c) => ({ name: `/${c.name}`.slice(0, 100), value: c.name }));
  await interaction.respond(choices).catch(() => null);
}

export async function execute(interaction: ChatInputCommandInteraction) {
  const admin = isLeagueAdmin(interaction.member);
  const wanted = interaction.options.getString('commande')?.trim().replace(/^\//, '').toLowerCase();

  if (interaction.options.getBoolean('publier')) {
    if (!admin) {
      await interaction.reply({ content: '❌ Seuls les admins peuvent publier le guide.', flags: MessageFlags.Ephemeral });
      return;
    }
    // Message public : le menu, à son tour, répond à chacun en privé
    await interaction.reply({ embeds: [overviewEmbed(true).setFooter({ text: 'Le menu t\'ouvre le guide en privé. Les parties admin restent réservées aux admins.' })], components: [menu(true)] });
    return;
  }

  if (wanted) {
    const found = COMMANDS[wanted] || Object.values(COMMANDS).find((c) => c.name.startsWith(wanted));
    if (!found || (!admin && isAdminCommand(found.name))) {
      await interaction.reply({ content: `❌ Pas de fiche pour « ${wanted} ». Lance \`/aide\` pour voir le guide.`, flags: MessageFlags.Ephemeral });
      return;
    }
    await interaction.reply({ embeds: [commandEmbed(found.name)], flags: MessageFlags.Ephemeral });
    return;
  }

  await interaction.reply({ embeds: [overviewEmbed(admin)], components: [menu(admin)], flags: MessageFlags.Ephemeral });
}

/** Menu des catégories (sur un /aide privé ou sur le guide publié). */
export async function handleHelpMenu(interaction: StringSelectMenuInteraction) {
  const admin = isLeagueAdmin(interaction.member);
  const cat = CATEGORIES.find((c) => c.id === interaction.values[0]);
  const isPrivate = interaction.message.flags.has(MessageFlags.Ephemeral);

  if (!cat || (cat.adminOnly && !admin)) {
    await interaction.reply({ content: '❌ Cette partie du guide est réservée aux admins.', flags: MessageFlags.Ephemeral });
    return;
  }
  if (isPrivate) await interaction.update({ embeds: [categoryEmbed(cat)], components: [menu(admin, cat.id)] });
  else await interaction.reply({ embeds: [categoryEmbed(cat)], components: [menu(admin, cat.id)], flags: MessageFlags.Ephemeral });
}
