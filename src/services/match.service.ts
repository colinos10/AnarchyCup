import { Router } from 'express';

export interface ActiveMatchState {
  matchId: string;
  round?: string | number;
  tournamentName?: string;
  team1: { name: string; score?: number };
  team2: { name: string; score?: number };
  lobbyName?: string;
  lobbyPassword?: string;
  catUrl?: string;
  guruUrl?: string;
  updatedAt?: string;
}

class MatchOverlayService {
  private currentMatch: ActiveMatchState | null = null;

  public setMatch(data: ActiveMatchState): void {
    this.currentMatch = {
      ...data,
      team1: {
        name: data.team1?.name || 'Équipe 1',
        score: typeof data.team1?.score === 'number' ? data.team1.score : 0
      },
      team2: {
        name: data.team2?.name || 'Équipe 2',
        score: typeof data.team2?.score === 'number' ? data.team2.score : 0
      },
      updatedAt: data.updatedAt || new Date().toISOString()
    };
  }

  public getMatch(): ActiveMatchState | null {
    return this.currentMatch;
  }

  public updateScores(score1?: number, score2?: number): void {
    if (!this.currentMatch) return;
    if (typeof score1 === 'number') this.currentMatch.team1.score = Math.max(0, score1);
    if (typeof score2 === 'number') this.currentMatch.team2.score = Math.max(0, score2);
    this.currentMatch.updatedAt = new Date().toISOString();
  }

  public incrementScore(team: 1 | 2, delta: number = 1): void {
    if (!this.currentMatch) return;
    if (team === 1) {
      const cur = this.currentMatch.team1.score ?? 0;
      this.currentMatch.team1.score = Math.max(0, cur + delta);
    } else {
      const cur = this.currentMatch.team2.score ?? 0;
      this.currentMatch.team2.score = Math.max(0, cur + delta);
    }
    this.currentMatch.updatedAt = new Date().toISOString();
  }

  public clearMatch(): void {
    this.currentMatch = null;
  }
}

export const matchOverlayService = new MatchOverlayService();
export const matchRouter = Router();

// 📡 Endpoints JSON
matchRouter.get('/api/match/current', (req, res) => {
  res.json(matchOverlayService.getMatch() || {});
});

matchRouter.post('/api/match/current', (req, res) => {
  const matchData = req.body as ActiveMatchState;
  if (!matchData || !matchData.team1 || !matchData.team2) {
    return res.status(400).json({ error: 'Données de match incomplètes' });
  }
  matchOverlayService.setMatch(matchData);
  res.json({ success: true, match: matchOverlayService.getMatch() });
});

matchRouter.post('/api/match/clear', (req, res) => {
  matchOverlayService.clearMatch();
  res.json({ success: true, message: 'Match overlay réinitialisé' });
});

