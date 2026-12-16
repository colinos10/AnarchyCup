// ==========================================
// 🏆 Classement d'une division
// Victoire 3 pts, défaite ou forfait 0 pt. Départage, dans l'ordre :
//   1. confrontation directe (points entre les équipes à égalité)
//   2. différence de manches
//   3. différence de points de capture
//   4. sinon : égalité signalée (Bo1 d'appui ou tirage au sort par les admins)
// ==========================================

export interface StandingTeam {
  teamId: string;
  name: string;
  tag: string;
}

export interface FinishedMatch {
  teamA: string;
  teamB: string;
  scoreA: number;
  scoreB: number;
  winner: string;
  captureDiffA: number; // points de capture A - B sur tout le match (0 si inconnu)
}

export interface StandingRow extends StandingTeam {
  rank: number;
  played: number;
  wins: number;
  losses: number;
  points: number;
  gamesWon: number;
  gamesLost: number;
  gameDiff: number;
  captureDiff: number;
  tiedWith: string[]; // tags des équipes encore à égalité parfaite après tous les départages
}

export function computeStandings(teams: StandingTeam[], matches: FinishedMatch[]): StandingRow[] {
  const rows = new Map<string, StandingRow>();
  for (const t of teams) {
    rows.set(t.teamId, {
      ...t, rank: 0, played: 0, wins: 0, losses: 0, points: 0,
      gamesWon: 0, gamesLost: 0, gameDiff: 0, captureDiff: 0, tiedWith: []
    });
  }

  for (const m of matches) {
    const a = rows.get(m.teamA);
    const b = rows.get(m.teamB);
    if (!a || !b) continue;
    a.played++; b.played++;
    a.gamesWon += m.scoreA; a.gamesLost += m.scoreB;
    b.gamesWon += m.scoreB; b.gamesLost += m.scoreA;
    a.captureDiff += m.captureDiffA; b.captureDiff -= m.captureDiffA;
    if (m.winner === m.teamA) { a.wins++; a.points += 3; b.losses++; }
    else if (m.winner === m.teamB) { b.wins++; b.points += 3; a.losses++; }
  }
  for (const r of rows.values()) r.gameDiff = r.gamesWon - r.gamesLost;

  // Tri par points, puis départage groupe par groupe
  const byPoints = [...rows.values()].sort((x, y) => y.points - x.points);
  const ordered: StandingRow[] = [];
  let i = 0;
  while (i < byPoints.length) {
    let j = i;
    while (j < byPoints.length && byPoints[j].points === byPoints[i].points) j++;
    ordered.push(...breakTie(byPoints.slice(i, j), matches));
    i = j;
  }

  // Rangs (égalité parfaite = même rang) et équipes encore liées
  const key = (r: StandingRow, h2h: Map<string, number>) =>
    `${r.points}|${h2h.get(r.teamId) ?? 0}|${r.gameDiff}|${r.captureDiff}`;
  for (let k = 0; k < ordered.length; k++) {
    const group = ordered.filter((r) => r.points === ordered[k].points);
    const h2h = headToHeadPoints(group, matches);
    const same = group.filter((r) => key(r, h2h) === key(ordered[k], h2h));
    ordered[k].tiedWith = same.filter((r) => r.teamId !== ordered[k].teamId).map((r) => r.tag);
    const first = ordered.findIndex((r) => same.includes(r));
    ordered[k].rank = first + 1;
  }
  return ordered;
}

function headToHeadPoints(group: StandingRow[], matches: FinishedMatch[]): Map<string, number> {
  const ids = new Set(group.map((r) => r.teamId));
  const pts = new Map<string, number>(group.map((r) => [r.teamId, 0]));
  for (const m of matches) {
    if (ids.has(m.teamA) && ids.has(m.teamB) && pts.has(m.winner)) {
      pts.set(m.winner, (pts.get(m.winner) ?? 0) + 3);
    }
  }
  return pts;
}

function breakTie(group: StandingRow[], matches: FinishedMatch[]): StandingRow[] {
  if (group.length < 2) return group;
  const h2h = headToHeadPoints(group, matches);
  return [...group].sort((x, y) =>
    (h2h.get(y.teamId)! - h2h.get(x.teamId)!) ||
    (y.gameDiff - x.gameDiff) ||
    (y.captureDiff - x.captureDiff) ||
    x.tag.localeCompare(y.tag)
  );
}
