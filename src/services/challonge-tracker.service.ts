import { Client, EmbedBuilder, TextChannel } from 'discord.js';
import axios from 'axios';
import * as fs from 'fs';
import * as path from 'path';
import { LoggerService } from './logger.js';

// ID du salon Discord où envoyer les annonces automatiques
const ANNOUNCEMENT_CHANNEL_ID = process.env.CHALLONGE_ANNOUNCEMENT_CHANNEL_ID || '';

// Mémorisation des états pour éviter les doublons
const knownCompletedMatches = new Set<number>();
const announcedLiveMatches = new Set<number>();
let isFirstCheck = true;

// Variable de cooldown si rate-limited (429)
let rateLimitedUntil = 0;

/**
 * Charge les pseudos enregistrés dans data/players.json
 */
function getLocalPlayersMap(): Record<string, string> {
  try {
    const filePath = path.resolve(process.cwd(), 'data/players.json');
    if (fs.existsSync(filePath)) {
      const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      const map: Record<string, string> = {};
      if (Array.isArray(data)) {
        for (const p of data) {
          if (p.discordId && (p.ign || p.name)) map[p.discordId] = p.ign || p.name;
        }
      } else if (typeof data === 'object') {
        for (const [key, val] of Object.entries(data)) {
          map[key] = (val as any).ign || (val as any).name || (val as any).tag || String(val);
        }
      }
      return map;
    }
  } catch (e) {
    LoggerService.warn(`Lecture data/players.json ignorée : ${e}`, 'CHALLONGE');
  }
  return {};
}

/**
 * Charge les équipes locales sauvegardées (data/teams.json)
 */
function getLocalTeams(): any[] {
  try {
    const filePath = path.resolve(process.cwd(), 'data/teams.json');
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    }
  } catch (e) {
    LoggerService.warn(`Lecture data/teams.json ignorée : ${e}`, 'CHALLONGE');
  }
  return [];
}

/**
 * Formate la liste des joueurs d'une équipe donnée
 */
function formatTeamRoster(teamName: string, participantId: number, teams: any[], playersMap: Record<string, string>): string {
  const matchedTeam = teams.find(
    (t) =>
      t.challongeParticipantId === participantId ||
      (t.name && t.name.toLowerCase() === teamName.toLowerCase()) ||
      (t.tag && teamName.toLowerCase().includes(t.tag.toLowerCase()))
  );

  if (!matchedTeam) {
    return '*Composition non renseignée*';
  }

  if (Array.isArray(matchedTeam.members) && matchedTeam.members.length > 0) {
    return matchedTeam.members
      .map((m: any) => {
        const ign = playersMap[m.id] || m.tag || m.name || `<@${m.id}>`;
        return `${m.isCaptain ? '👑 ' : '• '}${ign}`;
      })
      .join('\n');
  }

  if (Array.isArray(matchedTeam.players) && matchedTeam.players.length > 0) {
    return matchedTeam.players.map((p: string) => `• ${p}`).join('\n');
  }

  return '*Composition non renseignée*';
}

/**
 * Récupère les stations/streams associés au tournoi
 */
// L'API v1 de Challonge n'a pas toujours les stations (404) : dans ce cas on arrête de les demander
let stationsUnavailable = false;

async function fetchChallongeStations(tournamentSlug: string, authHeader: string): Promise<Map<number, { name: string; streamUrl: string }>> {
  const stationMap = new Map<number, { name: string; streamUrl: string }>();
  if (stationsUnavailable) return stationMap;
  try {
    const cleanSlug = tournamentSlug.replace(/^https?:\/\/challonge\.com\/(?:[a-z]{2}\/)?/, '').replace(/\/$/, '');
    const res = await axios.get(`https://api.challonge.com/v1/tournaments/${cleanSlug}/stations.json`, {
      headers: { Authorization: authHeader }
    });

    if (Array.isArray(res.data)) {
      for (const item of res.data) {
        const st = item.station || item;
        if (st.assigned_match_id) {
          stationMap.set(st.assigned_match_id, {
            name: st.name || 'Station / Caster',
            streamUrl: st.stream_url || ''
          });
        }
      }
    }
  } catch (e: any) {
    // Les stations ne sont pas obligatoires
    if (e?.response?.status === 404) {
      stationsUnavailable = true;
      LoggerService.info('Stations Challonge non disponibles pour ce tournoi : fonction désactivée jusqu\'au prochain redémarrage.', 'CHALLONGE');
    } else {
      LoggerService.warn(`Stations non disponibles : ${e.message}`, 'CHALLONGE');
    }
  }
  return stationMap;
}

/**
 * Démarre la boucle de vérification automatique du tournoi Challonge.
 */
export function startChallongeTracker(client: Client, intervalMs = 120_000): void {
  const apiKey = process.env.CHALLONGE_API_KEY;
  const tournamentSlug = process.env.CHALLONGE_TOURNAMENT_ID || process.env.TOURNAMENT_URL;

  if (!apiKey || !tournamentSlug) {
    LoggerService.warn('CHALLONGE_API_KEY ou CHALLONGE_TOURNAMENT_ID manquant. Tracker Challonge désactivé.', 'CHALLONGE');
    return;
  }

  setTimeout(() => checkTournamentUpdates(client), 5000);
  setInterval(() => checkTournamentUpdates(client), intervalMs);

  LoggerService.info(`Système de Live Tracking Challonge démarré (Intervalle: ${intervalMs / 1000}s).`, 'CHALLONGE');
}

