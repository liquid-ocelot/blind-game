import { create } from 'zustand';
import { GameMode, Team, DEFAULT_TEAMS, GameSyncPayload, FoundCountMap } from '@blindtest/shared';

export interface MashupProgress {
  mashupFoundByPlayer?: FoundCountMap;
  mashupFoundByTeam?: FoundCountMap;
  mashupBonusByPlayer?: FoundCountMap;
  mashupBonusByTeam?: FoundCountMap;
  songsRequired?: number;
}

export enum GameState {
  LOBBY = 'LOBBY',
  COUNTDOWN = 'COUNTDOWN',
  PLAYING = 'PLAYING',
  RESULTS = 'RESULTS',
  FINISHED = 'FINISHED',
}

export interface Player {
  id: string;
  name: string;
  score?: number;
  teamId?: string | null;
  isHost?: boolean;
  eliminated?: boolean;
}

export interface GameStoreState {
  code: string | null;
  state: GameState;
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
  timelineTracks: { id?: string; title?: string; author?: string; artist?: string; year?: number }[];
  eliminatedPlayers: string[];
  eliminatedTeams: string[];
  songsRequired: number;
  mashupFoundByPlayer: FoundCountMap;
  mashupFoundByTeam: FoundCountMap;
  mashupBonusByPlayer: FoundCountMap;
  mashupBonusByTeam: FoundCountMap;
  correctPlayers: string[];
  correctTeams: string[];
  bonusPlayers: string[];
  bonusTeams: string[];
  masterId: string | null | undefined;
  playerName: string | null;

  // Actions
  setCode: (code: string | null) => void;
  setState: (state: GameState) => void;
  setPlayers: (players: Player[]) => void;
  addPlayer: (player: Player) => void;
  removePlayer: (playerId: string) => void;
  updatePlayer: (playerId: string, partial: Partial<Player>) => void;
  setPlayerTeam: (playerId: string, teamId: string | null) => void;
  updateScore: (playerId: string, score: number) => void;
  setCurrentRound: (round: number) => void;
  setTotalRounds: (total: number) => void;
  setRoundDurationSec: (duration: number) => void;
  setGameMode: (gameMode: GameMode) => void;
  setTeams: (teams: Team[]) => void;
  setArtistBonusEnabled: (enabled: boolean) => void;
  setDifficultyBonusEnabled: (enabled: boolean) => void;
  setAudioDistortionEnabled: (enabled: boolean) => void;
  setMashupEnabled: (enabled: boolean) => void;
  setEliminationEnabled: (enabled: boolean) => void;
  setYearModeEnabled: (enabled: boolean) => void;
  setTimelineEnabled: (enabled: boolean) => void;
  setTypoToleranceEnabled: (enabled: boolean) => void;
  setTimelineTracks: (tracks: { id?: string; title?: string; author?: string; artist?: string; year?: number }[]) => void;
  setEliminatedPlayers: (eliminatedPlayers: string[]) => void;
  setEliminatedTeams: (eliminatedTeams: string[]) => void;
  setMashupProgress: (progress: MashupProgress) => void;
  setCorrectPlayers: (correctPlayers: string[]) => void;
  setCorrectTeams: (correctTeams: string[]) => void;
  setBonusPlayers: (bonusPlayers: string[]) => void;
  setBonusTeams: (bonusTeams: string[]) => void;
  addCorrectAnswer: (playerId: string, teamId?: string | null) => void;
  addBonusAnswer: (playerId: string, teamId?: string | null) => void;
  clearCorrectAnswers: () => void;
  setMasterId: (masterId: string | null | undefined) => void;
  setPlayerName: (name: string | null) => void;
  applySync: (data: GameSyncPayload) => void;
  resetGame: () => void;
}

const initialState = {
  code: null,
  state: GameState.LOBBY,
  players: [],
  currentRound: 0,
  totalRounds: 5,
  roundDurationSec: 30,
  gameMode: GameMode.SOLO,
  teams: DEFAULT_TEAMS.slice(0, 2),
  artistBonusEnabled: false,
  difficultyBonusEnabled: false,
  audioDistortionEnabled: false,
  mashupEnabled: false,
  eliminationEnabled: false,
  yearModeEnabled: false,
  timelineEnabled: false,
  typoToleranceEnabled: false,
  timelineTracks: [],
  eliminatedPlayers: [],
  eliminatedTeams: [],
  songsRequired: 1,
  mashupFoundByPlayer: {},
  mashupFoundByTeam: {},
  mashupBonusByPlayer: {},
  mashupBonusByTeam: {},
  correctPlayers: [],
  correctTeams: [],
  bonusPlayers: [],
  bonusTeams: [],
  masterId: null,
  playerName: null,
};

