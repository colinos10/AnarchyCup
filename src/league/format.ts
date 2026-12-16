import type { LeagueMatch } from '../db/league-matches.repository.js';
import type { StandingRow } from './standings.js';
import { formatParis } from './time.js';

// ==========================================
// 🖋️ Mise en forme des matchs et classements pour Discord
// ==========================================

export const STATUS_LABELS: Record<string, string> = {
  scheduled: '🕒 À venir',
  checkin: '📋 Check-in',
  live: '🔴 En cours',
  reported: '⏳ Score à confirmer',
  disputed: '⚠️ En litige',
  confirmed: '✅ Terminé',
  forfeit: '🏳️ Forfait',
  postponed: '📆 Reporté',
  cancelled: '❌ Annulé'
};

export function matchLabel(m: LeagueMatch): string {
  const a = m.teamA ? `[${m.teamA.tag}]` : '?';
  const b = m.teamB ? `[${m.teamB.tag}]` : '?';
  const where = m.phase === 'division' ? `D${m.divisionTier ?? '?'} · J${m.round}` : `${m.phase} · tour ${m.round}`;
  return `${where} · ${a} vs ${b} · ${formatParis(m.scheduledAt)}`;
}

export function matchLine(m: LeagueMatch): string {
  const a = m.teamA ? `**[${m.teamA.tag}]**` : '?';
  const b = m.teamB ? `**[${m.teamB.tag}]**` : '?';
  const hasScore = m.scoreA !== null && m.scoreB !== null && ['confirmed', 'forfeit'].includes(m.status);
  const middle = hasScore ? `\`${m.scoreA} - ${m.scoreB}\`` : 'vs';
  const when = ['confirmed', 'forfeit'].includes(m.status) ? '' : ` · ${formatParis(m.scheduledAt)}`;
  const status = ['scheduled', 'confirmed'].includes(m.status) ? '' : ` · ${STATUS_LABELS[m.status] ?? m.status}`;
  return `${a} ${middle} ${b} · Bo${m.bestOf}${when}${status} · \`${m.shortId}\``;
}

function pad(text: string, width: number): string {
  const t = text.length > width ? text.slice(0, width - 1) + '…' : text;
  return t + ' '.repeat(Math.max(0, width - t.length));
}

function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

/**
 * Tableau du classement (bloc de code à chasse fixe).
 * Zones : 1-4 playoffs · 5e barrage · 6e relégation (sauf dans la dernière division).
 */
export function standingsTable(rows: StandingRow[], isLowestDivision: boolean): string {
  const lines = [`${pad('#', 3)}${pad('Équipe', 18)}${pad('J', 3)}${pad('V', 3)}${pad('D', 3)}${pad('Pts', 4)}${pad('±M', 4)}±C`];
  rows.forEach((r, index) => {
    const zone = index < 4 ? '🏅' : !isLowestDivision && index === 4 ? '⚠️' : !isLowestDivision && index === 5 ? '🔻' : '  ';
    const rank = r.tiedWith.length ? `${r.rank}=` : String(r.rank);
    lines.push(
      `${pad(rank, 3)}${pad(`[${r.tag}] ${r.name}`, 18)}${pad(String(r.played), 3)}${pad(String(r.wins), 3)}${pad(String(r.losses), 3)}${pad(String(r.points), 4)}${pad(signed(r.gameDiff), 4)}${signed(r.captureDiff)} ${zone}`
    );
  });
  return '```\n' + lines.join('\n') + '\n```';
}
