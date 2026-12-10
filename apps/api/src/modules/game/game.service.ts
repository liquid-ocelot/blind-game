import { Injectable } from '@nestjs/common';
import { GameSessionManager } from './game-session.manager';
import { Server, Socket } from 'socket.io';
import { GameSession } from './game-session';
import { GameState } from './game-state';
import {
  ServerEvents,
  GameMode,
  Team,
  Player,
  HARD_TRACK_BONUS_POINTS,
  TIMELINE_TRACKS_PER_ROUND,
  parseTrackYear,
  calculateYearProximityPoints,
} from '@blindtest/shared';
import { MusicService, MusicTrack } from './music.service';
import { resolveClientId } from './client-id';
import { masterRoom } from './rooms';
import type { RoundPreparePayload } from '@blindtest/shared';

/** Delai maximal d'attente de l'audio du maitre avant de lancer la manche. */
export const AUDIO_READY_TIMEOUT_MS = 6000;

export function calculateAudioStartTime(
  duration?: number,
  startTimes?: number[],
): number {
  if (Array.isArray(startTimes) && startTimes.length > 0) {
    const randomIndex = Math.floor(Math.random() * startTimes.length);
    const chosenTime = startTimes[randomIndex];
    if (
      typeof chosenTime === 'number' &&
      !isNaN(chosenTime) &&
      chosenTime >= 0
    ) {
      return chosenTime;
    }
  }

  const minStartTime = 13;
  const musicDuration =
    typeof duration === 'number' && duration > 0 ? duration : 180;
  const maxStartTime = Math.max(minStartTime, Math.floor(musicDuration - 40));

  return (
    Math.floor(Math.random() * (maxStartTime - minStartTime + 1)) + minStartTime
  );
}

@Injectable()
export class GameService {
  server: Server;

  constructor(
    private gameSessionManager: GameSessionManager,
    private musicService: MusicService,
  ) {}

  setServer(server: Server) {
    this.server = server;
  }

  createGame(masterId: string) {
    return this.gameSessionManager.createGame(masterId);
  }

  getGame(code: string) {
    return this.gameSessionManager.getGame(code);
  }

  /**
   * La configuration du salon (reglages, equipes) est modifiable dans le lobby
   * et une fois la partie terminee, avant de relancer une nouvelle partie.
   */
  canEditRoom(game: GameSession): boolean {
    return game.state === GameState.LOBBY || game.state === GameState.FINISHED;
  }

  updateRoomSettings(
    code: string,
    settings: {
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
    },
    clientId: string,
  ) {
    const game = this.gameSessionManager.getGame(code);
    if (!game) {
      return null;
    }
    if (game.masterId !== clientId) {
      return null;
    }
    if (!this.canEditRoom(game)) {
      return null;
    }

    if (typeof settings.totalRounds === 'number') {
      game.setTotalRounds(settings.totalRounds);
    }
    if (typeof settings.roundDurationSec === 'number') {
      game.setRoundDurationSec(settings.roundDurationSec);
    }
    if (settings.gameMode) {
      game.setGameMode(settings.gameMode);
    }
    if (settings.teams) {
      game.setTeams(settings.teams);
    }
    if (typeof settings.artistBonusEnabled === 'boolean') {
      game.setArtistBonusEnabled(settings.artistBonusEnabled);
    }
    if (typeof settings.difficultyBonusEnabled === 'boolean') {
      game.setDifficultyBonusEnabled(settings.difficultyBonusEnabled);
    }
    if (typeof settings.audioDistortionEnabled === 'boolean') {
      game.setAudioDistortionEnabled(settings.audioDistortionEnabled);
    }
    if (typeof settings.mashupEnabled === 'boolean') {
      game.setMashupEnabled(settings.mashupEnabled);
    }
    if (typeof settings.eliminationEnabled === 'boolean') {
      game.setEliminationEnabled(settings.eliminationEnabled);
    }
    if (typeof settings.yearModeEnabled === 'boolean') {
      game.setYearModeEnabled(settings.yearModeEnabled);
    }
    if (typeof settings.timelineEnabled === 'boolean') {
      game.setTimelineEnabled(settings.timelineEnabled);
    }
    if (typeof settings.typoToleranceEnabled === 'boolean') {
      game.setTypoToleranceEnabled(settings.typoToleranceEnabled);
    }

    return game;
  }

