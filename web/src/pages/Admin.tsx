import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, type AdminTeam, type Match } from '../api';
import { useAsync } from '../hooks';
import { useSession, loginUrl } from '../App';
import { Loading, ErrorState, RankBadge } from '../components';
import { ROLE_LABELS, SEASON_STATUS, MATCH_STATUS, divName, seasonName, fmtShort, fmtTime, isFinished } from '../format';
import { t, tn } from '../i18n';

// ==========================================
// 🛠️ Espace admin : les mêmes actions que /ligue et le salon staff sur Discord
// ==========================================

type Tab = 'saison' | 'matchs' | 'equipes' | 'rangs' | 'tickets';
const STATUSES = ['registration', 'seeding', 'division', 'playoffs', 'barrages', 'finished'];
const ROLES = ['FRONTLINE', 'DAMAGE', 'FLANK', 'SUPPORT', 'FLEX'];

/** Exécute une action admin : désactive les boutons, affiche le résultat, recharge. */
function useAction(reload: () => void) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  async function run(fn: () => Promise<unknown>, done: string, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return false;
    setBusy(true); setStatus(null);
    try {
      await fn();
      setStatus({ ok: true, text: done });
      reload();
      return true;
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  }
  const message = status && <p className={`form__status form__status--${status.ok ? 'ok' : 'error'}`} role="status">{status.text}</p>;
  return { busy, run, message };
}

export default function Admin() {
  const { user, ready } = useSession();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('onglet') as Tab) || 'saison';
  const overview = useAsync(() => (user?.isAdmin ? api.admin.overview() : Promise.resolve(null)), [user?.isAdmin]);

  if (!ready) return <section className="page"><Loading /></section>;
  if (!user) {
    return (
      <section className="page narrow">
        <h1 className="page-title">{t('Espace admin')}</h1>
        <p><a className="btn btn--discord" href={loginUrl('/admin')}>{t('Se connecter avec Discord')}</a></p>
      </section>
    );
  }
  if (!user.isAdmin) {
    return (
      <section className="page narrow">
        <h1 className="page-title">{t('Espace admin')}</h1>
        <p>{t('Cette page est réservée aux admins de la ligue (rôle admin sur le serveur Discord).')} <Link to="/">{t('Retour à l\'accueil')}</Link></p>
      </section>
    );
  }

  const p = overview.data?.pending;
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'saison', label: t('Saison') },
    { id: 'matchs', label: t('Matchs'), count: p?.disputes },
    { id: 'equipes', label: t('Équipes') },
    { id: 'rangs', label: t('Rangs'), count: p?.ranks },
    { id: 'tickets', label: t('Demandes'), count: p?.tickets }
  ];

  return (
    <section className="page admin">
      <h1 className="page-title">{t('Espace admin')}</h1>
      <p className="lede">{t('Tout ce qui se fait ici se fait aussi sur Discord avec /ligue et les boutons du salon staff : les deux restent à jour.')}</p>
      <nav className="admin-tabs" aria-label={t('Rubriques admin')}>
        {tabs.map((x) => (
          <button key={x.id} aria-pressed={tab === x.id} onClick={() => setParams({ onglet: x.id })}>
            {x.label}{!!x.count && <span className="dot">{x.count}</span>}
          </button>
        ))}
      </nav>
      {tab === 'saison' && (overview.loading && !overview.data ? <Loading /> : overview.error ? <ErrorState message={overview.error} /> : overview.data && <SeasonTab data={overview.data} reload={overview.reload} />)}
      {tab === 'matchs' && <MatchesTab divisions={overview.data?.divisions.map((d) => d.tier) ?? []} onChange={overview.reload} />}
      {tab === 'equipes' && <TeamsTab onChange={overview.reload} />}
      {tab === 'rangs' && <RanksTab onChange={overview.reload} />}
      {tab === 'tickets' && <TicketsTab onChange={overview.reload} />}
    </section>
  );
}

function Panel({ title, children, hint }: { title: string; children: ReactNode; hint?: string }) {
  return (
    <div className="panel stack">
      <h2 className="panel__title">{title}</h2>
      {hint && <p className="muted small">{hint}</p>}
      {children}
    </div>
  );
}

