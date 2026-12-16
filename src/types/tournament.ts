export interface TeamMember {
  id: string;
  tag: string;
  isCaptain: boolean;
}

export interface TeamData {
  name: string;
  tag: string;
  logoUrl?: string;
  captainId: string;
  members: TeamMember[];
  discordRoleId: string;
  categoryId: string;
  textChannelId: string;
  voiceChannelId: string;
  challongeParticipantId?: number;
}