import jwt from 'jsonwebtoken';
import { Router, Request, Response } from 'express';
import path from 'path';
import { resolveVoter } from '../middleware/auth.js';
import { readJsonSafe, createDebouncedSaver } from '../utils/json-store.js';

// Sauvegarde de la prédiction en cours : survit à un redémarrage du bot en plein live
const PREDICTION_FILE = path.join(process.cwd(), 'data', 'prediction.json');

interface SavedPrediction {
  prediction: ShotcallPayload;
  userVotes: [string, number][];
}

export interface ShotcallPayload {
  active: boolean;
  id?: string;
  title?: string;
  options?: string[];
  duration?: number;
  startedAt?: number;
  winningIndex?: number | null;
  winningOption?: string | null;
  votes?: { [choiceIndex: number]: number };
}

export class PredictionService {
  private static clientId = process.env.TWITCH_CLIENT_ID || '';
  private static channelId = process.env.TWITCH_CHANNEL_ID || '';
  private static extensionSecret = process.env.TWITCH_EXTENSION_SECRET
    ? Buffer.from(process.env.TWITCH_EXTENSION_SECRET, 'base64')
    : null;

  // État mémoire de la prédiction en cours
  public static currentPrediction: ShotcallPayload | null = null;
  private static sseClients: Set<Response> = new Set();
  private static expireTimeout: NodeJS.Timeout | null = null;
  private static userVotes: Map<string, number> = new Map(); // viewerId -> choiceIndex

  /**
   * Enregistre un client SSE connecté
   */
  public static registerSSEClient(res: Response) {
    this.sseClients.add(res);

    // Envoie l'état actuel au nouveau viewer dès sa connexion
    const stateToSend = this.currentPrediction || { active: false };
    res.write(`data: ${JSON.stringify(stateToSend)}\n\n`);

    res.on('close', () => {
      this.sseClients.delete(res);
    });
  }

  /**
   * Diffuse l'événement vers les clients SSE et Twitch Extension PubSub
   */
  public static async broadcastState(payload: ShotcallPayload) {
    const rawData = JSON.stringify(payload);

    // 1. Diffusion SSE (Navigateur / Overlay OBS)
    for (const client of this.sseClients) {
      try {
        client.write(`data: ${rawData}\n\n`);
      } catch (err) {
        this.sseClients.delete(client);
      }
    }

    // 2. Twitch PubSub : limité par Twitch à 1 message par seconde et par chaîne
    this.schedulePubSub(rawData);
  }

  private static lastPubSubAt = 0;
  private static pendingPubSub: string | null = null;
  private static pubSubTimer: NodeJS.Timeout | null = null;

  /**
   * Regroupe les envois PubSub : au plus un toutes les 1,1 s, toujours avec l'état le plus récent
   * (sinon Twitch renvoie des erreurs 429 dès que les votes arrivent vite).
   */
  private static schedulePubSub(rawData: string) {
    this.pendingPubSub = rawData;
    if (this.pubSubTimer) return;

    const wait = Math.max(0, this.lastPubSubAt + 1100 - Date.now());
    this.pubSubTimer = setTimeout(() => {
      this.pubSubTimer = null;
      const data = this.pendingPubSub;
      this.pendingPubSub = null;
      if (data) {
        this.lastPubSubAt = Date.now();
        void this.sendPubSub(data);
      }
    }, wait);
  }

