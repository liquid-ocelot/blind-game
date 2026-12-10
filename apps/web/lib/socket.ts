import { Socket } from "socket.io-client";
import {
  AudioReadyPayload,
  ClientEvents,
  GameCreatedPayload,
  GameErrorPayload,
  GameSyncPayload,
  HostLiveStatsPayload,
  JoinGamePayload,
  Player,
  ReactionReceivedPayload,
  ResumeGamePayload,
  RoundPreparePayload,
  SendReactionPayload,
  ServerEvents,
  SocketAck,
  Team,
  GameMode,
  TrackDifficulty,
} from "@blindtest/shared";

export interface SocketTrack {
  id: string;
  filename: string;
  title: string;
  author?: string;
  artist?: string;
  url: string;
  duration?: number;
  startTimes?: number[];
  difficulty?: TrackDifficulty;
  year?: number;
}

export interface ServerToClientEvents {
  pong: (data: { message: string }) => void;
  [ServerEvents.GAME_CREATED]: (data: GameCreatedPayload) => void;
  [ServerEvents.GAME_SYNC]: (data: GameSyncPayload) => void;
  [ServerEvents.PLAYER_JOINED]: (player: Player) => void;
  [ServerEvents.PLAYER_UPDATED]: (player: Player) => void;
  [ServerEvents.PLAYER_LEFT]: (data: { playerId: string }) => void;
  [ServerEvents.PLAYERS_UPDATED]: (data: { players: Player[] }) => void;
  [ServerEvents.GAME_STARTED]: (data: {
    code: string;
    totalRounds: number;
    roundDurationSec?: number;
    tracks?: SocketTrack[];
    players?: Player[];
    gameMode?: GameMode;
    teams?: Team[];
    artistBonusEnabled?: boolean;
    difficultyBonusEnabled?: boolean;
    audioDistortionEnabled?: boolean;
    mashupEnabled?: boolean;
    eliminationEnabled?: boolean;
    yearModeEnabled?: boolean;
    timelineEnabled?: boolean;
    typoToleranceEnabled?: boolean;
  }) => void;
  [ServerEvents.ROUND_PREPARE]: (data: RoundPreparePayload) => void;
  [ServerEvents.ROUND_STARTED]: (data: {
    currentRound: number;
    totalRounds: number;
    duration: number;
    track?: SocketTrack;
    musicUrl?: string;
    startTime?: number;
    mashupTrack?: SocketTrack | null;
    mashupStartTime?: number;
    mashupEnabled?: boolean;
    eliminationEnabled?: boolean;
    yearModeEnabled?: boolean;
    timelineEnabled?: boolean;
    timelineTracks?: SocketTrack[];
    eliminatedPlayers?: string[];
    eliminatedTeams?: string[];
    songsRequired?: number;
    mashupFoundByPlayer?: Record<string, number>;
    mashupFoundByTeam?: Record<string, number>;
    mashupBonusByPlayer?: Record<string, number>;
    mashupBonusByTeam?: Record<string, number>;
    gameMode?: GameMode;
    teams?: Team[];
    artistBonusEnabled?: boolean;
    correctPlayers?: string[];
    correctTeams?: string[];
    bonusPlayers?: string[];
    bonusTeams?: string[];
  }) => void;
  [ServerEvents.ROUND_COUNTDOWN]: (data: { nextRound: number; totalRounds: number }) => void;
  [ServerEvents.ROUND_ENDED]: (data: {
    currentRound: number;
    players: Player[];
    track?: SocketTrack;
    mashupTrack?: SocketTrack | null;
    gameMode?: GameMode;
    teams?: Team[];
    artistBonusEnabled?: boolean;
    mashupEnabled?: boolean;
    eliminationEnabled?: boolean;
    yearModeEnabled?: boolean;
    timelineEnabled?: boolean;
    timelineTracks?: SocketTrack[];
    eliminatedPlayers?: string[];
    eliminatedTeams?: string[];
    roundEliminatedPlayers?: string[];
    roundEliminatedTeams?: string[];
    correctPlayers?: string[];
    correctTeams?: string[];
    bonusPlayers?: string[];
    bonusTeams?: string[];
  }) => void;
  [ServerEvents.SCORE_UPDATED]: (data: {
    playerId?: string;
    newScore?: number;
    players?: Player[];
    teamScores?: Team[];
    correctPlayers?: string[];
    correctTeams?: string[];
    bonusPlayers?: string[];
    bonusTeams?: string[];
    mashupEnabled?: boolean;
    songsRequired?: number;
    mashupFoundByPlayer?: Record<string, number>;
    mashupFoundByTeam?: Record<string, number>;
    mashupBonusByPlayer?: Record<string, number>;
    mashupBonusByTeam?: Record<string, number>;
  }) => void;
  [ServerEvents.VALID_ANSWER]: (data: {
    newScore: number;
    difficultyBonus?: number;
    teamScores?: Team[];
    teamId?: string | null;
    correctPlayers?: string[];
    correctTeams?: string[];
    bonusPlayers?: string[];
    bonusTeams?: string[];
    artistBonusEnabled?: boolean;
    mashupEnabled?: boolean;
    songsRequired?: number;
    mashupFoundByPlayer?: Record<string, number>;
    mashupFoundByTeam?: Record<string, number>;
    mashupBonusByPlayer?: Record<string, number>;
    mashupBonusByTeam?: Record<string, number>;
  }) => void;
  [ServerEvents.BONUS_VALID_ANSWER]: (data: {
    newScore: number;
    bonusPoints?: number;
    teamScores?: Team[];
    teamId?: string | null;
    correctPlayers?: string[];
    correctTeams?: string[];
    bonusPlayers?: string[];
    bonusTeams?: string[];
    artistBonusEnabled?: boolean;
    mashupEnabled?: boolean;
    songsRequired?: number;
    mashupFoundByPlayer?: Record<string, number>;
    mashupFoundByTeam?: Record<string, number>;
    mashupBonusByPlayer?: Record<string, number>;
    mashupBonusByTeam?: Record<string, number>;
  }) => void;
  [ServerEvents.GAME_FINISHED]: (data: {
    players: Player[];
    gameMode?: GameMode;
    teams?: Team[];
    eliminationEnabled?: boolean;
    eliminatedPlayers?: string[];
    eliminatedTeams?: string[];
  }) => void;
  [ServerEvents.ROOM_SETTINGS_UPDATED]: (data: {
    totalRounds?: number;
    roundDurationSec?: number;
    gameMode?: GameMode;
    teams?: Team[];
    artistBonusEnabled?: boolean;
    difficultyBonusEnabled?: boolean;
    audioDistortionEnabled?: boolean;
    mashupEnabled?: boolean;
    eliminationEnabled?: boolean;
    yearModeEnabled?: boolean;
    timelineEnabled?: boolean;
    typoToleranceEnabled?: boolean;
  }) => void;
  [ServerEvents.REACTION_RECEIVED]: (data: ReactionReceivedPayload) => void;
  [ServerEvents.HOST_STATS_UPDATED]: (data: HostLiveStatsPayload) => void;
  [ServerEvents.ERROR]: (error: GameErrorPayload) => void;
}

