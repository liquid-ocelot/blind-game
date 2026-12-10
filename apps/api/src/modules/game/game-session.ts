import { GameState } from "./game-state";
import { Player } from "./player";
import { MusicTrack } from "./music.service";
import {
  ALLOWED_ROUND_DURATIONS,
  DEFAULT_ROUND_DURATION_SEC,
  GameMode,
  Team,
  DEFAULT_TEAMS,
} from "@blindtest/shared";
import type {
  FoundCountMap,
  HostLiveStatsPayload,
  PlayerLiveStats,
  RoundPreparePayload,
  TrackLiveStats,
} from "@blindtest/shared";

export class GameSession {
  code: string;
  state: GameState;
  players: Player[];
  currentRound: number;
  totalRounds: number;
  masterId: string;
  gameMode: GameMode;
  teams: Team[];
  artistBonusEnabled: boolean;
  difficultyBonusEnabled: boolean;
  audioDistortionEnabled: boolean = false;
  /** Deux morceaux joués ensemble : un score par titre trouvé. */
  mashupEnabled: boolean = false;
  /** Mode élimination (battle royale). */
  eliminationEnabled: boolean = false;
  /** Mode Année : deviner l'année de sortie, points selon l'écart. */
  yearModeEnabled: boolean = false;
  /** Mode Chronologie (en équipe) : classer plusieurs morceaux par ordre de sortie. */
  timelineEnabled: boolean = false;
  /** Tolérance aux fautes : accepte 1 faute de frappe sur les mots de plus de 4 lettres. */
  typoToleranceEnabled: boolean = false;
  timelineTracksByRound: MusicTrack[][] = [];
  eliminatedPlayers: Set<string> = new Set();
  eliminatedTeams: Set<string> = new Set();
  /** Ordre dans lequel les joueurs/équipes ont trouvé la réponse principale sur la manche. */
  roundAnswerOrder: string[] = [];
  roundTeamAnswerOrder: string[] = [];
  mashupTracks: MusicTrack[] = [];
  mashupPlaybackStartSec: number = 0;
  roundStartTime: number = 0;
  roundStartMs: number = 0;
  roundDurationSec: number = DEFAULT_ROUND_DURATION_SEC;
  playbackStartSec: number = 0;
  /** Derniere manche dont le maitre a confirme avoir charge l'audio. */
  audioReadyRound: number = 0;
  /** Annonce de la manche a venir, renvoyee au maitre s'il se reconnecte. */
  pendingPrepare: RoundPreparePayload | null = null;
  correctPlayersForCurrentRound: Set<string> = new Set();
  correctTeamsForCurrentRound: Set<string> = new Set();
  bonusPlayersForCurrentRound: Set<string> = new Set();
  bonusTeamsForCurrentRound: Set<string> = new Set();
  tracks: MusicTrack[] = [];
  playedTrackIds: Set<string> = new Set();
  /** Slots trouvés sur la manche : 0 = première piste, 1 = seconde piste du mashup. */
  private mashupFoundByPlayer = new Map<string, Set<number>>();
  private mashupFoundByTeam = new Map<string, Set<number>>();
  private mashupBonusByPlayer = new Map<string, Set<number>>();
  private mashupBonusByTeam = new Map<string, Set<number>>();
  private roundTimer?: NodeJS.Timeout;
  private roundResolver?: () => void;
  private audioReadyWaiter?: { round: number; resolve: (ready: boolean) => void };

  constructor(
    code: string,
    masterId: string,
    totalRounds: number = 5,
    gameMode: GameMode = GameMode.SOLO,
    teams?: Team[],
    artistBonusEnabled: boolean = false,
    difficultyBonusEnabled: boolean = false,
  ) {
    this.code = code;
    this.state = GameState.LOBBY;
    this.players = [];
    this.currentRound = 0;
    this.totalRounds = Math.max(5, Math.min(20, Math.round(totalRounds || 5)));
    this.masterId = masterId;
    this.gameMode = gameMode;
    this.teams = teams ? [...teams] : DEFAULT_TEAMS.slice(0, 2).map(t => ({ ...t, score: 0 }));
    this.artistBonusEnabled = artistBonusEnabled;
    this.difficultyBonusEnabled = difficultyBonusEnabled;
  }

