import { Router, Response } from 'express';
import path from 'path';
import { readJsonSafe, createDebouncedSaver } from '../utils/json-store.js';

// 🗺️ Liste officielle par défaut des maps du Map Pool Paladins
export const DEFAULT_MAP_NAMES = [
  'Ascension Peak',
  'Bazaar',
  'Brightmarsh',
  'Fish Market',
  'Frog Isle',
  'Frozen Guard',
  'Ice Mines',
  'Jaguar Falls',
  'Serpent Beach',
  'Shattered Desert',
  'Splitstone Quarry',
  'Stone Keep',
  'Timber Mill',
  "Warder's Gate"
] as const;

// 🗺️ Noms anglais vers français officiels Paladins
export const MAP_TRANSLATIONS_FR: Record<string, string> = {
  'Ascension Peak': "Pic de l'Ascension",
  'Bazaar': 'Bazar',
  'Brightmarsh': 'Marais Brumeux',
  'Fish Market': 'Marché aux Poissons',
  'Frog Isle': 'Île aux Grenouilles',
  'Frozen Guard': 'Garde Glacée',
  'Ice Mines': 'Mines de Glace',
  'Jaguar Falls': 'Chutes du Jaguar',
  'Serpent Beach': 'Plage des Serpents',
  'Shattered Desert': 'Désert Déchiré',
  'Splitstone Quarry': 'Carrière de Pierres Clivées',
  'Stone Keep': 'Donjon de Pierre',
  'Timber Mill': 'Scierie',
  "Warder's Gate": 'Porte des Gardiens'
};

// 🗺️ Dictionnaire inversé (FR -> EN) pour garantir la compatibilité des images
export const MAP_TRANSLATIONS_EN: Record<string, string> = Object.entries(MAP_TRANSLATIONS_FR).reduce(
  (acc, [en, fr]) => {
    acc[fr] = en;
    return acc;
  },
  {} as Record<string, string>
);

export const MAP_IMAGES: Record<string, string> = {
  'Ascension Peak': 'https://www.mapban.gg/images/maps/paladins/ascension_peak.jpg',
  'Bazaar': 'https://www.mapban.gg/images/maps/paladins/bazaar.jpg',
  'Brightmarsh': 'https://www.mapban.gg/images/maps/paladins/brightmarsh.jpg',
  'Fish Market': 'https://www.mapban.gg/images/maps/paladins/fish_market.jpg',
  'Frog Isle': 'https://www.mapban.gg/images/maps/paladins/frog_isle.jpg',
  'Frozen Guard': 'https://www.mapban.gg/images/maps/paladins/frozen_guard.jpg',
  'Ice Mines': 'https://www.mapban.gg/images/maps/paladins/ice_mines.jpg',
  'Jaguar Falls': 'https://www.mapban.gg/images/maps/paladins/jaguar_falls.jpg',
  'Serpent Beach': 'https://www.mapban.gg/images/maps/paladins/serpent_beach.jpg',
  'Shattered Desert': 'https://www.mapban.gg/images/maps/paladins/shattered_desert.jpg',
  'Splitstone Quarry': 'https://www.mapban.gg/images/maps/paladins/splitstone_quarry.jpg',
  'Stone Keep': 'https://www.mapban.gg/images/maps/paladins/stone_keep.jpg',
  'Timber Mill': 'https://www.mapban.gg/images/maps/paladins/timber_mill.jpg',
  "Warder's Gate": 'https://www.mapban.gg/images/maps/paladins/warders_gate.jpg'
};

/**
 * Normalise un nom de map (qu'il soit en anglais ou en français) vers son nom anglais canonique
 */
export function normalizeMapName(rawName: string): string {
  const trimmed = rawName.trim();
  if (MAP_IMAGES[trimmed]) return trimmed;
  if (MAP_TRANSLATIONS_EN[trimmed]) return MAP_TRANSLATIONS_EN[trimmed];
  return trimmed;
}

/**
 * Construit un Map Pool initialisé à partir d'une liste de maps (ou la liste par défaut)
 */
export function createInitialMapPool(mapNames: readonly string[] | string[] = DEFAULT_MAP_NAMES): VetoMapPoolItem[] {
  return mapNames.map((name) => {
    const canonicalName = normalizeMapName(name);
    return {
      name: canonicalName,
      status: 'available',
      image: MAP_IMAGES[canonicalName] || ''
    };
  });
}

export interface VetoHistoryItem {
  action: 'BAN' | 'PICK' | 'DECIDER';
  team: string;
  map: string;
}

