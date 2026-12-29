import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { pool } from '../db/index.js';

// ==========================================
// 🍪 Sessions du site (connexion Discord)
// ==========================================
// Le navigateur garde un jeton aléatoire dans un cookie httpOnly.
// La base ne stocke que son empreinte SHA-256 : une fuite de la table ne permet pas d'usurper une session.

export const SESSION_COOKIE = 'ac_session';
const SESSION_DAYS = 30;

export interface SiteUser {
  id: string;            // profiles.id
  discordId: string;
  username: string;
  avatarUrl: string | null;
  isAdmin: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      siteUser?: SiteUser | null;
    }
  }
}

export function publicUrl(): string {
  return (process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || process.env.SERVER_PORT || process.env.OVERLAY_PORT || 3000}`).replace(/\/+$/, '');
}

function isHttps(): boolean {
  return publicUrl().startsWith('https://');
}

const hash = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

export function parseCookies(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function setCookie(res: Response, name: string, value: string, maxAgeSeconds: number) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`
  ];
  if (isHttps()) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

export async function createSession(res: Response, profileId: string, userAgent?: string): Promise<void> {
  const token = crypto.randomBytes(32).toString('base64url');
  await pool!.query(
    `insert into public.sessions (id, profile_id, expires_at, user_agent)
     values ($1, $2, now() + ($3 || ' days')::interval, $4)`,
    [hash(token), profileId, String(SESSION_DAYS), (userAgent || '').slice(0, 300)]
  );
  setCookie(res, SESSION_COOKIE, token, SESSION_DAYS * 86400);
}

export async function destroySession(req: Request, res: Response): Promise<void> {
  const token = parseCookies(req)[SESSION_COOKIE];
  if (token && pool) await pool.query(`delete from public.sessions where id = $1`, [hash(token)]);
  setCookie(res, SESSION_COOKIE, '', 0);
}

/** Ajoute req.siteUser (ou null) à chaque requête du site. */
export async function loadSiteUser(req: Request, _res: Response, next: NextFunction) {
  req.siteUser = null;
  const token = parseCookies(req)[SESSION_COOKIE];
  if (!token || !pool) return next();
  try {
    const res = await pool.query<{ id: string; discord_id: string; discord_username: string | null; display_name: string | null; avatar_url: string | null; is_admin: boolean }>(
      `select p.id, p.discord_id, p.discord_username, p.display_name, p.avatar_url, p.is_admin
       from public.sessions s join public.profiles p on p.id = s.profile_id
       where s.id = $1 and s.expires_at > now()`,
      [hash(token)]
    );
    const row = res.rows[0];
    if (row) {
      req.siteUser = {
        id: row.id,
        discordId: row.discord_id,
        username: row.discord_username || row.display_name || 'Joueur',
        avatarUrl: row.avatar_url,
        isAdmin: row.is_admin
      };
    }
  } catch (err) {
    console.error('[SITE] Lecture de session impossible :', err);
  }
  next();
}

/** Bloque une route aux visiteurs non connectés. */
export function requireLogin(req: Request, res: Response, next: NextFunction) {
  if (!req.siteUser) return res.status(401).json({ error: 'Connecte-toi avec Discord pour faire ça.' });
  next();
}

/**
 * Protection CSRF des écritures du site : la requête doit venir du site lui-même.
 * (Le cookie est déjà SameSite=Lax ; on vérifie en plus l'origine annoncée par le navigateur.)
 */
export function requireSameOrigin(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin || (req.headers.referer ? new URL(req.headers.referer).origin : '');
  const allowed = new Set([new URL(publicUrl()).origin, `http://localhost:${process.env.PORT || process.env.SERVER_PORT || process.env.OVERLAY_PORT || 3000}`, 'http://localhost:5173']);
  if (!origin || !allowed.has(origin)) return res.status(403).json({ error: 'Origine de la requête refusée.' });
  next();
}

/** Nettoyage des sessions expirées (appelé de temps en temps). */
export async function purgeExpiredSessions(): Promise<void> {
  if (pool) await pool.query(`delete from public.sessions where expires_at < now()`).catch(() => null);
}