  selectTeam(code: string, playerId: string, teamId: string | null): Player | null {
    const game = this.gameSessionManager.getGame(code);
    if (!game || !this.canEditRoom(game)) {
      return null;
    }
    const success = game.assignPlayerToTeam(playerId, teamId);
    if (success) {
      return game.players.find((p) => p.id === playerId) || null;
    }
    return null;
  }

  startGame(code: string) {
    const game = this.gameSessionManager.getGame(code);

    if (game != undefined) {
      this.gameLoop(game);
    }
  }

  verifyAnswer(code: string, answer: string, client: Socket) {
    const game = this.gameSessionManager.getGame(code);

    if (game?.state !== GameState.PLAYING) {
      return;
    }

    const currentTrack = game.getCurrentTrack();
    if (!currentTrack) {
      return;
    }

    const cleanAnswer = this.normalizeString(answer);
    if (!cleanAnswer) {
      return;
    }

    const playerId = resolveClientId(client);

    if (game.timelineEnabled) {
      this.verifyTimelineAnswer(client, game, playerId, answer);
      return;
    }

    if (game.yearModeEnabled) {
      this.verifyYearAnswer(client, game, playerId, answer, currentTrack);
      return;
    }

    if (game.mashupEnabled && game.getCurrentMashupTrack()) {
      this.verifyMashupAnswer(client, game, playerId, cleanAnswer);
      return;
    }

    const cleanTitle = this.normalizeString(currentTrack.title);
    const cleanAuthor = currentTrack.author
      ? this.normalizeString(currentTrack.author)
      : currentTrack.artist
      ? this.normalizeString(currentTrack.artist)
      : '';

    // 1. Réponse principale (Titre, ou Auteur si le bonus n'est pas activé)
    if (game.canPlayerAnswer(playerId)) {
      const isTitleMatch = this.matchesTarget(
        cleanAnswer,
        cleanTitle,
        game.typoToleranceEnabled,
      );
      const isAuthorMatch = this.matchesTarget(
        cleanAnswer,
        cleanAuthor,
        game.typoToleranceEnabled,
      );

      const isMainMatch = game.artistBonusEnabled
        ? isTitleMatch
        : isTitleMatch || isAuthorMatch;

      if (isMainMatch) {
        this.handleGoodAnswer(client, game, playerId);
        return;
      }
    }

    // 2. Réponse bonus artiste (si activé et joueur/équipe éligible)
    if (game.canPlayerAnswerBonus(playerId)) {
      const isBonusMatch = this.matchesTarget(
        cleanAnswer,
        cleanAuthor,
        game.typoToleranceEnabled,
      );

      if (isBonusMatch) {
        this.handleGoodBonusAnswer(client, game, playerId);
        return;
      }
    }
  }

  private verifyYearAnswer(
    client: Socket,
    game: GameSession,
    playerId: string,
    rawAnswer: string,
    currentTrack: MusicTrack,
  ) {
    if (!game.canPlayerAnswer(playerId)) {
      return;
    }
    const guessedYear = parseTrackYear(rawAnswer);
    if (guessedYear === undefined || typeof currentTrack.year !== 'number') {
      return;
    }

    const basePoints = calculateYearProximityPoints(guessedYear, currentTrack.year);
    const difficultyBonus = basePoints > 0 ? this.getDifficultyBonus(game, currentTrack) : 0;
    const earnedPoints = basePoints + difficultyBonus;

    const player = game.players.find((p) => p.id === playerId);
    const newScore = (player?.score ?? 0) + earnedPoints;
    if (player != null) {
      player.score = newScore;
    }

    game.recordCorrectAnswer(playerId);
    if (earnedPoints > 0) {
      game.recordAnswerStat(playerId, game.currentRound, this.computeResponseTimeMs(game));
      this.emitHostStats(game);
    }

    const teamScores = game.getTeamScores();
    const progress = this.roundProgress(game);

    client.emit(ServerEvents.VALID_ANSWER, {
      newScore,
      earnedPoints,
      guessedYear,
      yearDiff: Math.abs(guessedYear - currentTrack.year),
      difficultyBonus,
      teamScores,
      teamId: player?.teamId,
      artistBonusEnabled: false,
      ...progress,
    });

    const room = `game:${game.code}`;
    this.server?.to(room).emit(ServerEvents.SCORE_UPDATED, {
      playerId: player?.id,
      newScore,
      players: game.players,
      teamScores,
      ...progress,
    });

    if (game.haveAllPlayersAnswered()) {
      game.endRoundEarly();
    }
  }

