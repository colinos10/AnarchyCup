import {
  ChannelType,
  PermissionFlagsBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  type Client,
  type Guild,
  type Role
} from 'discord.js';
import { pool } from '../db/index.js';
import { TOURNAMENT_CONFIG } from '../config/constants.js';
import { LoggerService } from './logger.js';

// ==========================================
// 🔄 Synchronisation site → Discord
// Ce que le site change (création d'équipe, roster, capitaine) est reporté sur le serveur Discord :
// rôle d'équipe, catégorie privée avec salons texte/vocal, rôles Joueur/Capitaine, MP.
// Toutes les fonctions sont « best effort » : une erreur Discord est journalisée,
// jamais remontée au site (la base reste la référence).
// ==========================================

// Mêmes rôles que /create-team
export const CAPTAIN_ROLE_ID = process.env.CAPTAIN_ROLE_ID || '1547995487276367974';
export const PLAYER_ROLE_ID = process.env.PLAYER_ROLE_ID || '1547995519434100877';

let client: Client | null = null;
export function setDiscordSyncClient(c: Client) {
  client = c;
}
export function discordClient(): Client | null {
  return client;
}

async function getGuild(): Promise<Guild | null> {
  if (!client || !process.env.GUILD_ID) return null;
  return client.guilds.fetch(process.env.GUILD_ID).catch(() => null);
}

async function teamRow(tag: string) {
  if (!pool) return null;
  const res = await pool.query<{ id: string; name: string; tag: string; discord_role_id: string | null; discord_voice_id: string | null }>(
    `select id, name, tag, discord_role_id, discord_voice_id from public.teams where tag = $1 and disbanded_at is null`,
    [tag.toUpperCase()]
  );
  return res.rows[0] || null;
}

async function findTeamRole(guild: Guild, team: { name: string; discord_role_id: string | null }): Promise<Role | null> {
  await guild.roles.fetch().catch(() => null);
  if (team.discord_role_id) {
    const byId = guild.roles.cache.get(team.discord_role_id);
    if (byId) return byId;
  }
  return guild.roles.cache.find((r) => r.name.toLowerCase() === `team ${team.name}`.toLowerCase()) || null;
}

/**
 * Crée (si besoin) le rôle et la catégorie privée d'une équipe, comme /create-team.
 * Appelé après une création d'équipe depuis le site.
 */
export async function ensureTeamOnDiscord(tag: string): Promise<void> {
  try {
    const guild = await getGuild();
    const team = await teamRow(tag);
    if (!guild || !team) return;

    let role = await findTeamRole(guild, team);
    if (!role) {
      role = await guild.roles.create({
        name: `Team ${team.name}`,
        color: 0xe67e22,
        hoist: true,
        mentionable: true,
        reason: `Équipe [${team.tag}] créée sur le site`
      });
    }

    await guild.channels.fetch().catch(() => null);
    const categoryName = `🛡️ TEAM ${team.name.toUpperCase()}`;
    let category = guild.channels.cache.find((c) => c.type === ChannelType.GuildCategory && c.name === categoryName);
    let voiceId = team.discord_voice_id;

    if (!category) {
      const botId = guild.members.me?.id;
      category = await guild.channels.create({
        name: categoryName,
        type: ChannelType.GuildCategory,
        permissionOverwrites: [
          { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
          {
            id: role.id,
            allow: [
              PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory,
              PermissionFlagsBits.Connect, PermissionFlagsBits.Speak, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks
            ]
          },
          ...(botId ? [{
            id: botId,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageMessages]
          }] : [])
        ]
      });
      const slug = team.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || team.tag.toLowerCase();
      await guild.channels.create({ name: `💬-${slug}-team`, type: ChannelType.GuildText, parent: category.id });
      const voice = await guild.channels.create({ name: `🔊 Team ${team.name}`, type: ChannelType.GuildVoice, parent: category.id });
      voiceId = voice.id;
    }

    await pool!.query(`update public.teams set discord_role_id = $2, discord_voice_id = coalesce($3, discord_voice_id) where id = $1`, [team.id, role.id, voiceId]);
    await syncTeamRoles(tag);
    LoggerService.info(`Équipe [${team.tag}] créée sur Discord depuis le site`, 'DISCORD_SYNC');
  } catch (err: any) {
    LoggerService.warn(`Création Discord de [${tag}] impossible : ${err.message}`, 'DISCORD_SYNC');
  }
}

/**
 * Aligne les rôles Discord sur le roster en base :
 * rôle d'équipe + Joueur pour chaque membre, Capitaine pour le capitaine,
 * retrait du rôle d'équipe (et Capitaine) à ceux qui ne sont plus dans l'équipe.
 */
