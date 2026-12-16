import { Guild, VoiceBasedChannel } from 'discord.js';

// Configuration par défaut
export const statsConfig = {
  maxTeams: 16,
  minUpdateIntervalMs: 60_000 // ⏳ Minimum 1 minute entre deux mises à jour pour éviter le rate-limit de salon
};

// Verrou et temporisateurs par serveur
const lastUpdateMap = new Map<string, number>();
const pendingTimeoutMap = new Map<string, NodeJS.Timeout>();

export async function updateServerStats(guild: Guild): Promise<void> {
  if (!guild) return;

  const now = Date.now();
  const lastUpdate = lastUpdateMap.get(guild.id) || 0;
  const elapsed = now - lastUpdate;

  // Si une mise à jour a été faite trop récemment, on planifie l'exécution au lieu de la lancer immédiatement
  if (elapsed < statsConfig.minUpdateIntervalMs) {
    if (!pendingTimeoutMap.has(guild.id)) {
      const waitTime = statsConfig.minUpdateIntervalMs - elapsed;
      const timeout = setTimeout(() => {
        pendingTimeoutMap.delete(guild.id);
        updateServerStats(guild);
      }, waitTime);
      pendingTimeoutMap.set(guild.id, timeout);
    }
    return;
  }

  lastUpdateMap.set(guild.id, now);

  try {
    // 1. Calcul des membres sans aucune requête Gateway (Opcode 8)
    const totalMembers = guild.memberCount;
    const cachedBots = guild.members.cache.filter(m => m.user.bot).size;
    const humanCount = Math.max(0, totalMembers - cachedBots);

    // 2. Compte les rôles d'équipes (ex: "Team RVL")
    const teamCount = guild.roles.cache.filter(r => r.name.startsWith('Team ')).size;

    // 3. Compte les utilisateurs en vocal via le cache VoiceStates natif
    const inVoiceCount = guild.voiceStates.cache.filter(
      vs => vs.channelId !== null && !vs.member?.user?.bot
    ).size;

    // 4. Recherche ciblée des salons stats existants
    const memberChannel = guild.channels.cache.find(
      c => c.isVoiceBased() && c.name.startsWith('👥・Membres')
    ) as VoiceBasedChannel | undefined;

    const teamChannel = guild.channels.cache.find(
      c => c.isVoiceBased() && c.name.startsWith('🏆・Équipes')
    ) as VoiceBasedChannel | undefined;

    const voiceChannel = guild.channels.cache.find(
      c => c.isVoiceBased() && c.name.startsWith('🎙️・En vocal')
    ) as VoiceBasedChannel | undefined;

    // 5. Mise à jour conditionnelle avec protection contre les rejets
    const promises: Promise<any>[] = [];

    if (memberChannel) {
      const newName = `👥・Membres : ${humanCount}`;
      if (memberChannel.name !== newName) {
        promises.push(memberChannel.setName(newName).catch(err => {
          if (err.status !== 429) console.warn(`[STATS] Impossible de renommer ${memberChannel.name}:`, err.message);
        }));
      }
    }

    if (teamChannel) {
      const newName = `🏆・Équipes : ${teamCount}/${statsConfig.maxTeams}`;
      if (teamChannel.name !== newName) {
        promises.push(teamChannel.setName(newName).catch(err => {
          if (err.status !== 429) console.warn(`[STATS] Impossible de renommer ${teamChannel.name}:`, err.message);
        }));
      }
    }

    if (voiceChannel) {
      const newName = `🎙️・En vocal : ${inVoiceCount}`;
      if (voiceChannel.name !== newName) {
        promises.push(voiceChannel.setName(newName).catch(err => {
          if (err.status !== 429) console.warn(`[STATS] Impossible de renommer ${voiceChannel.name}:`, err.message);
        }));
      }
    }

    await Promise.allSettled(promises);
  } catch (error: any) {
    console.error('[STATS] Erreur mise à jour stats :', error?.message || error);
  }
}