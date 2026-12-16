import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../hooks';
import { TeamBadge, Loading, ErrorState, Empty } from '../components';

export default function Teams() {
  const teams = useAsync(() => api.teams());
  const byDivision = new Map<string, NonNullable<typeof teams.data>>();
  for (const t of teams.data ?? []) {
    const key = t.divisionTier ? `Division ${t.divisionTier}` : 'Non classées';
    byDivision.set(key, [...(byDivision.get(key) ?? []), t]);
  }

  return (
    <section className="page">
      <h1 className="page-title">Équipes</h1>
      {teams.loading ? <Loading /> : teams.error ? <ErrorState message={teams.error} /> : !teams.data?.length ? (
        <Empty>Aucune équipe inscrite pour l'instant.</Empty>
      ) : [...byDivision.entries()].map(([division, list]) => (
        <div key={division} className="team-group">
          <h2 className="team-group__title">{division}<span>{list.length} équipe{list.length > 1 ? 's' : ''}</span></h2>
          <ul className="team-list">
            {list.map((t) => (
              <li key={t.tag}>
                <Link to={`/equipes/${t.tag}`} className="team-tile">
                  <TeamBadge team={t} size={52} />
                  <span className="team-tile__text">
                    <strong>{t.name}</strong>
                    <span>{t.tag} · {t.players.length} joueur{t.players.length > 1 ? 's' : ''} · {t.region}</span>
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
