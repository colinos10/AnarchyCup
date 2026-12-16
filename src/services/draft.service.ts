import express, { Router, Request, Response } from 'express';
import { Client } from 'discord.js';
import * as fs from 'fs';
import * as path from 'path';
import { challongeAPI, TOURNAMENT_SLUG } from './challonge.js';
import { MAP_TRANSLATIONS_FR, MAP_TRANSLATIONS_EN } from './mapban.service.js';
import { readJsonSafe, createDebouncedSaver } from '../utils/json-store.js';

export const draftRouter = Router();

// ================= CONSTANTES & TYPES =================
export interface DraftPlayerInfo {
  name: string;
  role?: string;
  isCaptain?: boolean;
  discordId?: string;
}

export interface TeamMember {
  id: string;
  tag?: string;
  name?: string;
  isCaptain?: boolean;
}

export interface TeamData {
  id?: string;
  name: string;
  tag: string;
  logoUrl?: string;
  captainId?: string;
  members: TeamMember[];
  challongeParticipantId?: number | string;
}

export interface DraftTeamData {
  id?: string;
  name: string;
  tag: string;
  logo?: string;
  logoUrl?: string;
  captainId?: string;
  players?: string[] | DraftPlayerInfo[];
  members?: TeamMember[];
  challongeParticipantId?: number | string;
}

export interface PickItem {
  champion: string;
  player: string;
  role: string;
}

export interface TeamDraft {
  name: string;
  tag: string;
  logo: string;
  score: number;
  bans: string[];
  picks: PickItem[];
}

export interface DraftState {
  currentMap: string;
  roundName: string;
  team1: TeamDraft;
  team2: TeamDraft;
}

export const PALADINS_MAPS = [
  'Ascension Peak', 'Bazaar', 'Brightmarsh', 'Dawnforge', 'Fish Market',
  'Frog Isle', 'Frozen Guard', 'Ice Mines', 'Jaguar Falls', 'Serpent Beach',
  'Shattered Desert', 'Splitstone Quarry', 'Stone Keep', 'Timber Mill', "Warder's Gate"
];

export const CHAMPION_NAMES = [
  'Androxus', 'Ash', 'Atlas', 'Barik', 'Betty la Bomba', 'Bomb King', 'Buck', 'Caspian',
  'Cassie', 'Corvus', 'Dredge', 'Drogoz', 'Evie', 'Fernando', 'Furia', 'Grohk',
  'Grover', 'Imani', 'Inara', 'Io', 'Ios', 'Jaguar', 'Jenos', 'Kasumi', 'Khan',
  'Kinessa', 'Koga', 'Lex', 'Lian', 'Lilith', "Mal'Damba", 'Maeve', 'Makoa',
  'Moji', 'Nyx', 'Octavia', 'Omen', 'Pip', 'Raum', 'Rei', 'Ruckus', 'Saati',
  'Seris', 'Sha Lin', 'Skye', 'Strix', 'Talus', 'Terminus', 'Tiberius', 'Torvald',
  'Tyra', 'Vatu', 'VII', 'Viktor', 'Vivian', 'Vora', 'Willow', 'Willo', 'Yagorath', 'Ying', 'Zhin'
].sort();

export const ROLES: Record<string, string[]> = {
  FRONTLINE: ['Ash', 'Atlas', 'Barik', 'Fernando', 'Inara', 'Khan', 'Makoa', 'Nyx', 'Raum', 'Ruckus', 'Terminus', 'Torvald', 'Yagorath'],
  DAMAGE: ['Betty la Bomba', 'Bomb King', 'Cassie', 'Dredge', 'Drogoz', 'Imani', 'Lian', 'Octavia', 'Saati', 'Sha Lin', 'Strix', 'Tiberius', 'Tyra', 'Viktor', 'Vivian', 'Willow', 'Willo', 'Kinessa'],
  SUPPORT: ['Corvus', 'Furia', 'Grohk', 'Grover', 'Io', 'Ios', 'Jenos', 'Lilith', "Mal'Damba", 'Pip', 'Rei', 'Seris', 'Ying'],
  FLANK: ['Androxus', 'Buck', 'Caspian', 'Evie', 'Kasumi', 'Koga', 'Lex', 'Maeve', 'Moji', 'Omen', 'Skye', 'Talus', 'Vatu', 'VII', 'Vora', 'Zhin']
};

// ================= GESTION DES PROVIDERS =================
export type TeamDataProvider = () => any[] | Promise<any[]>;
let registeredTeamsProvider: TeamDataProvider = () => [];

export function setDraftTeamDataProvider(provider: TeamDataProvider): void {
  registeredTeamsProvider = provider;
}

let discordClient: Client | null = null;
export function setDraftDiscordClient(client: Client): void {
  discordClient = client;
}

