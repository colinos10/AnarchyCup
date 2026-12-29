import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError, type Scrim } from '../api';
import { loginUrl, useSession } from '../App';
import { TeamBadge, Loading, ErrorState, Empty } from '../components';
import { useAsync } from '../hooks';
import { fmtDay, fmtTime, divName } from '../format';
import { t } from '../i18n';

function todayParis() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
}

function ScrimForm({ onDone }: { onDone: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError('');
    try {
      await api.createScrim({
        date: String(f.get('date')), time: String(f.get('time')),
        bestOf: Number(f.get('bestOf')), note: String(f.get('note') || '')
      });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('Impossible de proposer ce scrim pour le moment.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="form recruit-form" onSubmit={submit}>
      <div className="form__row form__row--3">
        <label>{t('Date')}<input type="date" name="date" required min={todayParis()} defaultValue={todayParis()} /></label>
        <label>{t('Heure (Paris)')}<input type="time" name="time" required defaultValue="21:00" /></label>
        <label>{t('Format')}
          <select name="bestOf" defaultValue="3">
            <option value="1">Bo1</option><option value="3">Bo3</option><option value="5">Bo5</option>
          </select>
        </label>
      </div>
      <label>{t('Précisions (facultatif)')}
        <input name="note" maxLength={300} placeholder={t('Ex. on cherche une équipe de D1, cartes libres')} />
      </label>
      {error && <p className="form__status--error" role="alert">{error}</p>}
      <div className="form__actions">
        <button className="btn btn--primary" type="submit" disabled={busy}>{busy ? t('Publication…') : t('Proposer le scrim')}</button>
      </div>
    </form>
  );
}

function ScrimCard({ scrim, onChange }: { scrim: Scrim; onChange: () => void }) {
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true); setStatus(null);
    try { await fn(); setStatus({ ok: true, text: ok }); onChange(); }
    catch (err) { setStatus({ ok: false, text: err instanceof ApiError ? err.message : t('Ça n\'a pas marché, réessaie.') }); }
    finally { setBusy(false); }
  }
  return (
    <li className={`scrim scrim--${scrim.status}`}>
      <div className="scrim__when">
        <span className="scrim__day">{fmtDay(scrim.scheduledAt)}</span>
        <span className="scrim__time">{fmtTime(scrim.scheduledAt)}</span>
      </div>
      <div className="scrim__teams">
        <span className="scrim__team"><TeamBadge team={scrim.team} size={36} /><Link to={`/equipes/${scrim.team.tag}`}>{scrim.team.name}</Link></span>
        {scrim.opponent ? (
          <>
            <span className="scrim__vs">{t('contre')}</span>
            <span className="scrim__team"><TeamBadge team={scrim.opponent} size={36} /><Link to={`/equipes/${scrim.opponent.tag}`}>{scrim.opponent.name}</Link></span>
          </>
        ) : <span className="scrim__open">{t('cherche un adversaire')}</span>}
      </div>
      <div className="scrim__meta">
        <span>Bo{scrim.bestOf}</span>
        {scrim.divisionTier && <span>{t('Division {d}', { d: scrim.divisionTier })}</span>}
        {scrim.status === 'booked' && <span className="scrim__booked">{t('Réservé')}</span>}
      </div>
      {scrim.note && <p className="scrim__note">{scrim.note}</p>}
      <div className="scrim__actions">
        {scrim.canAccept && (
          <button className="btn btn--primary btn--small" disabled={busy} onClick={() => run(() => api.acceptScrim(scrim.id), t('Scrim réservé : les deux capitaines sont prévenus en MP Discord.'))}>
            {t('Accepter')}
          </button>
        )}
        {scrim.canCancel && (
          <button className="btn btn--ghost btn--small" disabled={busy} onClick={() => run(() => api.cancelScrim(scrim.id), scrim.mine ? t('Scrim annulé.') : t('Ton équipe s\'est retirée de ce scrim.'))}>
            {scrim.mine ? t('Annuler') : t('Se retirer')}
          </button>
        )}
      </div>
      {status && <p className={status.ok ? 'post__ok' : 'form__status--error'} role="status">{status.text}</p>}
    </li>
  );
}

export default function Scrims() {
  const { user, ready } = useSession();
  const [params, setParams] = useSearchParams();
  const [showForm, setShowForm] = useState(false);
  const division = params.get('division') || '';
  const season = useAsync(() => api.season(), []);
  const list = useAsync(() => api.scrims(division || undefined), [division, user?.discordId]);
  const isCaptain = !!user?.team?.isCaptain;
  const mine = (list.data || []).filter((s) => s.involved);
  const open = (list.data || []).filter((s) => !s.involved);

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('Scrims')}</h1>
          <p className="lede">{t('Des matchs d\'entraînement entre équipes de la ligue. Un capitaine propose un créneau, un autre l\'accepte : les deux sont prévenus en MP Discord.')}</p>
        </div>
        {ready && (isCaptain ? (
          <button className="btn btn--primary" aria-expanded={showForm} onClick={() => setShowForm(!showForm)}>
            {showForm ? t('Fermer le formulaire') : t('Proposer un scrim')}
          </button>
        ) : user ? (
          <p className="muted small">{t('Seuls les capitaines proposent et acceptent les scrims.')}</p>
        ) : (
          <a className="btn btn--discord" href={loginUrl('/scrims')}>{t('Se connecter avec Discord')}</a>
        ))}
      </div>

      {showForm && isCaptain && <ScrimForm onDone={() => { setShowForm(false); list.reload(); }} />}

      <div className="filters">
        <select className="select" aria-label={t('Division')} value={division} onChange={(e) => {
          const next = new URLSearchParams(params);
          if (e.target.value) next.set('division', e.target.value); else next.delete('division');
          setParams(next, { replace: true });
        }}>
          <option value="">{t('Toutes les divisions')}</option>
          {(season.data?.divisions || []).map((d) => <option key={d.id} value={d.tier}>{divName(d.name)}</option>)}
        </select>
      </div>

      {list.loading && !list.data ? <Loading /> : list.error ? <ErrorState message={list.error} /> : (
        <>
          {mine.length > 0 && (
            <>
              <h2 className="section-title">{t('Les scrims de ton équipe')}</h2>
              <ul className="scrims">{mine.map((s) => <ScrimCard key={s.id} scrim={s} onChange={list.reload} />)}</ul>
            </>
          )}
          <h2 className="section-title">{t('Créneaux ouverts')}</h2>
          {open.length ? (
            <ul className="scrims">{open.map((s) => <ScrimCard key={s.id} scrim={s} onChange={list.reload} />)}</ul>
          ) : <Empty>{t('Aucun créneau ouvert pour l\'instant.')} {isCaptain ? t('Propose le premier.') : t('Reviens plus tard, ou demande à ton capitaine d\'en proposer un.')}</Empty>}
        </>
      )}
    </section>
  );
}
