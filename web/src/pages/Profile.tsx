import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, type Me } from '../api';
import { useSession, loginUrl } from '../App';
import { ROLE_LABELS } from '../format';
import { t } from '../i18n';
import RankPanel from './RankPanel';

const REGIONS = (): Record<string, string> => ({ EU: t('Europe'), NA: t('Amérique du Nord'), BR: t('Brésil'), LATAM: t('Amérique latine'), SEA: t('Asie du Sud-Est'), OCE: t('Océanie'), OTHER: t('Autre') });

export default function Profile() {
  const { user, ready, setUser } = useSession();
  const navigate = useNavigate();
  const [form, setForm] = useState<Partial<Me>>({});
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (user) setForm(user); }, [user]);

  if (!ready) return null;
  if (!user) {
    return (
      <section className="page narrow">
        <h1 className="page-title">{t('Mon profil')}</h1>
        <p>{t('Connecte-toi avec ton compte Discord pour créer ton profil de joueur.')}</p>
        <a className="btn btn--discord" href={loginUrl('/profil')}>{t('Se connecter avec Discord')}</a>
      </section>
    );
  }

  const field = (key: keyof Me) => ({
    value: (form[key] as string) ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: e.target.value })
  });

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      const res = await api.updateMe({
        paladinsIgn: form.paladinsIgn, paladinsId: form.paladinsId, region: form.region,
        mainRole: form.mainRole || null, twitchUrl: form.twitchUrl, hasWolper: !!form.hasWolper
      });
      setUser(res.user);
      setStatus({ kind: 'ok', text: t('Profil enregistré.') });
    } catch (err: any) {
      setStatus({ kind: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function logout() {
    await api.logout().catch(() => null);
    setUser(null);
    navigate('/');
  }

  const incomplete = !user.paladinsIgn || !user.paladinsId;

  return (
    <section className="page narrow">
      <header className="profile-head">
        {user.avatarUrl ? <img src={user.avatarUrl} alt="" width={64} height={64} /> : null}
        <div>
          <h1 className="page-title page-title--tight">{user.username}</h1>
          <p className="muted">
            {user.team
              ? <>{t('Joue pour')} <Link to={`/equipes/${user.team.tag}`}><strong>{user.team.tag}</strong> {user.team.name}</Link>{user.team.isCaptain ? t(', capitaine') : ''}.</>
              : <>{t('Pas encore dans une équipe.')} <Link to="/mon-equipe">{t('Créer ou rejoindre une équipe')}</Link></>}
          </p>
          <p className="muted small"><Link to="/contact">{t('Contacter le staff et suivre tes demandes')}</Link></p>
        </div>
      </header>

      {incomplete && <p className="banner">{t('Renseigne ton pseudo et ton ID Paladins : ils sont nécessaires pour jouer dans la ligue.')}</p>}

      <form className="form" onSubmit={save}>
        <div className="form__row">
          <label>
            {t('Pseudo Paladins')}
            <input {...field('paladinsIgn')} maxLength={32} autoComplete="off" placeholder={t('Ton pseudo en jeu')} />
          </label>
          <label>
            {t('ID Paladins')}
            <input {...field('paladinsId')} inputMode="numeric" pattern="\d{3,20}" maxLength={20} placeholder={t('Ex. 123456789')} />
            <small>{t('Visible dans ton profil en jeu, ou sur un site de stats Paladins.')}</small>
          </label>
        </div>
        <div className="form__row">
          <label>
            {t('Région')}
            <select {...field('region')}>
              {Object.entries(REGIONS()).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label>
            {t('Rôle principal')}
            <select {...field('mainRole')}>
              <option value="">{t('Non précisé')}</option>
              {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
        <label>
          {t('Chaîne Twitch (facultatif)')}
          <input {...field('twitchUrl')} type="url" placeholder={t('https://twitch.tv/tonpseudo')} />
        </label>
        <label className="check">
          <input type="checkbox" checked={!!form.hasWolper} onChange={(e) => setForm({ ...form, hasWolper: e.target.checked })} />
          {t('J\'ai installé le mod de spectate (Wolper Replay via Tempest)')}
        </label>

        <div className="form__actions">
          <button className="btn btn--primary" type="submit" disabled={saving}>{saving ? t('Enregistrement…') : t('Enregistrer le profil')}</button>
          {status && <p className={`form__status form__status--${status.kind}`} role="status">{status.text}</p>}
        </div>
      </form>

      <RankPanel user={user} onSaved={setUser} />

      <button className="btn btn--ghost logout" onClick={logout}>{t('Se déconnecter')}</button>
    </section>
  );
}