  setArtistBonusEnabled(enabled: boolean): boolean {
    this.artistBonusEnabled = Boolean(enabled);
    return this.artistBonusEnabled;
  }

  setDifficultyBonusEnabled(enabled: boolean): boolean {
    this.difficultyBonusEnabled = Boolean(enabled);
    return this.difficultyBonusEnabled;
  }

  setAudioDistortionEnabled(enabled: boolean): boolean {
    this.audioDistortionEnabled = Boolean(enabled);
    return this.audioDistortionEnabled;
  }

  setMashupEnabled(enabled: boolean): boolean {
    this.mashupEnabled = Boolean(enabled);
    return this.mashupEnabled;
  }

  setEliminationEnabled(enabled: boolean): boolean {
    this.eliminationEnabled = Boolean(enabled);
    return this.eliminationEnabled;
  }

  setYearModeEnabled(enabled: boolean): boolean {
    this.yearModeEnabled = Boolean(enabled);
    if (this.yearModeEnabled) {
      this.timelineEnabled = false;
    }
    return this.yearModeEnabled;
  }

  setTimelineEnabled(enabled: boolean): boolean {
    this.timelineEnabled = Boolean(enabled);
    if (this.timelineEnabled) {
      this.yearModeEnabled = false;
    }
    return this.timelineEnabled;
  }

  setTypoToleranceEnabled(enabled: boolean): boolean {
    this.typoToleranceEnabled = Boolean(enabled);
    return this.typoToleranceEnabled;
  }

  setRoundDurationSec(duration: number): number {
    if ((ALLOWED_ROUND_DURATIONS as readonly number[]).includes(duration)) {
      this.roundDurationSec = duration;
    }
    return this.roundDurationSec;
  }

  getTimelineTracksForRound(round: number): MusicTrack[] {
    if (!this.timelineEnabled || round <= 0) {
      return [];
    }
    return this.timelineTracksByRound[round - 1] ?? [];
  }

  getCurrentTimelineTracks(): MusicTrack[] {
    return this.getTimelineTracksForRound(this.currentRound);
  }

  isPlayerEliminated(playerId: string): boolean {
    if (this.eliminatedPlayers.has(playerId)) {
      return true;
    }
    if (this.gameMode === GameMode.TEAM) {
      const player = this.players.find((p) => p.id === playerId);
      if (player?.teamId && this.eliminatedTeams.has(player.teamId)) {
        return true;
      }
    }
    return false;
  }

  isTeamEliminated(teamId: string): boolean {
    return this.eliminatedTeams.has(teamId);
  }

  eliminatePlayer(playerId: string) {
    this.eliminatedPlayers.add(playerId);
    const player = this.players.find((p) => p.id === playerId);
    if (player) {
      player.eliminated = true;
    }
  }

  eliminateTeam(teamId: string) {
    this.eliminatedTeams.add(teamId);
    for (const player of this.players) {
      if (player.teamId === teamId) {
        this.eliminatePlayer(player.id);
      }
    }
  }

  getActivePlayers(): Player[] {
    return this.players.filter((p) => !this.isPlayerEliminated(p.id));
  }

  getActiveTeamIds(): string[] {
    const ids = new Set<string>();
    for (const player of this.players) {
      if (player.teamId && !this.eliminatedTeams.has(player.teamId)) {
        ids.add(player.teamId);
      }
    }
    return Array.from(ids);
  }

  isEliminationFinished(): boolean {
    if (!this.eliminationEnabled) {
      return false;
    }
    if (this.gameMode === GameMode.TEAM) {
      const activeTeams = this.getActiveTeamIds().length;
      const activeUnassigned = this.getActivePlayers().filter((p) => !p.teamId).length;
      return activeTeams + activeUnassigned <= 1;
    }
    return this.getActivePlayers().length <= 1;
  }

  setTotalRounds(rounds: number): number {
    this.totalRounds = Math.max(5, Math.min(20, Math.round(rounds || 5)));
    return this.totalRounds;
  }