export async function syncTeamRoles(tag: string, removedDiscordIds: string[] = []): Promise<void> {
  try {
    const guild = await getGuild();
    const team = await teamRow(tag);
    if (!guild || !team) return;
    const role = await findTeamRole(guild, team);

    const roster = await pool!.query<{ discord_id: string; is_captain: boolean }>(
      `select p.discord_id, (t.captain_id = p.id) as is_captain
       from public.roster_entries re
       join public.profiles p on p.id = re.profile_id
       join public.teams t on t.id = re.team_id
       join public.seasons s on s.id = re.season_id
       where t.id = $1 and re.left_at is null and p.discord_id is not null
         and s.status not in ('draft', 'finished')`,
      [team.id]
    );

    for (const r of roster.rows) {
      const member = await guild.members.fetch(r.discord_id).catch(() => null);
      if (!member) continue;
      const add = [PLAYER_ROLE_ID, ...(role ? [role.id] : []), ...(r.is_captain ? [CAPTAIN_ROLE_ID] : [])]
        .filter((id) => !member.roles.cache.has(id) && guild.roles.cache.has(id));
      if (add.length) await member.roles.add(add, `Roster [${team.tag}] mis à jour sur le site`).catch(() => null);
      if (!r.is_captain && member.roles.cache.has(CAPTAIN_ROLE_ID)) {
        await member.roles.remove(CAPTAIN_ROLE_ID, 'N\'est plus capitaine').catch(() => null);
      }
      const nick = `[${team.tag}] ${member.displayName.replace(/^\[.*?\]\s*/, '')}`.slice(0, 32);
      if (member.manageable && member.nickname !== nick) await member.setNickname(nick).catch(() => null);
    }

    for (const id of removedDiscordIds) {
      const member = await guild.members.fetch(id).catch(() => null);
      if (!member) continue;
      const remove = [...(role ? [role.id] : []), CAPTAIN_ROLE_ID].filter((rid) => member.roles.cache.has(rid));
      if (remove.length) await member.roles.remove(remove, `A quitté [${team.tag}]`).catch(() => null);
      if (member.manageable && member.nickname?.startsWith(`[${team.tag}]`)) {
        await member.setNickname(member.nickname.replace(/^\[.*?\]\s*/, '') || null).catch(() => null);
      }
    }
  } catch (err: any) {
    LoggerService.warn(`Synchro des rôles de [${tag}] impossible : ${err.message}`, 'DISCORD_SYNC');
  }
}

/** Dissolution depuis le site : retire le rôle et supprime la catégorie de l'équipe. */
export async function removeTeamFromDiscord(team: { tag: string; name: string; discordRoleId: string | null }, memberIds: string[]): Promise<void> {
  try {
    const guild = await getGuild();
    if (!guild) return;
    await syncTeamRolesForRemoval(guild, team, memberIds);
    const role = await findTeamRole(guild, { name: team.name, discord_role_id: team.discordRoleId });
    await guild.channels.fetch().catch(() => null);
    const category = guild.channels.cache.find((c) => c.type === ChannelType.GuildCategory && c.name === `🛡️ TEAM ${team.name.toUpperCase()}`);
    if (category) {
      for (const child of guild.channels.cache.filter((c) => 'parentId' in c && c.parentId === category.id).values()) {
        await child.delete(`Équipe [${team.tag}] dissoute sur le site`).catch(() => null);
      }
      await category.delete(`Équipe [${team.tag}] dissoute sur le site`).catch(() => null);
    }
    if (role) await role.delete(`Équipe [${team.tag}] dissoute sur le site`).catch(() => null);
    LoggerService.info(`Équipe [${team.tag}] retirée de Discord (dissoute sur le site)`, 'DISCORD_SYNC');
  } catch (err: any) {
    LoggerService.warn(`Suppression Discord de [${team.tag}] impossible : ${err.message}`, 'DISCORD_SYNC');
  }
}

async function syncTeamRolesForRemoval(guild: Guild, team: { tag: string }, memberIds: string[]) {
  for (const id of memberIds) {
    const member = await guild.members.fetch(id).catch(() => null);
    if (!member) continue;
    if (member.roles.cache.has(CAPTAIN_ROLE_ID)) await member.roles.remove(CAPTAIN_ROLE_ID).catch(() => null);
    if (member.manageable && member.nickname?.startsWith(`[${team.tag}]`)) {
      await member.setNickname(member.nickname.replace(/^\[.*?\]\s*/, '') || null).catch(() => null);
    }
  }
}

/** Message privé simple (invitation, résultat…). */
export async function sendDm(discordId: string, content: string, embed?: EmbedBuilder): Promise<boolean> {
  try {
    if (!client) return false;
    const user = await client.users.fetch(discordId);
    await user.send({ content, embeds: embed ? [embed] : [] });
    return true;
  } catch {
    return false; // MP fermés : le site affiche quand même la notification
  }
}

/** MP au capitaine adverse avec les boutons Confirmer / Contester (mêmes boutons que /resultat). */
export async function sendReportToOpponent(options: {
  discordId: string; reportId: string; title: string; description: string; screenshots: string[];
}): Promise<boolean> {
  try {
    if (!client) return false;
    const user = await client.users.fetch(options.discordId);
    const embed = new EmbedBuilder()
      .setColor(TOURNAMENT_CONFIG.COLORS.WARNING)
      .setTitle(options.title)
      .setDescription(`${options.description}\n\n**Captures :** ${options.screenshots.map((u, i) => `[manche ${i + 1}](${u})`).join(' · ')}`)
      .setImage(options.screenshots[0] || null)
      .setFooter({ text: 'Score déclaré sur le site · tu peux aussi répondre depuis le site, page « Mon équipe »' });
    const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`league_confirm_${options.reportId}`).setLabel('Confirmer le score').setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`league_dispute_${options.reportId}`).setLabel('Contester').setEmoji('⚠️').setStyle(ButtonStyle.Danger)
    );
    await user.send({ content: 'Le capitaine adverse a déclaré le score de votre match :', embeds: [embed], components: [buttons] });
    return true;
  } catch {
    return false;
  }
}
