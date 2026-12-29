import 'dotenv/config'; // Charge .env immédiatement avant les imports suivants
import { Client, GatewayIntentBits, Events, Guild } from 'discord.js';

// Import de toutes les commandes Slash
import * as adminPanel from './commands/admin-panel.js';
import * as bracket from './commands/bracket.js';
import * as createTeam from './commands/create-team.js';
import * as deleteTeam from './commands/delete-team.js';
import * as draft from './commands/draft.js';
import * as forfeit from './commands/forfeit.js';
import * as linkIgn from './commands/link-ign.js';
import * as matchs from './commands/matchs.js';
import * as prediction from './commands/prediction.js';
import * as roster from './commands/roster.js';
import * as sendRules from './commands/send-rules.js';
import * as statsSetup from './commands/stats-setup.js';
import * as teamManagement from './commands/team-management.js';
import * as veto from './commands/veto.js';
import * as ligue from './commands/ligue.js';
import * as resultat from './commands/resultat.js';
import * as classement from './commands/classement.js';
import * as calendrier from './commands/calendrier.js';
import * as tirage from './commands/tirage.js';

// Import des Événements & Services
import { onReady } from './events/ready.js';
import { onInteraction } from './events/interactionCreate.js';
import { updateServerStats } from './services/stats.service.js';
import { LoggerService } from './services/logger.js';
import { startOverlayServer } from './services/overlay.service.js';
import { startChallongeTracker } from './services/challonge-tracker.service.js';
import { setDraftDiscordClient } from './services/draft.service.js';
import { setDiscordSyncClient } from './services/discord-sync.service.js';
import { startMatchDay } from './services/match-day.service.js';
import { teamsService } from './services/teams.service.js';
import { playerService } from './services/player.service.js';

if (!process.env.DISCORD_TOKEN) {
  console.error('\x1b[31m[FATAL] La variable DISCORD_TOKEN est absente du fichier .env\x1b[0m');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates
  ]
});

// Liste exhaustive des commandes
const commandList = [
  adminPanel,
  bracket,
  createTeam,
  deleteTeam,
  draft,
  forfeit,
  linkIgn,
  matchs,
  prediction,
  roster,
  sendRules,
  statsSetup,
  teamManagement,
  veto,
  ligue,
  resultat,
  classement,
  calendrier,
  tirage
];

const commandsMap = new Map<string, any>();

commandList.forEach((cmd: any) => {
  if (cmd?.data?.name) {
    commandsMap.set(cmd.data.name, cmd);
  }
});

// ⏳ Système anti-spam (Debounce) pour respecter le rate-limit Discord (2 renommages / 10 min)
const statsUpdateTimers = new Map<string, NodeJS.Timeout>();

export function scheduleServerStatsUpdate(guild: Guild, delayMs = 60_000) {
  if (!guild) return;
  if (statsUpdateTimers.has(guild.id)) return;

  const timer = setTimeout(async () => {
    statsUpdateTimers.delete(guild.id);
    await updateServerStats(guild).catch(() => null);
  }, delayMs);

  statsUpdateTimers.set(guild.id, timer);
}

// Initialisation au démarrage
client.once(Events.ClientReady, async (readyClient) => {
  LoggerService.init(readyClient);

  // 🛡️ Transmission de l'instance Discord au service de Draft
  // (le fournisseur de rosters est branché dans overlay.service.ts)
  setDraftDiscordClient(readyClient);
  setDiscordSyncClient(readyClient);
  startMatchDay(readyClient);

  const slashData = commandList
    .filter((c: any) => c?.data && typeof c.data.toJSON === 'function')
    .map((c: any) => c.data.toJSON());

  await onReady(readyClient, slashData);

  // Serveur Web pour l'overlay OBS & Twitch
  startOverlayServer();

  // Suivi automatique des résultats Challonge
  startChallongeTracker(readyClient);

  // Mise à jour initiale des statistiques
  setTimeout(() => {
    readyClient.guilds.cache.forEach(guild => {
      updateServerStats(guild).catch(() => null);
    });
  }, 5_000);

  // Actualisation périodique toutes les 10 minutes
  setInterval(() => {
    readyClient.guilds.cache.forEach(guild => {
      updateServerStats(guild).catch(() => null);
    });
  }, 10 * 60 * 1000);
});

// Routage des interactions
client.on(Events.InteractionCreate, async (interaction) => {
  try {
    await onInteraction(interaction, commandsMap);
  } catch (error) {
    LoggerService.error("Erreur lors de l'exécution d'une interaction", error, 'INTERACTION');
  }
});

// Événements membres & vocaux avec temporisation
client.on(Events.GuildMemberAdd, (member) => {
  scheduleServerStatsUpdate(member.guild);
});

client.on(Events.GuildMemberRemove, (member) => {
  scheduleServerStatsUpdate(member.guild);
});

client.on(Events.VoiceStateUpdate, (oldState, newState) => {
  if (oldState.channelId !== newState.channelId) {
    const guild = newState.guild || oldState.guild;
    if (guild) scheduleServerStatsUpdate(guild);
  }
});

// Capture globale des exceptions
process.on('unhandledRejection', (reason) => {
  LoggerService.error('Rejet de promesse non géré', reason, 'PROCESS');
});

process.on('uncaughtException', (error) => {
  LoggerService.error('Exception non capturée', error, 'PROCESS');
});

// Chargement des équipes et joueurs depuis la base AVANT de se connecter à Discord :
// aucune commande ne peut arriver tant que les données ne sont pas prêtes.
(async () => {
  try {
    await teamsService.init();
    await playerService.init();
  } catch (err: any) {
    console.error('\x1b[31m[FATAL] Impossible de charger les données de la ligue depuis la base :\x1b[0m', err.message);
    console.error('Vérifie DATABASE_URL dans le .env, et lance « npm run db:migrate » si les tables n\'existent pas.');
    process.exit(1);
  }

  await client.login(process.env.DISCORD_TOKEN);
})();