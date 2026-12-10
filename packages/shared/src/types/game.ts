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
  roundDurationSec?: RoundDurationSec;
  gameMode: GameMode;
  teams?: Team[];
  artistBonusEnabled?: boolean;
  difficultyBonusEnabled?: boolean;
  audioDistortionEnabled?: boolean;
  /** Deux morceaux joués en même temps : chaque titre trouvé rapporte ses points. */
  mashupEnabled?: boolean;
  /** Mode élimination (battle royale) : à chaque manche, le dernier ou ceux qui ne trouvent pas sont éliminés. */
  eliminationEnabled?: boolean;
  /** Mode Année : deviner l'année de sortie, points selon la proximité. */
  yearModeEnabled?: boolean;
  /** Mode Chronologie (en équipe) : classer plusieurs morceaux par ordre de sortie. */
  timelineEnabled?: boolean;
  /** Tolérance aux fautes : accepte 1 faute de frappe sur les mots de plus de 4 lettres. */
  typoToleranceEnabled?: boolean;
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

/**
 * Convertit la 4e ligne d'un fichier de métadonnées (ou une saisie joueur) en année de sortie.
 * Retourne undefined si la valeur n'est pas une année valide (1900-2100).
 */
export function parseTrackYear(value?: string | null): number | undefined {
  const trimmed = (value ?? '').trim();
  if (!/^\d{4}$/.test(trimmed)) {
    return undefined;
  }
  const year = parseInt(trimmed, 10);
  if (year < 1900 || year > 2100) {
    return undefined;
  }
  return year;
}

/**
 * Calcule les points gagnés en mode Année selon l'écart avec l'année réelle.
 */
export function calculateYearProximityPoints(
  guessedYear: number,
  actualYear: number,
): number {
  const diff = Math.abs(guessedYear - actualYear);
  if (diff === 0) return 100;
  if (diff <= 1) return 80;
  if (diff <= 2) return 60;
  if (diff <= 5) return 40;
  if (diff <= 10) return 20;
  return 0;
}

export const TIMELINE_TRACKS_PER_ROUND = 4;

/** Durées de manche autorisées (en secondes). */
export const ALLOWED_ROUND_DURATIONS = [10, 20, 30] as const;

export type RoundDurationSec = (typeof ALLOWED_ROUND_DURATIONS)[number];

export const DEFAULT_ROUND_DURATION_SEC: RoundDurationSec = 30;

/** Emojis autorisés pour les réactions en direct pendant une manche. */
export const LIVE_REACTION_EMOJIS = [
  '🔥',
  '😂',
  '😱',
  '👏',
  '🎵',
  '🤯',
  '💃',
  '❤️',
] as const;

export type LiveReactionEmoji = (typeof LIVE_REACTION_EMOJIS)[number];

export const DEFAULT_TEAMS: Team[] = [
  { id: 'team-red', name: 'Équipe Rouge', color: '#EF4444' },
  { id: 'team-blue', name: 'Équipe Bleue', color: '#3B82F6' },
  { id: 'team-green', name: 'Équipe Verte', color: '#10B981' },
  { id: 'team-yellow', name: 'Équipe Jaune', color: '#F59E0B' },
];
