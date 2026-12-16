import { Router } from 'express';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { challongeAPI, TOURNAMENT_SLUG } from './challonge.js';
import { readJsonSafe, writeJsonAtomic } from '../utils/json-store.js';
import { pool } from '../db/index.js';
import {
  loadActiveTeams, countActiveTeams, saveTeam, disbandTeam, normalizeRole, LeagueError, type DbTeam
} from '../db/league.repository.js';

export type RoleType = 'FRONTLINE' | 'DAMAGE' | 'FLANK' | 'SUPPORT' | 'FLEX';

export interface PlayerInfo {
  name: string;
  discordId?: string;
  role: RoleType;
  isCaptain?: boolean;
}

export interface RosterTeam {
  id: string;
  name: string;
  tag: string;
  logo?: string;
  logoUrl?: string;
  challongeParticipantId?: string | number;
  dbId?: string;               // identifiant dans PostgreSQL
  players: PlayerInfo[];
}

// Détection d'URL image valide
function isImageUrl(str: string): boolean {
  if (!str || typeof str !== 'string') return false;
  const clean = str.trim();
  if (!clean.startsWith('http://') && !clean.startsWith('https://')) return false;
  return (
    /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(clean) ||
    clean.includes('cdn.discordapp.com/attachments/') ||
    clean.includes('media.discordapp.net/attachments/') ||
    clean.includes('i.imgur.com/')
  );
}

/** Identifiant interne d'une équipe : son tag en minuscules (ex. « rvl »). */
function teamKey(tagOrId: string): string {
  return tagOrId.trim().toLowerCase().replace(/^team_/, '').replace(/[^a-z0-9]/g, '');
}

function fromDb(team: DbTeam): RosterTeam {
  return {
    id: teamKey(team.tag),
    name: team.name,
    tag: team.tag,
    logo: team.logoUrl,
    logoUrl: team.logoUrl,
    challongeParticipantId: team.challongeParticipantId,
    dbId: team.dbId,
    players: team.players.map((p) => ({ ...p }))
  };
}

/**
 * Équipes et rosters.
 * - Avec DATABASE_URL : PostgreSQL est la source de vérité. Une copie reste en mémoire
 *   pour des lectures instantanées, et data/teams.json est réécrit en miroir
 *   (d'autres parties du bot le lisent encore).
 * - Sans DATABASE_URL : fonctionnement d'origine, uniquement avec data/teams.json.
 */
class TeamsService {
  private teams: Map<string, RosterTeam> = new Map();
  private dataFilePath = path.join(process.cwd(), 'data', 'teams.json');
  private readonly useDb = !!pool;

  constructor() {
    // Lecture immédiate du fichier : le bot a des équipes en mémoire dès le démarrage,
    // puis init() les remplace par celles de la base.
    this.loadFromDisk();
  }

  /** À appeler au démarrage du bot, avant de traiter les commandes. */
  public async init(): Promise<void> {
    if (!this.useDb) {
      console.log('[TeamsService] Mode fichier (data/teams.json) : DATABASE_URL non configuré.');
      return;
    }

    // Première utilisation de la base : on y importe les équipes du fichier
    if ((await countActiveTeams()) === 0 && this.teams.size > 0) {
      let imported = 0;
      for (const team of Array.from(this.teams.values())) {
        try {
          await saveTeam(this.toDbInput(team));
          imported++;
        } catch (err: any) {
          console.warn(`[TeamsService] Import de [${team.tag}] impossible : ${err.message}`);
        }
      }
      console.log(`[TeamsService] ${imported} équipe(s) importée(s) de teams.json vers la base.`);
    }

    await this.reloadFromDb();
    console.log(`[TeamsService] ${this.teams.size} équipe(s) chargée(s) depuis la base.`);
  }

  private async reloadFromDb(): Promise<void> {
    const list = await loadActiveTeams();
    this.teams = new Map(list.map((t) => [teamKey(t.tag), fromDb(t)]));
    this.saveToDisk();
  }