  private verifyTimelineAnswer(
    client: Socket,
    game: GameSession,
    playerId: string,
    rawAnswer: string,
  ) {
    if (!game.canPlayerAnswer(playerId)) {
      return;
    }
    const roundTracks = game.getCurrentTimelineTracks();
    if (roundTracks.length === 0) {
      return;
    }

    const submittedIds = rawAnswer
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
    if (submittedIds.length !== roundTracks.length) {
      return;
    }

    const trackById = new Map(roundTracks.map((t) => [t.id, t]));
    const uniqueSubmitted = new Set(submittedIds);
    if (
      uniqueSubmitted.size !== roundTracks.length ||
      !submittedIds.every((id) => trackById.has(id))
    ) {
      return;
    }

    const sortedYears = roundTracks
      .map((t) => t.year ?? 0)
      .sort((a, b) => a - b);

    let correctPositions = 0;
    for (let i = 0; i < submittedIds.length; i++) {
      const submittedTrack = trackById.get(submittedIds[i]);
      if ((submittedTrack?.year ?? 0) === sortedYears[i]) {
        correctPositions++;
      }
    }

    const earnedPoints =
      correctPositions === roundTracks.length
        ? 100
        : Math.round((correctPositions / roundTracks.length) * 80);

    const player = game.players.find((p) => p.id === playerId);
    const newScore = (player?.score ?? 0) + earnedPoints;
    if (player != null) {
      player.score = newScore;
    }

    game.recordCorrectAnswer(playerId);
    if (earnedPoints > 0) {
      game.recordAnswerStat(playerId, game.currentRound, this.computeResponseTimeMs(game));
      this.emitHostStats(game);
    }

    const teamScores = game.getTeamScores();
    const progress = this.roundProgress(game);

    client.emit(ServerEvents.VALID_ANSWER, {
      newScore,
      earnedPoints,
      correctPositions,
      totalPositions: roundTracks.length,
      teamScores,
      teamId: player?.teamId,
      artistBonusEnabled: false,
      ...progress,
    });

    const room = `game:${game.code}`;
    this.server?.to(room).emit(ServerEvents.SCORE_UPDATED, {
      playerId: player?.id,
      newScore,
      players: game.players,
      teamScores,
      ...progress,
    });

    if (game.haveAllPlayersAnswered()) {
      game.endRoundEarly();
    }
  }

  /**
   * En mashup, une même saisie peut valider les deux morceaux (et leurs bonus
   * artiste) si elle contient chaque réponse. Chaque piste ne rapporte qu'une fois.
   */
  private verifyMashupAnswer(
    client: Socket,
    game: GameSession,
    playerId: string,
    cleanAnswer: string,
  ) {
    const tracks = [game.getCurrentTrack(), game.getCurrentMashupTrack()].filter(
      (track): track is MusicTrack => Boolean(track),
    );

    for (let slot = 0; slot < tracks.length; slot++) {
      if (!game.canScoreMashupSlot(playerId, slot)) {
        continue;
      }
      const titleMatch = this.isTitleMatch(
        tracks[slot],
        cleanAnswer,
        game.typoToleranceEnabled,
      );
      const authorMatch = this.isAuthorMatch(
        tracks[slot],
        cleanAnswer,
        game.typoToleranceEnabled,
      );
      const mainMatch = game.artistBonusEnabled ? titleMatch : titleMatch || authorMatch;
      if (mainMatch) {
        this.handleGoodAnswer(client, game, playerId, slot);
      }
    }

    if (!game.artistBonusEnabled) {
      return;
    }

    for (let slot = 0; slot < tracks.length; slot++) {
      if (!game.canScoreMashupBonus(playerId, slot)) {
        continue;
      }
      if (this.isAuthorMatch(tracks[slot], cleanAnswer, game.typoToleranceEnabled)) {
        this.handleGoodBonusAnswer(client, game, playerId, slot);
      }
    }
  }

  private isTitleMatch(
    track: MusicTrack,
    cleanAnswer: string,
    typoToleranceEnabled: boolean,
  ): boolean {
    const title = this.normalizeString(track.title);
    return this.matchesTarget(cleanAnswer, title, typoToleranceEnabled);
  }

  private isAuthorMatch(
    track: MusicTrack,
    cleanAnswer: string,
    typoToleranceEnabled: boolean,
  ): boolean {
    const author = track.author
      ? this.normalizeString(track.author)
      : track.artist
      ? this.normalizeString(track.artist)
      : '';
    return this.matchesTarget(cleanAnswer, author, typoToleranceEnabled);
  }

