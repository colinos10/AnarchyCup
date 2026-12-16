// ==========================================
// 📅 Calendrier « chacun rencontre chacun » (méthode du cercle)
// ==========================================

export interface Pairing {
  round: number;   // numéro de journée, à partir de 1
  teamA: string;
  teamB: string;
}

/**
 * Génère une ligue à matchs simples : chaque équipe affronte une fois chaque autre.
 * - n équipes → n-1 journées (n pair) ou n journées avec une équipe exempte (n impair).
 * - L'équipe « à gauche » (teamA) alterne d'une journée à l'autre pour équilibrer.
 */
export function roundRobin(teamIds: string[]): Pairing[] {
  const teams = [...new Set(teamIds)];
  if (teams.length < 2) return [];

  const BYE = '__exempt__';
  if (teams.length % 2 === 1) teams.push(BYE);

  const n = teams.length;
  const rounds = n - 1;
  const fixed = teams[0];
  let rotating = teams.slice(1);
  const pairings: Pairing[] = [];

  for (let r = 0; r < rounds; r++) {
    const lineup = [fixed, ...rotating];
    for (let i = 0; i < n / 2; i++) {
      const home = lineup[i];
      const away = lineup[n - 1 - i];
      if (home === BYE || away === BYE) continue;
      // Alternance : l'équipe fixe change de côté chaque journée, les autres selon leur position
      // (écart d'au plus 1 « équipe A » entre deux équipes quand le nombre d'équipes est pair)
      const swap = i === 0 ? r % 2 === 1 : i % 2 === 1;
      pairings.push({ round: r + 1, teamA: swap ? away : home, teamB: swap ? home : away });
    }
    // Rotation : le dernier passe en tête
    rotating = [rotating[rotating.length - 1], ...rotating.slice(0, -1)];
  }

  return pairings;
}

/**
 * Date de chaque journée : deux journées par week-end (samedi puis dimanche),
 * ou une journée par semaine.
 * `start` est la date de la journée 1 (format AAAA-MM-JJ).
 */
export function roundDates(start: string, rounds: number, rhythm: 'weekend' | 'hebdo'): string[] {
  const [y, m, d] = start.split('-').map(Number);
  const base = Date.UTC(y, m - 1, d);
  const dates: string[] = [];
  for (let r = 0; r < rounds; r++) {
    const offsetDays = rhythm === 'weekend' ? Math.floor(r / 2) * 7 + (r % 2) : r * 7;
    dates.push(new Date(base + offsetDays * 86_400_000).toISOString().slice(0, 10));
  }
  return dates;
}