const createDefaultTeam = (name: string, tag: string): TeamDraft => ({
  name, tag, logo: '', score: 0,
  bans: ['', '', ''],
  picks: [
    { champion: '', player: '', role: 'FRONTLINE' },
    { champion: '', player: '', role: 'DAMAGE' },
    { champion: '', player: '', role: 'SUPPORT' },
    { champion: '', player: '', role: 'FLANK' },
    { champion: '', player: '', role: 'FLEX' }
  ]
});

const DEFAULT_DRAFT_STATE: DraftState = {
  currentMap: 'Manche 1',
  roundName: '',
  team1: createDefaultTeam('Team 1', 'T1'),
  team2: createDefaultTeam('Team 2', 'T2')
};

// 💾 La draft est sauvegardée dans data/draft.json : elle survit à un redémarrage du bot
const DRAFT_FILE = path.join(process.cwd(), 'data', 'draft.json');

function loadSavedDraft(): DraftState {
  const fresh: DraftState = JSON.parse(JSON.stringify(DEFAULT_DRAFT_STATE));
  const saved = readJsonSafe<Partial<DraftState> | null>(DRAFT_FILE, null, 'draft.json');
  if (!saved || typeof saved !== 'object') return fresh;
  console.log('[DRAFT] Draft restaurée après redémarrage');
  return {
    ...fresh,
    ...saved,
    team1: { ...fresh.team1, ...(saved.team1 || {}) },
    team2: { ...fresh.team2, ...(saved.team2 || {}) }
  };
}

export let currentDraftState: DraftState = loadSavedDraft();

// Le caster sauvegarde souvent (auto-save) : on regroupe les écritures, 1 par seconde max
const draftSaver = createDebouncedSaver(DRAFT_FILE, () => currentDraftState);

export function updateDraftOverlay(partial: any): void {
  const t1 = partial.team1 || partial.t1;
  const t2 = partial.team2 || partial.t2;
  currentDraftState = {
    ...currentDraftState,
    currentMap: partial.currentMap || partial.map || currentDraftState.currentMap,
    roundName: partial.roundName ?? currentDraftState.roundName,
    team1: t1 ? { ...currentDraftState.team1, ...t1 } : currentDraftState.team1,
    team2: t2 ? { ...currentDraftState.team2, ...t2 } : currentDraftState.team2
  };
  draftSaver.saveSoon();
}

// ================= API ENDPOINTS =================
draftRouter.get('/api/draft', (_req, res) => res.json(currentDraftState));

draftRouter.post('/api/draft', (req, res) => {
  updateDraftOverlay(req.body);
  res.json({ success: true, state: currentDraftState });
});

draftRouter.post('/api/draft/reset', (_req, res) => {
  currentDraftState = JSON.parse(JSON.stringify(DEFAULT_DRAFT_STATE));
  draftSaver.saveNow();
  res.json({ success: true, state: currentDraftState });
});

// Teams loader Challonge + Discord
draftRouter.get('/api/draft/teams', async (_req, res) => {
  try {
    let challongeParticipants: any[] = [];
    try {
      const resp = await challongeAPI.get(`/tournaments/${TOURNAMENT_SLUG}/participants.json`);
      challongeParticipants = resp.data || [];
    } catch {
      challongeParticipants = [];
    }

    let discordTeams: any[] = [];
    if (typeof registeredTeamsProvider === 'function') {
      try {
        discordTeams = await registeredTeamsProvider();
      } catch {}
    }

    if (!discordTeams || discordTeams.length === 0) {
      const teamFilePath = path.join(process.cwd(), 'data', 'teams.json');
      if (fs.existsSync(teamFilePath)) {
        try { discordTeams = JSON.parse(fs.readFileSync(teamFilePath, 'utf8')); } catch {}
      }
    }

    const unified = challongeParticipants.map((p: any) => {
      const pData = p.participant || p;
      const pName = pData.name || '';
      const matched = discordTeams.find((d: any) =>
        d.name?.toLowerCase() === pName.toLowerCase() ||
        (d.challongeParticipantId && String(d.challongeParticipantId) === String(pData.id))
      );

      const rosterSource: any[] = matched?.members || matched?.players || [];
      const players = rosterSource.map((m: any, i: number) => ({
        name: typeof m === 'string' ? m : (m.name || m.ign || ''),
        role: (typeof m === 'object' && m.role) ? m.role : (['FRONTLINE', 'FRONTLINE', 'DAMAGE', 'FLANK', 'SUPPORT'][i] || 'FLEX')
      }));

      return {
        id: pData.id,
        name: pName,
        tag: matched?.tag || pData.misc || '',
        logo: matched?.logoUrl || matched?.logo || '',
        players
      };
    });

    res.json(unified);
  } catch (err) {
    res.status(500).json({ error: 'Erreur lors du chargement des équipes' });
  }
});

// Les routes Prédictions / Shotcall (/api/prediction/...) sont définies une seule fois
// dans prediction.service.ts (predictionRouter).