async function checkTournamentUpdates(client: Client): Promise<void> {
  const apiKey = process.env.CHALLONGE_API_KEY;
  const rawSlug = process.env.CHALLONGE_TOURNAMENT_ID || process.env.TOURNAMENT_URL;

  if (!apiKey || !rawSlug) return;

  const tournamentSlug = rawSlug.replace(/^https?:\/\/challonge\.com\/(?:[a-z]{2}\/)?/, '').replace(/\/$/, '');

  if (Date.now() < rateLimitedUntil) {
    return;
  }

  try {
    const authHeader = `Basic ${Buffer.from(`:${apiKey}`).toString('base64')}`;

    // Récupération Tournoi + Participants + Matchs
    const res = await axios.get(`https://api.challonge.com/v1/tournaments/${tournamentSlug}.json`, {
      headers: { Authorization: authHeader },
      params: {
        include_participants: 1,
        include_matches: 1
      }
    });

    const tournamentData = res.data?.tournament;
    if (!tournamentData) return;

    // Récupération des Stations / Casters assignés
    const stationMap = await fetchChallongeStations(tournamentSlug, authHeader);

    // Dictionnaire ID Participant -> Nom d'équipe
    const participantsMap = new Map<number, string>();
    const participants = tournamentData.participants || [];
    for (const p of participants) {
      participantsMap.set(p.participant.id, (p.participant.name || p.participant.display_name || '').trim());
    }

    const matches = (tournamentData.matches || []).map((m: any) => m.match);

    // Initialisation silencieuse au premier tour
    if (isFirstCheck) {
      matches.forEach((m: any) => {
        if (m.state === 'complete') knownCompletedMatches.add(m.id);
        if (m.state === 'open' && stationMap.has(m.id)) announcedLiveMatches.add(m.id);
      });
      isFirstCheck = false;
      return;
    }

    const channel = client.channels.cache.get(ANNOUNCEMENT_CHANNEL_ID) as TextChannel | undefined;
    const localTeams = getLocalTeams();
    const playersMap = getLocalPlayersMap();

    for (const match of matches) {
      const team1 = participantsMap.get(match.player1_id) || 'Équipe 1';
      const team2 = participantsMap.get(match.player2_id) || 'Équipe 2';
      const roundName = match.round > 0 ? `Round ${match.round}` : `Losers Round ${Math.abs(match.round)}`;
      const assignedStation = stationMap.get(match.id);

      // 🔴 1. ANNONCE MATCH EN COURS / EN DIRECT SUR UN STREAM
      if ((match.state === 'open' || match.state === 'pending') && assignedStation && !announcedLiveMatches.has(match.id)) {
        announcedLiveMatches.add(match.id);

        if (channel) {
          const liveEmbed = new EmbedBuilder()
            .setTitle(`🔴 MATCH EN DIRECT — ${roundName}`)
            .setColor(0xE74C3C)
            .setDescription(`**${team1}** affronte **${team2}** en ce moment !`)
            .addFields(
              {
                name: '🎙️ Caster / Stream',
                value: assignedStation.streamUrl
                  ? `[${assignedStation.name}](${assignedStation.streamUrl})`
                  : `**${assignedStation.name}**`,
                inline: false
              }
            )
            .setFooter({ text: 'Tournoi Challonge — Match en cours' })
            .setTimestamp();

          await channel.send({ embeds: [liveEmbed] }).catch((err) => {
            LoggerService.error('Erreur annonce match en direct', err, 'CHALLONGE');
          });
        }
      }

      // 🏆 2. ANNONCE FIN DE MATCH / RÉSULTAT
      if (match.state === 'complete' && !knownCompletedMatches.has(match.id)) {
        knownCompletedMatches.add(match.id);

        const winner = participantsMap.get(match.winner_id) || 'Vainqueur inconnu';
        const score = match.scores_csv ? match.scores_csv : 'Non renseigné';
        const roster1 = formatTeamRoster(team1, match.player1_id, localTeams, playersMap);
        const roster2 = formatTeamRoster(team2, match.player2_id, localTeams, playersMap);

        if (channel) {
          const fields: any[] = [
            { name: '🔥 Vainqueur', value: `🏅 **${winner}**`, inline: true },
            { name: '📊 Score', value: `\`${score}\``, inline: true }
          ];

          if (assignedStation) {
            fields.push({
              name: '🎙️ Retransmis par',
              value: assignedStation.streamUrl ? `[${assignedStation.name}](${assignedStation.streamUrl})` : assignedStation.name,
              inline: true
            });
          }

          fields.push(
            { name: '\u200B', value: '\u200B', inline: false },
            { name: `👥 Roster — ${team1}`, value: roster1, inline: true },
            { name: `👥 Roster — ${team2}`, value: roster2, inline: true }
          );

          const embed = new EmbedBuilder()
            .setTitle(`🏆 Résultat de Match — ${roundName}`)
            .setColor(0xF1C40F)
            .setDescription(`Le match opposant **${team1}** et **${team2}** est terminé !`)
            .addFields(fields)
            .setFooter({ text: 'Tournoi Challonge — Annonce automatique' })
            .setTimestamp();

          await channel.send({ embeds: [embed] }).catch((err) => {
            LoggerService.error('Erreur lors de l\'envoi du message de résultat', err, 'CHALLONGE');
          });
        }
      }
    }
  } catch (error: any) {
    if (error?.response?.status === 429) {
      rateLimitedUntil = Date.now() + 15 * 60 * 1000;
      LoggerService.warn('⚠️ Quota API Challonge dépassé (429). Mise en pause du tracker pendant 15 minutes.', 'CHALLONGE');
      return;
    }
    LoggerService.error('Erreur lors de la récupération des données Challonge', error?.response?.data || error?.message, 'CHALLONGE');
  }
}