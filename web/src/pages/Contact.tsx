import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { loginUrl, useSession } from '../App';
import { Loading, ErrorState } from '../components';
import { useAsync } from '../hooks';
import { fmtShort } from '../format';
import { DISCORD_INVITE } from '../site-config';
import { t } from '../i18n';

const STATUS = (): Record<string, string> => ({ open: t('En cours'), resolved: t('Résolu'), closed: t('Fermé') });

export default function Contact() {
  const { user, ready } = useSession();
  const data = useAsync(() => (user ? api.tickets() : Promise.resolve(null)), [user?.discordId]);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setBusy(true); setError(''); setSent(false);
    try {
      await api.createTicket({ category: String(f.get('category')), subject: String(f.get('subject')), message: String(f.get('message')) });
      form.reset();
      setSent(true);
      data.reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('Impossible d\'envoyer ta demande pour le moment.'));
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return <section className="page narrow"><Loading /></section>;
  if (!user) {
    return (
      <section className="page narrow">
        <h1 className="page-title">{t('Contacter le staff')}</h1>
        <p className="lede">{t('Une question, un problème avec un match, un joueur à signaler ? Connecte-toi pour écrire au staff : tu suivras ta demande ici et tu recevras la réponse en MP Discord.')}</p>
        <p className="contact-actions">
          <a className="btn btn--discord" href={loginUrl('/contact')}>{t('Se connecter avec Discord')}</a>
          <a className="btn btn--ghost" href={DISCORD_INVITE} target="_blank" rel="noopener noreferrer">{t('Rejoindre le Discord')}</a>
        </p>
      </section>
    );
  }

  const categories = data.data?.categories || {};
  const tickets = data.data?.tickets || [];

  return (
    <section className="page narrow">
      <h1 className="page-title">{t('Contacter le staff')}</h1>
      <p className="lede">{t('Ta demande arrive dans le salon du staff sur Discord. Un admin la prend en charge et te répond en MP ; tu suis son avancement ici.')}</p>

      <form className="form" onSubmit={submit}>
        <div className="form__row">
          <label>{t('Sujet')}
            <select name="category" required defaultValue="">
              <option value="" disabled>{t('Choisis…')}</option>
              {Object.entries(categories).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
            </select>
          </label>
          <label>{t('Titre')}
            <input name="subject" required minLength={5} maxLength={120} placeholder={t('Ex. Score de notre match contre RVL')} />
          </label>
        </div>
        <label>{t('Ta demande')}
          <textarea name="message" rows={6} required minLength={20} maxLength={2000}
            placeholder={t('Explique ce qui se passe : le match concerné, les joueurs, ce que tu attends du staff…')} />
        </label>
        <small className="muted">{t('Pour contester un score, le bouton « Contester » sur Discord ou sur Mon équipe va plus vite : il ouvre directement un litige.')}</small>
        {error && <p className="form__status--error" role="alert">{error}</p>}
        {sent && <p className="post__ok" role="status">{t('Demande envoyée : le staff est prévenu sur Discord.')}</p>}
        <div className="form__actions">
          <button className="btn btn--primary" type="submit" disabled={busy}>{busy ? t('Envoi…') : t('Envoyer au staff')}</button>
        </div>
      </form>

      <h2 className="section-title tickets-title">{t('Tes demandes')}</h2>
      {data.loading && !data.data ? <Loading /> : data.error ? <ErrorState message={data.error} /> : tickets.length === 0 ? (
        <p className="muted">{t('Aucune demande pour l\'instant.')}</p>
      ) : (
        <ul className="tickets">
          {tickets.map((tk) => (
            <li key={tk.id} className={`ticket ticket--${tk.status}`}>
              <div className="ticket__head">
                <h3>{tk.subject}</h3>
                <span className="ticket__status">{STATUS()[tk.status] || tk.status}</span>
              </div>
              <p className="ticket__meta">{t(tk.category)} · {fmtShort(tk.createdAt)}{tk.claimedBy && tk.status === 'open' ? t(' · pris en charge par {nom}', { nom: tk.claimedBy }) : ''}</p>
              <p className="ticket__msg">{tk.message}</p>
              {tk.resolution && <p className="ticket__answer"><strong>{t('Réponse du staff :')}</strong> {tk.resolution}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
