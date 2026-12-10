import {
  ClientEvents,
  ServerEvents,
  GameMode,
  Team,
  Player,
  LIVE_REACTION_EMOJIS,
} from "@blindtest/shared";
import type {
  AudioReadyPayload,
  GameErrorPayload,
  GameSyncPayload,
  JoinGamePayload,
  ReactionReceivedPayload,
  ResumeGamePayload,
  SendReactionPayload,
  SocketAck,
  SyncTrack,
} from "@blindtest/shared";
import { Logger } from "@nestjs/common";
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { GameService } from "./game.service";
import { GameSessionManager } from "./game-session.manager";
import { ConnectionRegistry } from "./connection-registry";
import { resolveClientId } from "./client-id";
import { GameState } from "./game-state";
import { GameSession } from "./game-session";
import { masterRoom } from "./rooms";

const DISCONNECT_GRACE_MS = 15_000;
const REACTION_COOLDOWN_MS = 400;
const ALLOWED_REACTION_EMOJIS = new Set<string>(LIVE_REACTION_EMOJIS);

@WebSocketGateway({
  cors: {
    origin:
      process.env.NODE_ENV === "production"
        ? (process.env.WEB_ORIGIN?.split(",") ?? [])
        : true,
  },
})
export class GameGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(GameGateway.name);
  private readonly lastReactionAt = new Map<string, number>();

  @WebSocketServer()
  server: Server;

  constructor(
    private gameService: GameService,
    private gameSessionManager: GameSessionManager,
    private registry: ConnectionRegistry,
  ) {}

  afterInit(server: Server) {
    this.gameService.setServer(server);
  }

  handleConnection(client: Socket) {
    const clientId = resolveClientId(client);
    this.registry.cancelDisconnect(clientId);
    const membership = this.registry.get(clientId);
    if (membership) {
      client.join(this.room(membership.gameCode));
      if (membership.role === "host") {
        client.join(masterRoom(membership.gameCode));
      }
    }
    this.logger.log(`connected ${clientId}`);
  }

  handleDisconnect(client: Socket) {
    const clientId = resolveClientId(client);
    const membership = this.registry.get(clientId);
    if (!membership || membership.role !== "player") {
      this.logger.log(`disconnected ${clientId}`);
      return;
    }

    this.registry.scheduleDisconnect(clientId, () => {
      this.gameSessionManager.removePlayer(membership.gameCode, clientId);
      this.registry.forget(clientId);
      this.server.to(this.room(membership.gameCode)).emit(ServerEvents.PLAYER_LEFT, {
        playerId: clientId,
      });
      this.emitPlayers(membership.gameCode);
      this.logger.log(`removed ${clientId} from ${membership.gameCode}`);
    }, DISCONNECT_GRACE_MS);
    this.logger.log(`disconnected ${clientId}, grace ${DISCONNECT_GRACE_MS}ms`);
  }

  @SubscribeMessage("ping")
  handlePing(
    @MessageBody() data: { message: string },
    @ConnectedSocket() client: Socket,
  ) {
    client.emit("pong", { message: data?.message ?? "pong" });
  }

  @SubscribeMessage(ClientEvents.JOIN_GAME)
  handleJoinGame(
    @MessageBody() data: JoinGamePayload,
    @ConnectedSocket() client: Socket,
  ): SocketAck {
    const clientId = resolveClientId(client);
    const code = data?.gameCode?.trim().toUpperCase();
    const playerName = data?.playerName?.trim();
    if (!code || !playerName) {
      return this.fail(client, "INVALID_PAYLOAD", "Nom ou code manquant.", ClientEvents.JOIN_GAME);
    }

    const game = this.gameSessionManager.getGame(code);
    if (!game) {
      return this.fail(client, "GAME_NOT_FOUND", "Ce salon n'existe plus.", ClientEvents.JOIN_GAME);
    }

    this.detach(client, clientId, code);
    client.join(this.room(code));

    const player: Player = {
      id: clientId,
      name: playerName,
      score: 0,
      ...(data.teamId !== undefined ? { teamId: data.teamId } : {}),
    };
    const alreadyThere = game.players.some((existing) => existing.id === clientId);
    this.gameSessionManager.addPlayer(code, player);
    this.registry.remember({
      clientId,
      gameCode: code,
      role: "player",
      playerName,
    });

    const joined = game.players.find((existing) => existing.id === clientId) ?? player;
    if (!alreadyThere) {
      this.server.to(this.room(code)).emit(ServerEvents.PLAYER_JOINED, joined);
    }
    this.emitPlayers(code);
    client.emit(ServerEvents.ROOM_SETTINGS_UPDATED, this.settingsOf(game));
    client.emit(ServerEvents.GAME_SYNC, this.buildSync(game, clientId));
    return { ok: true };
  }

  @SubscribeMessage(ClientEvents.RESUME_GAME)
  handleResumeGame(
    @MessageBody() data: ResumeGamePayload,
    @ConnectedSocket() client: Socket,
  ): SocketAck {
    const clientId = resolveClientId(client);
    const code = data?.gameCode?.trim().toUpperCase();
    if (!code || (data.role !== "host" && data.role !== "player")) {
      return this.fail(client, "INVALID_PAYLOAD", "Reprise de session impossible.", ClientEvents.RESUME_GAME);
    }

    const game = this.gameSessionManager.getGame(code);
    if (!game) {
      return this.fail(client, "GAME_NOT_FOUND", "Ce salon n'existe plus.", ClientEvents.RESUME_GAME);
    }

    if (data.role === "host") {
      if (game.masterId !== clientId) {
        return this.fail(client, "NOT_HOST", "Seul l'hôte peut reprendre ce salon.", ClientEvents.RESUME_GAME);
      }
      this.detach(client, clientId, code);
      client.join(this.room(code));
      client.join(masterRoom(code));
      this.registry.remember({ clientId, gameCode: code, role: "host" });
      client.emit(ServerEvents.GAME_SYNC, this.buildSync(game, clientId));
      // Un maitre qui se reconnecte pendant le compte a rebours doit pouvoir
      // recharger la piste, sinon la manche attend le delai maximal.
      if (game.state === GameState.COUNTDOWN && game.pendingPrepare) {
        client.emit(ServerEvents.ROUND_PREPARE, game.pendingPrepare);
      }
      return { ok: true };
    }

    const playerName = data.playerName?.trim();
    let player = game.players.find((existing) => existing.id === clientId);
    if (!player && !playerName) {
      return this.fail(client, "INVALID_PAYLOAD", "Nom manquant pour reprendre la partie.", ClientEvents.RESUME_GAME);
    }

    this.detach(client, clientId, code);
    client.join(this.room(code));
    if (!player) {
      player = {
        id: clientId,
        name: playerName!,
        score: 0,
        teamId: null,
      };
      this.gameSessionManager.addPlayer(code, player);
      this.server.to(this.room(code)).emit(ServerEvents.PLAYER_JOINED, player);
    }

    this.registry.remember({
      clientId,
      gameCode: code,
      role: "player",
      playerName: player.name,
    });
    this.emitPlayers(code);
    client.emit(ServerEvents.GAME_SYNC, this.buildSync(game, clientId));
    return { ok: true };
  }

  @SubscribeMessage(ClientEvents.CREATE_GAME)
  handleCreateGame(@ConnectedSocket() client: Socket): SocketAck {
    const clientId = resolveClientId(client);
    this.detach(client, clientId);
    const code = this.gameService.createGame(clientId);
    client.join(this.room(code));
    client.join(masterRoom(code));
    this.registry.remember({ clientId, gameCode: code, role: "host" });

    const game = this.gameSessionManager.getGame(code);
    client.emit(ServerEvents.GAME_CREATED, {
      code,
      totalRounds: game?.totalRounds ?? 5,
      roundDurationSec: game?.roundDurationSec ?? 30,
      gameMode: game?.gameMode ?? GameMode.SOLO,
      teams: game?.teams ?? [],
      artistBonusEnabled: game?.artistBonusEnabled ?? false,
      difficultyBonusEnabled: game?.difficultyBonusEnabled ?? false,
      audioDistortionEnabled: game?.audioDistortionEnabled ?? false,
      mashupEnabled: game?.mashupEnabled ?? false,
      eliminationEnabled: game?.eliminationEnabled ?? false,
      yearModeEnabled: game?.yearModeEnabled ?? false,
      timelineEnabled: game?.timelineEnabled ?? false,
      typoToleranceEnabled: game?.typoToleranceEnabled ?? false,
    });
    return { ok: true };
  }

  @SubscribeMessage(ClientEvents.UPDATE_SETTINGS)
  handleUpdateSettings(
    @MessageBody()
    data: {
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
    },
    @ConnectedSocket() client: Socket,
  ): SocketAck {
    const clientId = resolveClientId(client);
    const code = data?.gameCode?.trim().toUpperCase();
    const game = code ? this.gameSessionManager.getGame(code) : undefined;
    if (!game) {
      return this.fail(client, "GAME_NOT_FOUND", "Ce salon n'existe plus.", ClientEvents.UPDATE_SETTINGS);
    }
    if (game.masterId !== clientId) {
      return this.fail(client, "NOT_HOST", "Seul l'hôte peut modifier le salon.", ClientEvents.UPDATE_SETTINGS);
    }
    if (!this.gameService.canEditRoom(game)) {
      return this.fail(client, "GAME_ALREADY_STARTED", "La partie a déjà commencé.", ClientEvents.UPDATE_SETTINGS);
    }

    const updated = this.gameService.updateRoomSettings(
      code!,
      {
        totalRounds: data.totalRounds,
        roundDurationSec: data.roundDurationSec,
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
      },
      clientId,
    );

    if (!updated) {
      return this.fail(client, "INVALID_PAYLOAD", "Réglages refusés.", ClientEvents.UPDATE_SETTINGS);
    }

    this.server.to(this.room(code!)).emit(ServerEvents.ROOM_SETTINGS_UPDATED, this.settingsOf(updated));
    this.emitPlayers(code!);
    return { ok: true };
  }

  @SubscribeMessage(ClientEvents.SELECT_TEAM)
  handleSelectTeam(
    @MessageBody()
    data: {
      gameCode: string;
      teamId: string | null;
    },
    @ConnectedSocket() client: Socket,
  ): SocketAck {
    const clientId = resolveClientId(client);
    const code = data?.gameCode?.trim().toUpperCase();
    const game = code ? this.gameSessionManager.getGame(code) : undefined;
    if (!game) {
      return this.fail(client, "GAME_NOT_FOUND", "Ce salon n'existe plus.", ClientEvents.SELECT_TEAM);
    }
    if (!game.players.some((player) => player.id === clientId)) {
      return this.fail(client, "NOT_IN_GAME", "Tu n'es pas dans ce salon.", ClientEvents.SELECT_TEAM);
    }

    const updatedPlayer = this.gameService.selectTeam(code!, clientId, data.teamId);
    if (!updatedPlayer) {
      return this.fail(client, "GAME_ALREADY_STARTED", "Les équipes ne sont plus modifiables.", ClientEvents.SELECT_TEAM);
    }

    this.server.to(this.room(code!)).emit(ServerEvents.PLAYER_UPDATED, updatedPlayer);
    this.emitPlayers(code!);
    return { ok: true };
  }

  @SubscribeMessage(ClientEvents.START_GAME)
  handleStartGame(
    @MessageBody() data: { gameCode: string },
    @ConnectedSocket() client: Socket,
  ): SocketAck {
    const clientId = resolveClientId(client);
    const code = data?.gameCode?.trim().toUpperCase();
    const game = code ? this.gameSessionManager.getGame(code) : undefined;
    if (!game) {
      return this.fail(client, "GAME_NOT_FOUND", "Ce salon n'existe plus.", ClientEvents.START_GAME);
    }
    if (game.masterId !== clientId) {
      return this.fail(client, "NOT_HOST", "Seul l'hôte peut lancer la partie.", ClientEvents.START_GAME);
    }
    if (game.state !== GameState.LOBBY && game.state !== GameState.FINISHED) {
      return this.fail(client, "GAME_ALREADY_STARTED", "La partie a déjà commencé.", ClientEvents.START_GAME);
    }

    this.gameService.startGame(code!);
    return { ok: true };
  }

  @SubscribeMessage(ClientEvents.AUDIO_READY)
  handleAudioReady(
    @MessageBody() data: AudioReadyPayload,
    @ConnectedSocket() client: Socket,
  ): SocketAck {
    const clientId = resolveClientId(client);
    const code = data?.gameCode?.trim().toUpperCase();
    const game = code ? this.gameSessionManager.getGame(code) : undefined;
    if (!game) {
      return this.fail(client, "GAME_NOT_FOUND", "Ce salon n'existe plus.", ClientEvents.AUDIO_READY);
    }
    if (game.masterId !== clientId) {
      return this.fail(client, "NOT_HOST", "Seul l'hôte diffuse l'audio.", ClientEvents.AUDIO_READY);
    }
    game.markAudioReady(Number(data.round));
    return { ok: true };
  }

  @SubscribeMessage(ClientEvents.ANSWER)
  handleAnswer(
    @MessageBody() data: { gameCode: string; answer: string },
    @ConnectedSocket() client: Socket,
  ): SocketAck {
    const code = data?.gameCode?.trim().toUpperCase();
    if (!code || !data?.answer?.trim()) {
      return this.fail(client, "INVALID_PAYLOAD", "Réponse vide.", ClientEvents.ANSWER);
    }
    if (!this.gameSessionManager.getGame(code)) {
      return this.fail(client, "GAME_NOT_FOUND", "Ce salon n'existe plus.", ClientEvents.ANSWER);
    }

    this.gameService.verifyAnswer(code, data.answer, client);
    return { ok: true };
  }

  @SubscribeMessage(ClientEvents.SEND_REACTION)
  handleSendReaction(
    @MessageBody() data: SendReactionPayload,
    @ConnectedSocket() client: Socket,
  ): SocketAck {
    const clientId = resolveClientId(client);
    const code = data?.gameCode?.trim().toUpperCase();
    const emoji = data?.emoji?.trim();

    if (!code || !emoji || !ALLOWED_REACTION_EMOJIS.has(emoji)) {
      return this.fail(
        client,
        "INVALID_PAYLOAD",
        "Réaction invalide.",
        ClientEvents.SEND_REACTION,
      );
    }

    const game = this.gameSessionManager.getGame(code);
    if (!game) {
      return this.fail(
        client,
        "GAME_NOT_FOUND",
        "Ce salon n'existe plus.",
        ClientEvents.SEND_REACTION,
      );
    }

    const player = game.players.find((existing) => existing.id === clientId);
    if (!player) {
      return this.fail(
        client,
        "NOT_IN_GAME",
        "Tu n'es pas dans ce salon.",
        ClientEvents.SEND_REACTION,
      );
    }

    if (game.state !== GameState.PLAYING && game.state !== GameState.RESULTS) {
      return { ok: false };
    }

    const now = Date.now();
    const previous = this.lastReactionAt.get(clientId) ?? 0;
    if (now - previous < REACTION_COOLDOWN_MS) {
      return { ok: false };
    }
    this.lastReactionAt.set(clientId, now);

    const teamColor =
      game.gameMode === GameMode.TEAM && player.teamId
        ? (game.teams.find((t) => t.id === player.teamId)?.color ?? null)
        : null;

    const payload: ReactionReceivedPayload = {
      id: `${clientId}-${now}-${Math.random().toString(36).slice(2, 7)}`,
      playerId: player.id,
      playerName: player.name,
      teamColor,
      emoji,
      timestamp: now,
    };

    this.server.to(masterRoom(code)).emit(ServerEvents.REACTION_RECEIVED, payload);
    return { ok: true };
  }

  private detach(client: Socket, clientId: string, nextCode?: string) {
    const previous = this.registry.get(clientId);
    if (!previous || previous.gameCode === nextCode) {
      return;
    }

    client.leave(this.room(previous.gameCode));
    client.leave(masterRoom(previous.gameCode));
    this.registry.cancelDisconnect(clientId);
    if (previous.role === "player") {
      this.gameSessionManager.removePlayer(previous.gameCode, clientId);
      this.server.to(this.room(previous.gameCode)).emit(ServerEvents.PLAYER_LEFT, {
        playerId: clientId,
      });
      this.emitPlayers(previous.gameCode);
    }
    this.registry.forget(clientId);
  }

  private emitPlayers(code: string) {
    const game = this.gameSessionManager.getGame(code);
    if (!game) return;
    this.server.to(this.room(code)).emit(ServerEvents.PLAYERS_UPDATED, {
      players: game.players,
    });
  }

  private settingsOf(game: GameSession) {
    return {
      totalRounds: game.totalRounds,
      roundDurationSec: game.roundDurationSec,
      gameMode: game.gameMode,
      teams: game.teams,
      artistBonusEnabled: game.artistBonusEnabled,
      difficultyBonusEnabled: game.difficultyBonusEnabled,
      audioDistortionEnabled: game.audioDistortionEnabled,
      mashupEnabled: game.mashupEnabled,
      eliminationEnabled: game.eliminationEnabled,
      yearModeEnabled: game.yearModeEnabled,
      timelineEnabled: game.timelineEnabled,
      typoToleranceEnabled: game.typoToleranceEnabled,
    };
  }

  private buildSync(game: GameSession, clientId: string): GameSyncPayload {
    const elapsed =
      game.roundStartTime > 0
        ? Math.floor(Date.now() / 1000) - game.roundStartTime
        : 0;
    const playing = game.state === GameState.PLAYING;
    const revealTrack =
      game.masterId === clientId ||
      game.state === GameState.RESULTS ||
      game.state === GameState.FINISHED;
    const track = game.getCurrentTrack();
    const mashupTrack = game.getCurrentMashupTrack();

    return {
      code: game.code,
      masterId: game.masterId,
      state: game.state,
      players: game.players,
      currentRound: game.currentRound,
      totalRounds: game.totalRounds,
      roundDurationSec: game.roundDurationSec,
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
      timelineTracks: game.timelineEnabled
        ? game.getCurrentTimelineTracks().map((t) => {
            if (revealTrack) return t as SyncTrack;
            const { year: _year, ...rest } = t;
            return rest as SyncTrack;
          })
        : undefined,
      eliminatedPlayers: Array.from(game.eliminatedPlayers),
      eliminatedTeams: Array.from(game.eliminatedTeams),
      correctPlayers: Array.from(game.correctPlayersForCurrentRound),
      correctTeams: Array.from(game.correctTeamsForCurrentRound),
      bonusPlayers: Array.from(game.bonusPlayersForCurrentRound),
      bonusTeams: Array.from(game.bonusTeamsForCurrentRound),
      mashupFoundByPlayer: game.mashupFoundCounts(),
      mashupFoundByTeam: game.mashupTeamFoundCounts(),
      mashupBonusByPlayer: game.mashupBonusCounts(),
      mashupBonusByTeam: game.mashupTeamBonusCounts(),
      songsRequired: game.mashupEnabled ? game.mashupSlotCount() : 1,
      playerName: game.players.find((player) => player.id === clientId)?.name,
      secondsLeft: playing ? Math.max(0, game.roundDurationSec - elapsed) : null,
      track: revealTrack && track ? (track as SyncTrack) : null,
      audioOffset: playing && game.masterId === clientId ? game.playbackStartSec + elapsed : null,
      mashupTrack: revealTrack && mashupTrack ? (mashupTrack as SyncTrack) : null,
      mashupAudioOffset:
        playing && game.masterId === clientId && mashupTrack
          ? game.mashupPlaybackStartSec + elapsed
          : null,
      hostStats: game.masterId === clientId ? game.buildHostStats() : undefined,
    };
  }

  private fail(
    client: Socket,
    code: GameErrorPayload["code"],
    message: string,
    event: string,
  ): SocketAck {
    const error: GameErrorPayload = { code, message, event };
    client.emit(ServerEvents.ERROR, error);
    return { ok: false, error };
  }

  private room(code: string) {
    return `game:${code}`;
  }
}
