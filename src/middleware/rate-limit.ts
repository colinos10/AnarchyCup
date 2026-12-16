import { rateLimit } from 'express-rate-limit';
import type { Request } from 'express';
import { isAdminRequest } from './auth.js';

// ==========================================
// 🚦 Limitation du nombre de requêtes
// ==========================================
// Les overlays OBS tournent sur la même machine (127.0.0.1) : ils ne sont jamais limités.
// Le caster avec la clé admin non plus.

function isLocal(req: Request): boolean {
  const ip = req.ip || '';
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

const skipTrusted = (req: Request) => isLocal(req) || isAdminRequest(req);

const MESSAGE = { error: 'Trop de requêtes, réessaie dans un instant' };

/** Limite générale de l'API : largement assez pour un viewer (l'extension interroge ~60 fois/min) */
export const apiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: skipTrusted,
  message: MESSAGE
});

/** Votes : un viewer ne vote qu'une fois par question, 20 essais/min suffisent largement */
export const voteLimiter = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: (req) => isLocal(req),
  message: MESSAGE
});

/** Connexions SSE (flux en direct) : évite qu'une seule IP ouvre des centaines de connexions */
export const streamLimiter = rateLimit({
  windowMs: 60_000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: skipTrusted,
  message: MESSAGE
});
