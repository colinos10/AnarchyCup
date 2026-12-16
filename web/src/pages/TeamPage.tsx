import { useParams, Link } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../hooks';
import { ROLE_LABELS, isFinished } from '../format';
import { TeamBadge, MatchRow, Loading, ErrorState, rosterOf } from '../components';

export default function TeamPage() {
  const { tag = '' } = useParams();
  const res = useAsync(() => api.team(tag), [tag]);

  if (res.loading) return <section className="page"><Loading /></section>;
  if (res.error || !res.data) {
    return (
      <section className="page narrow">
        <h1 className="page-title">Équipe introuvable</h1>
        <p>Aucune équipe active avec le tag {tag.toUpperCase()}. <Link to="/equipes">Voir toutes les équipes</Link></p>
      </section>
    );
  }

  const { team, matches } = res.data;
  const { starters, subs } = rosterOf(team);
  const played = matches.filter((m) => isFinished(m.status));
  const upcoming = matches.filter((m) => !isFinished(m.status));

  return (
    <section className="page">
      <header className="team-hero">
        <TeamBadge team={team} size={88} />
        <div>
          <h1 className="team-hero__name">{team.name}</h1>
          <p className="team-hero__meta">
            <span className="tag-pill">{team.tag}</span>
            {team.divisionTier ? `Division ${team.divisionTier}` : 'Non classée'} · {team.region}
          </p>
        </div>
      </header>

      <div className="two-col">
        <div className="panel">
          <h2 className="panel__title">Roster</h2>
          <ul className="roster">
            {starters.map((p) => (
              <li key={p.name}>
                {p.avatarUrl ? <img src={p.avatarUrl} alt="" width={36} height={36} /> : <span className="avatar-fallback" aria-hidden>{p.name[0]}</span>}
                <span className="roster__name">{p.name}{p.isCaptain && <span className="captain" title="Capitaine">Capitaine</span>}</span>
                <span className="roster__role">{ROLE_LABELS[p.role] ?? p.role}</span>
              </li>
            ))}
          </ul>
          {subs.length > 0 && (
            <>
              <h3 className="roster__subs-title">Remplaçants</h3>
              <ul className="roster">
                {subs.map((p) => (
                  <li key={p.name}>
                    {p.avatarUrl ? <img src={p.avatarUrl} alt="" width={36} height={36} /> : <span className="avatar-fallback" aria-hidden>{p.name[0]}</span>}
                    <span className="roster__name">{p.name}</span>
                    <span className="roster__role">{ROLE_LABELS[p.role] ?? p.role}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="panel">
          <h2 className="panel__title">Matchs</h2>
          {upcoming.length > 0 && <ul className="matches">{upcoming.map((m) => <MatchRow key={m.id} match={m} highlight={team.tag} />)}</ul>}
          {played.length > 0 && (
            <>
              <h3 className="roster__subs-title">Résultats</h3>
              <ul className="matches">{[...played].reverse().map((m) => <MatchRow key={m.id} match={m} highlight={team.tag} />)}</ul>
            </>
          )}
          {matches.length === 0 && <p className="muted">Pas encore de match programmé.</p>}
        </div>
      </div>
    </section>
  );
}