// ================= CASTER DASHBOARD HTML =================
draftRouter.get('/draft/caster', (_req, res) => {
  const champOpts = CHAMPION_NAMES.map(c => `<option value="${c}">${c}</option>`).join('');
  const mapOpts = Object.entries(MAP_TRANSLATIONS_FR).map(([en, fr]) => `<option value="${en}">${fr} (${en})</option>`).join('');

  const renderTeamCard = (t: 't1' | 't2', title: string, color: string) => `
    <div class="card" style="border-top: 4px solid ${color};">
      <div class="section-title" style="color: ${color};">${title}</div>
      <div class="row">
        <div class="col" style="flex: 2;">
          <label>Importer Challonge</label>
          <select id="${t}_select" onchange="applyChallongeTeam('${t}', this.value)">
            <option value="">-- Choisir une équipe --</option>
          </select>
        </div>
        <div class="col" style="flex: 2;"><label>Nom</label><input type="text" id="${t}_name" placeholder="Nom"></div>
        <div class="col" style="flex: 1;"><label>TAG</label><input type="text" id="${t}_tag" placeholder="TAG"></div>
        <div class="col" style="flex: 1.2;">
          <label>Score</label>
          <div class="score-stepper">
            <button class="btn-step" onclick="changeScore('${t}_score', -1)">-</button>
            <input type="number" id="${t}_score" min="0" value="0">
            <button class="btn-step" onclick="changeScore('${t}_score', 1)">+</button>
          </div>
        </div>
      </div>
      <div class="row"><div class="col"><label>URL du Logo</label><input type="text" id="${t}_logo" placeholder="https://..."></div></div>
      <div style="margin: 12px 0 6px 0;"><label>Bans (1 à 3)</label></div>
      <div class="row">
        ${[0, 1, 2].map(i => `<div class="col"><select id="${t}_ban_${i}" class="champ-select"><option value="">-- Ban ${i + 1} --</option>${champOpts}</select></div>`).join('')}
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; margin: 15px 0 8px 0;">
        <span class="section-title" style="margin:0; font-size:15px;">👥 Picks & Joueurs</span>
        <button type="button" class="btn btn-trade" onclick="swapSelectedChamps('${t}')">🔄 Trade Joueurs</button>
      </div>
      <table>
        <thead><tr><th width="8%">Trade</th><th width="34%">Champion</th><th width="33%">Pseudo</th><th width="25%">Rôle</th></tr></thead>
        <tbody>
          ${[0, 1, 2, 3, 4].map(i => `
            <tr>
              <td style="text-align:center;"><input type="checkbox" class="${t}-trade-check" value="${i}"></td>
              <td><select id="${t}_champ_${i}" class="champ-select"><option value="">-- Pick ${i + 1} --</option>${champOpts}</select></td>
              <td><input type="text" id="${t}_player_${i}" placeholder="Joueur ${i + 1}"></td>
              <td>
                <select id="${t}_role_${i}">
                  ${['FRONTLINE', 'DAMAGE', 'SUPPORT', 'FLANK', 'FLEX'].map(r => `<option value="${r}">${r}</option>`).join('')}
                </select>
              </td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`;

  res.send(`<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <title>Paladins Caster Dashboard</title>
  <link href="https://fonts.googleapis.com/css2?family=Rajdhani:wght@500;600;700&display=swap" rel="stylesheet">
  <link href="https://cdn.jsdelivr.net/npm/tom-select@2.3.1/dist/css/tom-select.default.min.css" rel="stylesheet">
  <script src="https://cdn.jsdelivr.net/npm/tom-select@2.3.1/dist/js/tom-select.complete.min.js"></script>
  <style>
    :root {
      --bg: #0d1117; --card-bg: #161b22; --t1-color: #00d2ff; --t2-color: #ff2a5f;
      --text: #c9d1d9; --text-muted: #8b949e; --border: #30363d; --primary: #238636; --danger: #da3633;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Rajdhani', sans-serif; }
    body { background: var(--bg); color: var(--text); padding: 20px; font-size: 15px; }
    header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; padding-bottom: 15px; border-bottom: 1px solid var(--border); }
    .btn { padding: 8px 16px; border: none; border-radius: 6px; font-weight: 700; cursor: pointer; font-size: 14px; transition: opacity .2s; }
    .btn:hover { opacity: .85; }
    .btn-primary { background: var(--primary); color: #fff; }
    .btn-danger { background: var(--danger); color: #fff; }
    .btn-swap { background: #0284c7; color: #fff; }
    .btn-trade { background: #8957e5; color: #fff; font-size: 12px; padding: 4px 8px; }
    .btn-outline { background: transparent; border: 1px solid var(--border); color: var(--text-muted); font-size: 13px; }
    .btn-outline:hover { background: rgba(255,255,255,0.05); color: #fff; }
    .save-indicator { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; }
    .status-dot { width: 10px; height: 10px; border-radius: 50%; background: #e3b341; }
    .status-dot.saved { background: #2ea043; }
    .status-dot.saving { background: #e3b341; animation: pulse 1s infinite; }
    .status-dot.error { background: #da3633; }
    @keyframes pulse { 0% { opacity: .4; } 50% { opacity: 1; } 100% { opacity: .4; } }
    .card { background: var(--card-bg); border: 1px solid var(--border); border-radius: 8px; padding: 16px; margin-bottom: 16px; }
    .section-title { font-size: 16px; font-weight: 700; text-transform: uppercase; margin-bottom: 12px; letter-spacing: .5px; }
    .row { display: flex; gap: 12px; margin-bottom: 10px; }
    .col { display: flex; flex-direction: column; gap: 4px; flex: 1; }
    label { font-size: 12px; color: var(--text-muted); }
    input[type="text"], input[type="number"], select {
      background: #0d1117; border: 1px solid var(--border); color: #fff;
      padding: 7px 10px; border-radius: 4px; font-size: 14px; font-weight: 600; width: 100%;
    }
    input:focus, select:focus { outline: none; border-color: #58a6ff; }
    .score-stepper { display: flex; }
    .score-stepper input { text-align: center; border-radius: 0; width: 45px; }
    .btn-step { background: #21262d; border: 1px solid var(--border); color: #fff; padding: 0 10px; cursor: pointer; font-weight: 700; }
    table { width: 100%; border-collapse: collapse; margin-top: 5px; }
    th { text-align: left; font-size: 12px; color: var(--text-muted); padding: 6px; border-bottom: 1px solid var(--border); }
    td { padding: 5px; }
    .grid-container { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
    .toast { position: fixed; bottom: 20px; right: 20px; background: #238636; color: #fff; padding: 10px 18px; border-radius: 6px; font-weight: 700; opacity: 0; transform: translateY(10px); transition: all .3s; pointer-events: none; z-index: 9999; }
    .toast.show { opacity: 1; transform: translateY(0); }

    /* 🎨 DARK THEME TOMSELECT */
    .ts-wrapper, .ts-control, .ts-control input, .ts-wrapper.single .ts-control {
      background: #0d1117 !important; background-color: #0d1117 !important; color: #fff !important;
      border: 1px solid var(--border) !important; border-radius: 4px !important; min-height: 33px !important;
    }
    .ts-control .item { color: #fff !important; font-weight: 700; }
    .ts-dropdown { background: #161b22 !important; border: 1px solid var(--border) !important; color: #c9d1d9 !important; z-index: 9999 !important; }
    .ts-dropdown .option:hover, .ts-dropdown .option.active { background: #1f6feb !important; color: #fff !important; }
    .ts-dropdown .option.selected { background: #238636 !important; color: #fff !important; }
  </style>
</head>
<body>
  <div id="toast" class="toast">À jour ✅</div>

  <header>
    <div>
      <h1 style="color:#fff;">🎙️ Paladins Caster Dashboard</h1>
      <p style="color:var(--text-muted); font-size:13px;">Gestion des Picks, Bans & Synchronisation Temps Réel</p>
    </div>
    <div style="display:flex; align-items:center; gap:10px;">
      <div class="save-indicator"><div id="statusDot" class="status-dot"></div><span id="statusText">Prêt</span></div>
      <button class="btn btn-swap" onclick="swapTeams()">⇄ Swap Côtés</button>
      <button class="btn btn-primary" onclick="saveAll(true)">💾 Sauvegarder (Ctrl+S)</button>
      <button class="btn btn-danger" onclick="resetDraft()">🔄 Reset</button>
    </div>
  </header>

  <!-- MATCH INFO -->
  <div class="card">
    <div class="section-title">🗺️ Informations du Match</div>
    <div class="row">
      <div class="col" style="flex:2;"><label>Phase (ex: FINALE - BO5)</label><input type="text" id="roundName" placeholder="ex: FINALE - BO5"></div>
      <div class="col" style="flex:2;"><label>Carte Active</label><select id="selectedMap"><option value="">-- Non définie --</option>${mapOpts}</select></div>
    </div>
  </div>

  <!-- SHOTCALL / TWITCH PREDICTION -->
  <div class="card" style="border: 1px solid #9146FF; background: linear-gradient(180deg, rgba(145, 70, 255, 0.08) 0%, rgba(22, 27, 34, 0.95) 100%);">
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
      <span class="section-title" style="color:#bf94ff; margin:0;">🎯 Twitch Shotcall & Paris</span>
      <span id="predictionBadge" style="font-size:12px; background:rgba(255,255,255,0.08); padding:3px 10px; border-radius:12px;">Aucun vote</span>
    </div>

    <!-- PRESETS RAPIDES -->
    <div style="display:flex; gap:8px; margin-bottom:12px; flex-wrap:wrap;">
      <button class="btn" style="background:#772ce8; color:#fff;" onclick="launchPreset('winner')">🏆 Victoire Manche (60s)</button>
      <button class="btn" style="background:#772ce8; color:#fff;" onclick="launchPreset('first_blood')">🩸 First Blood (45s)</button>
      <button class="btn" style="background:#772ce8; color:#fff;" onclick="launchPreset('first_cap')">🎯 Point 1-0 (60s)</button>
      <button class="btn btn-outline" onclick="toggleCustomForm()">⚙️ Question Perso (Jusqu'à 10 choix)</button>
      <button class="btn btn-danger" style="margin-left:auto;" onclick="cancelPrediction()">❌ Annuler Vote</button>
    </div>

    <!-- FORMULAIRE QUESTION PERSONNALISÉE MULTI-RÉPONSES (2 À 10 CHOIX) -->
    <div id="customPredictionBox" style="display:none; background:rgba(0,0,0,0.25); border:1px solid #30363d; border-radius:6px; padding:12px; margin-bottom:14px;">
      <div class="row">
        <div class="col" style="flex:3;">
          <label>Question du Sondage</label>
          <input type="text" id="customTitle" placeholder="Ex: Qui fera le plus de dégâts / Top Dégâts de la game ?">
        </div>
        <div class="col" style="flex:1;">
          <label>Durée (sec)</label>
          <input type="number" id="customDuration" min="15" max="300" value="60">
        </div>
      </div>
      <label style="margin-bottom:6px; display:block;">Choix de réponses (2 à 10 options) :</label>
      <div id="customChoicesList" style="display:grid; grid-template-columns: 1fr 1fr; gap:8px; margin-bottom:10px;">
        <div><input type="text" class="custom-choice-input" placeholder="Choix 1"></div>
        <div><input type="text" class="custom-choice-input" placeholder="Choix 2"></div>
      </div>
      <div style="display:flex; gap:8px;">
        <button type="button" class="btn btn-outline" style="font-size:12px; padding:4px 10px;" onclick="addChoiceField()">+ Ajouter un Choix</button>
        <button type="button" class="btn btn-outline" style="font-size:12px; padding:4px 10px;" onclick="removeChoiceField()">- Retirer</button>
        <button type="button" class="btn btn-primary" style="margin-left:auto; background:#9146FF;" onclick="launchCustomPrediction()">🚀 Lancer le sondage</button>
      </div>
    </div>

    <!-- BOUTONS DE VALIDATION DYNAMIQUE DES GAGNANTS (GRILLE ADAPTATIVE) -->
    <div style="margin-top:10px;">
      <label style="margin-bottom:6px; display:block;">Valider le gagnant :</label>
      <div id="resolveButtonsContainer" style="display:grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap:8px;">
        <button class="btn" style="background:var(--t1-color); color:#000;" onclick="resolvePrediction(0)">✅ Gagnant: Équipe 1</button>
        <button class="btn" style="background:var(--t2-color); color:#fff;" onclick="resolvePrediction(1)">✅ Gagnant: Équipe 2</button>
      </div>
    </div>
  </div>

  <!-- TEAMS -->
  <div class="grid-container">
    ${renderTeamCard('t1', '🟦 Équipe 1 (Bleu)', 'var(--t1-color)')}
    ${renderTeamCard('t2', '🟥 Équipe 2 (Rouge)', 'var(--t2-color)')}
  </div>

  <script>
    // Échappe le texte avant de l'insérer en HTML (pseudos, noms d'équipes…)
    function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

    // 🔐 Clé admin : ouvre la page une fois avec ?key=TON_ADMIN_API_TOKEN, elle est ensuite mémorisée
    (function setupAdminAuth() {
      var params = new URLSearchParams(window.location.search);
      var fromUrl = params.get('key');
      if (fromUrl) {
        try { localStorage.setItem('anarchy_admin_key', fromUrl); } catch (e) {}
        params.delete('key');
        var clean = window.location.pathname + (params.toString() ? '?' + params.toString() : '');
        window.history.replaceState(null, '', clean);
      }
      var key = '';
      try { key = localStorage.getItem('anarchy_admin_key') || ''; } catch (e) {}
      var nativeFetch = window.fetch.bind(window);
      window.fetch = function (input, init) {
        init = init || {};
        var method = (init.method || 'GET').toUpperCase();
        var url = typeof input === 'string' ? input : (input && input.url) || '';
        if (method !== 'GET' && url.indexOf('/api/') === 0) {
          var headers = new Headers(init.headers || {});
          if (key) headers.set('Authorization', 'Bearer ' + key);
          init.headers = headers;
        }
        return nativeFetch(input, init).then(function (res) {
          if (res.status === 401 && method !== 'GET') {
            alert('Action refusée : clé admin manquante ou invalide. Rouvre la page avec ?key=TON_ADMIN_API_TOKEN');
          }
          return res;
        });
      };
    })();
    const ROLES = ${JSON.stringify(ROLES)};
    const MAP_FR_TO_EN = ${JSON.stringify(MAP_TRANSLATIONS_EN)};
    const MAP_EN_TO_FR = ${JSON.stringify(MAP_TRANSLATIONS_FR)};

    // 🎨 10 Couleurs de boutons prédéfinies
    const OUTCOME_COLORS = [
      { bg: '#00d2ff', text: '#000' }, // 1. Cyan
      { bg: '#ff2a5f', text: '#fff' }, // 2. Rose
      { bg: '#2ea043', text: '#fff' }, // 3. Vert
      { bg: '#e3b341', text: '#000' }, // 4. Jaune
      { bg: '#a371f7', text: '#fff' }, // 5. Violet
      { bg: '#f0883e', text: '#000' }, // 6. Orange
      { bg: '#388bfd', text: '#fff' }, // 7. Bleu Royal
      { bg: '#f43f5e', text: '#fff' }, // 8. Rouge Foncé
      { bg: '#2dd4bf', text: '#000' }, // 9. Turquoise
      { bg: '#ec4899', text: '#fff' }  // 10. Magenta
    ];

    let challongeTeams = [];
    let tomSelects = {};
    let mapSelect = null;
    let saveTimeout = null;

    const $ = id => document.getElementById(id);
    const val = id => $(id)?.value.trim() || '';
    const setVal = (id, v) => { if($(id)) $(id).value = v ?? ''; };

    function setStatus(cls, text) {
      $('statusDot').className = 'status-dot ' + cls;
      $('statusText').textContent = text;
    }

    function showToast(msg) {
      const t = $('toast');
      t.textContent = msg; t.classList.add('show');
      setTimeout(() => t.classList.remove('show'), 2000);
    }

    function triggerAutoSave() {
      setStatus('saving', 'Sauvegarde...');
      clearTimeout(saveTimeout);
      saveTimeout = setTimeout(() => saveAll(false), 500);
    }

    function changeScore(id, delta) {
      const el = $(id);
      if (el) { el.value = Math.max(0, (parseInt(el.value, 10) || 0) + delta); triggerAutoSave(); }
    }

    // --- TOMSELECT INIT & FILTERING ---
    function initTomSelects() {
      mapSelect = new TomSelect('#selectedMap', { maxItems: 1, allowEmptyOption: true });
      mapSelect.on('change', () => triggerAutoSave());

      ['t1', 't2'].forEach(t => {
        [0, 1, 2].forEach(i => bindSelect(\`\${t}_ban_\${i}\`));
        [0, 1, 2, 3, 4].forEach(i => {
          const ts = bindSelect(\`\${t}_champ_\${i}\`);
          ts.on('change', val => { autoAssignRole(t, i, val); updateChampionLocks(); triggerAutoSave(); });
        });
      });
    }

    function bindSelect(id) {
      const el = $(id);
      const ts = new TomSelect(el, { maxItems: 1, allowEmptyOption: true });
      ts.on('change', () => { updateChampionLocks(); triggerAutoSave(); });
      tomSelects[id] = ts;
      return ts;
    }

    function autoAssignRole(t, idx, champ) {
      if (!champ) return;
      for (const [r, list] of Object.entries(ROLES)) {
        if (list.includes(champ)) { setVal(\`\${t}_role_\${idx}\`, r); break; }
      }
    }

    function updateChampionLocks() {
      const picked = new Set(Object.values(tomSelects).map(ts => ts.getValue()).filter(Boolean));
      Object.entries(tomSelects).forEach(([id, ts]) => {
        const cur = ts.getValue();
        Object.keys(ts.options).forEach(opt => {
          if (!opt) return;
          const locked = picked.has(opt) && opt !== cur;
          ts.updateOption(opt, { ...ts.options[opt], $disabled: locked });
          const domOpt = ts.getOption(opt);
          if (domOpt) domOpt.style.display = locked ? 'none' : '';
        });
      });
    }

    // --- SWAP & TRADES ---
    function swapSelectedChamps(team) {
      const checked = Array.from(document.querySelectorAll(\`.\${team}-trade-check:checked\`));
      if (checked.length !== 2) return alert('Sélectionnez exactement 2 joueurs à échanger !');

      const [i1, i2] = [checked[0].value, checked[1].value];
      const ts1 = tomSelects[\`\${team}_champ_\${i1}\`];
      const ts2 = tomSelects[\`\${team}_champ_\${i2}\`];
      
      const tmp = ts1.getValue();
      ts1.setValue(ts2.getValue(), true);
      ts2.setValue(tmp, true);
      checked.forEach(c => c.checked = false);
      updateChampionLocks();
      triggerAutoSave();
    }

    function swapTeams() {
      ['name', 'tag', 'logo', 'score'].forEach(k => {
        const tmp = val('t1_' + k);
        setVal('t1_' + k, val('t2_' + k));
        setVal('t2_' + k, tmp);
      });

      [0, 1, 2].forEach(i => {
        const tmp = tomSelects[\`t1_ban_\${i}\`].getValue();
        tomSelects[\`t1_ban_\${i}\`].setValue(tomSelects[\`t2_ban_\${i}\`].getValue(), true);
        tomSelects[\`t2_ban_\${i}\`].setValue(tmp, true);
      });

      [0, 1, 2, 3, 4].forEach(i => {
        const tmpC = tomSelects[\`t1_champ_\${i}\`].getValue();
        tomSelects[\`t1_champ_\${i}\`].setValue(tomSelects[\`t2_champ_\${i}\`].getValue(), true);
        tomSelects[\`t2_champ_\${i}\`].setValue(tmpC, true);

        const tmpP = val(\`t1_player_\${i}\`);
        setVal(\`t1_player_\${i}\`, val(\`t2_player_\${i}\`));
        setVal(\`t2_player_\${i}\`, tmpP);

        const tmpR = val(\`t1_role_\${i}\`);
        setVal(\`t1_role_\${i}\`, val(\`t2_role_\${i}\`));
        setVal(\`t2_role_\${i}\`, tmpR);
      });

      saveAll(true);
      showToast('Côtés inversés ! ⇄');
    }

    // --- CHALLONGE & DRAFT SYNC ---
    async function loadChallongeTeams() {
      try {
        const res = await fetch('/api/draft/teams');
        challongeTeams = await res.json();
        ['t1', 't2'].forEach(t => {
          const el = $(\`\${t}_select\`);
          el.innerHTML = '<option value="">-- Choisir une équipe --</option>' + 
            challongeTeams.map(item => \`<option value="\${esc(item.id)}">\${item.tag ? '['+esc(item.tag)+'] ' : ''}\${esc(item.name)}</option>\`).join('');
        });
      } catch (err) {}
    }

    function applyChallongeTeam(team, id) {
      const data = challongeTeams.find(t => String(t.id) === String(id));
      if (!data) return;
      setVal(\`\${team}_name\`, data.name);
      setVal(\`\${team}_tag\`, data.tag);
      setVal(\`\${team}_logo\`, data.logo);

      (data.players || []).slice(0, 5).forEach((p, idx) => {
        setVal(\`\${team}_player_\${idx}\`, typeof p === 'string' ? p : p.name);
        if (p.role) setVal(\`\${team}_role_\${idx}\`, p.role);
      });
      triggerAutoSave();
    }

    async function fetchState() {
      try {
        const res = await fetch('/api/draft');
        const data = await res.json();

        setVal('roundName', data.roundName || '');
        if (data.currentMap && mapSelect) mapSelect.setValue(data.currentMap, true);

        ['team1', 'team2'].forEach((k, idx) => {
          const t = 't' + (idx + 1);
          const td = data[k] || {};
          setVal(\`\${t}_name\`, td.name);
          setVal(\`\${t}_tag\`, td.tag);
          setVal(\`\${t}_logo\`, td.logo);
          setVal(\`\${t}_score\`, td.score || 0);

          (td.bans || []).forEach((b, i) => tomSelects[\`\${t}_ban_\${i}\`]?.setValue(b || '', true));
          (td.picks || []).forEach((p, i) => {
            tomSelects[\`\${t}_champ_\${i}\`]?.setValue(p.champion || '', true);
            setVal(\`\${t}_player_\${i}\`, p.player || '');
            setVal(\`\${t}_role_\${i}\`, p.role || 'FLEX');
          });
        });
        updateChampionLocks();
        setStatus('saved', 'Prêt ✅');
      } catch (err) { setStatus('error', 'Erreur ❌'); }
    }

    async function saveAll(manual = false) {
      clearTimeout(saveTimeout);
      setStatus('saving', 'Sauvegarde...');

      const buildTeam = t => ({
        name: val(\`\${t}_name\`), tag: val(\`\${t}_tag\`), logo: val(\`\${t}_logo\`),
        score: parseInt(val(\`\${t}_score\`), 10) || 0,
        bans: [0, 1, 2].map(i => tomSelects[\`\${t}_ban_\${i}\`]?.getValue() || ''),
        picks: [0, 1, 2, 3, 4].map(i => ({
          champion: tomSelects[\`\${t}_champ_\${i}\`]?.getValue() || '',
          player: val(\`\${t}_player_\${i}\`),
          role: val(\`\${t}_role_\${i}\`) || 'FLEX'
        }))
      });

      const payload = {
        roundName: val('roundName'),
        currentMap: mapSelect?.getValue() || '',
        team1: buildTeam('t1'),
        team2: buildTeam('t2')
      };

      try {
        await fetch('/api/draft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        setStatus('saved', 'Enregistré ✅');
        if (manual) showToast('À jour ✅');
      } catch (err) {
        setStatus('error', 'Erreur ❌');
        if (manual) showToast('❌ Erreur de sauvegarde');
      }
    }

    async function resetDraft() {
      if (!confirm('Réinitialiser la draft ?')) return;
      await fetch('/api/draft/reset', { method: 'POST' });
      await fetchState();
      showToast('Draft réinitialisée 🔄');
    }

    // --- SHOTCALL ACTIONS & CUSTOM PREDICTION (JUSQU'À 10) ---
    function toggleCustomForm() {
      const box = $('customPredictionBox');
      box.style.display = box.style.display === 'none' ? 'block' : 'none';
    }

    function addChoiceField() {
      const list = $('customChoicesList');
      if (list.children.length >= 10) return alert('Maximum 10 choix autorisés.');
      const div = document.createElement('div');
      div.innerHTML = \`<input type="text" class="custom-choice-input" placeholder="Choix \${list.children.length + 1}">\`;
      list.appendChild(div);
    }

    function removeChoiceField() {
      const list = $('customChoicesList');
      if (list.children.length <= 2) return alert('Minimum 2 choix requis.');
      list.removeChild(list.lastElementChild);
    }

    function updateResolveButtons(outcomes) {
      const container = $('resolveButtonsContainer');
      container.innerHTML = '';

      outcomes.forEach((name, idx) => {
        const theme = OUTCOME_COLORS[idx % OUTCOME_COLORS.length];
        const btn = document.createElement('button');
        btn.className = 'btn';
        btn.style.background = theme.bg;
        btn.style.color = theme.text;
        btn.textContent = \`✅ Gagnant: \${name}\`;
        btn.onclick = () => resolvePrediction(idx);
        container.appendChild(btn);
      });
    }

    async function launchPreset(type) {
      const t1 = val('t1_name') || 'Équipe 1', t2 = val('t2_name') || 'Équipe 2';
      const titles = {
        winner: \`Vainqueur : \${t1} vs \${t2} ?\`,
        first_blood: \`Premier Sang (First Blood) : \${t1} ou \${t2} ?\`,
        first_cap: \`Qui capture le premier point (1-0) ?\`
      };
      const res = await fetch('/api/prediction/start-winner', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: titles[type], team1: t1, team2: t2, duration: type === 'first_blood' ? 45 : 60 })
      });
      if (res.ok) {
        updateResolveButtons([t1, t2]);
        $('predictionBadge').textContent = '🟢 En cours';
        $('predictionBadge').style.background = '#9146FF';
        showToast('Vote lancé ! 🚀');
      }
    }

    async function launchCustomPrediction() {
      const title = val('customTitle');
      const duration = parseInt(val('customDuration'), 10) || 60;
      const inputs = Array.from(document.querySelectorAll('.custom-choice-input'));
      const outcomes = inputs.map(i => i.value.trim()).filter(Boolean);

      if (!title) return alert('Veuillez saisir une question.');
      if (outcomes.length < 2) return alert('Veuillez définir au moins 2 réponses valides.');

      const res = await fetch('/api/prediction/start-custom', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, outcomes, duration })
      });

      if (res.ok) {
        updateResolveButtons(outcomes);
        $('predictionBadge').textContent = '🟢 En cours';
        $('predictionBadge').style.background = '#9146FF';
        showToast('Sondage personnalisé lancé ! 🚀');
      } else {
        showToast('❌ Erreur lors du lancement');
      }
    }

    async function resolvePrediction(winnerIdx) {
      const res = await fetch('/api/prediction/resolve', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ winningIndex: winnerIdx })
      });
      if (res.ok) {
        $('predictionBadge').textContent = 'Vote clos';
        $('predictionBadge').style.background = 'rgba(255,255,255,0.08)';
        showToast('Résultat validé ! ✅');
      }
    }

    async function cancelPrediction() {
      if (!confirm('Annuler le vote ?')) return;
      await fetch('/api/prediction/cancel', { method: 'POST' });
      $('predictionBadge').textContent = 'Aucun vote';
      $('predictionBadge').style.background = 'rgba(255,255,255,0.08)';
      showToast('Vote annulé 🔄');
    }

    // --- INIT ---
    window.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); saveAll(true); }
    });
    document.querySelectorAll('input, select').forEach(el => {
      if (!el.classList.contains('champ-select') && el.id !== 'selectedMap') {
        el.addEventListener('input', triggerAutoSave);
        el.addEventListener('change', triggerAutoSave);
      }
    });

    (async function init() {
      initTomSelects();
      await loadChallongeTeams();
      await fetchState();
    })();
  </script>
</body>
</html>`);
});