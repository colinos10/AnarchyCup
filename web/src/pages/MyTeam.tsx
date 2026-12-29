import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, type FreePlayer, type MyMatch, type MyTeamData } from '../api';
import { useSession, loginUrl } from '../App';
import { ROLE_LABELS, fmtDay, fmtTime } from '../format';
import { TeamBadge, Loading, ErrorState, roundLabel, rosterOf, RankBadge } from '../components';
import { compressImage } from '../image';
import { t, tn } from '../i18n';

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
        <h1 className="page-title">{t('Mon équipe')}</h1>
        <p>{t('Connecte-toi avec Discord pour créer ton équipe ou répondre à une invitation.')}</p>
        <a className="btn btn--discord" href={loginUrl('/mon-equipe')}>{t('Se connecter avec Discord')}</a>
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
    void run(() => api.createTeam(form), t('Équipe [{tag}] créée. Son rôle et ses salons Discord arrivent dans un instant.', { tag: form.tag.toUpperCase() }));
  };

  return (
    <>
      <h1 className="page-title">{t('Mon équipe')}</h1>
      {data.invitationsReceived.length > 0 && (
        <div className="panel stack">
          <h2 className="panel__title">{t('Invitations reçues')}</h2>
          <ul className="invites">
            {data.invitationsReceived.map((inv) => (
              <li key={inv.id}>
                <TeamBadge team={inv.team} size={44} />
                <span className="invites__text">
                  <strong>{inv.team.name}</strong>
                  <span>{inv.team.tag}{inv.invitedBy ? t(', invitation de {nom}', { nom: inv.invitedBy }) : ''}</span>
                </span>
                <span className="invites__actions">
                  <button className="btn btn--primary" onClick={() => run(() => api.answerInvite(inv.id, true), t('Bienvenue dans {equipe} !', { equipe: inv.team.name }))}>{t('Rejoindre')}</button>
                  <button className="btn btn--ghost" onClick={() => run(() => api.answerInvite(inv.id, false), t('Invitation refusée.'))}>{t('Refuser')}</button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="panel stack">
        <h2 className="panel__title">{t('Créer une équipe')}</h2>
        {!hasIgn ? (
          <p>{t('Renseigne d\'abord ton pseudo Paladins dans')} <Link to="/profil">{t('ton profil')}</Link>{t(' : il apparaîtra dans le roster.')}</p>
        ) : (
          <form className="form form--flat" onSubmit={submit}>
            <div className="form__row">
              <label>
                {t('Nom de l\'équipe')}
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} minLength={2} maxLength={40} required />
              </label>
              <label>
                {t('Tag')}
                <input value={form.tag} onChange={(e) => setForm({ ...form, tag: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} minLength={2} maxLength={6} required placeholder={t('Ex. RVL')} />
                <small>{t('2 à 6 lettres ou chiffres, affiché devant vos pseudos sur Discord.')}</small>
              </label>
            </div>
            <label>
              {t('Logo (facultatif)')}
              <input type="url" value={form.logoUrl} onChange={(e) => setForm({ ...form, logoUrl: e.target.value })} placeholder={t('https://… lien vers une image')} />
            </label>
            <p className="muted small">{t('Tu deviens capitaine. Ensuite, invite tes joueurs depuis cette page : 5 titulaires et jusqu\'à 2 remplaçants.')}</p>
            <div className="form__actions"><button className="btn btn--primary" type="submit">{t('Créer l\'équipe')}</button></div>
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
            <span>{data.isCaptain ? t('Tu es capitaine') : t('Joueur')}</span>
            <Link to={`/equipes/${team.tag}`}>{t('Voir la page publique')}</Link>
          </p>
        </div>
      </header>

      {actionable.length > 0 && (
        <div className="panel stack">
          <h2 className="panel__title">{t('Matchs à déclarer ou confirmer')}</h2>
          {actionable.map((m) => <MatchAction key={m.id} match={m} run={run} />)}
        </div>
      )}

      <div className="panel stack">
        <h2 className="panel__title">{t('Roster')} <span className="muted count">{team.players.length}/7</span></h2>
        <ul className="roster roster--manage">
          {[...starters, ...subs].map((p, i) => (
            <li key={p.name}>
              {p.avatarUrl ? <img src={p.avatarUrl} alt="" width={36} height={36} /> : <span className="avatar-fallback" aria-hidden>{p.name[0]}</span>}
              <span className="roster__name">
                {p.name}
                {p.isCaptain && <span className="captain">{t('Capitaine')}</span>}
                <RankBadge rank={p.rank} verified={p.rankVerified} small />
                {i >= starters.length && <span className="muted small">{t('remplaçant')}</span>}
              </span>
              {data.isCaptain ? (
                <span className="roster__tools">
                  <select aria-label={t('Rôle de {nom}', { nom: p.name })} value={p.role} onChange={(e) => run(() => api.setRole(p.name, e.target.value), t('Rôle mis à jour.'))}>
                    {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                  {!p.isCaptain && (
                    <>
                      <button className="btn btn--ghost btn--small" onClick={() => confirm(t('Nommer {nom} capitaine ? Tu perdras ce rôle.', { nom: p.name })) && run(() => api.makeCaptain(p.name), t('{nom} est maintenant capitaine.', { nom: p.name }))}>{t('Nommer capitaine')}</button>
                      <button className="btn btn--danger btn--small" onClick={() => confirm(t('Retirer {nom} du roster ?', { nom: p.name })) && run(() => api.kick(p.name), t('{nom} a été retiré du roster.', { nom: p.name }))}>{t('Retirer')}</button>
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
            <p>{t('Dissoudre l\'équipe la retire de la ligue et supprime son rôle et ses salons Discord. Possible seulement avant le début de la saison.')}</p>
            <button className="btn btn--danger" onClick={() => confirm(t('Dissoudre définitivement {equipe} ?', { equipe: team.name })) && run(() => api.disbandTeam(), t('Équipe dissoute.'))}>{t('Dissoudre l\'équipe')}</button>
          </>
        ) : (
          <>
            <p>{t('Quitter l\'équipe te retire du roster et de son rôle Discord.')}</p>
            <button className="btn btn--danger" onClick={() => confirm(t('Quitter {equipe} ?', { equipe: team.name })) && run(() => api.leaveTeam(), t('Tu as quitté l\'équipe.'))}>{t('Quitter l\'équipe')}</button>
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
    const timer = setTimeout(() => { api.searchPlayers(q).then(setResults).catch(() => setResults([])); }, 250);
    return () => clearTimeout(timer);
  }, [q]);

  return (
    <div className="panel stack">
      <h2 className="panel__title">{t('Inviter des joueurs')}</h2>
      <label className="search">
        <span className="sr-only">{t('Rechercher un joueur')}</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Pseudo Paladins ou Discord')} />
      </label>
      <p className="muted small">{t('Seuls les joueurs sans équipe qui se sont déjà connectés au site apparaissent. Ils reçoivent un MP Discord.')}</p>
      {results.length > 0 && (
        <ul className="invites">
          {results.map((p) => (
            <li key={p.id}>
              {p.avatarUrl ? <img src={p.avatarUrl} alt="" width={36} height={36} className="round" /> : <span className="avatar-fallback" aria-hidden>{p.name[0]}</span>}
              <span className="invites__text"><strong>{p.name} <RankBadge rank={p.rank} verified={p.rankVerified} small /></strong><span>{p.mainRole ? ROLE_LABELS[p.mainRole] : t('Rôle non précisé')} · {p.region}</span></span>
              <span className="invites__actions">
                <button className="btn btn--primary btn--small" onClick={async () => { if (await run(() => api.invite(p.id), t('Invitation envoyée à {nom}.', { nom: p.name }))) { setQ(''); } }}>{t('Inviter')}</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && results.length === 0 && <p className="muted small">{t('Aucun joueur libre trouvé.')}</p>}

      {sent.length > 0 && (
        <>
          <h3 className="roster__subs-title">{t('Invitations en attente')}</h3>
          <ul className="invites">
            {sent.map((inv) => (
              <li key={inv.id}>
                {inv.avatarUrl ? <img src={inv.avatarUrl} alt="" width={36} height={36} className="round" /> : <span className="avatar-fallback" aria-hidden>{inv.name[0]}</span>}
                <span className="invites__text"><strong>{inv.name}</strong><span>{t('en attente de réponse')}</span></span>
                <span className="invites__actions">
                  <button className="btn btn--ghost btn--small" onClick={() => run(() => api.cancelInvite(inv.id), t('Invitation annulée.'))}>{t('Annuler')}</button>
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
    }, t('Score déclaré : le capitaine adverse a reçu un MP pour le confirmer.'));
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
            {t('Score déclaré :')} <strong className="gold">{match.teamA?.tag} {r.scoreA} - {r.scoreB} {match.teamB?.tag}</strong>
            {r.byMyTeam ? t(', en attente de la confirmation adverse.') : ''}
          </p>
          <p className="shots">{r.screenshots.map((u, i) => <a key={u} href={u} target="_blank" rel="noreferrer">{t('Capture manche {n}', { n: i + 1 })}</a>)}</p>
          {r.canAnswer && !disputing && (
            <div className="form__actions">
              <button className="btn btn--primary" onClick={() => run(() => api.answerReport(r.id, true), t('Score confirmé : le résultat est officiel.'))}>{t('Confirmer le score')}</button>
              <button className="btn btn--danger" onClick={() => setDisputing(true)}>{t('Contester')}</button>
            </div>
          )}
          {disputing && (
            <form className="form form--flat" onSubmit={(e) => { e.preventDefault(); void run(() => api.answerReport(r.id, false, reason), t('Contestation envoyée aux admins.')); }}>
              <label>{t('Qu\'est-ce qui ne va pas ?')}<textarea value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={1000} required rows={3} /></label>
              <div className="form__actions">
                <button className="btn btn--danger" type="submit">{t('Envoyer la contestation')}</button>
                <button className="btn btn--ghost" type="button" onClick={() => setDisputing(false)}>{t('Annuler')}</button>
              </div>
            </form>
          )}
        </div>
      ) : match.canReport ? (
        <form className="form form--flat" onSubmit={submit}>
          <p className="muted small">{t('C\'est le capitaine de l\'équipe gagnante qui déclare, avec une capture de l\'écran de fin de chaque manche.')}</p>
          <div className="form__row form__row--scores">
            <label>{t('Manches gagnées par ton équipe')}<input type="number" min={0} max={toWin} value={my} onChange={(e) => setMy(Number(e.target.value))} /></label>
            <label>{t('Manches gagnées par l\'adversaire')}<input type="number" min={0} max={toWin} value={their} onChange={(e) => setTheir(Number(e.target.value))} /></label>
          </div>
          <label>
            {tn(my + their, 'Captures ({n} attendue)', 'Captures ({n} attendues)')}
            <input type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 5))} />
          </label>
          <div className="form__actions">
            <button className="btn btn--primary" type="submit" disabled={busy || files.length < my + their}>{busy ? t('Envoi…') : t('Déclarer le score')}</button>
          </div>
        </form>
      ) : null}
    </article>
  );
}
