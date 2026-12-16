export const TOURNAMENT_CONFIG = {
  MAX_TEAMS: 16,
  PLAYERS_PER_TEAM: 5,
  MAX_SUBSTITUTES: 2,
  COLORS: {
    PRIMARY: 0x5865F2,   // Bleu Discord / Blurple
    SUCCESS: 0x57F287,   // Vert
    WARNING: 0xFEE75C,   // Jaune
    ERROR: 0xED4245,     // Rouge
    CHALLONGE: 0xFF7324  // Orange Challonge
  },
  CHANNELS: {
    LOGS_INSCRIPTIONS: process.env.LOGS_CHANNEL_ID || '',
    BRACKET_DISPLAY: process.env.BRACKET_CHANNEL_ID || '',
    MATCH_RESULTS: process.env.RESULTS_CHANNEL_ID || '',
  }
} as const;