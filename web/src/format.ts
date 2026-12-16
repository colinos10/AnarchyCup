const dateFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long' });
const timeFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
const shortFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', day: '2-digit', month: '2-digit' });

export const fmtDay = (iso: string | null) => (iso ? dateFmt.format(new Date(iso)) : 'Date à fixer');
export const fmtTime = (iso: string | null) => (iso ? timeFmt.format(new Date(iso)).replace(':', 'h') : '');
export const fmtShort = (iso: string | null) => (iso ? shortFmt.format(new Date(iso)) : 'À fixer');

export const ROLE_LABELS: Record<string, string> = {
  FRONTLINE: 'Tank', DAMAGE: 'Dégâts', FLANK: 'Flanc', SUPPORT: 'Soin', FLEX: 'Flex'
};

export const SEASON_STATUS: Record<string, string> = {
  draft: 'En préparation',
  registration: 'Inscriptions ouvertes',
  seeding: 'Matchs de placement',
  division: 'Phase de division',
  playoffs: 'Playoffs',
  barrages: 'Barrages',
  finished: 'Saison terminée'
};

export const MATCH_STATUS: Record<string, string> = {
  scheduled: 'À venir', checkin: 'Check-in', live: 'En cours', reported: 'Score à confirmer',
  disputed: 'En litige', confirmed: 'Terminé', forfeit: 'Forfait', postponed: 'Reporté', cancelled: 'Annulé'
};

export const isFinished = (status: string) => status === 'confirmed' || status === 'forfeit';
export const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