  private toDbInput(team: RosterTeam) {
    return {
      name: team.name,
      tag: team.tag,
      logoUrl: team.logoUrl || team.logo,
      challongeParticipantId: team.challongeParticipantId,
      players: (team.players || []).map((p) => ({
        name: p.name,
        discordId: p.discordId,
        role: normalizeRole(p.role),
        isCaptain: !!p.isCaptain
      }))
    };
  }

  private loadFromDisk(): void {
    try {
      const dataDir = path.dirname(this.dataFilePath);
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }

      if (fs.existsSync(this.dataFilePath)) {
        const list = readJsonSafe<RosterTeam[]>(this.dataFilePath, [], 'teams.json');
        this.teams.clear();
        if (Array.isArray(list)) {
          list.forEach((t) => {
            if (!t?.tag) return;
            if (t.logoUrl && !t.logo) t.logo = t.logoUrl;
            if (t.logo && !t.logoUrl) t.logoUrl = t.logo;
            t.id = teamKey(t.tag);
            this.teams.set(t.id, t);
          });
        }
      }
    } catch (err) {
      console.error('[TeamsService] Erreur lors du chargement des équipes :', err);
    }
  }

  private saveToDisk(): void {
    try {
      writeJsonAtomic(this.dataFilePath, Array.from(this.teams.values()));
    } catch (err) {
      console.error('[TeamsService] Erreur lors de la sauvegarde sur disque :', err);
    }
  }

  // Synchronisation avec Challonge
  public async syncWithChallonge(): Promise<RosterTeam[]> {
    try {
      const res = await challongeAPI.get(`/tournaments/${TOURNAMENT_SLUG}/participants.json`);
      if (!Array.isArray(res.data)) return this.getAllTeams();

      for (const item of res.data) {
        // Gère les deux formats Challonge (avec ou sans wrapping participant)
        const p = item.participant || item;
        if (!p) continue;

        const rawName = (p.name || p.display_name || '').trim();
        if (!rawName) continue;

        // Extraction tag [TAG] ou (TAG)
        const tagMatch = rawName.match(/^\[(.*?)\]\s*(.*)$/) || rawName.match(/^\((.*?)\)\s*(.*)$/);
        const tag = tagMatch ? tagMatch[1].trim().toUpperCase() : rawName.substring(0, 4).toUpperCase();
        const teamName = tagMatch ? tagMatch[2].trim() : rawName;
        const id = teamKey(tag) || `team${p.id}`;

        const existing = this.teams.get(id) || Array.from(this.teams.values()).find(t => String(t.challongeParticipantId) === String(p.id));

        let players: PlayerInfo[] = existing?.players && existing.players.length > 0 ? [...existing.players] : [];
        let logo: string | undefined = existing?.logo || existing?.logoUrl || p.icon_url || p.attached_participatable_portrait_url;

        // Extraction depuis le champ misc de Challonge
        if (p.misc && typeof p.misc === 'string') {
          const lines = p.misc.split(/[\r\n,;/|]+/).map((s: string) => s.trim()).filter((s: string) => s.length > 0);
          const extractedPlayers: string[] = [];

          for (const line of lines) {
            if (isImageUrl(line)) {
              if (!logo) logo = line;
            } else {
              const cleanPlayerName = line.replace(/^\[.*?\]\s*/, '').trim();
              if (cleanPlayerName.length > 0) {
                extractedPlayers.push(cleanPlayerName);
              }
            }
          }

          if (players.length === 0 && extractedPlayers.length > 0) {
            players = extractedPlayers.map((name: string, idx: number) => ({
              name,
              role: idx === 0 ? 'FRONTLINE' : idx === 1 ? 'FRONTLINE' : idx === 2 ? 'DAMAGE' : idx === 3 ? 'FLANK' : 'SUPPORT',
              isCaptain: idx === 0
            }));
          }
        }

        players = players.map(player => ({
          ...player,
          name: player.name.replace(/^\[.*?\]\s*/, '').trim()
        }));

        const teamObj: RosterTeam = {
          id: existing?.id || id,
          name: existing?.name || teamName,
          tag: existing?.tag || tag,
          logo: logo || undefined,
          logoUrl: logo || undefined,
          challongeParticipantId: p.id,
          players
        };

        try {
          await this.setTeam(teamObj);
        } catch (err: any) {
          console.warn(`[TeamsService] Synchro Challonge de [${teamObj.tag}] ignorée : ${err.message}`);
        }
      }
    } catch (err: any) {
      console.error('[TeamsService] Erreur de synchronisation avec Challonge :', err?.response?.data || err?.message || err);
    }

    return this.getAllTeams();
  }

  public getAllTeams(): RosterTeam[] {
    return Array.from(this.teams.values());
  }

  public getTeams(): RosterTeam[] {
    return this.getAllTeams();
  }

  public getTeamById(id: string): RosterTeam | undefined {
    return this.teams.get(teamKey(id));
  }

  public findTeam(query: string): RosterTeam | undefined {
    const q = query.trim().toLowerCase();
    return (
      this.teams.get(teamKey(q)) ||
      Array.from(this.teams.values()).find(
        (t) => t.tag.toLowerCase() === q || t.name.toLowerCase() === q || String(t.challongeParticipantId) === q
      )
    );
  }

  /**
   * Crée ou met à jour une équipe et son roster.
   * Lève une LeagueError (message lisible) si une règle est enfreinte :
   * joueur déjà dans une autre équipe, roster de plus de 7 joueurs, tag ou nom déjà pris…
   */
  public async setTeam(team: RosterTeam): Promise<RosterTeam> {
    if (team.logoUrl && !team.logo) team.logo = team.logoUrl;
    if (team.logo && !team.logoUrl) team.logoUrl = team.logo;

    team.players = (Array.isArray(team.players) ? team.players : []).map((p) => ({
      ...p,
      name: String(p.name || '').replace(/^\[.*?\]\s*/, '').trim(),
      role: normalizeRole(p.role)
    }));

    if (this.useDb) {
      const saved = fromDb(await saveTeam(this.toDbInput(team)));
      this.teams.set(saved.id, saved);
      this.saveToDisk();
      return saved;
    }

    team.id = teamKey(team.tag);
    this.teams.set(team.id, team);
    this.saveToDisk();
    return team;
  }

  /** Supprime une équipe des listes (en base, elle est « dissoute » et son historique est gardé). */
  public async deleteTeam(id: string): Promise<boolean> {
    const team = this.getTeamById(id) || this.findTeam(id);
    if (!team) return false;

    if (this.useDb) {
      await disbandTeam(team.tag);
    }
    this.teams.delete(team.id);
    this.saveToDisk();
    return true;
  }
}

