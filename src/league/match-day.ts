import crypto from 'crypto';
import { PALADINS_MAPS, CHAMPION_NAMES } from '../services/draft.service.js';

// ==========================================
// 📅 Jour de match : règles pures (testables sans Discord ni base)
// ==========================================

export const CHECKIN_OPEN_MIN = 30;     // le check-in ouvre 30 min avant le match
export const CHECKIN_CLOSE_MIN = 15;    // et ferme 15 min avant
export const MIN_CHECKIN_MIN = 10;      // si le bot ouvre en retard, on laisse au moins 10 min
export const THREAD_HOURS = Math.max(1, Number(process.env.MATCH_THREAD_HOURS) || 24);

const MIN = 60_000;

/** Cartes Siège tirées au sort. Remplaçable par LEAGUE_MAP_POOL="Carte 1,Carte 2,…". */
export function mapPool(): string[] {
  const custom = (process.env.LEAGUE_MAP_POOL || '').split(',').map((s) => s.trim()).filter(Boolean);
  return custom.length >= 3 ? custom : [...PALADINS_MAPS];
}

/** Champions pouvant être bannis par le bot (sans doublons). */
export function championPool(): string[] {
  return [...new Set(CHAMPION_NAMES)];
}

export type Rand = (max: number) => number;
export const secureRand: Rand = (max) => crypto.randomInt(max);

function pick<T>(list: T[], rand: Rand): T {
  return list[rand(list.length)];
}

export interface DrawInput {
  maps: string[];
  usedMaps: string[];
  champions: string[];
  teamAId: string;
  teamBId: string;
  /** Vainqueur de la manche précédente (null pour la manche 1). */
  previousWinnerId: string | null;
  rand?: Rand;
}

export interface DrawResult { map: string; bans: [string, string]; firstBanTeamId: string }

/**
 * Tirage d'une manche :
 *  - une carte pas encore jouée dans la série,
 *  - deux champions bannis par le bot,
 *  - l'équipe qui bannit en premier : tirée au sort en manche 1, puis le perdant de la manche précédente.
 */
export function drawGame(input: DrawInput): DrawResult {
  const rand = input.rand || secureRand;
  const available = input.maps.filter((m) => !input.usedMaps.includes(m));
  if (!available.length) throw new Error('Plus aucune carte disponible pour cette série.');
  const map = pick(available, rand);

  const champs = [...input.champions];
  const first = champs.splice(rand(champs.length), 1)[0];
  const second = champs[rand(champs.length)];

  let firstBanTeamId: string;
  if (!input.previousWinnerId) firstBanTeamId = rand(2) === 0 ? input.teamAId : input.teamBId;
  else firstBanTeamId = input.previousWinnerId === input.teamAId ? input.teamBId : input.teamAId;

  return { map, bans: [first, second], firstBanTeamId };
}

export interface SeriesGame { winnerTeamId: string | null }

/** Manches gagnées et vainqueur de la série (null tant qu'elle n'est pas finie). */
export function seriesState(games: SeriesGame[], bestOf: number, teamAId: string, teamBId: string) {
  const toWin = Math.floor(bestOf / 2) + 1;
  const winsA = games.filter((g) => g.winnerTeamId === teamAId).length;
  const winsB = games.filter((g) => g.winnerTeamId === teamBId).length;
  const winnerId = winsA >= toWin ? teamAId : winsB >= toWin ? teamBId : null;
  const pending = games.find((g) => !g.winnerTeamId) ? games.findIndex((g) => !g.winnerTeamId) + 1 : null;
  return { toWin, winsA, winsB, winnerId, pendingGame: pending };
}

export interface DayMatch {
  scheduledAt: Date;
  status: string;
  threadId: string | null;
  checkinOpenedAt: Date | null;
  checkinClosedAt: Date | null;
}

export type DayAction = 'thread' | 'open_checkin' | 'close_checkin';

/** Ce que le bot doit faire maintenant pour ce match (appelé chaque minute). */
export function dueActions(m: DayMatch, now: Date, threadHours = THREAD_HOURS): DayAction[] {
  const t = m.scheduledAt.getTime();
  const n = now.getTime();
  const actions: DayAction[] = [];
  const late = n > t + 3 * 60 * MIN;
  if (late) return actions;

  if (!m.threadId && n >= t - threadHours * 60 * MIN) actions.push('thread');

  const opened = m.checkinOpenedAt?.getTime() ?? null;
  if (m.status === 'scheduled' && opened === null && n >= t - CHECKIN_OPEN_MIN * MIN && n < t + 60 * MIN) {
    actions.push('open_checkin');
  }
  const openedAt = opened ?? (actions.includes('open_checkin') ? n : null);
  if (openedAt !== null && !m.checkinClosedAt) {
    const closeAt = Math.max(t - CHECKIN_CLOSE_MIN * MIN, openedAt + MIN_CHECKIN_MIN * MIN);
    if (n >= closeAt) actions.push('close_checkin');
  }
  return actions;
}

// ------------------------------------------
// POV : liens VDO.Ninja (partage d'écran du joueur → source navigateur OBS du caster)
// Les identifiants de flux sont dérivés d'un secret propre au match : impossibles à deviner,
// et différents à chaque match.
// ------------------------------------------
export function povStreamId(secret: string, discordId: string): string {
  return 'ac' + crypto.createHmac('sha256', secret).update(discordId).digest('hex').slice(0, 18);
}

export function povPushUrl(streamId: string, label: string): string {
  const params = new URLSearchParams({ push: streamId, label: label.slice(0, 30), quality: '1' });
  return `https://vdo.ninja/?${params}&screenshare&screenaudio=0`;
}

export function povViewUrl(streamId: string): string {
  return `https://vdo.ninja/?view=${streamId}&videobitrate=6000&scale=100`;
}
