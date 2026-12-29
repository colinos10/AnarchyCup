import { useEffect, useState, type ReactElement } from 'react';
import { Link } from 'react-router-dom';
import type { Match, Team, TeamRef } from './api';
import { fmtShort, fmtTime, isFinished, MATCH_STATUS } from './format';
import { t, tn } from './i18n';
import { rankLabel, rankTier } from './ranks';

export function TeamBadge({ team, size = 40 }: { team: { tag: string; logoUrl?: string | null } | null; size?: number }) {
  if (!team) return <span className="badge badge--empty" style={{ width: size, height: size }} aria-hidden />;
  if (team.logoUrl) {
    return <img className="badge" src={team.logoUrl} alt="" width={size} height={size} loading="lazy" />;
  }
  return (
    <span className="badge badge--tag" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden>
      {team.tag.slice(0, 3)}
    </span>
  );
}

export function TeamName({ team }: { team: TeamRef | null }) {
  if (!team) return <span className="muted">{t('À déterminer')}</span>;
  return (
    <Link className="team-link" to={`/equipes/${team.tag}`}>
      <strong>{team.tag}</strong> <span className="team-link__name">{team.name}</span>
    </Link>
  );
}

/** Une ligne de match : équipes face à face, score ou horaire au centre. */
export function MatchRow({ match, highlight }: { match: Match; highlight?: string }) {
  const done = isFinished(match.status);
  const aWon = done && match.winnerId === match.teamA?.id;
  const bWon = done && match.winnerId === match.teamB?.id;
  const flagged = !['scheduled', 'confirmed'].includes(match.status);
  return (
    <li className={`match ${highlight && [match.teamA?.tag, match.teamB?.tag].includes(highlight) ? 'match--mine' : ''}`}>
      <span className={`match__side match__side--a ${aWon ? 'is-winner' : ''} ${bWon ? 'is-loser' : ''}`}>
        <TeamName team={match.teamA} />
      </span>
      <span className="match__center">
        {done ? (
          <span className="score">
            <span className={aWon ? 'score--win' : ''}>{match.scoreA}</span>
            <span className="score__sep">:</span>
            <span className={bWon ? 'score--win' : ''}>{match.scoreB}</span>
          </span>
        ) : (
          <span className="when">
            <span>{fmtShort(match.scheduledAt)}</span>
            <strong>{fmtTime(match.scheduledAt)}</strong>
          </span>
        )}
        <span className="format">Bo{match.bestOf}</span>
      </span>
      <span className={`match__side match__side--b ${bWon ? 'is-winner' : ''} ${aWon ? 'is-loser' : ''}`}>
        <TeamName team={match.teamB} />
      </span>
      {flagged && <span className={`chip chip--${match.status}`}>{MATCH_STATUS[match.status] ?? match.status}</span>}
    </li>
  );
}

export function Loading() {
  return <p className="state" role="status">{t('Chargement…')}</p>;
}

export function ErrorState({ message }: { message: string }) {
  return <p className="state state--error" role="alert">{message}</p>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function roundLabel(m: Match) {
  if (m.phase === 'division') return t('Division {d}, journée {r}', { d: m.divisionTier ?? '', r: m.round });
  if (m.phase === 'seeding') return t('Placement, ronde {r}', { r: m.round });
  if (m.phase === 'playoffs') return t('Playoffs, tour {r}', { r: m.round });
  return t('Barrages, tour {r}', { r: m.round });
}

export function rosterOf(team: Team) {
  return {
    // Le capitaine en tête, puis les autres titulaires
    starters: team.players.filter((p) => !p.isSubstitute).sort((a, b) => Number(b.isCaptain) - Number(a.isCaptain)),
    subs: team.players.filter((p) => p.isSubstitute)
  };
}

/** Compte à rebours (jours, heures, minutes, secondes) jusqu'à une date. */
export function Countdown({ to }: { to: string }) {
  const target = new Date(to).getTime();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, target - now);
  const parts = [
    { n: Math.floor(left / 86_400_000), l: t('jours') },
    { n: Math.floor(left / 3_600_000) % 24, l: t('heures') },
    { n: Math.floor(left / 60_000) % 60, l: t('min') },
    { n: Math.floor(left / 1000) % 60, l: t('s') }
  ];
  if (left === 0) return <p className="countdown__now">{t('C\'est parti !')}</p>;
  return (
    <ol className="countdown" aria-label={t('Dans {d} jours, {h} heures et {m} minutes', { d: parts[0].n, h: parts[1].n, m: parts[2].n })}>
      {parts.map((p) => (
        <li key={p.l} aria-hidden="true"><span>{String(p.n).padStart(2, '0')}</span>{p.l}</li>
      ))}
    </ol>
  );
}

/** Rang classé : pastille colorée selon le palier, coche si le staff l'a vérifié. */
// Petits emblèmes de rang dessinés pour la ligue (couleur = celle du palier)
const SHIELD = 'M8 1.2 14 3.4v4.3c0 3.6-2.5 6-6 7.1-3.5-1.1-6-3.5-6-7.1V3.4Z';
const STAR = 'M8 3.6l1.3 2.7 3 .4-2.2 2.1.5 3-2.6-1.4-2.6 1.4.5-3-2.2-2.1 3-.4Z';
function RankIcon({ tier }: { tier: string }) {
  const inner: Record<string, ReactElement> = {
    bronze: <path d="M5.5 7.5 8 9.6l2.5-2.1" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />,
    silver: <path d="M5.5 5.6 8 7.7l2.5-2.1M5.5 8.6 8 10.7l2.5-2.1" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />,
    gold: <path d="M5.3 4.8 8 7l2.7-2.2M5.3 7.4 8 9.6l2.7-2.2M5.3 10 8 12.2l2.7-2.2" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />,
    platinum: <path d="M8 4.2 10.6 7.6 8 11.4 5.4 7.6Z" fill="currentColor" />,
    master: <path d={STAR} fill="currentColor" />,
  };
  if (tier === 'diamond') return (
    <svg className="rank__icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4.6 2.5h6.8L14.5 6 8 14 1.5 6Z" fill="currentColor" fillOpacity=".22" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M1.8 6h12.4M5.6 6 8 13.4 10.4 6M4.6 2.5 5.6 6 8 2.5 10.4 6l1-3.5" fill="none" stroke="currentColor" strokeWidth=".9" strokeLinejoin="round" />
    </svg>
  );
  if (tier === 'grandmaster') return (
    <svg className="rank__icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2.2 4.5c-.4 3.4 1 6.4 4.1 8.6M13.8 4.5c.4 3.4-1 6.4-4.1 8.6" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M8 2.4l1.5 3.1 3.4.5-2.5 2.4.6 3.4L8 10.2l-3 1.6.6-3.4L3.1 6l3.4-.5Z" fill="currentColor" />
    </svg>
  );
  return (
    <svg className="rank__icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d={SHIELD} fill="currentColor" fillOpacity=".18" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
      {inner[tier]}
    </svg>
  );
}

export function RankBadge({ rank, verified, small }: { rank: string | null | undefined; verified?: boolean; small?: boolean }) {
  if (!rank) return null;
  return (
    <span className={`rank rank--${rankTier(rank)} ${small ? 'rank--small' : ''}`} title={verified ? t('Rang vérifié par le staff') : t('Rang déclaré par le joueur')}>
      <RankIcon tier={rankTier(rank)} />
      {rankLabel(rank)}
      {verified && <span className="rank__ok" aria-label={t('vérifié')}>✓</span>}
    </span>
  );
}