// ------------------------------------------
// Saison et divisions
// ------------------------------------------
function SeasonTab({ data, reload }: { data: NonNullable<Awaited<ReturnType<typeof api.admin.overview>>>; reload: () => void }) {
  const { busy, run, message } = useAction(reload);
  const [status, setStatus] = useState(data.season.status);
  const [divCount, setDivCount] = useState(Math.max(data.divisions.length, 1));
  const [place, setPlace] = useState<Record<string, number>>({});
  const [sched, setSched] = useState<{ tier: number; startDate: string; time: string; bestOf: number; rhythm: string } | null>(null);
  const [ms, setMs] = useState({ label: data.milestone?.label ?? '', date: '', time: '' });
  const post = api.admin.post;

  return (
    <div className="admin-grid">
      {message && <div className="admin-grid__full">{message}</div>}

      <Panel title={seasonName(data.season.name)}>
        <form className="form form--flat" onSubmit={(e) => { e.preventDefault(); run(() => post('/api/site/admin/season/status', { status }), t('Statut de la saison mis à jour.')); }}>
          <label>{t('Statut')}
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              {STATUSES.map((s) => <option key={s} value={s}>{SEASON_STATUS[s]}</option>)}
            </select>
          </label>
          <div className="form__actions"><button className="btn btn--primary" disabled={busy || status === data.season.status}>{t('Changer le statut')}</button></div>
        </form>
        <p className="muted small">{t('{n} équipes inscrites sur {max} places.', { n: data.divisions.reduce((a, d) => a + d.teams.length, 0) + data.unplaced.length, max: data.season.maxTeams ?? '—' })}</p>
        <div className="form__actions">
          <button className="btn btn--danger" disabled={busy} onClick={() => run(() => post('/api/site/admin/season/new'), t('Nouvelle saison créée, inscriptions ouvertes.'), t('Terminer {s} et ouvrir les inscriptions de la saison suivante ?', { s: seasonName(data.season.name) }))}>
            {t('Terminer la saison et en ouvrir une nouvelle')}
          </button>
          {data.ranksApi && <button className="btn btn--ghost" disabled={busy} onClick={() => run(() => post('/api/site/admin/ranks/sync'), t('Rangs relus dans Paladins.'))}>{t('Relire les rangs')}</button>}
        </div>
      </Panel>

      <Panel title={t('Compte à rebours de l\'accueil')} hint={data.milestone ? t('Actuellement : « {l} », le {d} à {h}.', { l: data.milestone.label, d: fmtShort(data.milestone.at), h: fmtTime(data.milestone.at) }) : t('Aucun compte à rebours affiché.')}>
        <form className="form form--flat" onSubmit={(e) => { e.preventDefault(); run(() => post('/api/site/admin/season/milestone', ms), t('Compte à rebours mis à jour.')); }}>
          <label>{t('Ce qui commence')}<input value={ms.label} maxLength={60} placeholder={t('Ex. Début du seeding')} onChange={(e) => setMs({ ...ms, label: e.target.value })} required /></label>
          <div className="form__row">
            <label>{t('Date')}<input type="date" value={ms.date} onChange={(e) => setMs({ ...ms, date: e.target.value })} required /></label>
            <label>{t('Heure de Paris')}<input type="time" value={ms.time} onChange={(e) => setMs({ ...ms, time: e.target.value })} required /></label>
          </div>
          <div className="form__actions">
            <button className="btn btn--primary" disabled={busy}>{t('Afficher')}</button>
            {data.milestone && <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => run(() => post('/api/site/admin/season/milestone', { clear: true }), t('Compte à rebours retiré.'))}>{t('Retirer')}</button>}
          </div>
        </form>
      </Panel>

      <div className="admin-grid__full">
        <Panel title={t('Divisions')}>
          <form className="form form--flat admin-inline" onSubmit={(e) => { e.preventDefault(); run(() => post('/api/site/admin/season/divisions', { count: divCount }), t('Divisions mises à jour.')); }}>
            <label>{t('Nombre de divisions')}<input type="number" min={1} max={10} value={divCount} onChange={(e) => setDivCount(Number(e.target.value))} /></label>
            <button className="btn btn--ghost" disabled={busy}>{t('Appliquer')}</button>
          </form>

          {data.divisions.length === 0 && <p className="muted">{t('Aucune division pour l\'instant.')}</p>}
          <div className="division-cards">
            {data.divisions.map((d) => (
              <div key={d.tier} className="division-card">
                <h3>{divName(d.name)}</h3>
                <p className="muted small">
                  {tn(d.teams.length, '{n} équipe', '{n} équipes')} · {d.matchCount ? t('{p}/{n} matchs joués', { p: d.played, n: d.matchCount }) : t('pas de calendrier')}
                </p>
                <p className="tags">{d.teams.map((x) => <Link key={x.tag} className="tag-pill" to={`/equipes/${x.tag}`}>{x.tag}</Link>)}</p>
                <div className="form__actions">
                  {d.matchCount === 0
                    ? <button className="btn btn--ghost btn--small" disabled={busy || d.teams.length < 2} onClick={() => setSched({ tier: d.tier, startDate: '', time: '20:30', bestOf: 3, rhythm: 'weekend' })}>{t('Générer le calendrier')}</button>
                    : <button className="btn btn--danger btn--small" disabled={busy} onClick={() => run(() => post('/api/site/admin/season/schedule/delete', { tier: d.tier }), t('Calendrier supprimé.'), t('Supprimer tous les matchs de la {d} ? Impossible s\'il y a déjà des résultats.', { d: divName(d.name) }))}>{t('Supprimer le calendrier')}</button>}
                </div>
                {sched?.tier === d.tier && (
                  <form className="form form--flat" onSubmit={(e: FormEvent) => { e.preventDefault(); run(() => post('/api/site/admin/season/schedule', sched), t('Calendrier généré.')).then((done) => done && setSched(null)); }}>
                    <div className="form__row">
                      <label>{t('Journée 1')}<input type="date" value={sched.startDate} onChange={(e) => setSched({ ...sched, startDate: e.target.value })} required /></label>
                      <label>{t('Heure de Paris')}<input type="time" value={sched.time} onChange={(e) => setSched({ ...sched, time: e.target.value })} required /></label>
                    </div>
                    <div className="form__row">
                      <label>{t('Format')}
                        <select value={sched.bestOf} onChange={(e) => setSched({ ...sched, bestOf: Number(e.target.value) })}>
                          {[1, 3, 5].map((n) => <option key={n} value={n}>Bo{n}</option>)}
                        </select>
                      </label>
                      <label>{t('Rythme')}
                        <select value={sched.rhythm} onChange={(e) => setSched({ ...sched, rhythm: e.target.value })}>
                          <option value="weekend">{t('2 journées par week-end (samedi + dimanche)')}</option>
                          <option value="hebdo">{t('1 journée par semaine')}</option>
                        </select>
                      </label>
                    </div>
                    <div className="form__actions">
                      <button className="btn btn--primary" disabled={busy}>{t('Générer')}</button>
                      <button type="button" className="btn btn--ghost" onClick={() => setSched(null)}>{t('Annuler')}</button>
                    </div>
                  </form>
                )}
              </div>
            ))}
          </div>

          <h3 className="roster__subs-title">{t('Équipes non placées')}</h3>
          {data.unplaced.length === 0 ? <p className="muted">{t('Toutes les équipes sont placées.')}</p> : (
            <ul className="admin-list">
              {data.unplaced.map((x) => (
                <li key={x.tag}>
                  <span><span className="tag-pill">{x.tag}</span> {x.name}</span>
                  {data.divisions.length > 0 ? (
                    <span className="admin-list__tools">
                      <select aria-label={t('Division pour {t}', { t: x.tag })} value={place[x.tag] ?? data.divisions[0].tier} onChange={(e) => setPlace({ ...place, [x.tag]: Number(e.target.value) })}>
                        {data.divisions.map((d) => <option key={d.tier} value={d.tier}>{divName(d.name)}</option>)}
                      </select>
                      <button className="btn btn--ghost btn--small" disabled={busy} onClick={() => run(() => post('/api/site/admin/season/place', { tag: x.tag, tier: place[x.tag] ?? data.divisions[0].tier }), t('[{t}] placée.', { t: x.tag }))}>{t('Placer')}</button>
                    </span>
                  ) : <span className="muted small">{t('Crée d\'abord les divisions.')}</span>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

// ------------------------------------------
// Matchs
// ------------------------------------------
function MatchesTab({ divisions, onChange }: { divisions: number[]; onChange: () => void }) {
  const [division, setDivision] = useState<number | undefined>();
  const [etat, setEtat] = useState('upcoming');
  const res = useAsync(() => api.admin.matches({ division, etat }), [division, etat]);
  const { busy, run, message } = useAction(() => { res.reload(); onChange(); });
  const [open, setOpen] = useState<string | null>(null);

  return (
    <div className="stack">
      <div className="filters">
        <div className="segmented">
          {[['upcoming', t('À venir')], ['problems', t('À traiter')], ['done', t('Terminés')], ['', t('Tous')]].map(([v, l]) => (
            <button key={v} aria-pressed={etat === v} onClick={() => setEtat(v)}>{l}</button>
          ))}
        </div>
        {divisions.length > 1 && (
          <select className="admin-select" aria-label={t('Division')} value={division ?? ''} onChange={(e) => setDivision(Number(e.target.value) || undefined)}>
            <option value="">{t('Toutes les divisions')}</option>
            {divisions.map((d) => <option key={d} value={d}>{t('Division {d}', { d })}</option>)}
          </select>
        )}
      </div>
      {message}
      {res.loading && !res.data ? <Loading /> : res.error ? <ErrorState message={res.error} /> : res.data!.length === 0 ? <p className="muted">{t('Aucun match.')}</p> : (
        <ul className="admin-list">
          {res.data!.map((m) => (
            <li key={m.id} className={open === m.id ? 'is-open' : ''}>
              <span className="admin-match">
                <span className="muted small">{fmtShort(m.scheduledAt)} {fmtTime(m.scheduledAt)}{m.divisionTier ? ` · D${m.divisionTier}` : ''} · Bo{m.bestOf}</span>
                <strong>{m.teamA?.tag ?? '?'} {m.scoreA != null ? `${m.scoreA} – ${m.scoreB}` : 'vs'} {m.teamB?.tag ?? '?'}</strong>
                <span className={`chip chip--${m.status}`}>{MATCH_STATUS[m.status] ?? m.status}</span>
              </span>
              <button className="btn btn--ghost btn--small" onClick={() => setOpen(open === m.id ? null : m.id)} aria-expanded={open === m.id}>{open === m.id ? t('Fermer') : t('Gérer')}</button>
              {open === m.id && <MatchTools match={m} busy={busy} run={run} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function MatchTools({ match: m, busy, run }: { match: Match; busy: boolean; run: ReturnType<typeof useAction>['run'] }) {
  const [score, setScore] = useState({ a: m.scoreA ?? 0, b: m.scoreB ?? 0 });
  const [when, setWhen] = useState({ date: '', time: '' });
  const post = api.admin.post;
  const base = `/api/site/admin/matches/${m.id}`;
  const max = Math.floor(m.bestOf / 2) + 1;
  return (
    <div className="admin-tools">
      <form className="admin-inline" onSubmit={(e) => { e.preventDefault(); run(() => post(`${base}/result`, { scoreA: score.a, scoreB: score.b }), t('Résultat officiel enregistré.')); }}>
        <span className="admin-tools__label">{t('Résultat officiel')}</span>
        <label className="sr-only" htmlFor={`a-${m.id}`}>{m.teamA?.tag}</label>
        <input id={`a-${m.id}`} type="number" min={0} max={max} value={score.a} onChange={(e) => setScore({ ...score, a: Number(e.target.value) })} />
        <span>–</span>
        <label className="sr-only" htmlFor={`b-${m.id}`}>{m.teamB?.tag}</label>
        <input id={`b-${m.id}`} type="number" min={0} max={max} value={score.b} onChange={(e) => setScore({ ...score, b: Number(e.target.value) })} />
        <button className="btn btn--primary btn--small" disabled={busy}>{t('Enregistrer')}</button>
      </form>
      <div className="admin-inline">
        <span className="admin-tools__label">{t('Forfait')}</span>
        {[m.teamA, m.teamB].map((team) => team && (
          <button key={team.tag} className="btn btn--danger btn--small" disabled={busy}
            onClick={() => run(() => post(`${base}/forfeit`, { tag: team.tag }), t('Forfait enregistré pour [{t}].', { t: team.tag }), t('Déclarer [{t}] forfait pour ce match ?', { t: team.tag }))}>
            {t('[{t}] forfait', { t: team.tag })}
          </button>
        ))}
      </div>
      {!isFinished(m.status) && (
        <form className="admin-inline" onSubmit={(e) => { e.preventDefault(); run(() => post(`${base}/reschedule`, when), t('Match déplacé, les capitaines sont prévenus.')); }}>
          <span className="admin-tools__label">{t('Déplacer')}</span>
          <input type="date" aria-label={t('Nouvelle date')} value={when.date} onChange={(e) => setWhen({ ...when, date: e.target.value })} required />
          <input type="time" aria-label={t('Nouvelle heure (Paris)')} value={when.time} onChange={(e) => setWhen({ ...when, time: e.target.value })} required />
          <button className="btn btn--ghost btn--small" disabled={busy}>{t('Déplacer')}</button>
        </form>
      )}
      {!isFinished(m.status) && (
        <div className="admin-inline">
          <span className="admin-tools__label">{t('Discord')}</span>
          <button className="btn btn--ghost btn--small" disabled={busy} onClick={() => run(() => post(`${base}/thread`), t('Fil du match créé sur Discord.'))}>{t('Créer le fil du match')}</button>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------
// Équipes et joueurs
// ------------------------------------------
function TeamsTab({ onChange }: { onChange: () => void }) {
  const res = useAsync(() => api.admin.teams(), []);
  const { busy, run, message } = useAction(() => { res.reload(); onChange(); });
  const [q, setQ] = useState('');
  if (res.loading && !res.data) return <Loading />;
  if (res.error) return <ErrorState message={res.error} />;
  const teams = res.data!.filter((x) => `${x.tag} ${x.name} ${x.players.map((p) => p.name).join(' ')}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="stack">
      <div className="filters">
        <input className="admin-search" type="search" placeholder={t('Chercher une équipe ou un joueur')} aria-label={t('Chercher une équipe ou un joueur')} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {message}
      {teams.length === 0 && <p className="muted">{t('Aucune équipe.')}</p>}
      <div className="admin-teams">
        {teams.map((team) => <TeamCard key={team.tag} team={team} busy={busy} run={run} />)}
      </div>
    </div>
  );
}

function TeamCard({ team, busy, run }: { team: AdminTeam; busy: boolean; run: ReturnType<typeof useAction>['run'] }) {
  const post = api.admin.post;
  const base = `/api/site/admin/teams/${team.tag}`;
  return (
    <div className="panel stack">
      <div className="admin-team__head">
        <h2 className="panel__title"><Link to={`/equipes/${team.tag}`}>{team.name}</Link> <span className="tag-pill">{team.tag}</span></h2>
        <p className="muted small">
          {team.divisionTier ? t('Division {d}', { d: team.divisionTier }) : t('Non placée')} · {tn(team.forfeits, '{n} forfait', '{n} forfaits')} · {t('{n}/2 jokers', { n: team.jokersUsed })}
        </p>
      </div>
      <ul className="admin-list">
        {team.players.map((p) => (
          <li key={p.name}>
            <span>
              {p.profileId ? <Link to={`/joueurs/${p.profileId}`}>{p.name}</Link> : p.name}
              {p.isCaptain && <span className="captain">{t('Capitaine')}</span>}
            </span>
            <span className="admin-list__tools">
              <select aria-label={t('Rôle de {p}', { p: p.name })} value={p.role} disabled={busy}
                onChange={(e) => run(() => post(`${base}/role`, { player: p.name, role: e.target.value }), t('Rôle de {p} mis à jour.', { p: p.name }))}>
                {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </select>
              {!p.isCaptain && <button className="btn btn--ghost btn--small" disabled={busy} onClick={() => run(() => post(`${base}/captain`, { player: p.name }), t('{p} est capitaine.', { p: p.name }))}>{t('Capitaine')}</button>}
              {!p.isCaptain && <button className="btn btn--danger btn--small" disabled={busy} onClick={() => run(() => post(`${base}/kick`, { player: p.name }), t('{p} retiré du roster.', { p: p.name }), t('Retirer {p} de [{t}] ?', { p: p.name, t: team.tag }))}>{t('Retirer')}</button>}
            </span>
          </li>
        ))}
      </ul>
      <div className="form__actions">
        <button className="btn btn--danger btn--small" disabled={busy}
          onClick={() => {
            const typed = window.prompt(t('Dissoudre [{t}] supprime son rôle et ses salons Discord. Les matchs joués restent. Tape le tag {t} pour confirmer.', { t: team.tag }));
            if (typed?.trim().toUpperCase() === team.tag.toUpperCase()) run(() => post(`${base}/disband`), t('[{t}] dissoute.', { t: team.tag }));
          }}>
          {t('Dissoudre l\'équipe')}
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------
// Rangs à vérifier
// ------------------------------------------
function RanksTab({ onChange }: { onChange: () => void }) {
  const res = useAsync(() => api.admin.ranks(), []);
  const { busy, run, message } = useAction(() => { res.reload(); onChange(); });
  if (res.loading && !res.data) return <Loading />;
  if (res.error) return <ErrorState message={res.error} />;
  return (
    <div className="stack">
      <p className="muted">{t('Rangs déclarés par les joueurs et pas encore vérifiés. Compare avec la capture de leur écran de classé.')}</p>
      {message}
      {res.data!.length === 0 ? <p className="muted">{t('Aucun rang à vérifier.')}</p> : (
        <ul className="admin-ranks">
          {res.data!.map((r) => (
            <li key={r.profileId} className="panel">
              <div className="admin-ranks__who">
                <Link to={`/joueurs/${r.profileId}`}><strong>{r.name}</strong></Link>
                <span><RankBadge rank={r.rank} /> {r.rankBest && r.rankBest !== r.rank && <span className="muted small">{t('meilleur :')} <RankBadge rank={r.rankBest} small /></span>}</span>
              </div>
              {r.proofUrl
                ? <a href={r.proofUrl} target="_blank" rel="noopener noreferrer"><img className="admin-ranks__proof" src={r.proofUrl} alt={t('Capture du classé de {p}', { p: r.name })} /></a>
                : <p className="muted small">{t('Pas de capture envoyée.')}</p>}
              <div className="form__actions">
                <button className="btn btn--primary btn--small" disabled={busy} onClick={() => run(() => api.admin.post(`/api/site/admin/ranks/${r.profileId}/valider`), t('Rang de {p} validé.', { p: r.name }))}>{t('Valider')}</button>
                <button className="btn btn--danger btn--small" disabled={busy} onClick={() => run(() => api.admin.post(`/api/site/admin/ranks/${r.profileId}/refuser`), t('Rang de {p} refusé, le joueur est prévenu.', { p: r.name }))}>{t('Refuser')}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ------------------------------------------
// Demandes « Contacter le staff »
// ------------------------------------------
function TicketsTab({ onChange }: { onChange: () => void }) {
  const [closed, setClosed] = useState(false);
  const res = useAsync(() => api.admin.tickets(closed), [closed]);
  const { busy, run, message } = useAction(() => { res.reload(); onChange(); });
  const [answers, setAnswers] = useState<Record<string, string>>({});
  return (
    <div className="stack">
      <div className="filters">
        <div className="segmented">
          <button aria-pressed={!closed} onClick={() => setClosed(false)}>{t('En cours')}</button>
          <button aria-pressed={closed} onClick={() => setClosed(true)}>{t('Closes')}</button>
        </div>
      </div>
      {message}
      {res.loading && !res.data ? <Loading /> : res.error ? <ErrorState message={res.error} /> : res.data!.length === 0 ? <p className="muted">{closed ? t('Aucune demande close.') : t('Aucune demande en cours.')}</p> : (
        <ul className="tickets">
          {res.data!.map((tk) => (
            <li key={tk.id} className={`ticket ticket--${tk.status}`}>
              <div className="ticket__head">
                <h3>{tk.subject}</h3>
                <span className="ticket__status">{tk.status === 'open' ? (tk.claimedBy ? t('Pris en charge par {a}', { a: tk.claimedBy }) : t('Personne dessus')) : t('Close')}</span>
              </div>
              <p className="ticket__meta">
                {t('{c} · de {a} · le {d}', { c: t(tk.category), a: tk.author, d: fmtShort(tk.createdAt) })}
                {tk.authorId && <> · <Link to={`/joueurs/${tk.authorId}`}>{t('voir la fiche')}</Link></>}
              </p>
              <p className="ticket__msg">{tk.message}</p>
              {tk.resolution && <p className="ticket__answer"><strong>{t('Réponse :')}</strong> {tk.resolution}</p>}
              {tk.status === 'open' && (
                <form className="form form--flat" onSubmit={(e) => { e.preventDefault(); run(() => api.admin.post(`/api/site/admin/tickets/${tk.id}/close`, { resolution: answers[tk.id] || '' }), t('Demande close, le joueur a reçu ta réponse.')); }}>
                  <label>{t('Réponse envoyée au joueur')}
                    <textarea rows={3} maxLength={1000} value={answers[tk.id] ?? ''} onChange={(e) => setAnswers({ ...answers, [tk.id]: e.target.value })} placeholder={t('Ex. Score corrigé en 2-1 après vérification des captures.')} />
                  </label>
                  <div className="form__actions">
                    {!tk.claimedBy && <button type="button" className="btn btn--ghost btn--small" disabled={busy} onClick={() => run(() => api.admin.post(`/api/site/admin/tickets/${tk.id}/claim`), t('Tu t\'occupes de cette demande.'))}>{t('Je m\'en occupe')}</button>}
                    <button className="btn btn--primary btn--small" disabled={busy || !(answers[tk.id] || '').trim()}>{t('Clore')}</button>
                  </div>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
