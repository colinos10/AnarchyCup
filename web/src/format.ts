import { t, locale } from './i18n';

const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(kind: 'day' | 'time' | 'short') {
  const key = `${locale()}|${kind}`;
  if (!cache.has(key)) {
    const opts: Intl.DateTimeFormatOptions =
      kind === 'day' ? { weekday: 'long', day: 'numeric', month: 'long' }
        : kind === 'time' ? { hour: '2-digit', minute: '2-digit' }
          : { weekday: 'short', day: '2-digit', month: '2-digit' };
    cache.set(key, new Intl.DateTimeFormat(locale(), { timeZone: 'Europe/Paris', ...opts }));
  }
  return cache.get(key)!;
}

export const fmtDay = (iso: string | null) => (iso ? fmt('day').format(new Date(iso)) : t('Date à fixer'));
export const fmtTime = (iso: string | null) => {
  if (!iso) return '';
  const s = fmt('time').format(new Date(iso));
  return locale().startsWith('fr') ? s.replace(':', 'h') : s;
};
export const fmtShort = (iso: string | null) => (iso ? fmt('short').format(new Date(iso)) : t('À fixer'));

// Libellés : calculés à chaque lecture, pour suivre la langue choisie
const labels = (map: Record<string, string>) => new Proxy(map, { get: (m, k: string) => (k in m ? t(m[k]) : undefined) });

export const ROLE_LABELS: Record<string, string> = labels({
  FRONTLINE: 'Tank', DAMAGE: 'Dégâts', FLANK: 'Flanc', SUPPORT: 'Soin', FLEX: 'Flex'
});

export const SEASON_STATUS: Record<string, string> = labels({
  draft: 'En préparation',
  registration: 'Inscriptions ouvertes',
  seeding: 'Matchs de placement',
  division: 'Phase de division',
  playoffs: 'Playoffs',
  barrages: 'Barrages',
  finished: 'Saison terminée'
});

export const MATCH_STATUS: Record<string, string> = labels({
  scheduled: 'À venir', checkin: 'Check-in', live: 'En cours', reported: 'Score à confirmer',
  disputed: 'En litige', confirmed: 'Terminé', forfeit: 'Forfait', postponed: 'Reporté', cancelled: 'Annulé'
});

export const isFinished = (status: string) => status === 'confirmed' || status === 'forfeit';
export const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** Noms de division venant de la base (« Division 1 ») dans la langue du site. */
export const divName = (name: string) => {
  const m = /^Division (\d+)$/.exec(name);
  return m ? t('Division {d}', { d: m[1] }) : name;
};

/** « Saison 1 » (nom en base) dans la langue du site. */
export const seasonName = (name: string) => {
  const m = /^Saison (\d+)$/.exec(name);
  return m ? t('Saison {n}', { n: m[1] }) : name;
};