  private static async sendPubSub(rawData: string) {
    if (this.extensionSecret && this.channelId) {
      try {
        const token = jwt.sign(
          {
            exp: Math.floor(Date.now() / 1000) + 60,
            user_id: process.env.TWITCH_OWNER_ID || this.channelId,
            role: 'external',
            channel_id: this.channelId,
            pubsub_perms: { send: ['broadcast'] }
          },
          this.extensionSecret
        );

        const pubsubRes = await fetch('https://api.twitch.tv/helix/extensions/pubsub', {
          method: 'POST',
          headers: {
            'Client-Id': this.clientId,
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            target: ['broadcast'],
            broadcaster_id: this.channelId,
            is_global_broadcast: false,
            message: rawData
          })
        });
        if (!pubsubRes.ok) {
          console.warn(`[PREDICTION] Twitch PubSub a refusé l'envoi (${pubsubRes.status})`);
        }
      } catch (err) {
        console.warn('[PREDICTION] Erreur envoi Helix PubSub:', err);
      }
    }
  }

  // ==========================================
  // 💾 Persistance sur disque
  // ==========================================
  private static saver = createDebouncedSaver(PREDICTION_FILE, () =>
    PredictionService.currentPrediction
      ? { prediction: PredictionService.currentPrediction, userVotes: Array.from(PredictionService.userVotes.entries()) }
      : null
  );

  private static saveNow() {
    this.saver.saveNow();
  }

  /** Pendant les votes, on regroupe les sauvegardes (une par seconde max) */
  private static saveSoon() {
    this.saver.saveSoon();
  }

  /** Recharge la prédiction en cours après un redémarrage */
  public static restoreFromDisk() {
    const saved = readJsonSafe<SavedPrediction | null>(PREDICTION_FILE, null, 'prediction.json');
    if (!saved?.prediction?.id) return;

    this.currentPrediction = saved.prediction;
    this.userVotes = new Map(Array.isArray(saved.userVotes) ? saved.userVotes : []);
    const total = this.userVotes.size;
    console.log(`[PREDICTION] Prédiction restaurée après redémarrage : « ${saved.prediction.title} » (${total} vote(s))`);
  }

  /**
   * Lance une question Shotcall
   */
  public static async startPrediction(title: string, options: string[], durationSeconds: number = 60): Promise<boolean> {
    if (this.expireTimeout) clearTimeout(this.expireTimeout);
    this.userVotes.clear();

    this.currentPrediction = {
      active: true,
      id: `pred_${Date.now()}`,
      title,
      options,
      duration: durationSeconds,
      startedAt: Date.now(),
      votes: Object.fromEntries(options.map((_, i) => [i, 0]))
    };

    this.saveNow();
    await this.broadcastState(this.currentPrediction);

    // Clôture automatique après expiration du temps + buffer de 4s
    this.expireTimeout = setTimeout(async () => {
      if (this.currentPrediction && this.currentPrediction.active) {
        console.log('[PREDICTION] Temps écoulé, fermeture du vote');
      }
    }, (durationSeconds + 4) * 1000);

    return true;
  }

  /**
   * Enregistre le vote d'un spectateur
   */
  public static recordVote(voterId: string, predictionId: string, choiceIndex: number): boolean {
    if (!this.currentPrediction || !this.currentPrediction.active) return false;
    if (this.currentPrediction.id !== predictionId) return false;
    const optionCount = this.currentPrediction.options?.length ?? 2;
    if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= optionCount) return false;

    // Vote refusé une fois le temps écoulé (+4 s de marge réseau)
    const { startedAt = 0, duration = 60 } = this.currentPrediction;
    if (Date.now() > startedAt + (duration + 4) * 1000) return false;

    if (this.userVotes.has(voterId)) return false; // Déjà voté

    this.userVotes.set(voterId, choiceIndex);
    if (!this.currentPrediction.votes) this.currentPrediction.votes = {};
    this.currentPrediction.votes[choiceIndex] = (this.currentPrediction.votes[choiceIndex] || 0) + 1;

    this.saveSoon();

    // Diffuse la mise à jour des cotes
    this.broadcastState(this.currentPrediction);
    return true;
  }

  /**
   * Valide le résultat final
   */
  public static async resolvePrediction(winningIndex: number): Promise<boolean> {
    if (!this.currentPrediction) return false;
    if (this.expireTimeout) clearTimeout(this.expireTimeout);

    const winningOption = this.currentPrediction.options?.[winningIndex] || `Option ${winningIndex + 1}`;

    const resolvedPayload: ShotcallPayload = {
      ...this.currentPrediction,
      active: false,
      winningIndex,
      winningOption
    };

    this.currentPrediction = null;
    this.userVotes.clear();
    this.saveNow();
    await this.broadcastState(resolvedPayload);
    return true;
  }

  /**
   * Annule la prédiction
   */
  public static async cancelPrediction(): Promise<boolean> {
    if (this.expireTimeout) clearTimeout(this.expireTimeout);
    this.currentPrediction = null;
    this.userVotes.clear();
    this.saveNow();
    await this.broadcastState({ active: false });
    return true;
  }
}