  setGameMode(mode: GameMode): GameMode {
    if (Object.values(GameMode).includes(mode)) {
      this.gameMode = mode;
    }
    return this.gameMode;
  }

  setTeams(teams: Team[]): Team[] {
    if (Array.isArray(teams) && teams.length >= 2) {
      this.teams = teams.map((team) => ({
        id: team.id,
        name: team.name,
        color: team.color,
        score: team.score ?? 0,
      }));
      // Nettoyer les teamId des joueurs si l'équipe n'existe plus
      const validTeamIds = new Set(this.teams.map((t) => t.id));
      for (const player of this.players) {
        if (player.teamId && !validTeamIds.has(player.teamId)) {
          player.teamId = null;
        }
      }
    }
    return this.teams;
  }

  assignPlayerToTeam(playerId: string, teamId: string | null): boolean {
    const player = this.players.find((p) => p.id === playerId);
    if (!player) return false;

    if (teamId === null) {
      player.teamId = null;
      return true;
    }

    const teamExists = this.teams.some((t) => t.id === teamId);
    if (teamExists) {
      player.teamId = teamId;
      return true;
    }

    return false;
  }

  autoAssignTeams() {
    if (this.gameMode !== GameMode.TEAM || this.teams.length === 0) {
      return;
    }

    const unassignedPlayers = this.players.filter((p) => !p.teamId);
    if (unassignedPlayers.length === 0) {
      return;
    }

    for (const player of unassignedPlayers) {
      // Trouver l'équipe avec le moins de joueurs
      const teamCounts = this.teams.map((team) => ({
        teamId: team.id,
        count: this.players.filter((p) => p.teamId === team.id).length,
      }));

      teamCounts.sort((a, b) => a.count - b.count);
      player.teamId = teamCounts[0].teamId;
    }
  }

  getTeamScores(): Team[] {
    return this.teams.map((team) => {
      const teamPlayers = this.players.filter((p) => p.teamId === team.id);
      const totalScore = teamPlayers.reduce((sum, p) => sum + (p.score || 0), 0);
      return {
        ...team,
        score: totalScore,
        eliminated: this.eliminatedTeams.has(team.id),
      };
    });
  }

  /** Temps de réponse (ms) par joueur pour les statistiques en direct de l'hôte. */
  playerResponseTimesMs: Map<string, number[]> = new Map();
  /** Statistiques de réussite par manche/morceau. */
  roundTrackStats: Map<
    number,
    {
      round: number;
      trackTitle: string;
      trackAuthor?: string;
      foundPlayerIds: Set<string>;
      eligiblePlayerCount: number;
      responseTimesMs: number[];
    }
  > = new Map();

  startRound() {
    this.roundStartTime = Math.floor(Date.now() / 1000);
    this.roundStartMs = Date.now();
    this.correctPlayersForCurrentRound.clear();
    this.correctTeamsForCurrentRound.clear();
    this.bonusPlayersForCurrentRound.clear();
    this.bonusTeamsForCurrentRound.clear();
    this.roundAnswerOrder = [];
    this.roundTeamAnswerOrder = [];
    this.clearMashupProgress();
  }

  initRoundTrackStats(round: number, trackTitle: string, trackAuthor?: string) {
    this.roundTrackStats.set(round, {
      round,
      trackTitle,
      trackAuthor,
      foundPlayerIds: new Set(),
      eligiblePlayerCount: this.getActivePlayers().length,
      responseTimesMs: [],
    });
  }

  recordAnswerStat(playerId: string, round: number, responseTimeMs: number) {
    const clampedMs = Math.max(
      100,
      Math.min(responseTimeMs, this.roundDurationSec * 1000),
    );
    const times = this.playerResponseTimesMs.get(playerId) ?? [];
    times.push(clampedMs);
    this.playerResponseTimesMs.set(playerId, times);

    const trackStat = this.roundTrackStats.get(round);
    if (trackStat) {
      trackStat.foundPlayerIds.add(playerId);
      trackStat.responseTimesMs.push(clampedMs);
    }
  }

