import { useSearchParams } from 'react-router-dom';
import { api, type Match } from '../api';
import { useAsync } from '../hooks';
import { fmtDay } from '../format';
import { MatchRow, roundLabel, Loading, ErrorState, Empty } from '../components';
import { useSession } from '../App';
import { t } from '../i18n';

export default function Matches() {
  const { user } = useSession();
  const [params, setParams] = useSearchParams();
  const view = params.get('vue') === 'resultats' ? 'termines' : 'a-venir';
  const division = Number(params.get('division')) || undefined;
  const season = useAsync(() => api.season());
  const matches = useAsync(() => api.matches({ statut: view, division }), [view, division]);

  const list = view === 'termines' ? [...(matches.data ?? [])].reverse() : matches.data ?? [];
  const groups = new Map<string, Match[]>();
  for (const m of list) {
    const key = `${roundLabel(m)}|${fmtDay(m.scheduledAt)}`;
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }

  const set = (key: string, value?: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };

  return (
    <section className="page">
      <h1 className="page-title">{t('Matchs')}</h1>
      <div className="filters" role="group" aria-label={t('Filtres')}>
        <div className="segmented">
          <button aria-pressed={view === 'a-venir'} onClick={() => set('vue')}>{t('À venir')}</button>
          <button aria-pressed={view === 'termines'} onClick={() => set('vue', 'resultats')}>{t('Résultats')}</button>
        </div>
        {season.data && season.data.divisions.length > 1 && (
          <div className="segmented">
            <button aria-pressed={!division} onClick={() => set('division')}>{t('Toutes')}</button>
            {season.data.divisions.map((d) => (
              <button key={d.tier} aria-pressed={division === d.tier} onClick={() => set('division', String(d.tier))}>D{d.tier}</button>
            ))}
          </div>
        )}
      </div>

      {matches.loading ? <Loading /> : matches.error ? <ErrorState message={matches.error} /> : list.length === 0 ? (
        <Empty>{view === 'a-venir' ? t('Aucun match programmé pour le moment.') : t('Aucun résultat pour le moment.')}</Empty>
      ) : (
        [...groups.entries()].map(([key, ms]) => {
          const [round, day] = key.split('|');
          return (
            <div className="round" key={key}>
              <h2 className="round__title">{round}<span>{day}</span></h2>
              <ul className="matches">{ms.map((m) => <MatchRow key={m.id} match={m} highlight={user?.team?.tag} />)}</ul>
            </div>
          );
        })
      )}
    </section>
  );
}
