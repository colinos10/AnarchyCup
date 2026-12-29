import { Link, useSearchParams } from 'react-router-dom';
import { api, type Match, type Division } from '../api';
import { useAsync } from '../hooks';
import { fmtDay, fmtTime, isFinished, SEASON_STATUS, signed, divName, seasonName } from '../format';
import { MatchRow, roundLabel, Loading, Countdown } from '../components';
import { DISCORD_INVITE } from '../site-config';
import { useSession, loginUrl } from '../App';
import { t, tn } from '../i18n';

function Versus({ match }: { match: Match }) {
  const done = isFinished(match.status);
  return (
    <section className="versus" aria-labelledby="versus-title">
      <div className="versus__bg" aria-hidden />
      <div className="versus__inner">
        <p className="versus__context" id="versus-title">
          {t('{titre} : {detail}', { titre: done ? t('Dernier résultat') : t('Prochaine affiche'), detail: roundLabel(match).toLowerCase() })}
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
          {done ? t('Bo{n} terminé', { n: match.bestOf }) : <>{fmtDay(match.scheduledAt)}, <strong>{fmtTime(match.scheduledAt)}</strong> · Bo{match.bestOf}</>}
        </p>
      </div>
    </section>
  );
}

function divisionText(d: Division, all: Division[]) {
  if (all.length === 1) return t('Toutes les équipes dans une même division. Les 4 premiers vont en playoffs.');
  const lowest = Math.max(...all.map((x) => x.tier));
  if (d.tier === 1) return t('Le titre se joue ici. Les 4 premiers vont en playoffs, le bas du classement défend sa place en barrages.');
  if (d.tier === lowest) return t('Le point de départ. Chaque victoire rapproche de la division du dessus.');
  return t('Les mieux classés visent la montée, les derniers défendent leur place.');
}

const POINTS = () => [
  { title: t('Une saison en divisions'), text: t('Matchs de placement, puis chaque équipe affronte toute sa division en Bo3. Playoffs et barrages pour finir la saison.') },
  { title: t('Ouverte à tous'), text: t('Inscription gratuite avec ton compte Discord. Pas encore d\'équipe ? Le recrutement est là pour ça.') },
  { title: t('Le jour du match, rien à gérer'), text: t('Fil privé, check-in, tirage des cartes et des bans, liens POV pour les casters : le bot s\'en charge.') }
];

