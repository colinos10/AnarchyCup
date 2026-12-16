import fs from 'fs';
import path from 'path';
import { readJsonSafe, writeJsonAtomic } from '../utils/json-store.js';

export interface PlayerProfile {
  discordId: string;
  ign: string;
  platform: 'PC' | 'PlayStation' | 'Xbox' | 'Nintendo Switch';
  mainRole?: 'Frontline' | 'Damage' | 'Flank' | 'Support';
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const PLAYERS_FILE = path.join(DATA_DIR, 'players.json');

class PlayerService {
  private players: Map<string, PlayerProfile> = new Map();

  constructor() {
    this.ensureDirectory();
    this.load();
  }

  private ensureDirectory() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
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

  public setPlayer(profile: Omit<PlayerProfile, 'updatedAt'>): PlayerProfile {
    const fullProfile: PlayerProfile = {
      ...profile,
      updatedAt: new Date().toISOString()
    };
    this.players.set(profile.discordId, fullProfile);
    this.save();
    return fullProfile;
  }

  public getPlayer(discordId: string): PlayerProfile | undefined {
    return this.players.get(discordId);
  }

  public deletePlayer(discordId: string): boolean {
    const deleted = this.players.delete(discordId);
    if (deleted) this.save();
    return deleted;
  }
}

export const playerService = new PlayerService();