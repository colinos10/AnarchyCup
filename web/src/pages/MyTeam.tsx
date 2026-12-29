import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, type FreePlayer, type MyMatch, type MyTeamData } from '../api';
import { useSession, loginUrl } from '../App';
import { ROLE_LABELS, fmtDay, fmtTime } from '../format';
import { TeamBadge, Loading, ErrorState, roundLabel, rosterOf } from '../components';
import { compressImage } from '../image';

type Flash = { kind: 'ok' | 'error'; text: string } | null;

export default function MyTeam() {
  const { user, ready, setUser } = useSession();
  const [data, setData] = useState<MyTeamData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<Flash>(null);

  const reload = async () => {
    try {
      setData(await api.myTeam());
      const me = await api.me();
      setUser(me.user);
    } catch (err: any) {
      setError(err.message);
    }
  };
  useEffect(() => { if (user) void reload(); }, [user?.discordId]);

  /** Lance une action, affiche le résultat et recharge la page. */
  const run = async (fn: () => Promise<unknown>, okText: string) => {
    setFlash(null);
    try {
      await fn();
      setFlash({ kind: 'ok', text: okText });
      await reload();
      return true;
    } catch (err: any) {
      setFlash({ kind: 'error', text: err.message });
      return false;
    }
  };

  if (!ready) return null;
  if (!user) {
    return (
      <section className="page narrow">
        <h1 className="page-title">Mon équipe</h1>
        <p>Connecte-toi avec Discord pour créer ton équipe ou répondre à une invitation.</p>
        <a className="btn btn--discord" href={loginUrl('/mon-equipe')}>Se connecter avec Discord</a>
      </section>
    );
  }
  if (error) return <section className="page"><ErrorState message={error} /></section>;
  if (!data) return <section className="page"><Loading /></section>;

  return (
    <section className="page narrow-wide">
      {flash && <p className={`banner ${flash.kind === 'error' ? 'banner--error' : 'banner--ok'}`} role="status">{flash.text}</p>}
      {data.team ? <TeamView data={data} run={run} /> : <NoTeam data={data} run={run} hasIgn={!!user.paladinsIgn} />}
    </section>
  );
}

type Run = (fn: () => Promise<unknown>, okText: string) => Promise<boolean>;

