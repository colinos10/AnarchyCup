import crypto from 'crypto';
import { pool, requireDb } from '../db/index.js';
import { LoggerService } from './logger.js';

// ==========================================
// 🎮 API Hi-Rez (Paladins) : lecture des rangs classés
// Activée seulement si HIREZ_DEV_ID et HIREZ_AUTH_KEY sont renseignés.
//  - signature : md5(devId + méthode + authKey + horodatage UTC yyyyMMddHHmmss)
//  - session de 15 minutes, recréée à la demande
//  - getplayerbatch : 20 joueurs par appel
//  - garde-fou : on s'arrête bien avant la limite de 7 500 requêtes par jour
// ==========================================

// Deux sources possibles, mêmes appels :
//  - l'API officielle de Hi-Rez (HIREZ_DEV_ID + HIREZ_AUTH_KEY)
//  - la copie de Tempest Stats, celle qu'utilise l'Areku Cup (TEMPEST_API_KEY = tsk_…)
const OFFICIAL = 'https://api.paladins.com/paladinsapi.svc';
const TEMPEST = 'https://stats.lowrezstudio.com/paladinsapi.svc';
function tempestKey() {
  // « tsk_1234abcd… » : le nombre sert de devId, la suite d'authKey
  const m = /^tsk_(\d+)[_-]?(.+)$/.exec((process.env.TEMPEST_API_KEY || '').trim());
  return m ? { devId: m[1], authKey: m[2] } : null;
}
const base = () => process.env.HIREZ_API_BASE || (!process.env.HIREZ_DEV_ID && tempestKey() ? TEMPEST : OFFICIAL);
const DAILY_BUDGET = Number(process.env.HIREZ_DAILY_BUDGET) || 3000;
const SYNC_HOURS = Math.max(1, Number(process.env.HIREZ_SYNC_HOURS) || 12);

const devId = () => process.env.HIREZ_DEV_ID || tempestKey()?.devId || '';
const authKey = () => process.env.HIREZ_AUTH_KEY || tempestKey()?.authKey || '';
export const hirezEnabled = () => !!devId() && !!authKey();

let session: string | null = null;
let usage = { day: '', count: 0 };
let fetcher: typeof fetch = (...args) => fetch(...args);
/** Pour les tests. */
export function setHirezFetch(f: typeof fetch) { fetcher = f; session = null; usage = { day: '', count: 0 }; }

function timestamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}
const signature = (method: string, ts: string) => crypto.createHash('md5').update(devId() + method + authKey() + ts).digest('hex');

function spend() {
  const day = new Date().toISOString().slice(0, 10);
  if (usage.day !== day) usage = { day, count: 0 };
  if (usage.count >= DAILY_BUDGET) throw new Error('Budget quotidien de requêtes Hi-Rez atteint');
  usage.count++;
}

async function getJson(url: string) {
  spend();
  const res = await fetcher(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`API Hi-Rez : HTTP ${res.status}`);
  return res.json();
}

async function createSession() {
  const ts = timestamp();
  const data = await getJson(`${base()}/createsessionJson/${devId()}/${signature('createsession', ts)}/${ts}`);
  if (data?.ret_msg !== 'Approved' || !data.session_id) throw new Error(`Session Hi-Rez refusée : ${data?.ret_msg ?? 'réponse vide'}`);
  session = data.session_id;
  return session!;
}

/** Appelle une méthode ; recrée la session si elle a expiré. */
async function call(method: string, params: string[] = [], retry = true): Promise<any> {
  if (!hirezEnabled()) throw new Error('Clés Hi-Rez absentes');
  const sid = session || (await createSession());
  const ts = timestamp();
  const url = `${base()}/${method}Json/${devId()}/${signature(method, ts)}/${sid}/${ts}${params.length ? '/' + params.map(encodeURIComponent).join('/') : ''}`;
  const data = await getJson(url);
  const msg = Array.isArray(data) ? data[0]?.ret_msg : data?.ret_msg;
  if (msg && /invalid session/i.test(String(msg)) && retry) {
    session = null;
    return call(method, params, false);
  }
  if (msg && /limit|cap/i.test(String(msg))) throw new Error(`API Hi-Rez : ${msg}`);
  return data;
}

