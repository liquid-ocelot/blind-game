

export class Player {
  id: string;
  name: string;
  score?: number;
  teamId?: string | null;
  isHost?: boolean;
  eliminated?: boolean;
}