export const teamsService = new TeamsService();
export const teamsRouter = Router();

teamsRouter.use(express.json());

// ==========================================
// 🌐 REST API
// ==========================================

// Helper pour retourner la liste des équipes
const handleGetTeams = async (_req: any, res: any) => {
  let teams = teamsService.getAllTeams();
  if (teams.length === 0) {
    teams = await teamsService.syncWithChallonge();
  }
  res.json(teams);
};

// Double route pour satisfaire tous les appels : /api/teams ET /api/challonge/teams
teamsRouter.get('/api/teams', handleGetTeams);
teamsRouter.get('/api/challonge/teams', handleGetTeams);

// API: Forcer la synchronisation avec Challonge
teamsRouter.post(['/api/teams/sync-challonge', '/api/challonge/sync'], async (_req, res) => {
  const teams = await teamsService.syncWithChallonge();
  res.json({ success: true, count: teams.length, teams });
});

// API: Détails d'une équipe
teamsRouter.get('/api/teams/:id', (req, res) => {
  const team = teamsService.getTeamById(req.params.id) || teamsService.findTeam(req.params.id);
  if (!team) return res.status(404).json({ error: 'Équipe introuvable' });
  res.json(team);
});

// API: Création / Mise à jour
teamsRouter.post('/api/teams', async (req, res) => {
  const data = req.body as RosterTeam;
  if (!data?.name || !data?.tag) {
    return res.status(400).json({ error: 'Le nom et le tag sont obligatoires' });
  }
  data.id = teamKey(data.tag);
  if (!Array.isArray(data.players)) {
    data.players = [];
  }
  try {
    const saved = await teamsService.setTeam(data);
    res.json(saved);
  } catch (err: any) {
    if (err instanceof LeagueError) return res.status(400).json({ error: err.message });
    console.error('[TeamsService] Erreur API /api/teams :', err);
    res.status(500).json({ error: 'Erreur lors de l\'enregistrement de l\'équipe' });
  }
});

