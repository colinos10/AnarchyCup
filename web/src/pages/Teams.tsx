import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../hooks';
import { TeamBadge, Loading, ErrorState, Empty } from '../components';
import { t, tn } from '../i18n';

export default function Teams() {
  const teams = useAsync(() => api.teams());
  const byDivision = new Map<string, NonNullable<typeof teams.data>>();
  for (const team of teams.data ?? []) {
    const key = team.divisionTier ? t('Division {d}', { d: team.divisionTier }) : t('Non classées');
    byDivision.set(key, [...(byDivision.get(key) ?? []), team]);
  }

  return (
    <section className="page">
      <h1 className="page-title">{t('Équipes')}</h1>
      {teams.loading ? <Loading /> : teams.error ? <ErrorState message={teams.error} /> : !teams.data?.length ? (
        <Empty>{t('Aucune équipe inscrite pour l\'instant.')}</Empty>
      ) : [...byDivision.entries()].map(([division, list]) => (
        <div key={division} className="team-group">
          <h2 className="team-group__title">{division}<span>{tn(list.length, '{n} équipe', '{n} équipes')}</span></h2>
          <ul className="team-list">
            {list.map((team) => (
              <li key={team.tag}>
                <Link to={`/equipes/${team.tag}`} className="team-tile">
                  <TeamBadge team={team} size={52} />
                  <span className="team-tile__text">
                    <strong>{team.name}</strong>
                    <span>{team.tag} · {tn(team.players.length, '{n} joueur', '{n} joueurs')} · {team.region}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
