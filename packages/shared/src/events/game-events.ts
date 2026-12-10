
import type { GameMode, Player, Team, TrackDifficulty } from '../types/game.js';

export const ClientEvents = {
  CREATE_GAME: 'game:create',
  JOIN_GAME: 'game:join',
  RESUME_GAME: 'game:resume',
  START_GAME: 'game:start',
  ANSWER: 'game:answer',
  UPDATE_SETTINGS: 'game:update-settings',
  SELECT_TEAM: 'game:select-team',
  /** Le maitre a charge la piste annoncee par ROUND_PREPARE et peut la jouer. */
  AUDIO_READY: 'game:audio-ready',
  /** Reaction emoji envoyee par un joueur pendant la manche. */
  SEND_REACTION: 'game:reaction',
} as const;

export const ServerEvents = {
  GAME_CREATED: 'game:created',
  GAME_SYNC: 'game:sync',
  PLAYER_JOINED: 'game:player-joined',
  PLAYER_UPDATED: 'game:player-updated',
  PLAYER_LEFT: 'game:player-left',
  PLAYERS_UPDATED: 'game:players-updated',
  GAME_STARTED: 'game:started',
  /** Envoye au maitre seul, pendant le compte a rebours : piste a precharger. */
  ROUND_PREPARE: 'round:prepare',
  ROUND_STARTED: 'round:started',
  ROUND_COUNTDOWN: 'round:countdown',
  ROUND_ENDED: 'round:ended',
  SCORE_UPDATED: 'game:score-updated',
  VALID_ANSWER: 'game:valid-answer',
  BONUS_VALID_ANSWER: 'game:bonus-valid-answer',
  INVALID_ANSWER: 'game:invalid-answer',
  GAME_FINISHED: 'game:finished',
  ROOM_SETTINGS_UPDATED: 'room:settings-updated',
  /** Reaction emoji diffusee sur l'ecran de l'hote. */
  REACTION_RECEIVED: 'game:reaction',
  /** Statistiques en direct envoyees uniquement a l'hote. */
  HOST_STATS_UPDATED: 'game:host-stats',
  ERROR: 'game:error',
} as const;

export type GameErrorCode =
  | 'CONNECTION'
  | 'GAME_NOT_FOUND'
  | 'NOT_HOST'
  | 'NOT_IN_GAME'
  | 'INVALID_PAYLOAD'
  | 'GAME_ALREADY_STARTED';

export interface GameErrorPayload {
  code: GameErrorCode;
  message: string;
  event?: string;
}

export interface SocketAck {
  ok: boolean;
  error?: GameErrorPayload;
}

export interface JoinGamePayload {
  gameCode: string;
  playerName: string;
  teamId?: string | null;
}

export interface ResumeGamePayload {
  gameCode: string;
  role: 'host' | 'player';
  playerName?: string;
}

export interface GameCreatedPayload {
  code: string;
  totalRounds: number;
  roundDurationSec: number;
  gameMode: GameMode;
  teams: Team[];
  artistBonusEnabled: boolean;
  difficultyBonusEnabled: boolean;
  audioDistortionEnabled: boolean;
  mashupEnabled: boolean;
  eliminationEnabled: boolean;
  yearModeEnabled: boolean;
  timelineEnabled: boolean;
  typoToleranceEnabled: boolean;
}

/** Nombre de morceaux (ou de bonus artiste) déjà validés, indexé par id. */
export type FoundCountMap = Record<string, number>;

export interface SyncTrack {
  id?: string;
  filename?: string;
  title?: string;
  author?: string;
  artist?: string;
  url?: string;
  duration?: number;
  startTimes?: number[];
  difficulty?: TrackDifficulty;
  year?: number;
}

/** Piste de la manche a venir, envoyee au maitre pour qu'il la charge a l'avance. */
export interface RoundPreparePayload {
  round: number;
  track: SyncTrack;
  /** Position de depart (secondes) : celle qui sera reprise dans ROUND_STARTED. */
  startTime: number;
  /** Seconde piste, présente uniquement en mode mashup. */
  mashupTrack?: SyncTrack | null;
  mashupStartTime?: number;
}

export interface AudioReadyPayload {
  gameCode: string;
  round: number;
}

export interface SendReactionPayload {
  gameCode: string;
  emoji: string;
}

export interface ReactionReceivedPayload {
  id: string;
  playerId: string;
  playerName: string;
  teamColor?: string | null;
  emoji: string;
  timestamp: number;
}

export interface PlayerLiveStats {
  playerId: string;
  playerName: string;
  teamColor?: string | null;
  correctAnswers: number;
  /** Temps moyen de réponse en secondes (null si aucune bonne réponse). */
  averageResponseTimeSec: number | null;
  /** Meilleur temps de réponse en secondes (null si aucune bonne réponse). */
  fastestResponseTimeSec: number | null;
}

export interface TrackLiveStats {
  round: number;
  trackTitle: string;
  trackAuthor?: string;
  foundCount: number;
  totalEligiblePlayers: number;
  /** Taux de réussite en pourcentage (0-100). */
  successRate: number;
  /** Temps moyen de réponse sur ce morceau en secondes (null si personne n'a trouvé). */
  averageResponseTimeSec: number | null;
}

export interface HostLiveStatsPayload {
  players: PlayerLiveStats[];
  tracks: TrackLiveStats[];
}

export type SyncGameState =
  | 'LOBBY'
  | 'COUNTDOWN'
  | 'PLAYING'
  | 'RESULTS'
  | 'FINISHED';

export interface GameSyncPayload {
  code: string;
  masterId: string;
  state: SyncGameState;
  players: Player[];
  currentRound: number;
  totalRounds: number;
  roundDurationSec: number;
  gameMode: GameMode;
  teams: Team[];
  artistBonusEnabled: boolean;
  difficultyBonusEnabled: boolean;
  audioDistortionEnabled: boolean;
  mashupEnabled: boolean;
  eliminationEnabled: boolean;
  yearModeEnabled: boolean;
  timelineEnabled: boolean;
  typoToleranceEnabled: boolean;
  timelineTracks?: SyncTrack[];
  eliminatedPlayers: string[];
  eliminatedTeams: string[];
  correctPlayers: string[];
  correctTeams: string[];
  bonusPlayers: string[];
  bonusTeams: string[];
  /** Morceaux trouvés sur la manche, par joueur puis par équipe. */
  mashupFoundByPlayer: FoundCountMap;
  mashupFoundByTeam: FoundCountMap;
  mashupBonusByPlayer: FoundCountMap;
  mashupBonusByTeam: FoundCountMap;
  /** 2 en mashup quand les deux pistes sont là, 1 sinon. */
  songsRequired: number;
  playerName?: string;
  secondsLeft: number | null;
  track?: SyncTrack | null;
  audioOffset?: number | null;
  mashupTrack?: SyncTrack | null;
  mashupAudioOffset?: number | null;
  hostStats?: HostLiveStatsPayload;
}