// Paliers du classé : 1 = Bronze V … 25 = Diamant I, 26 = Maître, 27 = Grand Maître
const TIERS = ['bronze', 'silver', 'gold', 'platinum', 'diamond'];
export function tierToRank(tier: unknown): string | null {
  const n = Number(tier);
  if (!Number.isInteger(n) || n < 1 || n > 27) return null;
  if (n === 26) return 'master';
  if (n === 27) return 'grandmaster';
  return `${TIERS[Math.floor((n - 1) / 5)]}-${5 - ((n - 1) % 5)}`;
}

export interface ApiRank { playerId: string; rank: string | null; tp: number | null }

/** Rangs de jusqu'à 20 joueurs. Les profils masqués dans le jeu ne reviennent pas. */
export async function getRanks(playerIds: string[]): Promise<ApiRank[]> {
  const ids = playerIds.filter((id) => /^\d{3,20}$/.test(id)).slice(0, 20);
  if (!ids.length) return [];
  const data = await call('getplayerbatch', [ids.join(',')]);
  if (!Array.isArray(data)) return [];
  return data
    .filter((p) => p && !p.ret_msg && p.Id)
    .map((p) => {
      // Le meilleur des deux classés (clavier-souris, manette)
      const kbm = Number(p.Tier_RankedKBM) || 0;
      const ctl = Number(p.Tier_RankedController) || 0;
      const useKbm = kbm >= ctl;
      const ranked = useKbm ? p.RankedKBM : p.RankedController;
      return { playerId: String(p.Id), rank: tierToRank(Math.max(kbm, ctl)), tp: ranked?.Points != null ? Number(ranked.Points) : null };
    });
}

const RANK_ORDER = [...TIERS.flatMap((t) => [5, 4, 3, 2, 1].map((d) => `${t}-${d}`)), 'master', 'grandmaster'];
const higher = (a: string | null, b: string | null) => (RANK_ORDER.indexOf(a ?? '') >= RANK_ORDER.indexOf(b ?? '') ? a : b);

/** Met à jour les rangs de tous les joueurs qui ont un ID Paladins (ou d'une liste de profils). */
export async function syncRanks(profileIds?: string[]): Promise<{ checked: number; updated: number; hidden: number }> {
  if (!hirezEnabled() || !pool) return { checked: 0, updated: 0, hidden: 0 };
  const res = await requireDb().query<{ id: string; paladins_id: string; rank_best: string | null }>(
    `select id, paladins_id, rank_best from public.profiles
     where paladins_id is not null ${profileIds ? 'and id = any($1::uuid[])' : ''}
     order by rank_synced_at nulls first`,
    profileIds ? [profileIds] : []
  );
  let updated = 0, hidden = 0;
  for (let i = 0; i < res.rows.length; i += 20) {
    const chunk = res.rows.slice(i, i + 20);
    const ranks = await getRanks(chunk.map((r) => r.paladins_id));
    const byId = new Map(ranks.map((r) => [r.playerId, r]));
    for (const row of chunk) {
      const r = byId.get(row.paladins_id);
      if (!r) { hidden++; continue; } // profil masqué ou ID inconnu : on garde le rang déclaré
      if (!r.rank) {
        await requireDb().query(`update public.profiles set rank_synced_at = now() where id = $1`, [row.id]);
        continue; // pas classé cette saison
      }
      await requireDb().query(
        `update public.profiles
         set rank_current = $2, rank_best = $3, rank_tp = $4, rank_source = 'api',
             rank_verified_at = now(), rank_verified_by = null, rank_synced_at = now(), rank_updated_at = now()
         where id = $1`,
        [row.id, r.rank, higher(row.rank_best, r.rank), r.tp]
      );
      updated++;
    }
  }
  return { checked: res.rows.length, updated, hidden };
}

export function startRankSync(): void {
  if (!hirezEnabled() || !pool) return;
  const run = () => syncRanks()
    .then((r) => LoggerService.info(`Rangs Hi-Rez : ${r.updated} mis à jour, ${r.hidden} profils masqués, ${r.checked} lus`, 'RANG'))
    .catch((err) => LoggerService.error('Synchronisation des rangs Hi-Rez', err, 'RANG'));
  setTimeout(run, 60_000);
  setInterval(run, SYNC_HOURS * 3_600_000);
}
