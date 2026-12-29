import { useState, type FormEvent } from 'react';
import { api, ApiError, type Me } from '../api';
import { compressImage } from '../image';
import { RankBadge } from '../components';
import { RANKS, rankLabel, paladinsCatUrl } from '../ranks';
import { t } from '../i18n';

/** Rang classé du joueur : déclaré ici, vérifié par le staff grâce à une capture. */
export default function RankPanel({ user, onSaved }: { user: Me; onSaved: (u: Me) => void }) {
  const [current, setCurrent] = useState(user.rankCurrent || '');
  const [best, setBest] = useState(user.rankBest || '');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const state = !user.rankCurrent ? null
    : user.rankSource === 'api' ? { cls: 'ok', text: user.rankTp != null ? t('Lu automatiquement dans Paladins ({tp} TP)', { tp: user.rankTp }) : t('Lu automatiquement dans Paladins') }
    : user.rankVerified ? { cls: 'ok', text: t('Vérifié par le staff') }
      : user.rankProofUrl ? { cls: 'wait', text: t('En attente de vérification par le staff') }
        : { cls: 'none', text: t('Non vérifié : ajoute une capture de ton écran de classé') };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setStatus(null);
    try {
      let proof = user.rankProofUrl;
      if (file) proof = (await api.upload(await compressImage(file))).url;
      const changedRank = current !== (user.rankCurrent || '') || best !== (user.rankBest || '');
      if (changedRank && !file) proof = null; // nouvelle déclaration : l'ancienne capture ne vaut plus
      const res = await api.updateRank({ rankCurrent: current || null, rankBest: best || null, rankProofUrl: current ? proof : null });
      onSaved(res.user);
      setFile(null);
      setStatus({ ok: true, text: res.user.rankProofUrl && !res.user.rankVerified ? t('Rang enregistré : le staff va le vérifier.') : t('Rang enregistré.') });
    } catch (err) {
      setStatus({ ok: false, text: err instanceof ApiError ? err.message : t('Ça n\'a pas marché, réessaie.') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form rank-panel" onSubmit={submit}>
      <div className="rank-panel__head">
        <h2>{t('Rang classé')}</h2>
        {user.rankCurrent && <RankBadge rank={user.rankCurrent} verified={user.rankVerified} />}
      </div>
      {state && <p className={`rank-panel__state rank-panel__state--${state.cls}`}>{state.text}</p>}
      <div className="form__row">
        <label>{t('Rang actuel')}
          <select value={current} onChange={(e) => setCurrent(e.target.value)}>
            <option value="">{t('Non renseigné')}</option>
            {[...RANKS].reverse().map((r) => <option key={r} value={r}>{rankLabel(r)}</option>)}
          </select>
        </label>
        <label>{t('Meilleur rang atteint')}
          <select value={best} onChange={(e) => setBest(e.target.value)}>
            <option value="">{t('Non renseigné')}</option>
            {[...RANKS].reverse().map((r) => <option key={r} value={r}>{rankLabel(r)}</option>)}
          </select>
        </label>
      </div>
      <label>{t('Capture de ton écran de classé (pour la vérification)')}
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <small>{t('On doit y voir ton pseudo et ton rang. Changer de rang retire la vérification.')}</small>
      </label>
      {user.paladinsIgn && (
        <p className="muted small">
          <a href={paladinsCatUrl(user.paladinsIgn)} target="_blank" rel="noopener noreferrer">{t('Voir mes stats sur PaladinsCat')}</a>
        </p>
      )}
      <div className="form__actions">
        <button className="btn btn--primary" type="submit" disabled={busy}>{busy ? t('Enregistrement…') : t('Enregistrer le rang')}</button>
        {status && <p className={`form__status form__status--${status.ok ? 'ok' : 'error'}`} role="status">{status.text}</p>}
      </div>
    </form>
  );
}
