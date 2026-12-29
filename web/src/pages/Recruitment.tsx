import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError, type RecruitPost, type PostFilters } from '../api';
import { loginUrl, useSession } from '../App';
import { TeamBadge, Loading, ErrorState, Empty, RankBadge } from '../components';
import { useAsync } from '../hooks';
import { ROLE_LABELS, fmtShort, divName } from '../format';
import { t } from '../i18n';

const REGIONS = ['EU', 'NA', 'BR', 'LATAM', 'SEA', 'OCE', 'OTHER'];
const REGION_LABELS: Record<string, string> = new Proxy({ OTHER: 'Autre' } as Record<string, string>, { get: (m, k: string) => (k in m ? t(m[k]) : undefined) });
const TYPE_LABELS = { get lft() { return t('Cherche une équipe'); }, get lfp() { return t('Recrute'); } };

function tierLabel(tier: number | null, divisions: { tier: number; name: string }[]) {
  if (tier === null) return null;
  const n = divisions.find((d) => d.tier === tier)?.name;
  return n ? divName(n) : t('Division {d}', { d: tier });
}

function PostForm({ isCaptain, hasTeam, divisions, onDone }: {
  isCaptain: boolean; hasTeam: boolean; divisions: { tier: number; name: string }[]; onDone: () => void;
}) {
  const [type, setType] = useState<'lft' | 'lfp'>(isCaptain ? 'lfp' : 'lft');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const blocked = type === 'lft' ? hasTeam : !isCaptain;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError('');
    try {
      await api.createPost({
        type,
        role: f.get('role') || null,
        region: f.get('region'),
        targetTier: f.get('targetTier') || null,
        availability: f.get('availability'),
        twitchUrl: f.get('twitchUrl'),
        description: f.get('description')
      });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('Impossible de publier pour le moment.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form recruit-form" onSubmit={submit}>
      <div className="segmented" role="group" aria-label={t('Type d\'annonce')}>
        <button type="button" aria-pressed={type === 'lft'} onClick={() => setType('lft')}>{t('Je cherche une équipe')}</button>
        <button type="button" aria-pressed={type === 'lfp'} onClick={() => setType('lfp')}>{t('Mon équipe recrute')}</button>
      </div>
      {blocked ? (
        <p className="muted">
          {type === 'lft'
            ? <>{t('Tu as déjà une équipe. Pour en chercher une autre, quitte-la d\'abord depuis')} <Link to="/mon-equipe">{t('Mon équipe')}</Link>.</>
            : hasTeam
              ? t('Seul le capitaine peut publier l\'annonce de recrutement de l\'équipe.')
              : <>{t('Crée d\'abord ton équipe depuis')} <Link to="/mon-equipe">{t('Mon équipe')}</Link>.</>}
        </p>
      ) : (
        <>
          <div className="form__row form__row--3">
            <label>
              {type === 'lft' ? t('Ton rôle') : t('Rôle recherché')}
              <select name="role" defaultValue="">
                <option value="">{t('Peu importe')}</option>
                {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label>
              {t('Région')}
              <select name="region" defaultValue="EU">
                {REGIONS.map((r) => <option key={r} value={r}>{REGION_LABELS[r] || r}</option>)}
              </select>
            </label>
            <label>
              {t('Division visée')}
              <select name="targetTier" defaultValue="">
                <option value="">{t('Pas encore classé')}</option>
                {divisions.map((d) => <option key={d.tier} value={d.tier}>{divName(d.name)}</option>)}
              </select>
            </label>
          </div>
          <label>
            {type === 'lft' ? t('Présente-toi') : t('Présente ton équipe')}
            <textarea name="description" rows={5} maxLength={2000} required minLength={20}
              placeholder={type === 'lft'
                ? t('Tes champions, ton niveau, ce que tu cherches dans une équipe…')
                : t('Votre niveau, votre ambiance, le profil que vous cherchez…')} />
          </label>
          <div className="form__row">
            <label>
              {t('Disponibilités (facultatif)')}
              <input name="availability" maxLength={200} placeholder={t('Ex. soirs de semaine après 20h, week-ends')} />
            </label>
            <label>
              {t('Chaîne Twitch (facultatif)')}
              <input name="twitchUrl" maxLength={200} placeholder="https://twitch.tv/…" />
            </label>
          </div>
          <small className="muted">{t('Une seule annonce ouverte à la fois : la nouvelle remplace l\'ancienne. Elle disparaît au bout de 30 jours.')}</small>
          {error && <p className="form__status--error" role="alert">{error}</p>}
          <div className="form__actions">
            <button className="btn btn--primary" type="submit" disabled={busy}>{busy ? t('Publication…') : t('Publier l\'annonce')}</button>
          </div>
        </>
      )}
    </form>
  );
}

function PostCard({ post, divisions, canInvite, loggedIn, onChange }: {
  post: RecruitPost; divisions: { tier: number; name: string }[]; canInvite: boolean; loggedIn: boolean; onChange: () => void;
}) {
  const [writing, setWriting] = useState(false);
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true); setStatus(null);
    try {
      await fn();
      setStatus({ ok: true, text: ok });
      setWriting(false);
      onChange();
    } catch (err) {
      setStatus({ ok: false, text: err instanceof ApiError ? err.message : t('Ça n\'a pas marché, réessaie.') });
    } finally {
      setBusy(false);
    }
  }

  const tier = tierLabel(post.targetTier, divisions);
  const facts = [
    post.role ? ROLE_LABELS[post.role] : post.type === 'lfp' ? t('Tous rôles') : t('Flex'),
    REGION_LABELS[post.region] || post.region,
    tier
  ].filter(Boolean);

  return (
    <article className={`post post--${post.type}`}>
      <header className="post__head">
        {post.team ? <TeamBadge team={post.team} size={44} /> : (
          <span className="post__avatar" aria-hidden="true">
            {post.author.avatarUrl ? <img src={post.author.avatarUrl} alt="" width={44} height={44} /> : post.author.name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="post__who">
          <h3>{post.team ? <Link to={`/equipes/${post.team.tag}`}>{post.team.name}</Link> : post.author.name}{!post.team && <RankBadge rank={post.author.rank} verified={post.author.rankVerified} small />}</h3>
          <p>
            <span className="post__type">{TYPE_LABELS[post.type]}</span>
            {facts.map((f) => <span key={f}>{f}</span>)}
          </p>
        </div>
        <time className="post__date" dateTime={post.createdAt}>{fmtShort(post.createdAt)}</time>
      </header>
      <p className="post__text">{post.description}</p>
      {(post.availability || post.twitchUrl) && (
        <dl className="post__extra">
          {post.availability && <><dt>{t('Dispo')}</dt><dd>{post.availability}</dd></>}
          {post.twitchUrl && <><dt>Twitch</dt><dd><a href={post.twitchUrl} target="_blank" rel="noopener noreferrer">{post.twitchUrl.replace('https://www.', '')}</a></dd></>}
        </dl>
      )}

      {post.mine ? (
        <div className="post__mine">
          <h4>{post.responses.length ? t('Réponses ({n})', { n: post.responses.length }) : t('Pas encore de réponse')}</h4>
          {post.responses.map((r, i) => (
            <div key={i} className="response">
              <p className="response__who"><strong>{r.from}</strong>{r.team && <> · {r.team}</>}{r.discord && <> · {t('Discord :')} <code>{r.discord}</code></>}</p>
              <p>{r.message}</p>
            </div>
          ))}
          <div className="post__actions">
            <button className="btn btn--ghost btn--small" disabled={busy} onClick={() => run(() => api.closePost(post.id), t('Annonce fermée.'))}>{t('Fermer l\'annonce')}</button>
          </div>
        </div>
      ) : !loggedIn ? (
        <div className="post__actions"><a className="btn btn--ghost btn--small" href={loginUrl('/recrutement')}>{t('Se connecter pour répondre')}</a></div>
      ) : writing ? (
        <form className="post__reply" onSubmit={(e) => { e.preventDefault(); void run(() => api.contactPost(post.id, message), t('Message envoyé : la personne le reçoit en MP Discord avec ton pseudo.')); }}>
          <label htmlFor={`msg-${post.id}`}>{t('Ton message')}</label>
          <textarea id={`msg-${post.id}`} rows={3} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} autoFocus
            placeholder={post.type === 'lft' ? t('Présente ton équipe et propose un essai…') : t('Présente-toi, ton rôle, tes champions…')} />
          <div className="post__actions">
            <button className="btn btn--primary btn--small" type="submit" disabled={busy || message.trim().length < 5}>{t('Envoyer')}</button>
            <button className="btn btn--ghost btn--small" type="button" onClick={() => setWriting(false)}>{t('Annuler')}</button>
          </div>
        </form>
      ) : (
        <div className="post__actions">
          {post.contacted ? <span className="muted">{t('Tu as déjà répondu à cette annonce.')}</span> : (
            <button className="btn btn--primary btn--small" onClick={() => setWriting(true)}>{t('Répondre')}</button>
          )}
          {canInvite && post.type === 'lft' && (
            <button className="btn btn--ghost btn--small" disabled={busy} onClick={() => run(() => api.inviteFromPost(post.id), t('{nom} a reçu une invitation dans ton équipe.', { nom: post.author.name }))}>
              {t('Inviter dans mon équipe')}
            </button>
          )}
        </div>
      )}
      {status && <p className={status.ok ? 'post__ok' : 'form__status--error'} role="status">{status.text}</p>}
    </article>
  );
}

export default function Recruitment() {
  const { user, ready } = useSession();
  const [params, setParams] = useSearchParams();
  const [showForm, setShowForm] = useState(false);
  const [q, setQ] = useState(params.get('q') || '');
  const filters: PostFilters = {
    type: params.get('type') || undefined,
    role: params.get('role') || undefined,
    region: params.get('region') || undefined,
    division: params.get('division') || undefined,
    q: params.get('q') || undefined
  };
  const season = useAsync(() => api.season(), []);
  const posts = useAsync(() => api.posts(filters), [params.toString(), user?.discordId]);
  const divisions = season.data?.divisions || [];

  // Recherche texte : on attend que la frappe s'arrête
  useEffect(() => {
    const t = setTimeout(() => setFilter('q', q.trim()), 350);
    return () => clearTimeout(t);
  }, [q]);

  function setFilter(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    if (next.toString() !== params.toString()) setParams(next, { replace: true });
  }

  const isCaptain = !!user?.team?.isCaptain;
  const myPosts = (posts.data || []).filter((p) => p.mine);
  const others = (posts.data || []).filter((p) => !p.mine);

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('Recrutement')}</h1>
          <p className="lede">{t('Des joueurs qui cherchent une équipe, des équipes qui complètent leur roster. Réponds à une annonce : la personne reçoit ton message en MP Discord.')}</p>
        </div>
        {ready && (user ? (
          <button className="btn btn--primary" aria-expanded={showForm} onClick={() => setShowForm(!showForm)}>
            {showForm ? t('Fermer le formulaire') : t('Publier une annonce')}
          </button>
        ) : (
          <a className="btn btn--discord" href={loginUrl('/recrutement')}>{t('Se connecter pour publier')}</a>
        ))}
      </div>

      {showForm && user && (
        <PostForm isCaptain={isCaptain} hasTeam={!!user.team} divisions={divisions}
          onDone={() => { setShowForm(false); posts.reload(); }} />
      )}

      <div className="filters">
        <div className="segmented" role="group" aria-label={t('Type d\'annonce')}>
          {[['', t('Toutes')], ['lft', t('Joueurs')], ['lfp', t('Équipes')]].map(([v, l]) => (
            <button key={v} aria-pressed={(filters.type || '') === v} onClick={() => setFilter('type', v)}>{l}</button>
          ))}
        </div>
        <select className="select" aria-label={t('Rôle')} value={filters.role || ''} onChange={(e) => setFilter('role', e.target.value)}>
          <option value="">{t('Tous les rôles')}</option>
          {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="select" aria-label={t('Région')} value={filters.region || ''} onChange={(e) => setFilter('region', e.target.value)}>
          <option value="">{t('Toutes les régions')}</option>
          {REGIONS.map((r) => <option key={r} value={r}>{REGION_LABELS[r] || r}</option>)}
        </select>
        <select className="select" aria-label={t('Division visée')} value={filters.division || ''} onChange={(e) => setFilter('division', e.target.value)}>
          <option value="">{t('Toutes les divisions')}</option>
          {divisions.map((d) => <option key={d.tier} value={d.tier}>{divName(d.name)}</option>)}
          <option value="aucune">{t('Pas encore classé')}</option>
        </select>
        <input className="select select--search" type="search" aria-label={t('Rechercher')} placeholder={t('Pseudo, équipe, champion…')} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {posts.loading && !posts.data ? <Loading /> : posts.error ? <ErrorState message={posts.error} /> : (
        <>
          {myPosts.length > 0 && (
            <div className="posts posts--mine">
              <h2 className="section-title">{t('Ton annonce')}</h2>
              {myPosts.map((p) => <PostCard key={p.id} post={p} divisions={divisions} canInvite={false} loggedIn onChange={posts.reload} />)}
            </div>
          )}
          {others.length === 0 ? (
            <Empty>{t('Aucune annonce ne correspond.')} {user ? t('Publie la tienne pour lancer le mouvement.') : t('Connecte-toi pour publier la tienne.')}</Empty>
          ) : (
            <div className="posts">
              {others.map((p) => <PostCard key={p.id} post={p} divisions={divisions} canInvite={isCaptain} loggedIn={!!user} onChange={posts.reload} />)}
            </div>
          )}
        </>
      )}
    </section>
  );
}