export interface ClientToServerEvents {
  ping: (data: { message: string }) => void;
  [ClientEvents.CREATE_GAME]: (ack?: (response: SocketAck) => void) => void;
  [ClientEvents.JOIN_GAME]: (
    data: JoinGamePayload,
    ack?: (response: SocketAck) => void,
  ) => void;
  [ClientEvents.RESUME_GAME]: (
    data: ResumeGamePayload,
    ack?: (response: SocketAck) => void,
  ) => void;
  [ClientEvents.START_GAME]: (
    data: { gameCode: string },
    ack?: (response: SocketAck) => void,
  ) => void;
  [ClientEvents.AUDIO_READY]: (
    data: AudioReadyPayload,
    ack?: (response: SocketAck) => void,
  ) => void;
  [ClientEvents.ANSWER]: (
    data: { gameCode: string; answer: string },
    ack?: (response: SocketAck) => void,
  ) => void;
  [ClientEvents.UPDATE_SETTINGS]: (data: {
    gameCode: string;
    totalRounds?: number;
    roundDurationSec?: number;
    gameMode?: GameMode;
    teams?: Team[];
    artistBonusEnabled?: boolean;
    difficultyBonusEnabled?: boolean;
    audioDistortionEnabled?: boolean;
    mashupEnabled?: boolean;
    eliminationEnabled?: boolean;
    yearModeEnabled?: boolean;
    timelineEnabled?: boolean;
    typoToleranceEnabled?: boolean;
  }) => void;
  [ClientEvents.SELECT_TEAM]: (data: {
    gameCode: string;
    teamId: string | null;
  }) => void;
  [ClientEvents.SEND_REACTION]: (
    data: SendReactionPayload,
    ack?: (response: SocketAck) => void,
  ) => void;
}

export function getSocketUrl(): string {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL;
  }
  if (typeof window !== "undefined") {
    return `http://${window.location.hostname}:3001`;
  }
  return "http://localhost:3001";
}

export const getApiUrl = getSocketUrl;

export type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
