import { t } from './i18n';

// Rangs classés de Paladins (même liste que le serveur, src/league/ranks.ts)
const TIERS = ['bronze', 'silver', 'gold', 'platinum', 'diamond'] as const;
export const RANKS: string[] = [...TIERS.flatMap((tier) => [5, 4, 3, 2, 1].map((d) => `${tier}-${d}`)), 'master', 'grandmaster'];

const ROMAN: Record<string, string> = { '1': 'I', '2': 'II', '3': 'III', '4': 'IV', '5': 'V' };
const TIER_LABELS = (): Record<string, string> => ({
  bronze: t('Bronze'), silver: t('Argent'), gold: t('Or'), platinum: t('Platine'), diamond: t('Diamant'), master: t('Maître'), grandmaster: t('Grand Maître')
});

export const rankTier = (code: string) => code.split('-')[0];

export function rankLabel(code: string | null | undefined): string {
  if (!code || !RANKS.includes(code)) return t('Non renseigné');
  const [tier, div] = code.split('-');
  return div ? `${TIER_LABELS()[tier]} ${ROMAN[div]}` : TIER_LABELS()[tier];
}

/** Lien vers la recherche PaladinsCat pour un pseudo (stats détaillées du joueur). */
export const paladinsCatUrl = (ign: string) => `https://paladinscat.com/search?q=${encodeURIComponent(ign)}`;