export interface VetoMapPoolItem {
  name: string;
  status: 'available' | 'banned' | 'picked' | 'decider';
  by?: string;
  image?: string;
}

export interface VetoState {
  team1: string;
  team2: string;
  format: string;
  activeTeam: string;
  isFinished: boolean;
  lang?: 'fr' | 'en';
  history: VetoHistoryItem[];
  pool: VetoMapPoolItem[];
}

// 💾 L'état du veto affiché par l'overlay est sauvegardé dans data/veto.json
const VETO_FILE = path.join(process.cwd(), 'data', 'veto.json');

function loadSavedVeto(): VetoState | null {
  const saved = readJsonSafe<VetoState | null>(VETO_FILE, null, 'veto.json');
  if (!saved || !Array.isArray(saved.pool) || !Array.isArray(saved.history)) return null;
  console.log(`[VETO] Veto restauré après redémarrage : ${saved.team1} vs ${saved.team2}`);
  return saved;
}

export let currentVetoState: VetoState | null = loadSavedVeto();
const vetoClients: Response[] = [];
const vetoSaver = createDebouncedSaver(VETO_FILE, () => currentVetoState, 300);

export function updateVetoOverlay(state: VetoState) {
  currentVetoState = state;
  vetoSaver.saveSoon();
  vetoClients.forEach((res) => {
    res.write(`data: ${JSON.stringify(currentVetoState)}\n\n`);
  });
}

/**
 * Met à jour le veto lors d'une action (Ban / Pick / Decider)
 */
export function syncVetoAction(
  mapName: string,
  action: 'BAN' | 'PICK' | 'DECIDER',
  teamName: string,
  nextActiveTeam: string,
  isFinished = false
) {
  if (!currentVetoState) return;

  const canonical = normalizeMapName(mapName);

  // Mise à jour de la map dans le pool
  currentVetoState.pool = currentVetoState.pool.map((item) => {
    if (normalizeMapName(item.name).toLowerCase() === canonical.toLowerCase()) {
      return {
        ...item,
        status: action === 'BAN' ? 'banned' : action === 'PICK' ? 'picked' : 'decider',
        by: teamName
      };
    }
    return item;
  });

  currentVetoState.history.push({ action, team: teamName, map: canonical });
  currentVetoState.activeTeam = nextActiveTeam;
  currentVetoState.isFinished = isFinished;

  updateVetoOverlay(currentVetoState);
}

export const mapbanRouter = Router();

mapbanRouter.get('/api/veto-stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  if (currentVetoState) {
    res.write(`data: ${JSON.stringify(currentVetoState)}\n\n`);
  }

  vetoClients.push(res);
  req.on('close', () => {
    const idx = vetoClients.indexOf(res);
    if (idx !== -1) vetoClients.splice(idx, 1);
  });
});