  /**
   * Vérifie si la réponse normalisée correspond à la cible.
   * Avec `typoToleranceEnabled`, une distance d'édition de 1 est tolérée
   * sur chaque mot de plus de 4 lettres.
   */
  private matchesTarget(
    cleanAnswer: string,
    cleanTarget: string,
    typoToleranceEnabled: boolean,
  ): boolean {
    if (!cleanTarget) {
      return false;
    }
    if (cleanAnswer.includes(cleanTarget)) {
      return true;
    }
    if (!typoToleranceEnabled) {
      return false;
    }

    const targetWords = cleanTarget.split(/\s+/).filter(Boolean);
    const answerWords = cleanAnswer.split(/\s+/).filter(Boolean);
    if (targetWords.length === 0 || answerWords.length < targetWords.length) {
      return false;
    }

    for (let i = 0; i <= answerWords.length - targetWords.length; i++) {
      let windowMatches = true;
      for (let j = 0; j < targetWords.length; j++) {
        const expected = targetWords[j];
        const actual = answerWords[i + j];
        if (actual === expected) {
          continue;
        }
        if (expected.length > 4 && this.levenshteinDistance(actual, expected) <= 1) {
          continue;
        }
        windowMatches = false;
        break;
      }
      if (windowMatches) {
        return true;
      }
    }

    return false;
  }

  private levenshteinDistance(a: string, b: string): number {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > 1) return Math.abs(a.length - b.length);

    const prev = new Array<number>(b.length + 1);
    const curr = new Array<number>(b.length + 1);
    for (let j = 0; j <= b.length; j++) {
      prev[j] = j;
    }

    for (let i = 1; i <= a.length; i++) {
      curr[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        curr[j] = Math.min(
          prev[j] + 1,
          curr[j - 1] + 1,
          prev[j - 1] + cost,
        );
      }
      for (let j = 0; j <= b.length; j++) {
        prev[j] = curr[j];
      }
    }