  buildHostStats(): HostLiveStatsPayload {
    const teamColorById = new Map(this.teams.map((t) => [t.id, t.color]));

    const players: PlayerLiveStats[] = this.players
      .map((player) => {
        const times = this.playerResponseTimesMs.get(player.id) ?? [];
        const avgMs =
          times.length > 0
            ? times.reduce((sum, value) => sum + value, 0) / times.length
            : null;
        const minMs = times.length > 0 ? Math.min(...times) : null;

        return {
          playerId: player.id,
          playerName: player.name,
          teamColor:
            this.gameMode === GameMode.TEAM && player.teamId
              ? (teamColorById.get(player.teamId) ?? null)
              : null,
          correctAnswers: times.length,
          averageResponseTimeSec:
            avgMs !== null ? Math.round((avgMs / 1000) * 10) / 10 : null,
          fastestResponseTimeSec:
            minMs !== null ? Math.round((minMs / 1000) * 10) / 10 : null,
        };
      })
      .sort((a, b) => {
        if (a.averageResponseTimeSec === null && b.averageResponseTimeSec === null) {
          return a.playerName.localeCompare(b.playerName);
        }
        if (a.averageResponseTimeSec === null) return 1;
        if (b.averageResponseTimeSec === null) return -1;
        return a.averageResponseTimeSec - b.averageResponseTimeSec;
      });

    const tracks: TrackLiveStats[] = Array.from(this.roundTrackStats.values())
      .sort((a, b) => a.round - b.round)
      .map((entry) => {
        const foundCount = entry.foundPlayerIds.size;
        const total = Math.max(entry.eligiblePlayerCount, foundCount);
        const successRate =
          total > 0 ? Math.round((foundCount / total) * 100) : 0;
        const avgMs =
          entry.responseTimesMs.length > 0
            ? entry.responseTimesMs.reduce((sum, value) => sum + value, 0) /
              entry.responseTimesMs.length
            : null;

        return {
          round: entry.round,
          trackTitle: entry.trackTitle,
          trackAuthor: entry.trackAuthor,
          foundCount,
          totalEligiblePlayers: total,
          successRate,
          averageResponseTimeSec:
            avgMs !== null ? Math.round((avgMs / 1000) * 10) / 10 : null,
        };
      });

    return { players, tracks };
  }

  resetGame() {
    this.currentRound = 0;
    this.roundStartTime = 0;
    this.roundStartMs = 0;
    this.playerResponseTimesMs.clear();
    this.roundTrackStats.clear();
    this.correctPlayersForCurrentRound.clear();
    this.correctTeamsForCurrentRound.clear();
    this.bonusPlayersForCurrentRound.clear();
    this.bonusTeamsForCurrentRound.clear();
    this.eliminatedPlayers.clear();
    this.eliminatedTeams.clear();
    this.roundAnswerOrder = [];
    this.roundTeamAnswerOrder = [];
    this.tracks = [];
    this.mashupTracks = [];
    this.timelineTracksByRound = [];
    this.mashupPlaybackStartSec = 0;
    this.clearMashupProgress();
    this.audioReadyRound = 0;
    this.pendingPrepare = null;
    this.clearAudioReadyWait();
    if (this.roundTimer) {
      clearTimeout(this.roundTimer);
      this.roundTimer = undefined;
    }
    this.roundResolver = undefined;
    for (const player of this.players) {
      player.score = 0;
      player.eliminated = false;
    }
    for (const team of this.teams) {
      team.score = 0;
      team.eliminated = false;
    }
  }

  resetPlayedTracks() {
    this.playedTrackIds.clear();
  }

  markTrackAsPlayed(trackId: string) {
    if (trackId) {
      this.playedTrackIds.add(trackId);
    }
  }

  hasTrackBeenPlayed(trackId: string): boolean {
    return this.playedTrackIds.has(trackId);
  }

  getTrackForRound(round: number): MusicTrack | undefined {
    if (this.tracks.length === 0 || round <= 0) {
      return undefined;
    }
    return this.tracks[(round - 1) % this.tracks.length];
  }

  getCurrentTrack(): MusicTrack | undefined {
    return this.getTrackForRound(this.currentRound);
  }

