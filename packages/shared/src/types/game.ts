export enum GameMode {
  SOLO = 'SOLO',
  TEAM = 'TEAM',
}

export interface Team {
  id: string;
  name: string;
  color: string;
  score?: number;
  eliminated?: boolean;
}

export interface Player {
  id: string;
  name: string;
  score?: number;
  teamId?: string | null;
  isHost?: boolean;
  eliminated?: boolean;
}

export interface RoomSettings {
  totalRounds: number;
  gameMode: GameMode;
  teams?: Team[];
  artistBonusEnabled?: boolean;
  difficultyBonusEnabled?: boolean;
  audioDistortionEnabled?: boolean;
  /** Deux morceaux joués en même temps : chaque titre trouvé rapporte ses points. */
  mashupEnabled?: boolean;
  /** Mode élimination (battle royale) : à chaque manche, le dernier ou ceux qui ne trouvent pas sont éliminés. */
  eliminationEnabled?: boolean;
}

/** Niveau de difficulte d'un morceau, defini a la 3e ligne de son fichier de metadonnees. */
export type TrackDifficulty = 'easy' | 'normal' | 'hard';

export const DEFAULT_TRACK_DIFFICULTY: TrackDifficulty = 'normal';

/** Points ajoutes a la reponse principale d'un morceau difficile (option "bonus difficulte"). */
export const HARD_TRACK_BONUS_POINTS = 50;

/**
 * Convertit le texte d'un fichier de metadonnees en niveau de difficulte.
 * Une valeur vide ou inconnue donne "normal".
 */
export function parseTrackDifficulty(value?: string | null): TrackDifficulty {
  const normalized = (value ?? '').trim().toLowerCase();
  if (normalized === 'easy' || normalized === 'normal' || normalized === 'hard') {
    return normalized;
  }
  return DEFAULT_TRACK_DIFFICULTY;
}

export const DEFAULT_TEAMS: Team[] = [
  { id: 'team-red', name: 'Équipe Rouge', color: '#EF4444' },
  { id: 'team-blue', name: 'Équipe Bleue', color: '#3B82F6' },
  { id: 'team-green', name: 'Équipe Verte', color: '#10B981' },
  { id: 'team-yellow', name: 'Équipe Jaune', color: '#F59E0B' },
];
