import crypto from 'crypto';
import { Router } from 'express';
import { pool } from '../db/index.js';
import { createSession, destroySession, parseCookies, setCookie, publicUrl, requireSameOrigin } from './session.js';

// ==========================================
// 🔑 Connexion avec Discord (OAuth2, scope « identify » uniquement)
// Variables : CLIENT_ID, DISCORD_CLIENT_SECRET, PUBLIC_URL
// Dans le portail développeur Discord → OAuth2 → Redirects : PUBLIC_URL + /auth/discord/callback
// ==========================================
export const authRouter = Router();

const STATE_COOKIE = 'ac_oauth';
const redirectUri = () => `${publicUrl()}/auth/discord/callback`;

function safeNext(raw: unknown): string {
  const next = typeof raw === 'string' ? raw : '/';
  return next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : '/';
}

authRouter.get('/auth/discord', (req, res) => {
  const clientId = process.env.CLIENT_ID || process.env.DISCORD_CLIENT_ID;
  if (!clientId || !process.env.DISCORD_CLIENT_SECRET || !pool) {
    return res.status(503).send('Connexion Discord indisponible : configuration incomplète (CLIENT_ID, DISCORD_CLIENT_SECRET, DATABASE_URL).');
  }
  const state = crypto.randomBytes(16).toString('base64url');
  setCookie(res, STATE_COOKIE, `${state}|${safeNext(req.query.next)}`, 600);
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri(),
    scope: 'identify',
    state,
    prompt: 'none'
  });
  res.redirect(`https://discord.com/oauth2/authorize?${params}`);
});

authRouter.get('/auth/discord/callback', async (req, res) => {
  const [expectedState, next] = (parseCookies(req)[STATE_COOKIE] || '').split('|');
  setCookie(res, STATE_COOKIE, '', 0);

  if (req.query.error) return res.redirect('/?connexion=annulee');
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  if (!code || !expectedState || req.query.state !== expectedState) {
    return res.redirect('/?connexion=erreur');
  }

  try {
    const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: (process.env.CLIENT_ID || process.env.DISCORD_CLIENT_ID)!,
        client_secret: process.env.DISCORD_CLIENT_SECRET!,
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri()
      })
    });
    if (!tokenRes.ok) throw new Error(`échange du code refusé (${tokenRes.status})`);
    const { access_token } = (await tokenRes.json()) as { access_token: string };

    const userRes = await fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${access_token}` } });
    if (!userRes.ok) throw new Error(`profil Discord illisible (${userRes.status})`);
    const user = (await userRes.json()) as { id: string; username: string; global_name?: string | null; avatar?: string | null };

    const avatar = user.avatar
      ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${user.avatar.startsWith('a_') ? 'gif' : 'png'}?size=128`
      : null;
    const name = user.global_name || user.username;

    const profile = await pool!.query<{ id: string }>(
      `insert into public.profiles (discord_id, discord_username, display_name, avatar_url)
       values ($1, $2, $2, $3)
       on conflict (discord_id) do update
         set discord_username = excluded.discord_username,
             avatar_url = excluded.avatar_url,
             display_name = coalesce(public.profiles.display_name, excluded.display_name)
       returning id`,
      [user.id, name, avatar]
    );

    await createSession(res, profile.rows[0].id, req.headers['user-agent']);
    res.redirect(safeNext(next));
  } catch (err: any) {
    console.error('[SITE] Connexion Discord échouée :', err.message);
    res.redirect('/?connexion=erreur');
  }
});

authRouter.post('/auth/logout', requireSameOrigin, async (req, res) => {
  await destroySession(req, res);
  res.json({ success: true });
});
