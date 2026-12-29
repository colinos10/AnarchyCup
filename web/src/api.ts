// Appels à l'API du bot (même adresse que le site)

export interface TeamRef { tag: string; name: string; id?: string }

export interface Match {
  id: string;
  shortId: string;
  phase: string;
  round: number;
  bestOf: number;
  divisionTier: number | null;
  scheduledAt: string | null;
  status: string;
  teamA: TeamRef | null;
  teamB: TeamRef | null;
  scoreA: number | null;
  scoreB: number | null;
  winnerId: string | null;
}

export interface StandingRow {
  teamId: string; tag: string; name: string; rank: number; played: number; wins: number; losses: number;
  points: number; gamesWon: number; gamesLost: number; gameDiff: number; captureDiff: number; tiedWith: string[];
}

export interface DivisionStandings { tier: number; division: string; rows: StandingRow[]; remaining: number }

export interface Season { id: string; number: number; name: string; status: string }
export interface Division { id: string; tier: number; name: string; teamCount: number }

export interface Player {
  name: string; role: string; isCaptain: boolean; isSubstitute: boolean; avatarUrl: string | null; paladinsIgn: string | null; region: string;
}
export interface Team { tag: string; name: string; logoUrl: string | null; region: string; divisionTier: number | null; players: Player[] }

export interface Me {
  discordId: string; username: string; avatarUrl: string | null; paladinsIgn: string | null; paladinsId: string | null;
  region: string; mainRole: string | null; twitchUrl: string | null; hasWolper: boolean; isAdmin: boolean;
  team: { tag: string; name: string; isCaptain: boolean } | null;
}

export interface Invitation { id: string; team: { tag: string; name: string; logoUrl: string | null }; invitedBy: string | null; createdAt: string }
export interface SentInvitation { id: string; name: string; avatarUrl: string | null; createdAt: string }
export interface FreePlayer { id: string; name: string; avatarUrl: string | null; mainRole: string | null; region: string }
export interface MyMatch extends Match {
  canReport: boolean;
  pendingReport: { id: string; scoreA: number; scoreB: number; screenshots: string[]; byMyTeam: boolean; canAnswer: boolean } | null;
}
export interface MyTeamData {
  team: Team | null;
  isCaptain: boolean;
  invitationsSent: SentInvitation[];
  invitationsReceived: Invitation[];
  matches: MyMatch[];
}
export interface Notification { id: string; type: string; payload: Record<string, any>; read: boolean; createdAt: string }

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    ...init
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || `Erreur ${res.status}`, res.status);
  return data as T;
}

export const api = {
  season: () => request<{ season: Season; divisions: Division[] }>('/api/league/season'),
  standings: () => request<DivisionStandings[]>('/api/league/standings'),
  matches: (q: { division?: number; equipe?: string; statut?: 'a-venir' | 'termines' } = {}) => {
    const p = new URLSearchParams();
    if (q.division) p.set('division', String(q.division));
    if (q.equipe) p.set('equipe', q.equipe);
    if (q.statut) p.set('statut', q.statut);
    return request<Match[]>(`/api/league/matches?${p}`);
  },
  teams: () => request<Team[]>('/api/site/teams'),
  team: (tag: string) => request<{ team: Team; matches: Match[] }>(`/api/site/teams/${encodeURIComponent(tag)}`),
  me: () => request<{ user: Me | null }>('/api/site/me'),
  updateMe: (body: Partial<Me>) => request<{ user: Me }>('/api/site/me', { method: 'PUT', body: JSON.stringify(body) }),
  myTeam: () => request<MyTeamData>('/api/site/my-team'),
  createTeam: (body: { name: string; tag: string; logoUrl?: string }) => request<{ tag: string }>('/api/site/my-team', { method: 'POST', body: JSON.stringify(body) }),
  disbandTeam: () => request('/api/site/my-team', { method: 'DELETE' }),
  leaveTeam: () => request('/api/site/my-team/leave', { method: 'POST', body: '{}' }),
  kick: (player: string) => request('/api/site/my-team/kick', { method: 'POST', body: JSON.stringify({ player }) }),
  makeCaptain: (player: string) => request('/api/site/my-team/captain', { method: 'POST', body: JSON.stringify({ player }) }),
  setRole: (player: string, role: string) => request('/api/site/my-team/role', { method: 'POST', body: JSON.stringify({ player, role }) }),
  searchPlayers: (q: string) => request<FreePlayer[]>(`/api/site/players?q=${encodeURIComponent(q)}`),
  invite: (profileId: string) => request('/api/site/my-team/invitations', { method: 'POST', body: JSON.stringify({ profileId }) }),
  cancelInvite: (id: string) => request(`/api/site/my-team/invitations/${id}`, { method: 'DELETE' }),
  answerInvite: (id: string, accept: boolean) => request(`/api/site/invitations/${id}/${accept ? 'accepter' : 'refuser'}`, { method: 'POST', body: '{}' }),
  upload: (data: string) => request<{ url: string }>('/api/site/uploads', { method: 'POST', body: JSON.stringify({ data }) }),
  report: (matchId: string, myScore: number, theirScore: number, screenshots: string[]) =>
    request(`/api/site/matches/${matchId}/report`, { method: 'POST', body: JSON.stringify({ myScore, theirScore, screenshots }) }),
  answerReport: (reportId: string, accept: boolean, reason?: string) =>
    request(`/api/site/reports/${reportId}/${accept ? 'confirmer' : 'contester'}`, { method: 'POST', body: JSON.stringify({ reason }) }),
  notifications: () => request<Notification[]>('/api/site/notifications'),
  readNotifications: () => request('/api/site/notifications/read', { method: 'POST', body: '{}' }),
  logout: () => request<{ success: boolean }>('/auth/logout', { method: 'POST' })
};
