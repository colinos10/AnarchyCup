export interface ShotcallVotes {
  [choiceIndex: number]: number;
}

export interface ShotcallPayload {
  active: boolean;
  id?: string;
  title?: string;
  options?: string[];
  duration?: number;
  startedAt?: number;
  winningIndex?: number | null;
  winningOption?: string | null;
  votes?: ShotcallVotes;
}

export interface VoteRequestBody {
  predictionId: string;
  choiceIndex: number;
}