// API: Suppression
teamsRouter.delete('/api/teams/:id', async (req, res) => {
  const success = await teamsService.deleteTeam(req.params.id);
  if (!success) return res.status(404).json({ error: 'Équipe introuvable' });
  res.json({ success: true, message: 'Équipe supprimée avec succès' });
});

// ==========================================
// 📺 Overlay OBS HTML : Face-à-face des Rosters (/rosters)
// ==========================================
teamsRouter.get('/rosters', (_req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=1920, height=1080, initial-scale=1.0">
  <title>Match Rosters Overlay - Paladins</title>
  <link href="https://fonts.googleapis.com/css2?family=Teko:wght@500;700&family=Rajdhani:wght@600;700;800&display=swap" rel="stylesheet">
  <style>
    :root {
      --blue: #00d2ff;
      --blue-glow: rgba(0, 210, 255, 0.35);
      --red: #ff2a5f;
      --red-glow: rgba(255, 42, 95, 0.35);
      --gold: #ffdf7a;
      --panel-bg: rgba(11, 15, 23, 0.94);
      --row-bg: rgba(255, 255, 255, 0.04);
      --border: rgba(255, 255, 255, 0.12);
    }
    * { margin: 0; padding: 0; box-sizing: border-box; font-family: 'Rajdhani', sans-serif; user-select: none; }

    body {
      width: 1920px;
      height: 1080px;
      background: transparent;
      color: #fff;
      display: flex;
      flex-direction: column;
      justify-content: center;
      padding: 50px 80px;
      overflow: hidden;
    }

    .roster-grid {
      display: grid;
      grid-template-columns: 1fr 140px 1fr;
      gap: 40px;
      align-items: stretch;
      min-height: 680px;
    }

    .team-panel {
      background: var(--panel-bg);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 35px 40px;
      box-shadow: 0 20px 45px rgba(0, 0, 0, 0.9);
      backdrop-filter: blur(10px);
      display: flex;
      flex-direction: column;
      justify-content: flex-start;
      position: relative;
    }

    .team-panel.t1 { 
      border-top: 8px solid var(--blue);
      box-shadow: 0 15px 40px rgba(0, 0, 0, 0.8), 0 0 35px var(--blue-glow);
    }
    .team-panel.t2 { 
      border-top: 8px solid var(--red);
      box-shadow: 0 15px 40px rgba(0, 0, 0, 0.8), 0 0 35px var(--red-glow);
    }

    .header-team {
      display: flex;
      align-items: center;
      gap: 20px;
      margin-bottom: 30px;
      padding-bottom: 20px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    }

    .team-logo {
      width: 80px;
      height: 80px;
      object-fit: contain;
      border-radius: 12px;
      background: rgba(0, 0, 0, 0.5);
      border: 1px solid rgba(255, 255, 255, 0.15);
      padding: 6px;
      box-shadow: 0 4px 15px rgba(0, 0, 0, 0.5);
    }
    .team-logo.hidden {
      display: none !important;
    }

    .team-tag {
      font-family: 'Teko', sans-serif;
      font-size: 48px;
      padding: 2px 18px;
      border-radius: 8px;
      line-height: 1;
      letter-spacing: 1.5px;
    }
    .t1 .team-tag { 
      background: rgba(0, 210, 255, 0.15); 
      color: var(--blue); 
      border: 2px solid var(--blue);
      text-shadow: 0 0 10px var(--blue);
    }
    .t2 .team-tag { 
      background: rgba(255, 42, 95, 0.15); 
      color: var(--red); 
      border: 2px solid var(--red);
      text-shadow: 0 0 10px var(--red);
    }

    .team-name {
      font-family: 'Teko', sans-serif;
      font-size: 54px;
      text-transform: uppercase;
      letter-spacing: 2px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-weight: 700;
    }

    .players-list {
      display: flex;
      flex-direction: column;
      gap: 14px;
      flex-grow: 1;
      justify-content: flex-start;
    }

    .player-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: var(--row-bg);
      padding: 18px 24px;
      border-radius: 10px;
      border: 1px solid rgba(255, 255, 255, 0.06);
      transition: all 0.2s ease;
    }

    .player-row:hover {
      background: rgba(255, 255, 255, 0.07);
    }

    .p-name { 
      font-size: 28px; 
      font-weight: 700;
      display: flex;
      align-items: center;
      gap: 12px;
      letter-spacing: 0.5px;
    }

    .captain-crown {
      color: var(--gold);
      font-size: 24px;
      text-shadow: 0 0 10px rgba(255, 223, 122, 0.6);
    }

    .p-role {
      font-size: 16px;
      font-weight: 800;
      color: var(--gold);
      letter-spacing: 2px;
      text-transform: uppercase;
      background: rgba(255, 223, 122, 0.12);
      padding: 6px 14px;
      border-radius: 6px;
      border: 1px solid rgba(255, 223, 122, 0.25);
    }

    .vs-divider-container {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 15px;
    }

    .vs-divider {
      font-family: 'Teko', sans-serif;
      font-size: 90px;
      text-align: center;
      color: #e6edf3;
      font-weight: 700;
      text-shadow: 0 0 25px rgba(255, 255, 255, 0.3), 0 0 50px rgba(0, 0, 0, 0.9);
      line-height: 1;
    }

    .vs-line {
      width: 2px;
      height: 120px;
      background: linear-gradient(to bottom, transparent, rgba(255, 255, 255, 0.3), transparent);
    }
  </style>
</head>
<body>
  <div class="roster-grid">
    <!-- ÉQUIPE 1 (Bleu) -->
    <div class="team-panel t1">
      <div class="header-team">
        <img id="t1_logo" class="team-logo hidden" alt="Logo T1" />
        <div class="team-tag" id="t1_tag">---</div>
        <div class="team-name" id="t1_name">En attente...</div>
      </div>
      <div class="players-list" id="t1_players"></div>
    </div>

    <!-- VS -->
    <div class="vs-divider-container">
      <div class="vs-line"></div>
      <div class="vs-divider">VS</div>
      <div class="vs-line"></div>
    </div>

    <!-- ÉQUIPE 2 (Rouge) -->
    <div class="team-panel t2">
      <div class="header-team">
        <img id="t2_logo" class="team-logo hidden" alt="Logo T2" />
        <div class="team-tag" id="t2_tag">---</div>
        <div class="team-name" id="t2_name">En attente...</div>
      </div>
      <div class="players-list" id="t2_players"></div>
    </div>
  </div>

  <script>
    const urlParams = new URLSearchParams(window.location.search);
    // Échappe le texte avant de l'insérer en HTML (pseudos, noms d'équipes…)
    function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    const filterT1 = urlParams.get('t1')?.toLowerCase();
    const filterT2 = urlParams.get('t2')?.toLowerCase();

    document.getElementById('t1_logo').onerror = function() { this.classList.add('hidden'); };
    document.getElementById('t2_logo').onerror = function() { this.classList.add('hidden'); };

    function findTeamMatch(teams, query) {
      if (!query) return null;
      const q = query.trim().toLowerCase();
      return teams.find(t => 
        (t.id && t.id.toLowerCase() === q) || 
        (t.tag && t.tag.toLowerCase() === q) ||
        (t.name && t.name.toLowerCase() === q) ||
        (t.challongeParticipantId && String(t.challongeParticipantId) === q)
      ) || null;
    }

    async function loadRosters() {
      try {
        const [teamsRes, draftRes] = await Promise.all([
          fetch('/api/teams'),
          fetch('/api/draft').catch(() => null)
        ]);

        const teams = await teamsRes.json();
        let draftState = null;
        if (draftRes && draftRes.ok) {
          draftState = await draftRes.json();
        }

        if (!Array.isArray(teams) || teams.length === 0) {
          renderTeam('t1', null);
          renderTeam('t2', null);
          return;
        }

        let team1 = null;
        let team2 = null;

        // 1. Paramètres URL
        if (filterT1) team1 = findTeamMatch(teams, filterT1);
        if (filterT2) team2 = findTeamMatch(teams, filterT2);

        // 2. Draft actuelle
        const draftT1 = draftState?.team1 || draftState?.t1;
        const draftT2 = draftState?.team2 || draftState?.t2;

        if (!team1 && draftT1?.name) {
          team1 = findTeamMatch(teams, draftT1.name) || findTeamMatch(teams, draftT1.tag);
        }
        if (!team2 && draftT2?.name) {
          team2 = findTeamMatch(teams, draftT2.name) || findTeamMatch(teams, draftT2.tag);
        }

        // 3. Fallback Challonge
        if (!team1) team1 = teams[0];
        if (!team2) team2 = teams.length > 1 ? teams[1] : null;

        // 4. Si pas de joueurs enregistrés, récupérer ceux de la draft
        if (draftT1?.name && (!team1 || !team1.players || team1.players.length === 0)) {
          const picks = draftT1.picks || draftT1.players || [];
          team1 = {
            id: 't1-draft',
            name: draftT1.name,
            tag: draftT1.tag || draftT1.name.substring(0, 4).toUpperCase(),
            logo: draftT1.logo || draftT1.logoUrl,
            players: picks.map((p, idx) => ({
              name: p.player || p.playerName || p.name || ('Joueur ' + (idx + 1)),
              role: p.role || 'FLEX',
              isCaptain: idx === 0
            }))
          };
        }

        if (draftT2?.name && (!team2 || !team2.players || team2.players.length === 0)) {
          const picks = draftT2.picks || draftT2.players || [];
          team2 = {
            id: 't2-draft',
            name: draftT2.name,
            tag: draftT2.tag || draftT2.name.substring(0, 4).toUpperCase(),
            logo: draftT2.logo || draftT2.logoUrl,
            players: picks.map((p, idx) => ({
              name: p.player || p.playerName || p.name || ('Joueur ' + (idx + 1)),
              role: p.role || 'FLEX',
              isCaptain: idx === 0
            }))
          };
        }

        renderTeam('t1', team1);
        renderTeam('t2', team2);
      } catch (e) {
        console.error('Erreur chargement rosters:', e);
      }
    }

    function renderTeam(prefix, team) {
      const tagEl = document.getElementById(prefix + '_tag');
      const nameEl = document.getElementById(prefix + '_name');
      const logoEl = document.getElementById(prefix + '_logo');
      const list = document.getElementById(prefix + '_players');

      if (!team) {
        tagEl.innerText = '---';
        nameEl.innerText = 'En attente...';
        if (logoEl) logoEl.classList.add('hidden');
        list.innerHTML = '<div style="color: #6e7681; text-align: center; font-size: 22px; margin-top: 40px; font-weight: 600;">En attente d\\'adversaire...</div>';
        return;
      }

      tagEl.innerText = team.tag || '---';
      nameEl.innerText = team.name || 'Équipe';

      const logoUrl = team.logo || team.logoUrl;
      if (logoEl) {
        if (logoUrl && logoUrl.trim() !== '') {
          logoEl.src = logoUrl;
          logoEl.classList.remove('hidden');
        } else {
          logoEl.classList.add('hidden');
        }
      }

      const players = Array.isArray(team.players) ? team.players : [];

      if (players.length === 0) {
        list.innerHTML = '<div style="color: #6e7681; text-align: center; font-size: 20px; margin-top: 30px;">Aucun joueur renseigné</div>';
        return;
      }

      list.innerHTML = players.map(p => \`
        <div class="player-row">
          <span class="p-name">
            \${p.isCaptain ? '<span class="captain-crown" title="Capitaine">👑</span>' : ''}
            \${esc(p.name || 'Joueur')}
          </span>
          <span class="p-role">\${esc(p.role || 'FLEX')}</span>
        </div>
      \`).join('');
    }

    loadRosters();
    setInterval(loadRosters, 4000);
  </script>
</body>
</html>`);
});