import { Router } from 'express';
import { challongeAPI, TOURNAMENT_SLUG } from './challonge.js';

export const bracketRouter = Router();

bracketRouter.get('/api/bracket-data', async (_req, res) => {
  try {
    const [tournRes, partRes, matchRes] = await Promise.all([
      challongeAPI.get(`/tournaments/${TOURNAMENT_SLUG}.json`),
      challongeAPI.get(`/tournaments/${TOURNAMENT_SLUG}/participants.json`),
      challongeAPI.get(`/tournaments/${TOURNAMENT_SLUG}/matches.json`)
    ]);

    const tournament = tournRes.data.tournament;
    const participants = partRes.data.map((p: any) => p.participant);
    const matches = matchRes.data.map((m: any) => m.match);

    // Dictionnaire d'ID -> Infos participant
    const partMap = new Map<number, { name: string; icon: string }>();
    participants.forEach((p: any) => {
      const name = p.name || p.display_name || 'TBD';
      const icon = name.substring(0, 3).toUpperCase();
      partMap.set(p.id, { name, icon });
      if (p.group_player_ids && Array.isArray(p.group_player_ids)) {
        p.group_player_ids.forEach((gId: number) => {
          partMap.set(gId, { name, icon });
        });
      }
    });

    res.json({
      tournamentName: tournament.name || 'PALADINS TOURNAMENT',
      tournamentType: tournament.tournament_type,
      matches: matches.map((m: any) => {
        const p1 = partMap.get(m.player1_id);
        const p2 = partMap.get(m.player2_id);
        const scores = m.scores_csv ? m.scores_csv.split('-') : ['', ''];

        const p1Score = scores[0] !== undefined && scores[0] !== '' 
          ? scores[0] 
          : (m.winner_id && m.winner_id === m.player1_id ? 'W' : (m.state === 'complete' ? '0' : '-'));
          
        const p2Score = scores[1] !== undefined && scores[1] !== '' 
          ? scores[1] 
          : (m.winner_id && m.winner_id === m.player2_id ? 'W' : (m.state === 'complete' ? '0' : '-'));

        return {
          id: m.id,
          round: m.round,
          identifier: m.identifier,
          state: m.state,
          player1Name: p1 ? p1.name : 'TBD',
          player1Icon: p1 ? p1.icon : '?',
          player1Score: p1Score,
          player2Name: p2 ? p2.name : 'TBD',
          player2Icon: p2 ? p2.icon : '?',
          player2Score: p2Score,
          winnerId: m.winner_id,
          p1Won: Boolean(m.winner_id && m.winner_id === m.player1_id),
          p2Won: Boolean(m.winner_id && m.winner_id === m.player2_id)
        };
      })
    });
  } catch (err: any) {
    console.error('Erreur API Bracket :', err?.response?.data || err?.message || err);
    res.status(500).json({ error: 'Impossible de récupérer les données Challonge' });
  }
});