export default function Home() {
  const { user } = useSession();
  const [params] = useSearchParams();
  const season = useAsync(() => api.season());
  const upcoming = useAsync(() => api.matches({ statut: 'a-venir' }));
  const results = useAsync(() => api.matches({ statut: 'termines' }));
  const standings = useAsync(() => api.standings());

  const next = upcoming.data?.find((m) => m.scheduledAt && new Date(m.scheduledAt).getTime() > Date.now() - 3 * 3_600_000);
  const last = results.data ? results.data[results.data.length - 1] : undefined;
  const featured = next ?? last;
  const d1 = standings.data?.[0];
  const info = season.data;
  const divisions = info?.divisions ?? [];

  // Compte à rebours : l'échéance fixée par les admins, sinon le prochain match
  const countdown = info?.milestone
    ? { label: t(info.milestone.label), at: info.milestone.at }
    : next?.scheduledAt && next.teamA && next.teamB
      ? { label: t('Prochain match : {a} contre {b}', { a: next.teamA.tag, b: next.teamB.tag }), at: next.scheduledAt }
      : null;

  return (
    <>
      {params.get('connexion') === 'erreur' && (
        <p className="banner banner--error" role="alert">{t('La connexion avec Discord a échoué. Réessaie dans un instant.')}</p>
      )}

      <section className="hero" aria-labelledby="hero-title">
        <div className="hero__inner">
          <div className="hero__text">
            {info && (
              <p className="hero__season">
                {seasonName(info.season.name)} · {SEASON_STATUS[info.season.status] ?? info.season.status}
              </p>
            )}
            <h1 id="hero-title" className="hero__title">{t('La ligue Paladins qui se joue à ton niveau.')}</h1>
            <p className="hero__lede">
              {t('Des divisions, une vraie saison, des playoffs. Inscris ton équipe ou trouve-en une : le jour du match, le bot s\'occupe du reste.')}
            </p>
            <div className="hero__actions">
              {user ? (
                user.team
                  ? <Link className="btn btn--primary" to="/mon-equipe">{t('Mon équipe')}</Link>
                  : <Link className="btn btn--primary" to="/mon-equipe">{t('Créer ou rejoindre une équipe')}</Link>
              ) : (
                <a className="btn btn--discord" href={loginUrl('/profil')}>{t('Se connecter avec Discord')}</a>
              )}
              <Link className="btn btn--ghost" to="/matchs">{t('Voir les matchs')}</Link>
            </div>
            {info && (
              <dl className="hero__stats">
                <div><dt>{t('Équipes inscrites')}</dt><dd>{info.teamCount}{info.maxTeams ? <small> / {info.maxTeams}</small> : null}</dd></div>
                <div><dt>{t('Divisions')}</dt><dd>{divisions.length || '–'}</dd></div>
              </dl>
            )}
          </div>
          <div className="hero__side">
            <img className="hero__trophy" src="/trophy.png" alt="" width={154} height={268} />
            {countdown && (
              <div className="countdown-card">
                <p className="countdown-card__label">{countdown.label}</p>
                <Countdown to={countdown.at} />
                <p className="countdown-card__date">{fmtDay(countdown.at)}, {fmtTime(countdown.at)}</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {featured && <Versus match={featured} />}

      <div className="page home-grid">
        <section className="panel">
          <header className="panel__head">
            <h2>{t('Prochains matchs')}</h2>
            <Link to="/matchs">{t('Tout le calendrier')}</Link>
          </header>
          {upcoming.loading ? <Loading /> : upcoming.data && upcoming.data.filter((m) => m !== next).length ? (
            <ul className="matches">
              {upcoming.data.filter((m) => m !== next).slice(0, 6).map((m) => <MatchRow key={m.id} match={m} highlight={user?.team?.tag} />)}
            </ul>
          ) : <p className="muted">{t('Pas d\'autre match programmé pour l\'instant.')}</p>}

          <header className="panel__head panel__head--spaced">
            <h2>{t('Derniers résultats')}</h2>
            <Link to="/matchs?vue=resultats">{t('Tous les résultats')}</Link>
          </header>
          {results.data && results.data.length ? (
            <ul className="matches">
              {[...results.data].reverse().slice(0, 5).map((m) => <MatchRow key={m.id} match={m} highlight={user?.team?.tag} />)}
            </ul>
          ) : <p className="muted">{t('Aucun résultat pour l\'instant.')}</p>}
        </section>

        <aside className="panel">
          <header className="panel__head">
            <h2>{d1 ? divName(d1.division) : t('Classement')}</h2>
            <Link to="/classement">{t('Classement complet')}</Link>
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
          ) : <p className="muted">{t('Le classement apparaîtra avec les premiers résultats.')}</p>}
        </aside>
      </div>

      <section className="page about" aria-labelledby="about-title">
        <h2 id="about-title" className="section-heading">{t('Comment ça marche')}</h2>
        <ul className="about__points">
          {POINTS().map((p) => (
            <li key={p.title}>
              <h3>{p.title}</h3>
              <p>{p.text}</p>
            </li>
          ))}
        </ul>
      </section>

      {divisions.length > 0 && (
        <section className="page divisions" aria-labelledby="divisions-title">
          <h2 id="divisions-title" className="section-heading">{t('Les divisions de la saison')}</h2>
          <ul className="divisions__list">
            {divisions.map((d) => (
              <li key={d.id} className={`division-card division-card--${Math.min(d.tier, 3)}`}>
                <span className="division-card__tier" aria-hidden="true">D{d.tier}</span>
                <h3>{divName(d.name)}</h3>
                <p>{divisionText(d, divisions)}</p>
                <Link to={`/classement`}>{tn(d.teamCount, '{n} équipe', '{n} équipes')} · {t('voir le classement')}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="page">
        <div className="cta-band">
          <div>
            <h2>{t('Ton équipe a sa place dans la saison.')}</h2>
            <p>{user?.team?.isCaptain
              ? t('Prépare tes matchs : propose un scrim à une autre équipe ou complète ton roster.')
              : t('Connecte-toi, crée ton équipe ou rejoins-en une, et retrouve toute la communauté sur Discord.')}</p>
          </div>
          <div className="cta-band__actions">
            {user?.team?.isCaptain
              ? <Link className="btn btn--primary" to="/scrims">{t('Proposer un scrim')}</Link>
              : user ? <Link className="btn btn--primary" to="/recrutement">{t('Trouver une équipe')}</Link>
                : <a className="btn btn--discord" href={loginUrl('/profil')}>{t('Se connecter avec Discord')}</a>}
            <a className="btn btn--ghost" href={DISCORD_INVITE} target="_blank" rel="noopener noreferrer">{t('Rejoindre le Discord')}</a>
          </div>
        </div>
      </section>
    </>
  );
}
