import { PermissionFlagsBits, type GuildMember, type APIInteractionGuildMember, type RepliableInteraction } from 'discord.js';
import { pool } from '../db/index.js';
import { LeagueError } from '../db/league.repository.js';

/** Répond proprement si la base de la ligue n'est pas configurée. Renvoie false dans ce cas. */
export async function ensureLeagueDb(interaction: RepliableInteraction): Promise<boolean> {
  if (pool) return true;
  const content = '❌ La base de la ligue n\'est pas configurée (DATABASE_URL manquant).';
  if (interaction.deferred || interaction.replied) await interaction.editReply(content);
  else await interaction.reply({ content, ephemeral: true });
  return false;
}

export function isLeagueAdmin(member: GuildMember | APIInteractionGuildMember | null): boolean {
  if (!member) return false;
  const perms = (member as GuildMember).permissions;
  if (perms && typeof perms !== 'string' && 'has' in perms) {
    return perms.has(PermissionFlagsBits.ManageGuild) || perms.has(PermissionFlagsBits.Administrator);
  }
  return false;
}

/** Message d'erreur affichable : les LeagueError telles quelles, le reste en générique. */
export function errorMessage(err: unknown): string {
  if (err instanceof LeagueError) return `❌ ${err.message}`;
  console.error('[LIGUE] Erreur inattendue :', err);
  return '❌ Une erreur est survenue. Réessaie, ou préviens un admin si ça continue.';
}
