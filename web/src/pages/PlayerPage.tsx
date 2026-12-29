import { useParams, Link } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../hooks';
import { ROLE_LABELS, isFinished } from '../format';
import { MatchRow, Loading, RankBadge, TeamBadge, rankImage } from '../components';
import { t, locale } from '../i18n';
import { paladinsCatUrl } from '../ranks';

export default function PlayerPage() {
  const { id = '' } = useParams();
  const res = useAsync(() => api.player(id), [id]);

  if (res.loading) return <section className="page"><Loading /></section>;
  if (res.error || !res.data) {
    return (
      <section className="page narrow">
        <h1 className="page-title">{t('Joueur introuvable')}</h1>
        <p>{t('Ce joueur n\'existe pas ou n\'est plus inscrit.')} <Link to="/equipes">{t('Voir toutes les équipes')}</Link></p>
      </section>
    );
  }

  const { player: p, matches } = res.data;
  const played = matches.filter((m) => isFinished(m.status));
  const upcoming = matches.filter((m) => !isFinished(m.status));
  const since = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(p.memberSince));
  const twitchName = p.twitchUrl?.replace(/^https:\/\/(www\.)?twitch\.tv\//, '').replace(/\/.*$/, '');
  const teamStatus = p.team && (p.team.isCaptain ? t('Capitaine') : p.team.isSubstitute ? t('Remplaçant') : t('Titulaire'));

  return (
    <section className="page">
      <header className="team-hero">
        {p.avatarUrl
          ? <img className="player-hero__avatar" src={p.avatarUrl} alt="" width={88} height={88} />
          : <span className="avatar-fallback player-hero__avatar" aria-hidden>{p.name[0]}</span>}
        <div>
          <h1 className="team-hero__name">{p.name}</h1>
          <p className="team-hero__meta">
            {p.team
              ? <><Link to={`/equipes/${p.team.tag}`} className="tag-pill">{p.team.tag}</Link>{p.team.name} · {teamStatus}</>
              : t('Sans équipe')}
          </p>
        </div>
      </header>

      <div className="two-col">
        <div>
          <div className="panel">
            <h2 className="panel__title">{t('Fiche')}</h2>
            <dl className="facts">
              <dt>{t('Pseudo in-game')}</dt><dd>{p.paladinsIgn || '—'}</dd>
              <dt>{t('Rôle préféré')}</dt><dd>{p.mainRole ? ROLE_LABELS[p.mainRole] ?? p.mainRole : '—'}</dd>
              {p.team && <><dt>{t('Rôle dans l\'équipe')}</dt><dd>{ROLE_LABELS[p.team.role] ?? p.team.role}</dd></>}
              <dt>{t('Région')}</dt><dd>{p.region}</dd>
              {p.platform && <><dt>{t('Plateforme')}</dt><dd>{p.platform}</dd></>}
              {twitchName && <><dt>{t('Chaîne')}</dt><dd><a href={p.twitchUrl!} target="_blank" rel="noopener noreferrer">{twitchName}</a></dd></>}
              <dt>{t('Membre depuis')}</dt><dd>{since}</dd>
            </dl>
          </div>

          <div className="panel">
            <h2 className="panel__title">{t('Rang')}</h2>
            <div className="rank-panel">
            {rankImage(p.rank) && <img className="rank-panel__emblem" src={rankImage(p.rank)} alt="" />}
            {p.rank ? (
              <dl className="facts">
                <dt>{t('Actuel')}</dt>
                <dd><RankBadge rank={p.rank} verified={p.rankVerified} />{p.rankSource === 'api' && p.rankTp != null && <span className="muted"> {p.rankTp} TP</span>}</dd>
                {p.rankBest && <><dt>{t('Meilleur')}</dt><dd><RankBadge rank={p.rankBest} /></dd></>}
                <dt>{t('Statut')}</dt>
                <dd className="muted">{p.rankSource === 'api' ? t('Lu automatiquement dans Paladins') : p.rankVerified ? t('Vérifié par le staff') : t('Déclaré par le joueur, pas encore vérifié')}</dd>
              </dl>
            ) : <p className="muted">{t('Rang pas encore renseigné.')}</p>}
            </div>
            {p.paladinsIgn && <p><a href={paladinsCatUrl(p.paladinsIgn)} target="_blank" rel="noopener noreferrer">{t('Stats sur PaladinsCat')}</a></p>}
          </div>

          {p.history.length > 0 && (
            <div className="panel">
              <h2 className="panel__title">{t('Parcours')}</h2>
              <ul className="history">
                {p.history.map((h, i) => (
                  <li key={i}>
                    <span className="muted">{t('Saison {n}', { n: h.season })}</span>
                    <Link to={`/equipes/${h.tag}`}><TeamBadge team={{ tag: h.tag, logoUrl: null }} size={24} /> {h.name}</Link>
                    {h.isSubstitute && <span className="muted">{t('Remplaçant')}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="panel">
          <h2 className="panel__title">{t('Matchs de son équipe')}</h2>
          {!p.team && <p className="muted">{t('Ce joueur n\'est dans aucune équipe cette saison.')}</p>}
          {upcoming.length > 0 && <ul className="matches">{upcoming.map((m) => <MatchRow key={m.id} match={m} highlight={p.team!.tag} />)}</ul>}
          {played.length > 0 && (
            <>
              <h3 className="roster__subs-title">{t('Résultats')}</h3>
              <ul className="matches">{[...played].reverse().map((m) => <MatchRow key={m.id} match={m} highlight={p.team!.tag} />)}</ul>
            </>
          )}
          {p.team && matches.length === 0 && <p className="muted">{t('Pas encore de match programmé.')}</p>}
        </div>
      </div>
    </section>
  );
}
