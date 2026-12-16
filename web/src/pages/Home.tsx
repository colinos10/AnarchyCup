import { Link, useSearchParams } from 'react-router-dom';
import { api, type Match } from '../api';
import { useAsync } from '../hooks';
import { fmtDay, fmtTime, isFinished, SEASON_STATUS, signed } from '../format';
import { MatchRow, roundLabel, Loading } from '../components';
import { useSession, loginUrl } from '../App';

function Versus({ match }: { match: Match }) {
  const done = isFinished(match.status);
  return (
    <section className="versus" aria-labelledby="versus-title">
      <div className="versus__bg" aria-hidden />
      <div className="versus__inner">
        <p className="versus__context" id="versus-title">
          {done ? 'Dernier résultat' : 'Prochaine affiche'} : {roundLabel(match).toLowerCase()}
        </p>
        <div className="versus__teams">
          <Link to={`/equipes/${match.teamA?.tag}`} className="versus__team versus__team--a">
            <span className="versus__tag">{match.teamA?.tag ?? '?'}</span>
            <span className="versus__name">{match.teamA?.name}</span>
          </Link>
          <div className="versus__mid">
            {done ? (
              <span className="versus__score">{match.scoreA}<span>:</span>{match.scoreB}</span>
            ) : (
              <span className="versus__vs">vs</span>
            )}
          </div>
          <Link to={`/equipes/${match.teamB?.tag}`} className="versus__team versus__team--b">
            <span className="versus__tag">{match.teamB?.tag ?? '?'}</span>
            <span className="versus__name">{match.teamB?.name}</span>
          </Link>
        </div>
        <p className="versus__when">
          {done ? `Bo${match.bestOf} terminé` : <>{fmtDay(match.scheduledAt)}, <strong>{fmtTime(match.scheduledAt)}</strong> · Bo{match.bestOf}</>}
        </p>
      </div>
    </section>
  );
}

export default function Home() {
  const { user } = useSession();
  const [params] = useSearchParams();
  const season = useAsync(() => api.season());
  const upcoming = useAsync(() => api.matches({ statut: 'a-venir' }));
  const results = useAsync(() => api.matches({ statut: 'termines' }));
  const standings = useAsync(() => api.standings());

  const next = upcoming.data?.[0];
  const last = results.data ? results.data[results.data.length - 1] : undefined;
  const featured = next ?? last;
  const d1 = standings.data?.[0];

  return (
    <>
      {params.get('connexion') === 'erreur' && (
        <p className="banner banner--error" role="alert">La connexion avec Discord a échoué. Réessaie dans un instant.</p>
      )}

      {featured ? <Versus match={featured} /> : (
        <section className="versus versus--empty">
          <div className="versus__bg" aria-hidden />
          <div className="versus__inner">
            <h1 className="versus__headline">Anarchy Cup</h1>
            <p className="versus__when">
              {season.data ? `${season.data.season.name} : ${SEASON_STATUS[season.data.season.status] ?? season.data.season.status}.` : 'Ligue Paladins communautaire.'}
              {' '}Le calendrier s'affichera ici dès qu'il sera publié.
            </p>
            {!user && <a className="btn btn--discord" href={loginUrl('/profil')}>Créer mon profil joueur</a>}
          </div>
        </section>
      )}

      <div className="page home-grid">
        <section className="panel">
          <header className="panel__head">
            <h2>Prochains matchs</h2>
            <Link to="/matchs">Tout le calendrier</Link>
          </header>
          {upcoming.loading ? <Loading /> : upcoming.data && upcoming.data.length > 1 ? (
            <ul className="matches">
              {upcoming.data.slice(1, 7).map((m) => <MatchRow key={m.id} match={m} highlight={user?.team?.tag} />)}
            </ul>
          ) : <p className="muted">Pas d'autre match programmé pour l'instant.</p>}

          <header className="panel__head panel__head--spaced">
            <h2>Derniers résultats</h2>
            <Link to="/matchs?vue=resultats">Tous les résultats</Link>
          </header>
          {results.data && results.data.length ? (
            <ul className="matches">
              {[...results.data].reverse().slice(0, 5).map((m) => <MatchRow key={m.id} match={m} highlight={user?.team?.tag} />)}
            </ul>
          ) : <p className="muted">Aucun résultat pour l'instant.</p>}
        </section>

        <aside className="panel">
          <header className="panel__head">
            <h2>{d1 ? d1.division : 'Classement'}</h2>
            <Link to="/classement">Classement complet</Link>
          </header>
          {d1 && d1.rows.length ? (
            <ol className="mini-standings">
              {d1.rows.map((r, i) => (
                <li key={r.teamId} className={i < 4 ? 'is-qualified' : ''}>
                  <span className="mini-standings__rank">{r.rank}{r.tiedWith.length ? '=' : ''}</span>
                  <Link to={`/equipes/${r.tag}`}>{r.tag}</Link>
                  <span className="mini-standings__diff">{signed(r.gameDiff)}</span>
                  <strong>{r.points}</strong>
                </li>
              ))}
            </ol>
          ) : <p className="muted">Le classement apparaîtra avec les premiers résultats.</p>}

          {season.data && (
            <p className="season-status">
              {season.data.season.name} : <strong>{SEASON_STATUS[season.data.season.status] ?? season.data.season.status}</strong>
            </p>
          )}
          {!user && (
            <div className="cta-box">
              <p>Joueur ou capitaine ? Connecte-toi pour remplir ton profil Paladins et rejoindre une équipe.</p>
              <a className="btn btn--discord" href={loginUrl('/profil')}>Se connecter avec Discord</a>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
