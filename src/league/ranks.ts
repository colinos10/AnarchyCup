// ==========================================
// 🏅 Rangs classés de Paladins, du plus bas au plus haut
// Code stocké en base : « gold-3 », « master », « grandmaster »…
// ==========================================
const TIERS = ['bronze', 'silver', 'gold', 'platinum', 'diamond'] as const;
const DIVS = [5, 4, 3, 2, 1];

export const RANKS: string[] = [
  ...TIERS.flatMap((t) => DIVS.map((d) => `${t}-${d}`)),
  'master',
  'grandmaster'
];

const TIER_LABELS: Record<string, string> = {
  bronze: 'Bronze', silver: 'Argent', gold: 'Or', platinum: 'Platine', diamond: 'Diamant', master: 'Maître', grandmaster: 'Grand Maître'
};
const ROMAN: Record<string, string> = { '1': 'I', '2': 'II', '3': 'III', '4': 'IV', '5': 'V' };

export const isRank = (code: unknown): code is string => typeof code === 'string' && RANKS.includes(code);

/** « Or III » */
export function rankLabel(code: string | null | undefined): string {
  if (!code || !isRank(code)) return 'Non renseigné';
  const [tier, div] = code.split('-');
  return div ? `${TIER_LABELS[tier]} ${ROMAN[div]}` : TIER_LABELS[tier];
}

/** Position (0 = Bronze V) pour trier ou comparer. */
export const rankIndex = (code: string | null | undefined) => (code && isRank(code) ? RANKS.indexOf(code) : -1);