    return prev[b.length];
  }

  private computeResponseTimeMs(game: GameSession): number {
    const startMs =
      game.roundStartMs > 0 ? game.roundStartMs : game.roundStartTime * 1000;
    if (startMs <= 0) {
      return 1000;
    }
    return Math.max(100, Date.now() - startMs);
  }

  private emitHostStats(game: GameSession) {
    this.server
      ?.to(masterRoom(game.code))
      .emit(ServerEvents.HOST_STATS_UPDATED, game.buildHostStats());
  }

  private roundProgress(game: GameSession) {
    return {
      correctPlayers: Array.from(game.correctPlayersForCurrentRound),
      correctTeams: Array.from(game.correctTeamsForCurrentRound),
      bonusPlayers: Array.from(game.bonusPlayersForCurrentRound),
      bonusTeams: Array.from(game.bonusTeamsForCurrentRound),
      mashupEnabled: game.mashupEnabled,
      eliminationEnabled: game.eliminationEnabled,
      yearModeEnabled: game.yearModeEnabled,
      timelineEnabled: game.timelineEnabled,
      eliminatedPlayers: Array.from(game.eliminatedPlayers),
      eliminatedTeams: Array.from(game.eliminatedTeams),
      songsRequired: game.mashupEnabled ? game.mashupSlotCount() : 1,
      mashupFoundByPlayer: game.mashupFoundCounts(),
      mashupFoundByTeam: game.mashupTeamFoundCounts(),
      mashupBonusByPlayer: game.mashupBonusCounts(),
      mashupBonusByTeam: game.mashupTeamBonusCounts(),
    };
  }

  private normalizeString(str: string): string {
    return (str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  private handleGoodAnswer(
    client: Socket,
    game: GameSession,
    playerId: string,
    mashupSlot?: number,
  ) {
    const player = game.players.find(p => p.id === playerId);

    const roundTime = game.roundDurationSec;
    const elapsedTime = Math.max(
      1,
      Math.floor(Date.now() / 1000) - game.roundStartTime,
    );

    let calculatedScore: number;

    if (elapsedTime <= 5) {
      calculatedScore = 100;
    } else {
      calculatedScore = Math.max(
        10,
        Math.ceil(100 - 50 * ((elapsedTime - 5) / Math.max(1, roundTime - 5))),
      );
    }

    const guessedTrack =
      mashupSlot === 1 ? game.getCurrentMashupTrack() : game.getCurrentTrack();
    const difficultyBonus = this.getDifficultyBonus(game, guessedTrack);
    const earnedPoints = calculatedScore + difficultyBonus;

    console.log(
      `player : ${player?.name} earned: ${earnedPoints}` +
        (difficultyBonus > 0 ? ` (dont ${difficultyBonus} de bonus difficulte)` : ''),
    );

    const newScore = (player?.score ?? 0) + earnedPoints;
    if (player != null) {
      player.score = newScore;
    }

    if (game.mashupEnabled && mashupSlot !== undefined) {
      game.recordMashupSlot(playerId, mashupSlot);
    } else {
      game.recordCorrectAnswer(playerId);
    }
    game.recordAnswerStat(playerId, game.currentRound, this.computeResponseTimeMs(game));
    this.emitHostStats(game);

    const teamScores = game.getTeamScores();
    const progress = this.roundProgress(game);

    client.emit(ServerEvents.VALID_ANSWER, {
      newScore,
      difficultyBonus,
      teamScores,
      teamId: player?.teamId,
      artistBonusEnabled: game.artistBonusEnabled,
      ...progress,
    });

    const room = `game:${game.code}`;
    this.server?.to(room).emit(ServerEvents.SCORE_UPDATED, {
      playerId: player?.id,
      newScore,
      players: game.players,
      teamScores,
      ...progress,
    });

    if (game.haveAllPlayersAnswered()) {
      game.endRoundEarly();
    }
  }

  /**
   * Points supplementaires pour un morceau difficile, uniquement si l'option
   * est activee dans le salon. Un morceau sans niveau est considere "normal".
   */
  private getDifficultyBonus(game: GameSession, track?: MusicTrack): number {
    if (!game.difficultyBonusEnabled) {
      return 0;
    }
    const subject = track ?? game.getCurrentTrack();
    return subject?.difficulty === 'hard' ? HARD_TRACK_BONUS_POINTS : 0;
  }

  private handleGoodBonusAnswer(
    client: Socket,
    game: GameSession,
    playerId: string,
    mashupSlot?: number,
  ) {
    const player = game.players.find((p) => p.id === playerId);
    const bonusPoints = 50;

    console.log(`player : ${player?.name} earned artist bonus: ${bonusPoints}`);

    const newScore = (player?.score ?? 0) + bonusPoints;
    if (player != null) {
      player.score = newScore;
    }

    if (game.mashupEnabled && mashupSlot !== undefined) {
      game.recordMashupBonus(playerId, mashupSlot);
    } else {
      game.recordCorrectBonusAnswer(playerId);
    }

    const teamScores = game.getTeamScores();
    const progress = this.roundProgress(game);

    client.emit(ServerEvents.BONUS_VALID_ANSWER, {
      newScore,
      bonusPoints,
      teamScores,
      teamId: player?.teamId,
      artistBonusEnabled: game.artistBonusEnabled,
      ...progress,
    });

    const room = `game:${game.code}`;
    this.server?.to(room).emit(ServerEvents.SCORE_UPDATED, {
      playerId: player?.id,
      newScore,
      players: game.players,
      teamScores,
      ...progress,
    });

    if (game.haveAllPlayersAnswered()) {
      game.endRoundEarly();
    }
  }

  shuffleTracks(tracks: MusicTrack[]): MusicTrack[] {
    const shuffled = [...tracks];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }

  getTrackIdentifier(track: MusicTrack): string {
    return (
      track.filename ||
      track.id ||
      track.title ||
      (track as any).name ||
      track.url ||
      ''
    );
  }

  selectTracksForGame(
    availableTracks: MusicTrack[],
    totalRounds: number,
    game: GameSession,
  ): MusicTrack[] {
    if (!availableTracks || availableTracks.length === 0) {
      return game.tracks.length > 0 ? game.tracks : [];
    }

    const unplayedTracks = availableTracks.filter(
      (track) => !game.hasTrackBeenPlayed(this.getTrackIdentifier(track)),
    );

    let selectedTracks: MusicTrack[] = [];

    if (unplayedTracks.length >= totalRounds) {
      const shuffledUnplayed = this.shuffleTracks(unplayedTracks);
      selectedTracks = shuffledUnplayed.slice(0, totalRounds);
      for (const track of selectedTracks) {
        game.markTrackAsPlayed(this.getTrackIdentifier(track));
      }
    } else if (unplayedTracks.length > 0) {
      const shuffledUnplayed = this.shuffleTracks(unplayedTracks);
      const alreadyPlayedTracks = availableTracks.filter((track) =>
        game.hasTrackBeenPlayed(this.getTrackIdentifier(track)),
      );
      const shuffledPlayed = this.shuffleTracks(alreadyPlayedTracks);
      const needed = totalRounds - shuffledUnplayed.length;
      const additionalTracks = shuffledPlayed.slice(0, needed);

      selectedTracks = this.shuffleTracks([
        ...shuffledUnplayed,
        ...additionalTracks,
      ]);

      game.resetPlayedTracks();
      for (const track of selectedTracks) {
        game.markTrackAsPlayed(this.getTrackIdentifier(track));
      }
    } else {
      game.resetPlayedTracks();
      const shuffled = this.shuffleTracks(availableTracks);
      selectedTracks = shuffled.slice(0, totalRounds);
      for (const track of selectedTracks) {
        game.markTrackAsPlayed(this.getTrackIdentifier(track));
      }
    }

    return selectedTracks;
  }

  /**
   * Choisit les pistes de la partie. En mashup, chaque manche reçoit deux
   * morceaux distincts.
   */
  assignRoundTracks(game: GameSession, availableTracks: MusicTrack[]) {
    const totalRounds = game.totalRounds || 5;
    game.timelineTracksByRound = [];

    if (game.timelineEnabled) {
      const datedTracks = availableTracks.filter((t) => typeof t.year === 'number');
      const pool = datedTracks.length >= 2 ? datedTracks : availableTracks;
      const perRound = Math.min(TIMELINE_TRACKS_PER_ROUND, pool.length);
      const primary: MusicTrack[] = [];

      for (let i = 0; i < totalRounds; i++) {
        const shuffled = this.shuffleTracks(pool);
        const roundTracks = shuffled.slice(0, perRound);
        game.timelineTracksByRound.push(roundTracks);
        if (roundTracks[0]) {
          primary.push(roundTracks[0]);
        }
      }

      game.tracks = primary;
      game.mashupTracks = [];
      return;
    }

    if (game.yearModeEnabled) {
      const datedTracks = availableTracks.filter((t) => typeof t.year === 'number');
      const pool = datedTracks.length > 0 ? datedTracks : availableTracks;
      game.tracks = this.selectTracksForGame(pool, totalRounds, game);
      game.mashupTracks = [];
      return;
    }

    if (!game.mashupEnabled) {
      game.tracks = this.selectTracksForGame(availableTracks, totalRounds, game);
      game.mashupTracks = [];
      return;
    }

    const selected = this.selectTracksForGame(availableTracks, totalRounds * 2, game);
    const primary: MusicTrack[] = [];
    const secondary: MusicTrack[] = [];

    for (let i = 0; i < totalRounds; i++) {
      const first = selected[i] ?? (selected.length > 0 ? selected[i % selected.length] : undefined);
      if (!first) {
        break;
      }
      const firstId = this.getTrackIdentifier(first);
      let second: MusicTrack | undefined = selected[i + totalRounds];
      if (!second || this.getTrackIdentifier(second) === firstId) {
        second = selected.find((track) => this.getTrackIdentifier(track) !== firstId);
      }
      primary.push(first);
      if (second && this.getTrackIdentifier(second) !== firstId) {
        secondary[i] = second;
      }
    }

    game.tracks = primary;
    game.mashupTracks = secondary;
  }

  /**
   * Applique la règle d'élimination (battle royale) en fin de manche :
   * - Si certains participants actifs n'ont pas trouvé (et au moins un a trouvé), ceux qui n'ont pas trouvé sont éliminés.
   * - Si tous les participants actifs ont trouvé, le dernier à avoir trouvé est éliminé.
   * - Si personne n'a trouvé (ou s'il ne reste déjà plus qu'un survivant), personne n'est éliminé.
   */
  applyRoundElimination(game: GameSession): {
    eliminatedPlayers: string[];
    eliminatedTeams: string[];
  } {
    if (!game.eliminationEnabled) {
      return { eliminatedPlayers: [], eliminatedTeams: [] };
    }

    const newlyEliminatedPlayers: string[] = [];
    const newlyEliminatedTeams: string[] = [];

    if (game.gameMode === GameMode.TEAM) {
      const activeTeamIds = game.getActiveTeamIds();
      if (activeTeamIds.length <= 1) {
        return { eliminatedPlayers: [], eliminatedTeams: [] };
      }

      const nonFinderTeams = activeTeamIds.filter(
        (teamId) => !game.correctTeamsForCurrentRound.has(teamId),
      );

      let teamsToEliminate: string[] = [];
      if (nonFinderTeams.length > 0 && nonFinderTeams.length < activeTeamIds.length) {
        teamsToEliminate = nonFinderTeams;
      } else if (nonFinderTeams.length === 0) {
        const activeOrder = game.roundTeamAnswerOrder.filter((id) =>
          activeTeamIds.includes(id),
        );
        const lastTeamId = activeOrder[activeOrder.length - 1];
        if (lastTeamId) {
          teamsToEliminate = [lastTeamId];
        }
      }

      for (const teamId of teamsToEliminate) {
        game.eliminateTeam(teamId);
        newlyEliminatedTeams.push(teamId);
        for (const player of game.players) {
          if (player.teamId === teamId) {
            newlyEliminatedPlayers.push(player.id);
          }
        }
      }

      return {
        eliminatedPlayers: newlyEliminatedPlayers,
        eliminatedTeams: newlyEliminatedTeams,
      };
    }

    const activePlayers = game.getActivePlayers();
    if (activePlayers.length <= 1) {
      return { eliminatedPlayers: [], eliminatedTeams: [] };
    }

    const nonFinders = activePlayers.filter(
      (p) => !game.correctPlayersForCurrentRound.has(p.id),
    );

    let playersToEliminate: string[] = [];
    if (nonFinders.length > 0 && nonFinders.length < activePlayers.length) {
      playersToEliminate = nonFinders.map((p) => p.id);
    } else if (nonFinders.length === 0) {
      const activeIds = new Set(activePlayers.map((p) => p.id));
      const activeOrder = game.roundAnswerOrder.filter((id) => activeIds.has(id));
      const lastPlayerId = activeOrder[activeOrder.length - 1];
      if (lastPlayerId) {
        playersToEliminate = [lastPlayerId];
      }
    }

    for (const playerId of playersToEliminate) {
      game.eliminatePlayer(playerId);
      newlyEliminatedPlayers.push(playerId);
    }

    return {
      eliminatedPlayers: newlyEliminatedPlayers,
      eliminatedTeams: newlyEliminatedTeams,
    };
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Annonce au maitre seul la piste de la manche a venir pour qu'il la charge
   * pendant le compte a rebours. La position de depart est choisie ici et
   * reprise telle quelle dans ROUND_STARTED.
   */
  private prepareRound(game: GameSession, round: number) {
    const track = game.getTrackForRound(round);
    if (!track) {
      game.pendingPrepare = null;
      return;
    }
    const mashupTrack = game.getMashupTrackForRound(round);
    const payload: RoundPreparePayload = {
      round,
      track,
      startTime: calculateAudioStartTime(track.duration, track.startTimes),
      mashupTrack: mashupTrack ?? null,
      mashupStartTime: mashupTrack
        ? calculateAudioStartTime(mashupTrack.duration, mashupTrack.startTimes)
        : undefined,
    };
    game.pendingPrepare = payload;
    this.server?.to(masterRoom(game.code)).emit(ServerEvents.ROUND_PREPARE, payload);
  }

  async gameLoop(game: GameSession) {
    if (game.state !== GameState.LOBBY && game.state !== GameState.FINISHED) {
      return;
    }

    if (game.state === GameState.FINISHED) {
      game.resetGame();
    }

    // Auto-assigner les joueurs restants si mode équipe
    game.autoAssignTeams();

    const room = `game:${game.code}`;
    const totalRounds = game.totalRounds || 5;
    const availableTracks = this.musicService.getAvailableTracks();
    this.assignRoundTracks(game, availableTracks);

    // 1. Début du compte à rebours avant la partie
    game.state = GameState.COUNTDOWN;
    this.server?.to(room).emit(ServerEvents.GAME_STARTED, {
      code: game.code,
      totalRounds,
      roundDurationSec: game.roundDurationSec,
      tracks: game.tracks,
      players: game.players,
      gameMode: game.gameMode,
      teams: game.getTeamScores(),
      artistBonusEnabled: game.artistBonusEnabled,
      difficultyBonusEnabled: game.difficultyBonusEnabled,
      audioDistortionEnabled: game.audioDistortionEnabled,
      mashupEnabled: game.mashupEnabled,
      eliminationEnabled: game.eliminationEnabled,
      yearModeEnabled: game.yearModeEnabled,
      timelineEnabled: game.timelineEnabled,
      typoToleranceEnabled: game.typoToleranceEnabled,
    });
    this.emitHostStats(game);
    this.prepareRound(game, 1);

    await this.sleep(3000);

    // 2. Boucle des rounds
    for (let round = 1; round <= totalRounds; round++) {
      // Le chrono de la manche ne demarre qu'une fois l'audio pret chez le
      // maitre (ou apres un delai maximal), pour que le son ne soit pas en retard.
      await game.waitForAudioReady(round, AUDIO_READY_TIMEOUT_MS);

      game.currentRound = round;
      game.state = GameState.PLAYING;
      game.startRound();
      const track = game.getCurrentTrack();
      const prepared = game.pendingPrepare?.round === round ? game.pendingPrepare : null;
      const startTime = prepared
        ? prepared.startTime
        : calculateAudioStartTime(track?.duration, track?.startTimes);
      const mashupTrack = game.getCurrentMashupTrack();
      const mashupStartTime = mashupTrack
        ? prepared?.mashupStartTime ??
          calculateAudioStartTime(mashupTrack.duration, mashupTrack.startTimes)
        : undefined;
      game.pendingPrepare = null;
      game.playbackStartSec = startTime;
      game.mashupPlaybackStartSec = mashupStartTime ?? 0;

      const trackLabel = game.timelineEnabled
        ? `Chronologie (manche ${round})`
        : mashupTrack
          ? `${track?.title ?? 'Morceau 1'} / ${mashupTrack.title}`
          : (track?.title ?? `Manche ${round}`);
      const trackAuthorLabel = game.timelineEnabled
        ? undefined
        : mashupTrack
          ? undefined
          : (track?.author ?? track?.artist);
      game.initRoundTrackStats(round, trackLabel, trackAuthorLabel);
      this.emitHostStats(game);

      this.server?.to(room).emit(ServerEvents.ROUND_STARTED, {
        currentRound: game.currentRound,
        totalRounds,
        duration: game.roundDurationSec,
        track,
        musicUrl: track?.url,
        startTime,
        mashupTrack: mashupTrack ?? null,
        mashupStartTime,
        timelineTracks: game.timelineEnabled
          ? game.getCurrentTimelineTracks().map(({ year: _year, ...rest }) => rest)
          : undefined,
        gameMode: game.gameMode,
        teams: game.getTeamScores(),
        artistBonusEnabled: game.artistBonusEnabled,
        ...this.roundProgress(game),
      });

      // Durée du round pour deviner (fin anticipée si tous les joueurs ont trouvé)
      await game.waitForRoundEnd(game.roundDurationSec * 1000);

      // Élimination en fin de manche si le mode battle royale est actif
      const roundElimination = this.applyRoundElimination(game);

      // Affichage des résultats du round
      game.state = GameState.RESULTS;
      this.server?.to(room).emit(ServerEvents.ROUND_ENDED, {
        currentRound: game.currentRound,
        players: game.players,
        track,
        mashupTrack: game.getCurrentMashupTrack() ?? null,
        timelineTracks: game.timelineEnabled ? game.getCurrentTimelineTracks() : undefined,
        gameMode: game.gameMode,
        teams: game.getTeamScores(),
        artistBonusEnabled: game.artistBonusEnabled,
        roundEliminatedPlayers: roundElimination.eliminatedPlayers,
        roundEliminatedTeams: roundElimination.eliminatedTeams,
        ...this.roundProgress(game),
      });

      await this.sleep(7500);

      // En mode élimination, la partie s'arrête dès qu'il ne reste qu'un survivant
      if (game.isEliminationFinished()) {
        break;
      }

      // Compte à rebours intermédiaire avant la manche suivante
      if (round < totalRounds) {
        game.state = GameState.COUNTDOWN;
        this.server?.to(room).emit(ServerEvents.ROUND_COUNTDOWN, {
          nextRound: round + 1,
          totalRounds,
        });
        this.prepareRound(game, round + 1);
        await this.sleep(3000);
      }
    }

    // 3. Fin de la partie
    game.state = GameState.FINISHED;
    this.server?.to(room).emit(ServerEvents.GAME_FINISHED, {
      players: game.players,
      gameMode: game.gameMode,
      teams: game.getTeamScores(),
      eliminationEnabled: game.eliminationEnabled,
      eliminatedPlayers: Array.from(game.eliminatedPlayers),
      eliminatedTeams: Array.from(game.eliminatedTeams),
    });
  }
}
