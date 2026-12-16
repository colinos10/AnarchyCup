import axios from 'axios';
import dotenv from 'dotenv';
dotenv.config();

export const TOURNAMENT_SLUG = process.env.TOURNAMENT_URL || 'anarchy_cup_1';

export const challongeAPI = axios.create({
  baseURL: 'https://api.challonge.com/v1',
  params: {
    api_key: process.env.CHALLONGE_API_KEY,
  },
  auth: {
    username: process.env.CHALLONGE_USERNAME || process.env.CHALLONGE_USER || '',
    password: process.env.CHALLONGE_API_KEY || ''
  },
  headers: {
    'Content-Type': 'application/json'
  }
});

// Interface typée pour une station / caster
export interface ChallongeStation {
  id: number | string;
  name: string;
  streamUrl: string;
  assignedMatchId: number | null;
}

/**
 * 🎙️ Récupère la liste des stations / streams / casters assignés au tournoi Challonge
 */
export async function getChallongeStations(tournamentSlug: string = TOURNAMENT_SLUG): Promise<ChallongeStation[]> {
  try {
    const slug = tournamentSlug.replace(/^https?:\/\/challonge\.com\/(?:[a-z]{2}\/)?/, '').replace(/\/$/, '');
    const response = await challongeAPI.get(`/tournaments/${slug}/stations.json`);
    
    if (!Array.isArray(response.data)) {
      return [];
    }

    return response.data.map((item: any) => {
      const st = item.station || item;
      return {
        id: st.id,
        name: st.name || 'Station / Caster',
        streamUrl: st.stream_url || '',
        assignedMatchId: st.assigned_match_id || null
      };
    });
  } catch (error: any) {
    console.warn(`[CHALLONGE] Impossible de récupérer les stations (${error?.response?.status || error.message})`);
    return [];
  }
}