// ------------------------------------------------------------------
// Sans équipe : invitations reçues + création
// ------------------------------------------------------------------
function NoTeam({ data, run, hasIgn }: { data: MyTeamData; run: Run; hasIgn: boolean }) {
  const [form, setForm] = useState({ name: '', tag: '', logoUrl: '' });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(() => api.createTeam(form), `Équipe [${form.tag.toUpperCase()}] créée. Son rôle et ses salons Discord arrivent dans un instant.`);
  };

  return (
    <>
      <h1 className="page-title">Mon équipe</h1>
      {data.invitationsReceived.length > 0 && (
        <div className="panel stack">
          <h2 className="panel__title">Invitations reçues</h2>
          <ul className="invites">
            {data.invitationsReceived.map((inv) => (
              <li key={inv.id}>
                <TeamBadge team={inv.team} size={44} />
                <span className="invites__text">
                  <strong>{inv.team.name}</strong>
                  <span>{inv.team.tag}{inv.invitedBy ? `, invitation de ${inv.invitedBy}` : ''}</span>
                </span>
                <span className="invites__actions">
                  <button className="btn btn--primary" onClick={() => run(() => api.answerInvite(inv.id, true), `Bienvenue dans ${inv.team.name} !`)}>Rejoindre</button>
                  <button className="btn btn--ghost" onClick={() => run(() => api.answerInvite(inv.id, false), 'Invitation refusée.')}>Refuser</button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="panel stack">
        <h2 className="panel__title">Créer une équipe</h2>
        {!hasIgn ? (
          <p>Renseigne d'abord ton pseudo Paladins dans <Link to="/profil">ton profil</Link> : il apparaîtra dans le roster.</p>
        ) : (
          <form className="form form--flat" onSubmit={submit}>
            <div className="form__row">
              <label>
                Nom de l'équipe
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} minLength={2} maxLength={40} required />
              </label>
              <label>
                Tag
                <input value={form.tag} onChange={(e) => setForm({ ...form, tag: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} minLength={2} maxLength={6} required placeholder="Ex. RVL" />
                <small>2 à 6 lettres ou chiffres, affiché devant vos pseudos sur Discord.</small>
              </label>
            </div>
            <label>
              Logo (facultatif)
              <input type="url" value={form.logoUrl} onChange={(e) => setForm({ ...form, logoUrl: e.target.value })} placeholder="https://… lien vers une image" />
            </label>
            <p className="muted small">Tu deviens capitaine. Ensuite, invite tes joueurs depuis cette page : 5 titulaires et jusqu'à 2 remplaçants.</p>
            <div className="form__actions"><button className="btn btn--primary" type="submit">Créer l'équipe</button></div>
          </form>
        )}
      </div>
    </>
  );
}

// ------------------------------------------------------------------
// Avec équipe
// ------------------------------------------------------------------
function TeamView({ data, run }: { data: MyTeamData; run: Run }) {
  const team = data.team!;
  const { starters, subs } = rosterOf(team);
  const actionable = data.matches.filter((m) => m.canReport || m.pendingReport);

  return (
    <>
      <header className="team-hero">
        <TeamBadge team={team} size={72} />
        <div>
          <h1 className="team-hero__name">{team.name}</h1>
          <p className="team-hero__meta">
            <span className="tag-pill">{team.tag}</span>
            <span>{data.isCaptain ? 'Tu es capitaine' : 'Joueur'}</span>
            <Link to={`/equipes/${team.tag}`}>Voir la page publique</Link>
          </p>
        </div>
      </header>

      {actionable.length > 0 && (
        <div className="panel stack">
          <h2 className="panel__title">Matchs à déclarer ou confirmer</h2>
          {actionable.map((m) => <MatchAction key={m.id} match={m} run={run} />)}
        </div>
      )}

      <div className="panel stack">
        <h2 className="panel__title">Roster <span className="muted count">{team.players.length}/7</span></h2>
        <ul className="roster roster--manage">
          {[...starters, ...subs].map((p, i) => (
            <li key={p.name}>
              {p.avatarUrl ? <img src={p.avatarUrl} alt="" width={36} height={36} /> : <span className="avatar-fallback" aria-hidden>{p.name[0]}</span>}
              <span className="roster__name">
                {p.name}
                {p.isCaptain && <span className="captain">Capitaine</span>}
                {i >= starters.length && <span className="muted small">remplaçant</span>}
              </span>
              {data.isCaptain ? (
                <span className="roster__tools">
                  <select aria-label={`Rôle de ${p.name}`} value={p.role} onChange={(e) => run(() => api.setRole(p.name, e.target.value), 'Rôle mis à jour.')}>
                    {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                  {!p.isCaptain && (
                    <>
                      <button className="btn btn--ghost btn--small" onClick={() => confirm(`Nommer ${p.name} capitaine ? Tu perdras ce rôle.`) && run(() => api.makeCaptain(p.name), `${p.name} est maintenant capitaine.`)}>Nommer capitaine</button>
                      <button className="btn btn--danger btn--small" onClick={() => confirm(`Retirer ${p.name} du roster ?`) && run(() => api.kick(p.name), `${p.name} a été retiré du roster.`)}>Retirer</button>
                    </>
                  )}
                </span>
              ) : (
                <span className="roster__role">{ROLE_LABELS[p.role] ?? p.role}</span>
              )}
            </li>
          ))}
        </ul>
      </div>

      {data.isCaptain && team.players.length < 7 && <InvitePanel sent={data.invitationsSent} run={run} />}

      <div className="panel stack danger-zone">
        {data.isCaptain ? (
          <>
            <p>Dissoudre l'équipe la retire de la ligue et supprime son rôle et ses salons Discord. Possible seulement avant le début de la saison.</p>
            <button className="btn btn--danger" onClick={() => confirm(`Dissoudre définitivement ${team.name} ?`) && run(() => api.disbandTeam(), 'Équipe dissoute.')}>Dissoudre l'équipe</button>
          </>
        ) : (
          <>
            <p>Quitter l'équipe te retire du roster et de son rôle Discord.</p>
            <button className="btn btn--danger" onClick={() => confirm(`Quitter ${team.name} ?`) && run(() => api.leaveTeam(), 'Tu as quitté l\'équipe.')}>Quitter l'équipe</button>
          </>
        )}
      </div>
    </>
  );
}

function InvitePanel({ sent, run }: { sent: MyTeamData['invitationsSent']; run: Run }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<FreePlayer[]>([]);

  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(() => { api.searchPlayers(q).then(setResults).catch(() => setResults([])); }, 250);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="panel stack">
      <h2 className="panel__title">Inviter des joueurs</h2>
      <label className="search">
        <span className="sr-only">Rechercher un joueur</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pseudo Paladins ou Discord" />
      </label>
      <p className="muted small">Seuls les joueurs sans équipe qui se sont déjà connectés au site apparaissent. Ils reçoivent un MP Discord.</p>
      {results.length > 0 && (
        <ul className="invites">
          {results.map((p) => (
            <li key={p.id}>
              {p.avatarUrl ? <img src={p.avatarUrl} alt="" width={36} height={36} className="round" /> : <span className="avatar-fallback" aria-hidden>{p.name[0]}</span>}
              <span className="invites__text"><strong>{p.name}</strong><span>{p.mainRole ? ROLE_LABELS[p.mainRole] : 'Rôle non précisé'} · {p.region}</span></span>
              <span className="invites__actions">
                <button className="btn btn--primary btn--small" onClick={async () => { if (await run(() => api.invite(p.id), `Invitation envoyée à ${p.name}.`)) { setQ(''); } }}>Inviter</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && results.length === 0 && <p className="muted small">Aucun joueur libre trouvé.</p>}

      {sent.length > 0 && (
        <>
          <h3 className="roster__subs-title">Invitations en attente</h3>
          <ul className="invites">
            {sent.map((inv) => (
              <li key={inv.id}>
                {inv.avatarUrl ? <img src={inv.avatarUrl} alt="" width={36} height={36} className="round" /> : <span className="avatar-fallback" aria-hidden>{inv.name[0]}</span>}
                <span className="invites__text"><strong>{inv.name}</strong><span>en attente de réponse</span></span>
                <span className="invites__actions">
                  <button className="btn btn--ghost btn--small" onClick={() => run(() => api.cancelInvite(inv.id), 'Invitation annulée.')}>Annuler</button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function MatchAction({ match, run }: { match: MyMatch; run: Run }) {
  const [my, setMy] = useState(2);
  const [their, setTheir] = useState(0);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [disputing, setDisputing] = useState(false);
  const toWin = Math.floor(match.bestOf / 2) + 1;
  const r = match.pendingReport;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    await run(async () => {
      const urls: string[] = [];
      for (const f of files) urls.push((await api.upload(await compressImage(f))).url);
      await api.report(match.id, my, their, urls);
    }, 'Score déclaré : le capitaine adverse a reçu un MP pour le confirmer.');
    setBusy(false);
  }

  return (
    <article className="match-action">
      <header>
        <strong>{match.teamA?.tag} vs {match.teamB?.tag}</strong>
        <span className="muted">{roundLabel(match)} · {fmtDay(match.scheduledAt)} {fmtTime(match.scheduledAt)} · Bo{match.bestOf}</span>
      </header>

      {r ? (
        <div>
          <p>
            Score déclaré : <strong className="gold">{match.teamA?.tag} {r.scoreA} - {r.scoreB} {match.teamB?.tag}</strong>
            {r.byMyTeam ? ', en attente de la confirmation adverse.' : ''}
          </p>
          <p className="shots">{r.screenshots.map((u, i) => <a key={u} href={u} target="_blank" rel="noreferrer">Capture manche {i + 1}</a>)}</p>
          {r.canAnswer && !disputing && (
            <div className="form__actions">
              <button className="btn btn--primary" onClick={() => run(() => api.answerReport(r.id, true), 'Score confirmé : le résultat est officiel.')}>Confirmer le score</button>
              <button className="btn btn--danger" onClick={() => setDisputing(true)}>Contester</button>
            </div>
          )}
          {disputing && (
            <form className="form form--flat" onSubmit={(e) => { e.preventDefault(); void run(() => api.answerReport(r.id, false, reason), 'Contestation envoyée aux admins.'); }}>
              <label>Qu'est-ce qui ne va pas ?<textarea value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={1000} required rows={3} /></label>
              <div className="form__actions">
                <button className="btn btn--danger" type="submit">Envoyer la contestation</button>
                <button className="btn btn--ghost" type="button" onClick={() => setDisputing(false)}>Annuler</button>
              </div>
            </form>
          )}
        </div>
      ) : match.canReport ? (
        <form className="form form--flat" onSubmit={submit}>
          <p className="muted small">C'est le capitaine de l'équipe gagnante qui déclare, avec une capture de l'écran de fin de chaque manche.</p>
          <div className="form__row form__row--scores">
            <label>Manches gagnées par ton équipe<input type="number" min={0} max={toWin} value={my} onChange={(e) => setMy(Number(e.target.value))} /></label>
            <label>Manches gagnées par l'adversaire<input type="number" min={0} max={toWin} value={their} onChange={(e) => setTheir(Number(e.target.value))} /></label>
          </div>
          <label>
            Captures ({my + their} attendue{my + their > 1 ? 's' : ''})
            <input type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 5))} />
          </label>
          <div className="form__actions">
            <button className="btn btn--primary" type="submit" disabled={busy || files.length < my + their}>{busy ? 'Envoi…' : 'Déclarer le score'}</button>
          </div>
        </form>
      ) : null}
    </article>
  );
}