  getMashupTrackForRound(round: number): MusicTrack | undefined {
    if (!this.mashupEnabled || round <= 0) {
      return undefined;
    }
    const track = this.mashupTracks[round - 1];
    const primary = this.getTrackForRound(round);
    if (!track || (primary && this.trackKey(track) === this.trackKey(primary))) {
      return undefined;
    }
    return track;
  }

  getCurrentMashupTrack(): MusicTrack | undefined {
    return this.getMashupTrackForRound(this.currentRound);
  }

  /** 2 quand le mashup a bien deux pistes distinctes, 1 sinon. */
  mashupSlotCount(): number {
    return this.getCurrentMashupTrack() ? 2 : 1;
  }

  canScoreMashupSlot(playerId: string, slot: number): boolean {
    if (this.isPlayerEliminated(playerId)) {
      return false;
    }
    if (slot < 0 || slot >= this.mashupSlotCount()) {
      return false;
    }
    if (this.mashupFoundByPlayer.get(playerId)?.has(slot)) {
      return false;
    }
    const player = this.players.find((p) => p.id === playerId);
    if (this.gameMode === GameMode.TEAM && player?.teamId) {
      if (this.mashupFoundByTeam.get(player.teamId)?.has(slot)) {
        return false;
      }
    }
    return true;
  }

  canScoreMashupBonus(playerId: string, slot: number): boolean {
    if (this.isPlayerEliminated(playerId)) {
      return false;
    }
    if (!this.artistBonusEnabled || slot < 0 || slot >= this.mashupSlotCount()) {
      return false;
    }
    const player = this.players.find((p) => p.id === playerId);
    if (!player) {
      return false;
    }
    const titleFound =
      this.gameMode === GameMode.TEAM && player.teamId
        ? this.mashupFoundByTeam.get(player.teamId)?.has(slot) ?? false
        : this.mashupFoundByPlayer.get(playerId)?.has(slot) ?? false;
    if (!titleFound) {
      return false;
    }
    if (this.mashupBonusByPlayer.get(playerId)?.has(slot)) {
      return false;
    }
    if (this.gameMode === GameMode.TEAM && player.teamId) {
      if (this.mashupBonusByTeam.get(player.teamId)?.has(slot)) {
        return false;
      }
    }
    return true;
  }

  recordMashupSlot(playerId: string, slot: number) {
    this.addSlot(this.mashupFoundByPlayer, playerId, slot);
    const player = this.players.find((p) => p.id === playerId);
    if (player?.teamId) {
      this.addSlot(this.mashupFoundByTeam, player.teamId, slot);
    }
    const required = this.mashupSlotCount();
    if ((this.mashupFoundByPlayer.get(playerId)?.size ?? 0) >= required) {
      if (!this.correctPlayersForCurrentRound.has(playerId)) {
        this.correctPlayersForCurrentRound.add(playerId);
        this.roundAnswerOrder.push(playerId);
      }
    }
    if (
      player?.teamId &&
      (this.mashupFoundByTeam.get(player.teamId)?.size ?? 0) >= required
    ) {
      if (!this.correctTeamsForCurrentRound.has(player.teamId)) {
        this.correctTeamsForCurrentRound.add(player.teamId);
        this.roundTeamAnswerOrder.push(player.teamId);
      }
    }
  }

  recordMashupBonus(playerId: string, slot: number) {
    this.addSlot(this.mashupBonusByPlayer, playerId, slot);
    const player = this.players.find((p) => p.id === playerId);
    if (player?.teamId) {
      this.addSlot(this.mashupBonusByTeam, player.teamId, slot);
    }
    const required = this.mashupSlotCount();
    if ((this.mashupBonusByPlayer.get(playerId)?.size ?? 0) >= required) {
      this.bonusPlayersForCurrentRound.add(playerId);
    }
    if (
      player?.teamId &&
      (this.mashupBonusByTeam.get(player.teamId)?.size ?? 0) >= required
    ) {
      this.bonusTeamsForCurrentRound.add(player.teamId);
    }
  }

  mashupFoundCounts(): FoundCountMap {
    return this.countMap(this.mashupFoundByPlayer);
  }

  mashupTeamFoundCounts(): FoundCountMap {
    return this.countMap(this.mashupFoundByTeam);
  }

