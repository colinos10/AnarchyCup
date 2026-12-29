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
  id: string; name: string; role: string; isCaptain: boolean; isSubstitute: boolean; avatarUrl: string | null; paladinsIgn: string | null; region: string;
  rank: string | null; rankVerified: boolean;
}
export interface Team { tag: string; name: string; logoUrl: string | null; region: string; divisionTier: number | null; players: Player[] }

export interface PlayerPage {
  id: string; name: string; avatarUrl: string | null; paladinsIgn: string | null; region: string; platform: string | null;
  mainRole: string | null; twitchUrl: string | null; memberSince: string;
  rank: string | null; rankBest: string | null; rankVerified: boolean; rankSource: string | null; rankTp: number | null;
  team: { tag: string; name: string; logoUrl: string | null; role: string; isCaptain: boolean; isSubstitute: boolean } | null;
  history: { season: number; tag: string; name: string; isSubstitute: boolean; current: boolean }[];
}

export interface Me {
  discordId: string; username: string; avatarUrl: string | null; paladinsIgn: string | null; paladinsId: string | null;
  region: string; mainRole: string | null; twitchUrl: string | null; hasWolper: boolean; isAdmin: boolean;
  team: { tag: string; name: string; isCaptain: boolean } | null;
  rankCurrent: string | null; rankBest: string | null; rankProofUrl: string | null; rankVerified: boolean;
  rankSource: string | null; rankTp: number | null;
}

export interface Invitation { id: string; team: { tag: string; name: string; logoUrl: string | null }; invitedBy: string | null; createdAt: string }
export interface SentInvitation { id: string; name: string; avatarUrl: string | null; createdAt: string }
export interface FreePlayer { id: string; name: string; avatarUrl: string | null; mainRole: string | null; region: string; rank: string | null; rankVerified: boolean }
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

export interface PostResponse { from: string; discord: string | null; team: string | null; message: string; createdAt: string }
export interface RecruitPost {
  id: string; type: 'lft' | 'lfp'; role: string | null; targetTier: number | null; region: string;
  availability: string | null; description: string; twitchUrl: string | null; createdAt: string;
  author: { name: string; avatarUrl: string | null; rank: string | null; rankVerified: boolean };
  team: { tag: string; name: string; logoUrl: string | null } | null;
  mine: boolean; contacted: boolean; responses: PostResponse[];
}
export interface PostFilters { type?: string; role?: string; region?: string; division?: string; q?: string }

export interface SeasonInfo {
  season: Season; divisions: Division[];
  milestone: { label: string; at: string } | null;
  teamCount: number; maxTeams: number | null;
}
export interface Scrim {
  id: string; scheduledAt: string; bestOf: number; note: string | null; status: 'open' | 'booked';
  divisionTier: number | null;
  team: { tag: string; name: string; logoUrl: string | null };
  opponent: { tag: string; name: string; logoUrl: string | null } | null;
  mine: boolean; involved: boolean; canAccept: boolean; canCancel: boolean;
}
export interface Ticket {
  id: string; shortId: string; category: string; subject: string; message: string; status: 'open' | 'resolved' | 'closed';
  claimedBy: string | null; resolution: string | null; createdAt: string; resolvedAt: string | null;
}
export type NotifScope = 'equipe' | 'recrutement' | 'scrims' | 'contact' | 'profil';

export interface AdminOverview {
  season: Season & { maxTeams: number | null };
  milestone: { label: string; at: string } | null;
  divisions: { tier: number; name: string; teams: TeamRef[]; matchCount: number; played: number }[];
  unplaced: TeamRef[];
  pending: { ranks: number; tickets: number; disputes: number };
  ranksApi: boolean;
}
export interface AdminTeam {
  tag: string; name: string; logoUrl: string | null; divisionTier: number | null; forfeits: number; jokersUsed: number;
  players: { name: string; role: string; isCaptain: boolean; profileId: string | null }[];
}
export interface PendingRank { profileId: string; name: string; avatarUrl: string | null; rank: string; rankBest: string | null; proofUrl: string | null; updatedAt: string | null }
export interface AdminTicket {
  id: string; shortId: string; category: string; subject: string; message: string; status: string; resolution: string | null;
  author: string; authorId: string | null; claimedBy: string | null; matchId: string | null; createdAt: string; resolvedAt: string | null;
}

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
  admin: {
    overview: () => request<AdminOverview>('/api/site/admin/overview'),
    post: (path: string, body: unknown = {}) => request<any>(path, { method: 'POST', body: JSON.stringify(body) }),
    matches: (q: { division?: number; etat?: string }) => {
      const p = new URLSearchParams();
      if (q.division) p.set('division', String(q.division));
      if (q.etat) p.set('etat', q.etat);
      return request<Match[]>(`/api/site/admin/matches?${p}`);
    },
    teams: () => request<AdminTeam[]>('/api/site/admin/teams'),
    ranks: () => request<PendingRank[]>('/api/site/admin/ranks'),
    tickets: (closed: boolean) => request<AdminTicket[]>(`/api/site/admin/tickets${closed ? '?etat=clos' : ''}`)
  },
  season: () => request<SeasonInfo>('/api/league/season'),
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
  player: (id: string) => request<{ player: PlayerPage; matches: Match[] }>(`/api/site/players/${encodeURIComponent(id)}`),
  me: () => request<{ user: Me | null }>('/api/site/me'),
  updateRank: (body: { rankCurrent: string | null; rankBest: string | null; rankProofUrl: string | null }) => request<{ user: Me }>('/api/site/me/rank', { method: 'PUT', body: JSON.stringify(body) }),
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
  readNotifications: (scope: NotifScope) => request('/api/site/notifications/read', { method: 'POST', body: JSON.stringify({ scope }) }),
  posts: (f: PostFilters) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
    return request<RecruitPost[]>(`/api/site/recrutement?${p}`);
  },
  createPost: (body: Record<string, unknown>) => request<{ id: string }>('/api/site/recrutement', { method: 'POST', body: JSON.stringify(body) }),
  closePost: (id: string) => request(`/api/site/recrutement/${id}/fermer`, { method: 'POST', body: '{}' }),
  contactPost: (id: string, message: string) => request(`/api/site/recrutement/${id}/contacter`, { method: 'POST', body: JSON.stringify({ message }) }),
  inviteFromPost: (id: string) => request(`/api/site/recrutement/${id}/inviter`, { method: 'POST', body: '{}' }),
  scrims: (division?: string) => request<Scrim[]>(`/api/site/scrims${division ? `?division=${division}` : ''}`),
  createScrim: (body: { date: string; time: string; bestOf: number; note?: string }) => request<{ id: string }>('/api/site/scrims', { method: 'POST', body: JSON.stringify(body) }),
  acceptScrim: (id: string) => request(`/api/site/scrims/${id}/accepter`, { method: 'POST', body: '{}' }),
  cancelScrim: (id: string) => request(`/api/site/scrims/${id}/annuler`, { method: 'POST', body: '{}' }),
  tickets: () => request<{ categories: Record<string, string>; tickets: Ticket[] }>('/api/site/tickets'),
  createTicket: (body: { category: string; subject: string; message: string; matchId?: string }) => request<{ id: string }>('/api/site/tickets', { method: 'POST', body: JSON.stringify(body) }),
  logout: () => request<{ success: boolean }>('/auth/logout', { method: 'POST' })
};