bracketRouter.get('/bracket', (_req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <title>Paladins Broadcast Bracket</title>
  <link href="https://fonts.googleapis.com/css2?family=Montserrat:ital,wght@0,700;0,800;0,900;0,950;1,900&family=Teko:wght@600;700&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Montserrat', sans-serif; }

    body {
      background: transparent;
      width: 1920px;
      height: 1080px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      padding: 40px 60px;
      position: relative;
    }

    /* En-tête esport */
    .top-bar {
      display: flex;
      align-items: center;
      gap: 25px;
      margin-bottom: 25px;
    }

    .tournament-titles {
      display: flex;
      flex-direction: column;
    }

    .main-title {
      font-size: 42px;
      font-weight: 950;
      color: #ffffff;
      text-transform: uppercase;
      letter-spacing: 5px;
      line-height: 1;
      text-shadow: 0 4px 18px rgba(0,0,0,0.9);
    }

    .sub-title {
      font-size: 20px;
      font-weight: 900;
      color: #00d2d3;
      text-transform: uppercase;
      letter-spacing: 6px;
      margin-top: 6px;
      text-shadow: 0 0 12px rgba(0, 210, 211, 0.4);
    }

    /* Conteneur principal */
    .bracket-workspace {
      display: flex;
      flex-direction: column;
      justify-content: space-around;
      flex: 1;
      gap: 20px;
    }

    .bracket-section {
      display: flex;
      flex-direction: column;
      flex: 1;
    }

    .columns-container {
      display: flex;
      gap: 50px;
      height: 100%;
      align-items: stretch;
    }

    .bracket-column {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    /* Header du Round */
    .round-header-bar {
      background: linear-gradient(90deg, rgba(0, 210, 211, 0.25), rgba(10, 15, 30, 0.95) 85%);
      border-top: 3px solid #00d2d3;
      border-bottom: 3px solid #00d2d3;
      color: #ffffff;
      font-size: 20px;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 3px;
      padding: 8px 16px;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 15px rgba(0,0,0,0.6);
      margin-bottom: 25px;
    }

    .matches-column {
      display: flex;
      flex-direction: column;
      justify-content: space-around;
      flex: 1;
      gap: 20px;
    }

    /* Carte de match */
    .match-card {
      display: flex;
      flex-direction: column;
      gap: 4px;
      position: relative;
    }

    .team-slot {
      display: flex;
      align-items: center;
      height: 54px;
      box-shadow: 0 6px 20px rgba(0,0,0,0.7);
      background: #0d1322;
      border-radius: 2px;
      overflow: hidden;
    }

    .team-logo-box {
      width: 58px;
      height: 100%;
      background: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: 'Teko', sans-serif;
      font-size: 24px;
      font-weight: 700;
      color: #101726;
      flex-shrink: 0;
    }

    .team-name-box {
      flex: 1;
      height: 100%;
      background: linear-gradient(90deg, #0984e3, #00cec9);
      display: flex;
      align-items: center;
      padding: 0 16px;
      font-size: 18px;
      font-weight: 900;
      color: #ffffff;
      text-transform: uppercase;
      letter-spacing: 1.5px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .team-score-box {
      width: 54px;
      height: 100%;
      background: #81ecec;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: 'Teko', sans-serif;
      font-size: 38px;
      font-weight: 700;
      color: #101726;
      flex-shrink: 0;
    }

    /* Équipe perdante ou en attente */
    .team-slot.loser .team-name-box {
      background: linear-gradient(90deg, #1e272e, #3d4a54);
      color: #8395a7;
    }
    .team-slot.loser .team-score-box {
      background: #576574;
      color: #c8d6e5;
    }
    .team-slot.tbd .team-name-box {
      background: linear-gradient(90deg, #1a2234, #27344e);
      color: rgba(255, 255, 255, 0.4);
    }
    .team-slot.tbd .team-logo-box {
      background: #222f3e;
      color: rgba(255, 255, 255, 0.3);
    }
    .team-slot.tbd .team-score-box {
      background: #1e272e;
      color: rgba(255, 255, 255, 0.2);
    }
  </style>
</head>
<body>
  <div class="top-bar">
    <div class="tournament-titles">
      <div class="main-title" id="tournament-name">CHARGEMENT DU TOURNOI...</div>
      <div class="sub-title">PLAYOFFS BRACKET</div>
    </div>
  </div>

  <div class="bracket-workspace" id="bracket-root"></div>

  <script>
    // Échappe le texte avant de l'insérer en HTML (pseudos, noms d'équipes…)
    function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

    function getRoundTitle(roundNum, totalRounds, isLosers = false) {
      if (isLosers) {
        if (roundNum === totalRounds) return 'LOSERS FINALS | BO5';
        return \`LOSERS ROUND \${roundNum} | BO5\`;
      }
      
      const diff = totalRounds - roundNum;
      if (diff === 0) return 'FINALS | BO5';
      if (diff === 1) return 'SEMIFINALS | BO5';
      if (diff === 2) return 'QUARTERFINALS | BO5';
      if (diff === 3) return 'ROUND OF 16 | BO5';
      return \`ROUND \${roundNum} | BO5\`;
    }

    function renderTeam(name, icon, score, isWinner, isLoser) {
      const isTbd = (!name || name === 'TBD');
      let classes = 'team-slot';
      if (isTbd) classes += ' tbd';
      else if (isLoser) classes += ' loser';

      return \`
        <div class="\${classes}">
          <div class="team-logo-box">\${esc(icon || '?')}</div>
          <div class="team-name-box">\${esc(name || 'TBD')}</div>
          <div class="team-score-box">\${esc(score !== undefined ? score : '-')}</div>
        </div>\`;
    }

    async function loadBracket() {
      try {
        const res = await fetch('/api/bracket-data');
        const data = await res.json();
        if (!data || !data.matches || data.matches.length === 0) {
          console.warn('Aucun match trouvé pour ce tournoi.');
          return;
        }

        document.getElementById('tournament-name').innerText = data.tournamentName;

        const winnersMatches = data.matches.filter(m => m.round > 0);
        const losersMatches = data.matches.filter(m => m.round < 0);

        const root = document.getElementById('bracket-root');
        root.innerHTML = '';

        // 1. GESTION DES WINNERS
        if (winnersMatches.length > 0) {
          const wGroups = {};
          let maxWRound = 1;
          winnersMatches.forEach(m => {
            if (!wGroups[m.round]) wGroups[m.round] = [];
            wGroups[m.round].push(m);
            if (m.round > maxWRound) maxWRound = m.round;
          });

          const wSection = document.createElement('div');
          wSection.className = 'bracket-section';

          const colsDiv = document.createElement('div');
          colsDiv.className = 'columns-container';

          for (let r = 1; r <= maxWRound; r++) {
            const matches = wGroups[r] || [];
            const col = document.createElement('div');
            col.className = 'bracket-column';

            const header = document.createElement('div');
            header.className = 'round-header-bar';
            header.innerText = getRoundTitle(r, maxWRound, false);
            col.appendChild(header);

            const matchesCol = document.createElement('div');
            matchesCol.className = 'matches-column';

            matches.forEach(m => {
              const card = document.createElement('div');
              card.className = 'match-card';
              card.innerHTML = 
                renderTeam(m.player1Name, m.player1Icon, m.player1Score, m.p1Won, m.p2Won) +
                renderTeam(m.player2Name, m.player2Icon, m.player2Score, m.p2Won, m.p1Won);
              matchesCol.appendChild(card);
            });

            col.appendChild(matchesCol);
            colsDiv.appendChild(col);
          }

          wSection.appendChild(colsDiv);
          root.appendChild(wSection);
        }

        // 2. GESTION DES LOSERS (si Double Elimination)
        if (losersMatches.length > 0) {
          const lGroups = {};
          let maxLRound = 1;
          losersMatches.forEach(m => {
            const r = Math.abs(m.round);
            if (!lGroups[r]) lGroups[r] = [];
            lGroups[r].push(m);
            if (r > maxLRound) maxLRound = r;
          });

          const lSection = document.createElement('div');
          lSection.className = 'bracket-section';

          const colsDiv = document.createElement('div');
          colsDiv.className = 'columns-container';

          for (let r = 1; r <= maxLRound; r++) {
            const matches = lGroups[r] || [];
            const col = document.createElement('div');
            col.className = 'bracket-column';

            const header = document.createElement('div');
            header.className = 'round-header-bar';
            header.innerText = getRoundTitle(r, maxLRound, true);
            col.appendChild(header);

            const matchesCol = document.createElement('div');
            matchesCol.className = 'matches-column';

            matches.forEach(m => {
              const card = document.createElement('div');
              card.className = 'match-card';
              card.innerHTML = 
                renderTeam(m.player1Name, m.player1Icon, m.player1Score, m.p1Won, m.p2Won) +
                renderTeam(m.player2Name, m.player2Icon, m.player2Score, m.p2Won, m.p1Won);
              matchesCol.appendChild(card);
            });

            col.appendChild(matchesCol);
            colsDiv.appendChild(col);
          }

          lSection.appendChild(colsDiv);
          root.appendChild(lSection);
        }

      } catch (err) {
        console.error('Erreur chargement bracket :', err);
      }
    }

    loadBracket();
    setInterval(loadBracket, 10000);
  </script>
</body>
</html>`);
});