import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../hooks';
import { signed, divName } from '../format';
import { Loading, ErrorState, Empty } from '../components';
import { t, tn } from '../i18n';

export default function Standings() {
  const standings = useAsync(() => api.standings());
  const lowest = Math.max(0, ...(standings.data ?? []).map((d) => d.tier));

  return (
    <section className="page">
      <h1 className="page-title">{t('Classement')}</h1>
      {standings.loading ? <Loading /> : standings.error ? <ErrorState message={standings.error} /> : !standings.data?.length ? (
        <Empty>{t('Les divisions n\'ont pas encore été formées.')}</Empty>
      ) : standings.data.map((d) => (
        <div className="standings" key={d.tier}>
          <h2 className="standings__title">{divName(d.division)}</h2>
          <p className="standings__note">
            {d.remaining > 0 ? tn(d.remaining, '{n} match restant', '{n} matchs restants') : t('Phase de division terminée')}
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col"><abbr title={t('Rang')}>#</abbr></th>
                  <th scope="col" className="left">{t('Équipe')}</th>
                  <th scope="col"><abbr title={t('Matchs joués')}>{t('J')}</abbr></th>
                  <th scope="col"><abbr title={t('Victoires')}>{t('V')}</abbr></th>
                  <th scope="col"><abbr title={t('Défaites')}>{t('D')}</abbr></th>
                  <th scope="col"><abbr title={t('Différence de manches')}>{t('±M')}</abbr></th>
                  <th scope="col"><abbr title={t('Différence de points de capture')}>{t('±C')}</abbr></th>
                  <th scope="col">{t('Pts')}</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r, i) => {
                  const zone = i < 4 ? 'playoffs' : d.tier !== lowest && i === 4 ? 'barrage' : d.tier !== lowest && i === 5 ? 'relegation' : '';
                  return (
                    <tr key={r.teamId} className={zone ? `zone--${zone}` : ''}>
                      <td>{r.rank}{r.tiedWith.length ? '=' : ''}</td>
                      <td className="left"><Link to={`/equipes/${r.tag}`}><strong>{r.tag}</strong> {r.name}</Link></td>
                      <td>{r.played}</td>
                      <td>{r.wins}</td>
                      <td>{r.losses}</td>
                      <td>{signed(r.gameDiff)}</td>
                      <td>{signed(r.captureDiff)}</td>
                      <td className="pts">{r.points}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ul className="legend">
            <li className="zone--playoffs">{t('Places 1 à 4 : playoffs')}</li>
            {d.tier !== lowest && <li className="zone--barrage">{t('5e : barrage de maintien')}</li>}
            {d.tier !== lowest && <li className="zone--relegation">{t('6e : relégation')}</li>}
          </ul>
        </div>
      ))}
      <p className="muted small">
        {t('Victoire 3 points, défaite ou forfait 0. En cas d\'égalité : confrontation directe, puis différence de manches, puis différence de points de capture. Un « = » signale une égalité parfaite, réglée par un Bo1 d\'appui ou un tirage au sort.')}
      </p>
    </section>
  );
}