  mashupBonusCounts(): FoundCountMap {
    return this.countMap(this.mashupBonusByPlayer);
  }

  mashupTeamBonusCounts(): FoundCountMap {
    return this.countMap(this.mashupBonusByTeam);
  }

  private trackKey(track: MusicTrack): string {
    return track.filename || track.id || track.title || track.url || "";
  }

  private addSlot(target: Map<string, Set<number>>, id: string, slot: number) {
    const slots = target.get(id) ?? new Set<number>();
    slots.add(slot);
    target.set(id, slots);
  }

  private countMap(source: Map<string, Set<number>>): FoundCountMap {
    const counts: FoundCountMap = {};
    for (const [id, slots] of source) {
      counts[id] = slots.size;
    }
    return counts;
  }

  private clearMashupProgress() {
    this.mashupFoundByPlayer.clear();
    this.mashupFoundByTeam.clear();
    this.mashupBonusByPlayer.clear();
    this.mashupBonusByTeam.clear();
  }

  /** Le maitre confirme que la piste de `round` est chargee. */
  markAudioReady(round: number): boolean {
    if (!Number.isInteger(round) || round <= this.audioReadyRound) {
      return false;
    }
    this.audioReadyRound = round;
    if (this.audioReadyWaiter && this.audioReadyWaiter.round <= round) {
      this.audioReadyWaiter.resolve(true);
    }
    return true;
  }

