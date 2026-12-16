import fs from 'fs';
import path from 'path';
import { readJsonSafe, writeJsonAtomic } from '../utils/json-store.js';
import { pool } from '../db/index.js';
import { loadPlayerProfiles, savePlayerProfile, clearPlayerProfile } from '../db/league.repository.js';

export interface PlayerProfile {
  discordId: string;
  ign: string;
  platform: 'PC' | 'PlayStation' | 'Xbox' | 'Nintendo Switch';
  mainRole?: 'Frontline' | 'Damage' | 'Flank' | 'Support' | null;
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const PLAYERS_FILE = path.join(DATA_DIR, 'players.json');

/**
 * Profils Paladins des joueurs (/link-ign).
 * - Avec DATABASE_URL : stockés dans la table profiles, copie en mémoire + miroir players.json.
 * - Sans DATABASE_URL : uniquement data/players.json, comme avant.
 */
class PlayerService {
  private players: Map<string, PlayerProfile> = new Map();
  private readonly useDb = !!pool;

  constructor() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    this.load();
  }

  /** À appeler au démarrage du bot. */
  public async init(): Promise<void> {
    if (!this.useDb) return;

    let fromDb = await loadPlayerProfiles();

    // Première utilisation de la base : on y importe les profils du fichier
    if (fromDb.length === 0 && this.players.size > 0) {
      let imported = 0;
      for (const p of Array.from(this.players.values())) {
        if (!p.discordId || !p.ign) continue;
        try {
          await savePlayerProfile(p);
          imported++;
        } catch (err: any) {
          console.warn(`[PlayerService] Import du profil ${p.discordId} impossible : ${err.message}`);
        }
      }
      console.log(`[PlayerService] ${imported} profil(s) importé(s) de players.json vers la base.`);
      fromDb = await loadPlayerProfiles();
    }

    this.players = new Map(fromDb.map((p) => [p.discordId, p as PlayerProfile]));
    this.save();
    console.log(`[PlayerService] ${this.players.size} profil(s) joueur chargé(s) depuis la base.`);
  }

  private load() {
    // readJsonSafe ne réinitialise jamais un fichier abîmé : il le met de côté et tente la sauvegarde .bak
    const data = readJsonSafe<Record<string, PlayerProfile>>(PLAYERS_FILE, {}, 'players.json');
    this.players = new Map(Object.entries(data && typeof data === 'object' ? data : {}));
    if (!fs.existsSync(PLAYERS_FILE)) this.save();
  }

  private save() {
    try {
      writeJsonAtomic(PLAYERS_FILE, Object.fromEntries(this.players));
    } catch (e) {
      console.error('Erreur sauvegarde players.json', e);
    }
  }

  public async setPlayer(profile: Omit<PlayerProfile, 'updatedAt'>): Promise<PlayerProfile> {
    let fullProfile: PlayerProfile;
    if (this.useDb) {
      fullProfile = (await savePlayerProfile(profile)) as PlayerProfile;
    } else {
      fullProfile = { ...profile, updatedAt: new Date().toISOString() };
    }
    this.players.set(profile.discordId, fullProfile);
    this.save();
    return fullProfile;
  }

  public getPlayer(discordId: string): PlayerProfile | undefined {
    return this.players.get(discordId);
  }

  public async deletePlayer(discordId: string): Promise<boolean> {
    if (this.useDb) await clearPlayerProfile(discordId);
    const deleted = this.players.delete(discordId);
    if (deleted) this.save();
    return deleted;
  }
}

export const playerService = new PlayerService();