export const useGameStore = create<GameStoreState>((set) => ({
  ...initialState,

  setCode: (code) => set({ code }),

  setState: (state) => set({ state }),

  setPlayers: (players) => set({ players }),

  addPlayer: (player) =>
    set((prev) => {
      const exists = prev.players.some((p) => p.id === player.id);
      if (exists) {
        return {
          players: prev.players.map((p) =>
            p.id === player.id ? { ...p, ...player } : p
          ),
        };
      }
      return {
        players: [...prev.players, { score: 0, teamId: null, ...player }],
      };
    }),

  removePlayer: (playerId) =>
    set((prev) => ({
      players: prev.players.filter((p) => p.id !== playerId),
    })),

  updatePlayer: (playerId, partial) =>
    set((prev) => ({
      players: prev.players.map((p) =>
        p.id === playerId ? { ...p, ...partial } : p
      ),
    })),

  setPlayerTeam: (playerId, teamId) =>
    set((prev) => ({
      players: prev.players.map((p) =>
        p.id === playerId ? { ...p, teamId } : p
      ),
    })),

  updateScore: (playerId, score) =>
    set((prev) => ({
      players: prev.players.map((p) =>
        p.id === playerId ? { ...p, score } : p
      ),
    })),

  setCurrentRound: (currentRound) => set({ currentRound }),

  setTotalRounds: (totalRounds) => set({ totalRounds }),
  setRoundDurationSec: (roundDurationSec) => set({ roundDurationSec }),

  setGameMode: (gameMode) => set({ gameMode }),

  setTeams: (teams) => set({ teams }),

  setArtistBonusEnabled: (artistBonusEnabled) => set({ artistBonusEnabled }),

  setDifficultyBonusEnabled: (difficultyBonusEnabled) => set({ difficultyBonusEnabled }),

  setAudioDistortionEnabled: (audioDistortionEnabled) => set({ audioDistortionEnabled }),

  setMashupEnabled: (mashupEnabled) => set({ mashupEnabled }),

  setEliminationEnabled: (eliminationEnabled) => set({ eliminationEnabled }),

  setYearModeEnabled: (yearModeEnabled) => set({ yearModeEnabled }),

  setTimelineEnabled: (timelineEnabled) => set({ timelineEnabled }),
  setTypoToleranceEnabled: (typoToleranceEnabled) => set({ typoToleranceEnabled }),

  setTimelineTracks: (timelineTracks) => set({ timelineTracks }),

  setEliminatedPlayers: (eliminatedPlayers) => set({ eliminatedPlayers }),

  setEliminatedTeams: (eliminatedTeams) => set({ eliminatedTeams }),

  setMashupProgress: (progress) =>
    set((prev) => ({
      mashupFoundByPlayer: progress.mashupFoundByPlayer ?? prev.mashupFoundByPlayer,
      mashupFoundByTeam: progress.mashupFoundByTeam ?? prev.mashupFoundByTeam,
      mashupBonusByPlayer: progress.mashupBonusByPlayer ?? prev.mashupBonusByPlayer,
      mashupBonusByTeam: progress.mashupBonusByTeam ?? prev.mashupBonusByTeam,
      songsRequired: progress.songsRequired ?? prev.songsRequired,
    })),

  setCorrectPlayers: (correctPlayers) => set({ correctPlayers }),

  setCorrectTeams: (correctTeams) => set({ correctTeams }),

  setBonusPlayers: (bonusPlayers) => set({ bonusPlayers }),

  setBonusTeams: (bonusTeams) => set({ bonusTeams }),

  addCorrectAnswer: (playerId, teamId) =>
    set((prev) => ({
      correctPlayers: prev.correctPlayers.includes(playerId)
        ? prev.correctPlayers
        : [...prev.correctPlayers, playerId],
      correctTeams:
        teamId && !prev.correctTeams.includes(teamId)
          ? [...prev.correctTeams, teamId]
          : prev.correctTeams,
    })),

  addBonusAnswer: (playerId, teamId) =>
    set((prev) => ({
      bonusPlayers: prev.bonusPlayers.includes(playerId)
        ? prev.bonusPlayers
        : [...prev.bonusPlayers, playerId],
      bonusTeams:
        teamId && !prev.bonusTeams.includes(teamId)
          ? [...prev.bonusTeams, teamId]
          : prev.bonusTeams,
    })),

  clearCorrectAnswers: () =>
    set({
      correctPlayers: [],
      correctTeams: [],
      bonusPlayers: [],
      bonusTeams: [],
      mashupFoundByPlayer: {},
      mashupFoundByTeam: {},
      mashupBonusByPlayer: {},
      mashupBonusByTeam: {},
    }),

  setMasterId: (masterId) => set({ masterId }),

  setPlayerName: (playerName) => set({ playerName }),

  applySync: (data) =>
    set((prev) => ({
      code: data.code,
      masterId: data.masterId,
      state: data.state as GameState,
      players: data.players,
      currentRound: data.currentRound,
      totalRounds: data.totalRounds,
      roundDurationSec: data.roundDurationSec ?? 30,
      gameMode: data.gameMode,
      teams: data.teams,
      artistBonusEnabled: data.artistBonusEnabled,
      difficultyBonusEnabled: data.difficultyBonusEnabled,
      audioDistortionEnabled: data.audioDistortionEnabled,
      mashupEnabled: data.mashupEnabled,
      eliminationEnabled: data.eliminationEnabled,
      yearModeEnabled: data.yearModeEnabled,
      timelineEnabled: data.timelineEnabled,
      typoToleranceEnabled: data.typoToleranceEnabled,
      timelineTracks: data.timelineTracks ?? [],
      eliminatedPlayers: data.eliminatedPlayers,
      eliminatedTeams: data.eliminatedTeams,
      songsRequired: data.songsRequired,
      mashupFoundByPlayer: data.mashupFoundByPlayer,
      mashupFoundByTeam: data.mashupFoundByTeam,
      mashupBonusByPlayer: data.mashupBonusByPlayer,
      mashupBonusByTeam: data.mashupBonusByTeam,
      correctPlayers: data.correctPlayers,
      correctTeams: data.correctTeams,
      bonusPlayers: data.bonusPlayers,
      bonusTeams: data.bonusTeams,
      playerName: data.playerName ?? prev.playerName,
    })),

  resetGame: () => set(initialState),
}));
