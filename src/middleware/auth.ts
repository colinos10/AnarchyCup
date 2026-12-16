import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';

// ==========================================
// 🔐 TOKEN ADMIN (caster dashboard / outils internes)
// ==========================================
// Toute requête qui modifie quelque chose (POST/PUT/PATCH/DELETE sur /api/...)
// doit envoyer le header :  Authorization: Bearer <ADMIN_API_TOKEN>
// Seule exception : le vote des viewers, protégé par le JWT Twitch (voir plus bas).

const ADMIN_API_TOKEN = process.env.ADMIN_API_TOKEN || '';
const PUBLIC_WRITE_ROUTES = new Set(['/api/prediction/vote']);

if (!ADMIN_API_TOKEN) {
  console.warn(
    '\x1b[33m[AUTH] ADMIN_API_TOKEN absent du .env : toutes les actions d\'écriture de l\'API seront refusées.\x1b[0m'
  );
} else if (ADMIN_API_TOKEN.length < 24) {
  console.warn('\x1b[33m[AUTH] ADMIN_API_TOKEN est court : utilise au moins 32 caractères aléatoires.\x1b[0m');
}

function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function extractBearer(req: Request): string {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

export function isAdminRequest(req: Request): boolean {
  const token = extractBearer(req);
  return !!ADMIN_API_TOKEN && !!token && safeEqual(token, ADMIN_API_TOKEN);
}

/**
 * Middleware global : laisse passer les lectures (GET/HEAD/OPTIONS) et les routes publiques,
 * exige le token admin pour tout le reste de /api.
 */
export function requireAdminForWrites(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return next();
  if (!req.path.startsWith('/api/')) return next();
  if (PUBLIC_WRITE_ROUTES.has(req.path)) return next();
  // Le site a sa propre protection : session Discord + vérification de l'origine
  if (req.path.startsWith('/api/site/')) return next();

  if (!isAdminRequest(req)) {
    return res.status(401).json({ error: 'Non autorisé : token admin manquant ou invalide' });
  }
  next();
}

// ==========================================
// 🟣 JWT TWITCH EXTENSION (votes des viewers)
// ==========================================
const extensionSecret = process.env.TWITCH_EXTENSION_SECRET
  ? Buffer.from(process.env.TWITCH_EXTENSION_SECRET, 'base64')
  : null;

// Pour tester l'extension hors de Twitch (http://localhost:3000/twitch/viewer.html) uniquement.
const ALLOW_UNSIGNED_VOTES = process.env.ALLOW_UNSIGNED_VOTES === 'true';

if (ALLOW_UNSIGNED_VOTES) {
  console.warn('\x1b[33m[AUTH] ALLOW_UNSIGNED_VOTES=true : les votes non signés sont acceptés (mode test, ne pas laisser en live).\x1b[0m');
}

export type VoterIdentity = { voterId: string } | { error: string; status: number };

/**
 * Identifie le viewer à partir du JWT fourni par Twitch.ext.onAuthorized.
 * L'identifiant vient du token signé par Twitch, jamais du corps de la requête.
 */
export function resolveVoter(req: Request): VoterIdentity {
  const token = extractBearer(req);

  if (token && extensionSecret) {
    try {
      const payload = jwt.verify(token, extensionSecret, { algorithms: ['HS256'] }) as {
        opaque_user_id?: string;
        user_id?: string;
        channel_id?: string;
      };
      const expectedChannel = process.env.TWITCH_CHANNEL_ID;
      if (expectedChannel && payload.channel_id && payload.channel_id !== expectedChannel) {
        return { error: 'Token Twitch émis pour une autre chaîne', status: 403 };
      }
      // user_id n'est présent que si le viewer a partagé son identité : plus fiable quand dispo.
      const id = payload.user_id ? `u_${payload.user_id}` : payload.opaque_user_id;
      if (!id) return { error: 'Token Twitch sans identifiant viewer', status: 401 };
      return { voterId: id };
    } catch {
      return { error: 'Token Twitch invalide ou expiré', status: 401 };
    }
  }

  if (ALLOW_UNSIGNED_VOTES) {
    const raw = typeof req.body?.voterId === 'string' ? req.body.voterId.slice(0, 64) : '';
    if (raw) return { voterId: `test_${raw}` };
  }

  if (!extensionSecret) {
    return { error: 'Votes désactivés : TWITCH_EXTENSION_SECRET non configuré', status: 503 };
  }
  return { error: 'Token Twitch requis pour voter', status: 401 };
}