  /**
   * Attend que le maitre ait charge la piste de `round`. Resout `false` si le
   * delai expire : la manche demarre alors quand meme, pour ne jamais bloquer
   * la partie sur un maitre lent ou deconnecte.
   */
  waitForAudioReady(round: number, timeoutMs: number): Promise<boolean> {
    if (this.audioReadyRound >= round) {
      return Promise.resolve(true);
    }
    this.clearAudioReadyWait();
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        this.audioReadyWaiter = undefined;
        resolve(false);
      }, timeoutMs);
      this.audioReadyWaiter = {
        round,
        resolve: (ready: boolean) => {
          clearTimeout(timer);
          this.audioReadyWaiter = undefined;
          resolve(ready);
        },
      };
    });
  }

  private clearAudioReadyWait() {
    this.audioReadyWaiter?.resolve(false);
    this.audioReadyWaiter = undefined;
  }

  hasPlayerAnsweredCorrectly(playerId: string): boolean {
    return this.correctPlayersForCurrentRound.has(playerId);
  }

  hasTeamAnsweredCorrectly(teamId: string): boolean {
    return this.correctTeamsForCurrentRound.has(teamId);
  }

  hasPlayerAnsweredBonus(playerId: string): boolean {
    return this.bonusPlayersForCurrentRound.has(playerId);
  }

  hasTeamAnsweredBonus(teamId: string): boolean {
    return this.bonusTeamsForCurrentRound.has(teamId);
  }

  canPlayerAnswer(playerId: string): boolean {
    if (this.isPlayerEliminated(playerId)) {
      return false;
    }

    if (this.mashupEnabled && this.getCurrentMashupTrack()) {
      for (let slot = 0; slot < this.mashupSlotCount(); slot++) {
        if (this.canScoreMashupSlot(playerId, slot)) {
          return true;
        }
      }
      return false;
    }

    if (this.correctPlayersForCurrentRound.has(playerId)) {
      return false;
    }

    if (this.gameMode === GameMode.TEAM) {
      const player = this.players.find((p) => p.id === playerId);
      if (player?.teamId && this.correctTeamsForCurrentRound.has(player.teamId)) {
        return false;
      }
    }

    return true;
  }

  canPlayerAnswerBonus(playerId: string): boolean {
    if (this.isPlayerEliminated(playerId)) {
      return false;
    }

    if (!this.artistBonusEnabled) {
      return false;
    }

    if (this.mashupEnabled && this.getCurrentMashupTrack()) {
      for (let slot = 0; slot < this.mashupSlotCount(); slot++) {
        if (this.canScoreMashupBonus(playerId, slot)) {
          return true;
        }
      }
      return false;
    }

    const player = this.players.find((p) => p.id === playerId);
    if (!player) return false;

    // Le joueur ou son équipe doit avoir trouvé la réponse principale
    const hasMainAnswer =
      this.gameMode === GameMode.TEAM && player.teamId
        ? this.hasTeamAnsweredCorrectly(player.teamId)
        : this.hasPlayerAnsweredCorrectly(playerId);

    if (!hasMainAnswer) {
      return false;
    }

    // Le joueur ne doit pas avoir déjà validé le bonus
    if (this.bonusPlayersForCurrentRound.has(playerId)) {
      return false;
    }

    // En mode équipe : 1 seul bonus par équipe
    if (this.gameMode === GameMode.TEAM && player.teamId) {
      if (this.bonusTeamsForCurrentRound.has(player.teamId)) {
        return false;
      }
    }

    return true;
  }

  recordCorrectAnswer(playerId: string) {
    if (!this.correctPlayersForCurrentRound.has(playerId)) {
      this.correctPlayersForCurrentRound.add(playerId);
      this.roundAnswerOrder.push(playerId);
    }
    const player = this.players.find((p) => p.id === playerId);
    if (player?.teamId && !this.correctTeamsForCurrentRound.has(player.teamId)) {
      this.correctTeamsForCurrentRound.add(player.teamId);
      this.roundTeamAnswerOrder.push(player.teamId);
    }
  }

  recordCorrectBonusAnswer(playerId: string) {
    this.bonusPlayersForCurrentRound.add(playerId);
    const player = this.players.find((p) => p.id === playerId);
    if (player?.teamId) {
      this.bonusTeamsForCurrentRound.add(player.teamId);
    }
  }

  haveAllPlayersAnswered(): boolean {
    const activePlayers = this.getActivePlayers();
    if (activePlayers.length === 0) {
      return false;
    }

    if (this.gameMode === GameMode.TEAM) {
      const activeTeamIds = new Set(
        activePlayers
          .filter((p) => Boolean(p.teamId))
          .map((p) => p.teamId as string)
      );
      const unassignedPlayers = activePlayers.filter((p) => !p.teamId);

      if (activeTeamIds.size === 0 && unassignedPlayers.length === 0) {
        return false;
      }

      const allActiveTeamsAnswered =
        activeTeamIds.size > 0
          ? Array.from(activeTeamIds).every((teamId) =>
              this.correctTeamsForCurrentRound.has(teamId)
            )
          : true;

      const allUnassignedAnswered =
        unassignedPlayers.length > 0
          ? unassignedPlayers.every((p) =>
              this.correctPlayersForCurrentRound.has(p.id)
            )
          : true;

      if (!allActiveTeamsAnswered || !allUnassignedAnswered) {
        return false;
      }

      if (this.artistBonusEnabled) {
        const allActiveTeamsBonus =
          activeTeamIds.size > 0
            ? Array.from(activeTeamIds).every((teamId) =>
                this.bonusTeamsForCurrentRound.has(teamId)
              )
            : true;
        const allUnassignedBonus =
          unassignedPlayers.length > 0
            ? unassignedPlayers.every((p) =>
                this.bonusPlayersForCurrentRound.has(p.id)
              )
            : true;
        return allActiveTeamsBonus && allUnassignedBonus;
      }

      return true;
    }

    const allMain = activePlayers.every((p) => this.correctPlayersForCurrentRound.has(p.id));
    if (!allMain) {
      return false;
    }

    if (this.artistBonusEnabled) {
      return activePlayers.every((p) => this.bonusPlayersForCurrentRound.has(p.id));
    }

    return true;
  }

  waitForRoundEnd(durationMs: number = 30000): Promise<void> {
    return new Promise((resolve) => {
      this.roundResolver = resolve;
      this.roundTimer = setTimeout(() => {
        this.roundTimer = undefined;
        this.roundResolver = undefined;
        resolve();
      }, durationMs);
    });
  }

  endRoundEarly() {
    if (this.roundTimer) {
      clearTimeout(this.roundTimer);
      this.roundTimer = undefined;
    }
    if (this.roundResolver) {
      const resolve = this.roundResolver;
      this.roundResolver = undefined;
      resolve();
    }
  }
}