// ==========================================
// 🌐 ROUTEUR EXPRESS & API SSE / PREDICTIONS
// ==========================================
PredictionService.restoreFromDisk();

export const predictionRouter = Router();

// Flux Server-Sent Events (SSE) pour l'overlay et l'extension
predictionRouter.get('/api/prediction-stream', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.flushHeaders?.();

  PredictionService.registerSSEClient(res);
});

// Récupérer l'état actuel de la prédiction
predictionRouter.get('/api/prediction', (_req: Request, res: Response) => {
  res.json(PredictionService.currentPrediction || { active: false });
});

// Validation commune des paramètres d'une prédiction
function parseDuration(raw: unknown): number {
  const n = parseInt(String(raw), 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, 10), 600) : 60;
}

function cleanLabel(raw: unknown, fallback: string, max = 80): string {
  const str = typeof raw === 'string' ? raw.trim() : '';
  return (str || fallback).slice(0, max);
}

// Lancer une prédiction Vainqueur (Team 1 vs Team 2)
predictionRouter.post('/api/prediction/start-winner', async (req: Request, res: Response) => {
  const { title, team1, team2, duration } = req.body || {};
  const t1 = cleanLabel(team1, 'Équipe 1');
  const t2 = cleanLabel(team2, 'Équipe 2');
  const qTitle = cleanLabel(title, `Vainqueur : ${t1} vs ${t2} ?`, 120);

  await PredictionService.startPrediction(qTitle, [t1, t2], parseDuration(duration));
  res.json({ success: true, prediction: PredictionService.currentPrediction });
});

// Lancer une prédiction personnalisée (le caster envoie `outcomes`, l'ancienne API `options`)
predictionRouter.post(['/api/prediction/start', '/api/prediction/start-custom'], async (req: Request, res: Response) => {
  const { title, duration } = req.body || {};
  const rawOptions = req.body?.outcomes ?? req.body?.options;
  if (!title || !Array.isArray(rawOptions)) {
    return res.status(400).json({ error: 'Titre et entre 2 et 10 réponses requis' });
  }
  const options = rawOptions
    .filter((o: unknown) => typeof o === 'string' && o.trim())
    .map((o: string) => cleanLabel(o, ''));
  if (options.length < 2 || options.length > 10) {
    return res.status(400).json({ error: 'Titre et entre 2 et 10 réponses requis' });
  }

  await PredictionService.startPrediction(cleanLabel(title, 'Prédiction', 120), options, parseDuration(duration));
  res.json({ success: true, prediction: PredictionService.currentPrediction });
});

// Voter (depuis l'extension Twitch) : l'identité du viewer vient du JWT Twitch, pas du corps
predictionRouter.post('/api/prediction/vote', (req: Request, res: Response) => {
  const identity = resolveVoter(req);
  if ('error' in identity) {
    return res.status(identity.status).json({ error: identity.error });
  }

  const { predictionId, choiceIndex } = req.body || {};
  if (typeof predictionId !== 'string' || typeof choiceIndex !== 'number') {
    return res.status(400).json({ error: 'predictionId et choiceIndex sont requis' });
  }

  const ok = PredictionService.recordVote(identity.voterId, predictionId, choiceIndex);
  if (!ok) {
    return res.status(400).json({ error: 'Vote refusé (déjà voté ou question expirée)' });
  }

  res.json({ success: true });
});

// Valider le vainqueur
predictionRouter.post('/api/prediction/resolve', async (req: Request, res: Response) => {
  const winningIndex = Number(req.body?.winningIndex);
  const optionCount = PredictionService.currentPrediction?.options?.length ?? 0;
  if (!Number.isInteger(winningIndex) || winningIndex < 0 || winningIndex >= optionCount) {
    return res.status(400).json({ error: 'winningIndex invalide' });
  }

  const ok = await PredictionService.resolvePrediction(winningIndex);
  res.status(ok ? 200 : 400).json({ success: ok });
});

// Annuler la prédiction en cours
predictionRouter.post('/api/prediction/cancel', async (_req: Request, res: Response) => {
  await PredictionService.cancelPrediction();
  res.json({ success: true });
});

// Alias export pour compatibilité
export const predictionService = PredictionService;