// 🎨 Page OBS Browser Source (1920x1080 centré)
matchRouter.get('/match', (req, res) => {
  res.send(`
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <title>Match Overlay Esports</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@700;900&family=Teko:wght@600;700&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }

    body {
      background: transparent;
      font-family: 'Montserrat', sans-serif;
      color: #fff;
      overflow: hidden;
      width: 100vw;
      height: 100vh;
      display: flex;
      justify-content: center;
      align-items: flex-start;
      padding-top: 18px;
    }

    .overlay-wrapper {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
      filter: drop-shadow(0 10px 25px rgba(0, 0, 0, 0.75));
    }

    /* Petite étiquette supérieure d'information */
    .top-pill {
      display: flex;
      align-items: center;
      gap: 10px;
      background: rgba(11, 15, 25, 0.94);
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-bottom: none;
      border-radius: 6px 6px 0 0;
      padding: 4px 18px;
      font-size: 11px;
      font-weight: 900;
      letter-spacing: 1.5px;
      color: #94a3b8;
      text-transform: uppercase;
    }

    .live-dot {
      width: 7px;
      height: 7px;
      background: #ef4444;
      border-radius: 50%;
      box-shadow: 0 0 8px #ef4444;
      animation: pulse 1.4s infinite ease-in-out;
    }

    @keyframes pulse {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.3; transform: scale(0.85); }
    }

    /* Barre Principale */
    .hud-main {
      display: flex;
      align-items: stretch;
      background: linear-gradient(180deg, #141829 0%, #0a0d17 100%);
      border: 2px solid rgba(255, 255, 255, 0.15);
      border-radius: 8px;
      overflow: hidden;
      height: 60px;
    }

    /* Blocs Équipes */
    .team-cell {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 0 18px;
      min-width: 260px;
      max-width: 340px;
    }

    .team-1 {
      justify-content: flex-end;
      background: linear-gradient(90deg, rgba(56, 189, 248, 0.18) 0%, rgba(56, 189, 248, 0) 100%);
    }

    .team-2 {
      justify-content: flex-start;
      background: linear-gradient(-90deg, rgba(248, 113, 113, 0.18) 0%, rgba(248, 113, 113, 0) 100%);
    }

    .team-name {
      font-size: 18px;
      font-weight: 900;
      letter-spacing: 0.8px;
      text-transform: uppercase;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      text-shadow: 0 2px 4px rgba(0, 0, 0, 0.6);
    }

    .team-1 .team-name { color: #38bdf8; text-align: right; }
    .team-2 .team-name { color: #f87171; text-align: left; }

    /* Score Boxes */
    .score-cell {
      font-family: 'Teko', sans-serif;
      font-size: 42px;
      line-height: 1;
      font-weight: 700;
      width: 48px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(0, 0, 0, 0.45);
      transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
    }

    .team-1 .score-cell {
      border-left: 2px solid #0284c7;
      color: #38bdf8;
    }

    .team-2 .score-cell {
      border-right: 2px solid #dc2626;
      color: #f87171;
    }

    /* Centre (Round / VS) */
    .center-cell {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 0 16px;
      background: #090a10;
      min-width: 95px;
      border-left: 2px solid rgba(255, 255, 255, 0.1);
      border-right: 2px solid rgba(255, 255, 255, 0.1);
    }

    .round-tag {
      font-size: 12px;
      font-weight: 900;
      color: #fbbf24;
      letter-spacing: 1px;
      text-transform: uppercase;
    }

    .vs-tag {
      font-family: 'Teko', sans-serif;
      font-size: 24px;
      line-height: 0.85;
      color: #64748b;
      font-weight: 700;
    }

    /* État en attente */
    .waiting-cell {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 0 32px;
      font-size: 13px;
      font-weight: 900;
      color: #94a3b8;
      letter-spacing: 1.5px;
    }

    .score-bump {
      animation: scorePop 0.4s ease-out;
    }

    @keyframes scorePop {
      0% { transform: scale(1.35); color: #fbbf24; }
      100% { transform: scale(1); }
    }
  </style>
</head>
<body>
  <div class="overlay-wrapper">
    <div class="top-pill">
      <div class="live-dot"></div>
      <span id="topInfoLabel">TOURNOI PALADINS</span>
      <span style="opacity: 0.3">•</span>
      <span id="matchIdLabel">MATCH #---</span>
      <span id="lobbyTag" style="display: none; color: #c084fc;"></span>
    </div>

    <div class="hud-main">
      <!-- État d'attente -->
      <div id="waitingState" class="waiting-cell">
        <span>EN ATTENTE D'UN MATCH...</span>
      </div>

      <!-- État de match en direct -->
      <div id="matchState" style="display: none; align-items: stretch;">
        <div class="team-cell team-1">
          <span class="team-name" id="team1Name">Équipe 1</span>
          <div class="score-cell" id="score1">0</div>
        </div>

        <div class="center-cell">
          <span class="round-tag" id="roundLabel">ROUND 1</span>
          <span class="vs-tag">VS</span>
        </div>

        <div class="team-cell team-2">
          <div class="score-cell" id="score2">0</div>
          <span class="team-name" id="team2Name">Équipe 2</span>
        </div>
      </div>
    </div>
  </div>

  <script>
    const isPreview = new URLSearchParams(window.location.search).get('preview') === 'true';
    let previousState = null;

    function triggerBump(elementId) {
      const el = document.getElementById(elementId);
      if (!el) return;
      el.classList.remove('score-bump');
      void el.offsetWidth;
      el.classList.add('score-bump');
    }

    async function syncMatch() {
      try {
        let data = {};
        if (isPreview) {
          data = {
            matchId: "TEST-01",
            round: 2,
            team1: { name: "ALPHA SQUAD", score: 2 },
            team2: { name: "OMEGA GAMING", score: 1 },
            lobbyPassword: "OBS-PASS"
          };
        } else {
          const res = await fetch('/api/match/current');
          data = await res.json();
        }

        const waitingEl = document.getElementById('waitingState');
        const matchEl = document.getElementById('matchState');

        if (!data || !data.team1 || !data.team2) {
          waitingEl.style.display = 'flex';
          matchEl.style.display = 'none';
          document.getElementById('matchIdLabel').innerText = 'MATCH #---';
          document.getElementById('lobbyTag').style.display = 'none';
          return;
        }

        waitingEl.style.display = 'none';
        matchEl.style.display = 'flex';

        const s1 = typeof data.team1.score === 'number' ? data.team1.score : 0;
        const s2 = typeof data.team2.score === 'number' ? data.team2.score : 0;

        if (previousState) {
          if (previousState.team1?.score !== s1) triggerBump('score1');
          if (previousState.team2?.score !== s2) triggerBump('score2');
        }

        document.getElementById('team1Name').innerText = data.team1.name || 'Équipe 1';
        document.getElementById('team2Name').innerText = data.team2.name || 'Équipe 2';
        document.getElementById('score1').innerText = s1;
        document.getElementById('score2').innerText = s2;

        document.getElementById('roundLabel').innerText = data.round ? 'ROUND ' + data.round : 'VS';
        document.getElementById('matchIdLabel').innerText = 'MATCH #' + (data.matchId || '');

        const lobbyEl = document.getElementById('lobbyTag');
        if (data.lobbyPassword) {
          lobbyEl.innerText = 'MDP: ' + data.lobbyPassword;
          lobbyEl.style.display = 'inline';
        } else {
          lobbyEl.style.display = 'none';
        }

        previousState = data;
      } catch (e) {
        console.error("Erreur sync overlay:", e);
      }
    }

    setInterval(syncMatch, 1000);
    syncMatch();
  </script>
</body>
</html>
  `);
});