mapbanRouter.get('/veto', (req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <title>Paladins Map Veto</title>
  <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@700;900&family=Teko:wght@600;700&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Montserrat', sans-serif; }
    body { background: transparent; width: 1920px; height: 1080px; overflow: hidden; display: flex; align-items: center; justify-content: center; }
    .overlay-container { width: 1840px; background: rgba(13, 18, 29, 0.95); border: 4px solid #24344d; border-radius: 28px; padding: 25px 35px 35px; box-shadow: 0 25px 60px rgba(0,0,0,0.85); backdrop-filter: blur(10px); }
    .header { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; margin-bottom: 25px; padding: 0 10px; }
    .team-badge { font-family: 'Teko', sans-serif; font-size: 38px; text-transform: uppercase; font-weight: 700; padding: 6px 28px; border-radius: 14px; max-width: 420px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .team-1 { background: linear-gradient(135deg, #ff4757, #ff6b81); color: #fff; justify-self: start; }
    .team-2 { background: linear-gradient(135deg, #00d2d3, #48dbfb); color: #000; justify-self: end; }
    .center-info { text-align: center; }
    .center-info h1 { font-family: 'Teko', sans-serif; font-size: 46px; letter-spacing: 2px; color: #f1f2f6; text-transform: uppercase; }
    .turn-indicator { font-size: 16px; font-weight: 800; color: #ffa502; text-transform: uppercase; margin-top: 4px; background: rgba(255, 165, 2, 0.12); padding: 6px 18px; border-radius: 20px; border: 1px solid rgba(255, 165, 2, 0.3); display: inline-block; }
    .maps-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 14px; }
    .map-card { position: relative; height: 175px; border-radius: 16px; overflow: hidden; background-size: cover; background-position: center; border: 2.5px solid #24344d; box-shadow: 0 8px 18px rgba(0,0,0,0.5); }
    .map-name { position: absolute; bottom: 0; left: 0; right: 0; padding: 6px 4px; background: linear-gradient(to top, rgba(0,0,0,0.95), transparent); font-size: 12px; font-weight: 800; text-align: center; color: #fff; text-transform: uppercase; z-index: 5; }
    .status-overlay { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; z-index: 4; }
    .map-card.banned::after { content: ''; position: absolute; inset: 0; background: rgba(15, 3, 5, 0.85); backdrop-filter: grayscale(100%); z-index: 2; }
    .map-card.banned .badge-action { background: #ff3838; color: #fff; font-family: 'Teko', sans-serif; font-size: 30px; padding: 2px 16px; border-radius: 8px; }
    .map-card.picked::after { content: ''; position: absolute; inset: 0; background: rgba(46, 213, 115, 0.35); z-index: 2; }
    .map-card.picked .badge-action { background: #2ed573; color: #fff; font-family: 'Teko', sans-serif; font-size: 30px; padding: 2px 16px; border-radius: 8px; }
    .map-card.decider::after { content: ''; position: absolute; inset: 0; background: rgba(255, 165, 2, 0.35); z-index: 2; }
    .map-card.decider .badge-action { background: #ffa502; color: #000; font-family: 'Teko', sans-serif; font-size: 30px; padding: 2px 14px; border-radius: 8px; font-weight: 700; }
    .badge-by { font-size: 11px; font-weight: 800; color: #fff; margin-top: 5px; background: rgba(0,0,0,0.7); padding: 2px 8px; border-radius: 6px; }
  </style>
</head>
<body>
  <div class="overlay-container" id="root">
    <div style="color: #fff; text-align: center; font-size: 24px;">En attente du veto...</div>
  </div>
  <script>
    // Échappe le texte avant de l'insérer en HTML (pseudos, noms d'équipes…)
    function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    const imagesMap = ${JSON.stringify(MAP_IMAGES)};
    const translationsFR = ${JSON.stringify(MAP_TRANSLATIONS_FR)};
    const translationsEN = ${JSON.stringify(MAP_TRANSLATIONS_EN)};

    function getDisplayName(rawName, lang) {
      if (lang === 'fr') {
        return translationsFR[rawName] || rawName;
      }
      return translationsEN[rawName] || rawName;
    }

    function getImageKey(rawName) {
      if (imagesMap[rawName]) return rawName;
      if (translationsEN[rawName] && imagesMap[translationsEN[rawName]]) {
        return translationsEN[rawName];
      }
      return rawName;
    }

    const evtSource = new EventSource('/api/veto-stream');
    evtSource.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (!data) return;

      const lang = data.lang || 'fr';
      const root = document.getElementById('root');

      const isFR = (lang === 'fr');
      const finishedText = isFR ? '🏆 VETO TERMINÉ' : '🏆 VETO FINISHED';
      const turnText = isFR ? '👉 TOUR DE : ' : '👉 TURN : ';
      const banLabel = '✕ BAN';
      const pickLabel = '✓ PICK';
      const deciderLabel = isFR ? '👑 DÉCIDEUR' : '👑 DECIDER';

      root.innerHTML = \`
        <div class="header">
          <div class="team-badge team-1">\${esc(data.team1)}</div>
          <div class="center-info">
            <h1>MAP VETO — \${esc(data.format)}</h1>
            <div class="turn-indicator">\${data.isFinished ? finishedText : turnText + esc(data.activeTeam)}</div>
          </div>
          <div class="team-badge team-2">\${esc(data.team2)}</div>
        </div>
        <div class="maps-grid">
          \${data.pool.map(m => {
            const imgKey = getImageKey(m.name);
            const bgImage = imagesMap[imgKey] ? 'style="background-image: url(' + imagesMap[imgKey] + ')"' : '';

            let label = m.status === 'banned' ? banLabel : m.status === 'picked' ? pickLabel : m.status === 'decider' ? deciderLabel : '';
            const displayName = getDisplayName(m.name, lang);

            return \`
              <div class="map-card \${esc(m.status)}" \${bgImage}>
                \${m.status !== 'available' ? \`
                  <div class="status-overlay">
                    <div class="badge-action">\${label}</div>
                    \${m.by ? '<div class="badge-by">' + esc(m.by) + '</div>' : ''}
                  </div>\` : ''}
                <div class="map-name">\${esc(displayName)}</div>
              </div>\`;
          }).join('')}
        </div>\`;
    };
  </script>
</body>
</html>`);
});