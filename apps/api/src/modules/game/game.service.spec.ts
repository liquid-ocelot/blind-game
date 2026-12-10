import { GameService, calculateAudioStartTime } from './game.service';
import { GameSessionManager } from './game-session.manager';
import { MusicService } from './music.service';
import { GameState } from './game-state';
import { ServerEvents, GameMode, DEFAULT_TEAMS } from '@blindtest/shared';
import { Socket } from 'socket.io';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

describe('GameService', () => {
  let service: GameService;
  let sessionManager: GameSessionManager;
  let musicService: MusicService;

  beforeEach(() => {
    sessionManager = new GameSessionManager();
    musicService = new MusicService();
    service = new GameService(sessionManager, musicService);
  });

  describe('verifyAnswer with accents removal', () => {
    it('should validate answer when title has accents and player writes without accents', () => {
      const code = sessionManager.createGame('master-1');
      const game = sessionManager.getGame(code)!;
      game.state = GameState.PLAYING;
      game.currentRound = 1;
      game.tracks = [
        {
          id: '1',
          name: 'hélène.mp3',
          title: 'Hélène',
          url: 'http://test/helene.mp3',
        },
      ];
      game.players = [{ id: 'client-1', name: 'Alice', isHost: false, score: 0 }];

      const mockClient = {
        id: 'client-1',
        emit: jest.fn(),
      } as unknown as Socket;

      service.verifyAnswer(code, 'helene', mockClient);

      expect(mockClient.emit).toHaveBeenCalledWith(
        ServerEvents.VALID_ANSWER,
        expect.objectContaining({
          newScore: expect.any(Number),
        }),
      );
      expect(game.hasPlayerAnsweredCorrectly('client-1')).toBe(true);
    });

    it('should validate answer when title has no accents and player writes with accents', () => {
      const code = sessionManager.createGame('master-1');
      const game = sessionManager.getGame(code)!;
      game.state = GameState.PLAYING;
      game.currentRound = 1;
      game.tracks = [
        {
          id: '1',
          name: 'deja-vu.mp3',
          title: 'Deja vu',
          url: 'http://test/deja-vu.mp3',
        },
      ];
      game.players = [{ id: 'client-1', name: 'Alice', isHost: false, score: 0 }];

      const mockClient = {
        id: 'client-1',
        emit: jest.fn(),
      } as unknown as Socket;

      service.verifyAnswer(code, 'Déjà vu', mockClient);

      expect(mockClient.emit).toHaveBeenCalledWith(
        ServerEvents.VALID_ANSWER,
        expect.objectContaining({
          newScore: expect.any(Number),
        }),
      );
      expect(game.hasPlayerAnsweredCorrectly('client-1')).toBe(true);
    });

    it('should reject incorrect answers', () => {
      const code = sessionManager.createGame('master-1');
      const game = sessionManager.getGame(code)!;
      game.state = GameState.PLAYING;
      game.currentRound = 1;
      game.tracks = [
        {
          id: '1',
          name: 'hélène.mp3',
          title: 'Hélène',
          url: 'http://test/helene.mp3',
        },
      ];
      game.players = [{ id: 'client-1', name: 'Alice', isHost: false, score: 0 }];

      const mockClient = {
        id: 'client-1',
        emit: jest.fn(),
      } as unknown as Socket;

      service.verifyAnswer(code, 'bonjour', mockClient);

      expect(mockClient.emit).not.toHaveBeenCalled();
      expect(game.hasPlayerAnsweredCorrectly('client-1')).toBe(false);
    });
  });

  describe('updateRoomSettings and totalRounds configuration', () => {
    it('should allow master to change rounds between 5 and 20', () => {
      const code = sessionManager.createGame('master-1');
      const game = sessionManager.getGame(code)!;
      expect(game.totalRounds).toBe(5);

      const updated = service.updateRoomSettings(code, { totalRounds: 12 }, 'master-1');
      expect(updated).not.toBeNull();
      expect(game.totalRounds).toBe(12);
    });

    it('should clamp rounds to minimum 5 and maximum 20', () => {
      const code = sessionManager.createGame('master-1');
      const game = sessionManager.getGame(code)!;

      service.updateRoomSettings(code, { totalRounds: 2 }, 'master-1');
      expect(game.totalRounds).toBe(5);

      service.updateRoomSettings(code, { totalRounds: 25 }, 'master-1');
      expect(game.totalRounds).toBe(20);
    });

    it('should reject updates from non-master clients', () => {
      const code = sessionManager.createGame('master-1');
      const game = sessionManager.getGame(code)!;

      const result = service.updateRoomSettings(code, { totalRounds: 10 }, 'other-client');
      expect(result).toBeNull();
      expect(game.totalRounds).toBe(5);
    });

    it('should reject updates while the game is running', () => {
      for (const state of [GameState.COUNTDOWN, GameState.PLAYING, GameState.RESULTS]) {
        const code = sessionManager.createGame('master-1');
        const game = sessionManager.getGame(code)!;
        game.state = state;

        const result = service.updateRoomSettings(code, { totalRounds: 10 }, 'master-1');
        expect(result).toBeNull();
        expect(game.totalRounds).toBe(5);
      }
    });

    it('should allow master to change settings once the game is finished', () => {
      const code = sessionManager.createGame('master-1');
      const game = sessionManager.getGame(code)!;
      game.state = GameState.FINISHED;

      const result = service.updateRoomSettings(
        code,
        { totalRounds: 10, gameMode: GameMode.TEAM, artistBonusEnabled: true },
        'master-1',
      );

      expect(result).not.toBeNull();
      expect(game.totalRounds).toBe(10);
      expect(game.gameMode).toBe(GameMode.TEAM);
      expect(game.artistBonusEnabled).toBe(true);
    });

    it('should keep final scores until the next game is launched', () => {
      const code = sessionManager.createGame('master-1');
      const game = sessionManager.getGame(code)!;
      game.players = [{ id: 'p1', name: 'Alex', score: 240 }];
      game.state = GameState.FINISHED;

      service.updateRoomSettings(code, { totalRounds: 8 }, 'master-1');

      expect(game.players[0].score).toBe(240);
    });

    it('should still reject non-master updates once the game is finished', () => {
      const code = sessionManager.createGame('master-1');
      const game = sessionManager.getGame(code)!;
      game.state = GameState.FINISHED;

      expect(service.updateRoomSettings(code, { totalRounds: 10 }, 'p1')).toBeNull();
      expect(game.totalRounds).toBe(5);
    });
  });

  describe('Team Mode configuration and behavior', () => {
    it('should allow master to enable team mode and configure teams', () => {
      const code = sessionManager.createGame('master-1');
      const game = sessionManager.getGame(code)!;
      expect(game.gameMode).toBe(GameMode.SOLO);

      const customTeams = [
        { id: 'team-red', name: 'Les Faucons', color: '#EF4444' },
        { id: 'team-blue', name: 'Les Aigles', color: '#3B82F6' },
        { id: 'team-green', name: 'Les Loups', color: '#10B981' },
      ];

      const updated = service.updateRoomSettings(
        code,
        {
          gameMode: GameMode.TEAM,
          teams: customTeams,
        },
        'master-1',
      );

      expect(updated).not.toBeNull();
      expect(game.gameMode).toBe(GameMode.TEAM);
      expect(game.teams.length).toBe(3);
      expect(game.teams[0].name).toBe('Les Faucons');
    });

    it('should allow players to select team in lobby', () => {
      const code = sessionManager.createGame('master-1');
      sessionManager.addPlayer(code, { id: 'p1', name: 'Alex', score: 0 });
      sessionManager.addPlayer(code, { id: 'p2', name: 'Bob', score: 0 });

      service.updateRoomSettings(code, { gameMode: GameMode.TEAM }, 'master-1');

      const updatedP1 = service.selectTeam(code, 'p1', 'team-red');
      expect(updatedP1).not.toBeNull();
      expect(updatedP1?.teamId).toBe('team-red');

      const updatedP2 = service.selectTeam(code, 'p2', 'team-blue');
      expect(updatedP2).not.toBeNull();
      expect(updatedP2?.teamId).toBe('team-blue');
    });

    it('should allow players to change team once the game is finished, but not while playing', () => {
      const code = sessionManager.createGame('master-1');
      const game = sessionManager.getGame(code)!;
      game.gameMode = GameMode.TEAM;
      game.teams = DEFAULT_TEAMS.slice(0, 2);
      sessionManager.addPlayer(code, { id: 'p1', name: 'Alex', score: 0 });

      game.state = GameState.PLAYING;
      expect(service.selectTeam(code, 'p1', 'team-red')).toBeNull();

      game.state = GameState.FINISHED;
      expect(service.selectTeam(code, 'p1', 'team-red')?.teamId).toBe('team-red');
    });

    it('should auto-assign unassigned players when game starts in team mode', () => {
      const code = sessionManager.createGame('master-1');
      const game = sessionManager.getGame(code)!;
      game.gameMode = GameMode.TEAM;
      game.teams = DEFAULT_TEAMS.slice(0, 2);

      sessionManager.addPlayer(code, { id: 'p1', name: 'Alice', score: 0 });
      sessionManager.addPlayer(code, { id: 'p2', name: 'Bob', score: 0 });
      sessionManager.addPlayer(code, { id: 'p3', name: 'Charlie', score: 0, teamId: 'team-red' });

      game.autoAssignTeams();

      const p1 = game.players.find((p) => p.id === 'p1');
      const p2 = game.players.find((p) => p.id === 'p2');
      const p3 = game.players.find((p) => p.id === 'p3');

      expect(p3?.teamId).toBe('team-red');
      // P1 & P2 should be balanced
      expect(p1?.teamId).toBeDefined();
      expect(p2?.teamId).toBeDefined();
      expect(['team-red', 'team-blue']).toContain(p1?.teamId);
      expect(['team-red', 'team-blue']).toContain(p2?.teamId);
    });

    it('should aggregate team scores correctly when players score points', () => {
      const code = sessionManager.createGame('master-1');
      const game = sessionManager.getGame(code)!;
      game.state = GameState.PLAYING;
      game.currentRound = 1;
      game.gameMode = GameMode.TEAM;
      game.tracks = [
        {
          id: '1',
          name: 'track.mp3',
          title: 'Star Wars',
          url: 'http://test/track.mp3',
        },
      ];
      game.players = [
        { id: 'p1', name: 'Alice', teamId: 'team-red', score: 50 },
        { id: 'p2', name: 'Bob', teamId: 'team-red', score: 30 },
        { id: 'p3', name: 'Charlie', teamId: 'team-blue', score: 40 },
      ];

      const teamScores = game.getTeamScores();
      const redTeam = teamScores.find((t) => t.id === 'team-red');
      const blueTeam = teamScores.find((t) => t.id === 'team-blue');

      expect(redTeam?.score).toBe(80);
      expect(blueTeam?.score).toBe(40);
    });

    it('should only allow ONE correct answer per team per round in team mode', () => {
      const code = sessionManager.createGame('master-1');
      const game = sessionManager.getGame(code)!;
      game.state = GameState.PLAYING;
      game.currentRound = 1;
      game.gameMode = GameMode.TEAM;
      game.teams = DEFAULT_TEAMS.slice(0, 2);
      game.tracks = [
        {
          id: '1',
          name: 'track.mp3',
          title: 'Star Wars',
          url: 'http://test/track.mp3',
        },
      ];
      game.players = [
        { id: 'p1', name: 'Alice', teamId: 'team-red', score: 0 },
        { id: 'p2', name: 'Bob', teamId: 'team-red', score: 0 },
        { id: 'p3', name: 'Charlie', teamId: 'team-blue', score: 0 },
      ];

      const client1 = { id: 'p1', emit: jest.fn() } as unknown as Socket;
      const client2 = { id: 'p2', emit: jest.fn() } as unknown as Socket;
      const client3 = { id: 'p3', emit: jest.fn() } as unknown as Socket;

      // 1. Premier joueur de l'équipe rouge répond correctement
      service.verifyAnswer(code, 'Star Wars', client1);
      expect(client1.emit).toHaveBeenCalledWith(
        ServerEvents.VALID_ANSWER,
        expect.objectContaining({
          newScore: expect.any(Number),
          teamId: 'team-red',
        }),
      );
      expect(game.hasPlayerAnsweredCorrectly('p1')).toBe(true);
      expect(game.hasTeamAnsweredCorrectly('team-red')).toBe(true);
      expect(game.canPlayerAnswer('p1')).toBe(false);
      expect(game.canPlayerAnswer('p2')).toBe(false); // Coéquipier bloqué

      // 2. Deuxième joueur de l'équipe rouge tente de répondre
      service.verifyAnswer(code, 'Star Wars', client2);
      expect(client2.emit).not.toHaveBeenCalled();
      const p2 = game.players.find((p) => p.id === 'p2');
      expect(p2?.score).toBe(0);
      expect(game.hasPlayerAnsweredCorrectly('p2')).toBe(false);

      // 3. Joueur de l'équipe bleue peut répondre
      expect(game.canPlayerAnswer('p3')).toBe(true);
      service.verifyAnswer(code, 'Star Wars', client3);
      expect(client3.emit).toHaveBeenCalledWith(
        ServerEvents.VALID_ANSWER,
        expect.objectContaining({
          newScore: expect.any(Number),
          teamId: 'team-blue',
        }),
      );
      expect(game.hasTeamAnsweredCorrectly('team-blue')).toBe(true);

      // 4. Toutes les équipes actives ont répondu -> haveAllPlayersAnswered est vrai
      expect(game.haveAllPlayersAnswered()).toBe(true);
    });
  });

  describe('calculateAudioStartTime', () => {
    it('should return a start time between 13 and (duration - 40)', () => {
      const duration = 200; // maxStartTime = 160
      for (let i = 0; i < 100; i++) {
        const startTime = calculateAudioStartTime(duration);
        expect(startTime).toBeGreaterThanOrEqual(13);
        expect(startTime).toBeLessThanOrEqual(160);
      }
    });

    it('should return 13 when music duration is short (<= 53 seconds)', () => {
      const duration = 50;
      const startTime = calculateAudioStartTime(duration);
      expect(startTime).toBe(13);
    });

    it('should use default duration of 180s when undefined (interval [13, 140])', () => {
      for (let i = 0; i < 50; i++) {
        const startTime = calculateAudioStartTime(undefined);
        expect(startTime).toBeGreaterThanOrEqual(13);
        expect(startTime).toBeLessThanOrEqual(140);
      }
    });

    it('should pick one of the startTimes if provided', () => {
      const startTimes = [25, 45, 90];
      for (let i = 0; i < 50; i++) {
        const startTime = calculateAudioStartTime(180, startTimes);
        expect(startTimes).toContain(startTime);
      }
    });
  });

  describe('MusicService metadata directory and files', () => {
    let tmpDir: string;

    beforeEach(() => {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-test-'));
    });

    afterEach(() => {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it('should create metadata directory and txt files with author (line 1) and start times (line 2)', () => {
      // Créer de faux fichiers musicaux dont un avec "Artiste - Titre"
      fs.writeFileSync(path.join(tmpDir, 'Daft Punk - One More Time.mp3'), 'fake-audio');
      fs.writeFileSync(path.join(tmpDir, 'chanson2.wav'), 'fake-audio');

      const customMusicService = new MusicService();
      (customMusicService as any).musicDir = tmpDir;

      customMusicService.ensureMetadataFiles();

      const metadataDir = path.join(tmpDir, 'metadata');
      expect(fs.existsSync(metadataDir)).toBe(true);

      const daftPunkTxt = path.join(metadataDir, 'Daft Punk - One More Time.txt');
      expect(fs.existsSync(daftPunkTxt)).toBe(true);
      const daftPunkContent = fs.readFileSync(daftPunkTxt, 'utf-8');
      const daftPunkLines = daftPunkContent.split(/\r?\n/);
      expect(daftPunkLines[0].trim()).toBe('Daft Punk');
      expect(daftPunkLines[1].trim()).toBeTruthy();

      const chanson2Txt = path.join(metadataDir, 'chanson2.txt');
      expect(fs.existsSync(chanson2Txt)).toBe(true);
      const chanson2Content = fs.readFileSync(chanson2Txt, 'utf-8');
      const chanson2Lines = chanson2Content.split(/\r?\n/);
      expect(chanson2Lines[0].trim()).toBe('Artiste Inconnu');
      expect(chanson2Lines[1].trim()).toBeTruthy();
    });

    it('should read metadata author and start times correctly and support mm:ss format', () => {
      fs.writeFileSync(path.join(tmpDir, 'Queen - Bohemian Rhapsody.mp3'), 'fake-audio');
      const metadataDir = path.join(tmpDir, 'metadata');
      fs.mkdirSync(metadataDir, { recursive: true });
      fs.writeFileSync(
        path.join(metadataDir, 'Queen - Bohemian Rhapsody.txt'),
        'Queen\n13, 0:45, 1:30\n',
        'utf-8',
      );

      const customMusicService = new MusicService();
      (customMusicService as any).musicDir = tmpDir;

      const metadata = customMusicService.readTrackMetadata('Queen - Bohemian Rhapsody', 'Queen - Bohemian Rhapsody.mp3');
      expect(metadata.author).toBe('Queen');
      expect(metadata.startTimes).toEqual([13, 45, 90]);

      const tracks = customMusicService.getAvailableTracks();
      expect(tracks.length).toBe(1);
      expect(tracks[0].author).toBe('Queen');
      expect(tracks[0].startTimes).toEqual([13, 45, 90]);
    });

    it('should not overwrite existing txt metadata files', () => {
      fs.writeFileSync(path.join(tmpDir, 'chanson.mp3'), 'fake-audio');
      const metadataDir = path.join(tmpDir, 'metadata');
      fs.mkdirSync(metadataDir, { recursive: true });
      fs.writeFileSync(
        path.join(metadataDir, 'chanson.txt'),
        'Artiste Personnalisé\n25, 50\n',
        'utf-8',
      );

      const customMusicService = new MusicService();
      (customMusicService as any).musicDir = tmpDir;

      customMusicService.ensureMetadataFiles();

      const content = fs.readFileSync(
        path.join(metadataDir, 'chanson.txt'),
        'utf-8',
      );
      expect(content).toBe('Artiste Personnalisé\n25, 50\n');
    });
  });

  describe('Artist Bonus Option', () => {
    it('should configure artistBonusEnabled via updateRoomSettings', () => {
      const code = service.createGame('master-1');
      let game = service.getGame(code)!;
      expect(game.artistBonusEnabled).toBe(false);

      game = service.updateRoomSettings(
        code,
        { artistBonusEnabled: true },
        'master-1',
      )!;
      expect(game.artistBonusEnabled).toBe(true);

      game = service.updateRoomSettings(
        code,
        { artistBonusEnabled: false },
        'master-1',
      )!;
      expect(game.artistBonusEnabled).toBe(false);
    });

    it('should allow player to guess title then guess artist for bonus points in solo mode', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;
      game.artistBonusEnabled = true;

      const client = { id: 'player-1', emit: jest.fn() } as unknown as Socket;
      game.players = [{ id: 'player-1', name: 'Alice', teamId: null, score: 0 }];
      game.state = GameState.PLAYING;
      game.currentRound = 1;
      game.roundStartTime = Math.floor(Date.now() / 1000);
      game.tracks = [
        {
          id: '1',
          filename: 'queen.mp3',
          title: 'Bohemian Rhapsody',
          author: 'Queen',
          url: '/music/queen.mp3',
        },
      ];

      // 1. Tenter l'artiste en premier alors que le bonus artiste est activé -> ignoré pour la réponse principale
      service.verifyAnswer(code, 'Queen', client);
      expect(client.emit).not.toHaveBeenCalledWith(ServerEvents.VALID_ANSWER, expect.anything());
      expect(game.hasPlayerAnsweredCorrectly('player-1')).toBe(false);

      // 2. Répondre avec le titre du morceau -> validé pour la réponse principale
      service.verifyAnswer(code, 'Bohemian Rhapsody', client);
      expect(client.emit).toHaveBeenCalledWith(
        ServerEvents.VALID_ANSWER,
        expect.objectContaining({
          newScore: expect.any(Number),
          artistBonusEnabled: true,
        }),
      );
      expect(game.hasPlayerAnsweredCorrectly('player-1')).toBe(true);
      expect(game.hasPlayerAnsweredBonus('player-1')).toBe(false);

      const scoreAfterTitle = game.players[0].score!;
      expect(scoreAfterTitle).toBeGreaterThan(0);

      // 3. Répondre avec l'artiste pour le bonus -> validé pour +50 points bonus
      service.verifyAnswer(code, 'Queen', client);
      expect(client.emit).toHaveBeenCalledWith(
        ServerEvents.BONUS_VALID_ANSWER,
        expect.objectContaining({
          newScore: scoreAfterTitle + 50,
          bonusPoints: 50,
        }),
      );
      expect(game.hasPlayerAnsweredBonus('player-1')).toBe(true);
      expect(game.players[0].score).toBe(scoreAfterTitle + 50);

      // 4. Une seconde réponse pour le bonus ne donne pas de points supplémentaires
      const emitCount = (client.emit as jest.Mock).mock.calls.length;
      service.verifyAnswer(code, 'Queen', client);
      expect((client.emit as jest.Mock).mock.calls.length).toBe(emitCount);
      expect(game.players[0].score).toBe(scoreAfterTitle + 50);
    });

    it('should allow 1 artist bonus per team in team mode', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;
      game.gameMode = GameMode.TEAM;
      game.artistBonusEnabled = true;

      const clientAlice = { id: 'p-1', emit: jest.fn() } as unknown as Socket;
      const clientBob = { id: 'p-2', emit: jest.fn() } as unknown as Socket;

      game.players = [
        { id: 'p-1', name: 'Alice', teamId: 'team-red', score: 0 },
        { id: 'p-2', name: 'Bob', teamId: 'team-red', score: 0 },
      ];
      game.teams = [{ id: 'team-red', name: 'Équipe Rouge', color: '#EF4444', score: 0 }];
      game.state = GameState.PLAYING;
      game.currentRound = 1;
      game.roundStartTime = Math.floor(Date.now() / 1000);
      game.tracks = [
        {
          id: '1',
          filename: 'daft.mp3',
          title: 'Get Lucky',
          author: 'Daft Punk',
          url: '/music/daft.mp3',
        },
      ];

      // Alice trouve le titre pour l'équipe rouge
      service.verifyAnswer(code, 'Get Lucky', clientAlice);
      expect(game.hasTeamAnsweredCorrectly('team-red')).toBe(true);
      expect(game.hasPlayerAnsweredCorrectly('p-1')).toBe(true);
      const teamScoreAfterTitle = game.getTeamScores()[0].score;

      // Bob trouve l'artiste pour le bonus d'équipe (+50 pts)
      service.verifyAnswer(code, 'Daft Punk', clientBob);
      expect(clientBob.emit).toHaveBeenCalledWith(
        ServerEvents.BONUS_VALID_ANSWER,
        expect.objectContaining({
          newScore: 50,
          bonusPoints: 50,
        }),
      );
      expect(game.hasTeamAnsweredBonus('team-red')).toBe(true);
      expect(game.getTeamScores()[0].score).toBe(teamScoreAfterTitle! + 50);

      // Alice tente de re-soumettre le bonus -> refusé car l'équipe a déjà le bonus
      const emitCountAlice = (clientAlice.emit as jest.Mock).mock.calls.length;
      service.verifyAnswer(code, 'Daft Punk', clientAlice);
      expect((clientAlice.emit as jest.Mock).mock.calls.length).toBe(emitCountAlice);
    });

    it('should check haveAllPlayersAnswered correctly with artistBonusEnabled', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;
      game.artistBonusEnabled = true;

      const client1 = { id: 'p-1', emit: jest.fn() } as unknown as Socket;
      const client2 = { id: 'p-2', emit: jest.fn() } as unknown as Socket;

      game.players = [
        { id: 'p-1', name: 'Alice', teamId: null, score: 0 },
        { id: 'p-2', name: 'Bob', teamId: null, score: 0 },
      ];
      game.state = GameState.PLAYING;
      game.currentRound = 1;
      game.roundStartTime = Math.floor(Date.now() / 1000);
      game.tracks = [
        {
          id: '1',
          filename: 'queen.mp3',
          title: 'Radio Ga Ga',
          author: 'Queen',
          url: '/music/queen.mp3',
        },
      ];

      // Alice & Bob répondent au titre
      service.verifyAnswer(code, 'Radio Ga Ga', client1);
      service.verifyAnswer(code, 'Radio Ga Ga', client2);

      // Tous ont répondu au titre mais pas au bonus -> haveAllPlayersAnswered est false
      expect(game.haveAllPlayersAnswered()).toBe(false);

      // Alice répond au bonus
      service.verifyAnswer(code, 'Queen', client1);
      expect(game.haveAllPlayersAnswered()).toBe(false);

      // Bob répond au bonus -> tout le monde a répondu titre + bonus -> true
      service.verifyAnswer(code, 'Queen', client2);
      expect(game.haveAllPlayersAnswered()).toBe(true);
    });
  });

  describe('Track difficulty metadata (line 3)', () => {
    let tmpDir: string;
    let metadataDir: string;
    let music: MusicService;

    beforeEach(() => {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-difficulty-'));
      metadataDir = path.join(tmpDir, 'metadata');
      fs.mkdirSync(metadataDir, { recursive: true });
      music = new MusicService();
      (music as any).musicDir = tmpDir;
    });

    afterEach(() => {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    const writeTrack = (name: string, metadata?: string) => {
      fs.writeFileSync(path.join(tmpDir, `${name}.mp3`), 'fake-audio');
      if (metadata !== undefined) {
        fs.writeFileSync(path.join(metadataDir, `${name}.txt`), metadata, 'utf-8');
      }
    };

    const difficultyOf = (name: string) =>
      music.getAvailableTracks().find((t) => t.title === name)?.difficulty;

    it('reads easy, normal and hard from the third line', () => {
      writeTrack('facile', 'Artiste\n13, 30\neasy\n');
      writeTrack('moyenne', 'Artiste\n13, 30\nnormal\n');
      writeTrack('dure', 'Artiste\n13, 30\nhard\n');

      expect(difficultyOf('facile')).toBe('easy');
      expect(difficultyOf('moyenne')).toBe('normal');
      expect(difficultyOf('dure')).toBe('hard');
    });

    it('ignores case and surrounding spaces', () => {
      writeTrack('dure', 'Artiste\n13, 30\n  HARD \n');
      expect(difficultyOf('dure')).toBe('hard');
    });

    it('defaults to normal when the third line is empty, missing or unknown', () => {
      writeTrack('vide', 'Artiste\n13, 30\n\n');
      writeTrack('absente', 'Artiste\n13, 30\n');
      writeTrack('inconnue', 'Artiste\n13, 30\nextreme\n');
      writeTrack('sans-fichier');

      expect(difficultyOf('vide')).toBe('normal');
      expect(difficultyOf('absente')).toBe('normal');
      expect(difficultyOf('inconnue')).toBe('normal');
      expect(difficultyOf('sans-fichier')).toBe('normal');
    });

    it('writes "normal" as the third line of generated metadata files', () => {
      fs.writeFileSync(path.join(tmpDir, 'nouveau.mp3'), 'fake-audio');
      music.ensureMetadataFiles();

      const lines = fs
        .readFileSync(path.join(metadataDir, 'nouveau.txt'), 'utf-8')
        .split(/\r?\n/);
      expect(lines[2]).toBe('normal');
    });
  });

  describe('Difficulty Bonus Option', () => {
    const startRound = (
      difficulty: 'easy' | 'normal' | 'hard' | undefined,
      difficultyBonusEnabled: boolean,
    ) => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;
      game.difficultyBonusEnabled = difficultyBonusEnabled;
      game.players = [{ id: 'player-1', name: 'Alice', teamId: null, score: 0 }];
      game.state = GameState.PLAYING;
      game.currentRound = 1;
      game.roundStartTime = Math.floor(Date.now() / 1000);
      game.tracks = [
        {
          id: '1',
          filename: 'song.mp3',
          title: 'Song',
          author: 'Band',
          url: '/music/song.mp3',
          difficulty,
        },
      ];
      const client = { id: 'player-1', emit: jest.fn() } as unknown as Socket;
      service.verifyAnswer(code, 'Song', client);
      return { game, client };
    };

    it('is disabled by default and configurable via updateRoomSettings', () => {
      const code = service.createGame('master-1');
      let game = service.getGame(code)!;
      expect(game.difficultyBonusEnabled).toBe(false);

      game = service.updateRoomSettings(code, { difficultyBonusEnabled: true }, 'master-1')!;
      expect(game.difficultyBonusEnabled).toBe(true);

      game = service.updateRoomSettings(code, { difficultyBonusEnabled: false }, 'master-1')!;
      expect(game.difficultyBonusEnabled).toBe(false);
    });

    it('refuses the setting from a non-host', () => {
      const code = service.createGame('master-1');
      expect(service.updateRoomSettings(code, { difficultyBonusEnabled: true }, 'intrus')).toBeNull();
      expect(service.getGame(code)!.difficultyBonusEnabled).toBe(false);
    });

    it('adds the bonus points on a hard track when enabled', () => {
      const { game, client } = startRound('hard', true);

      expect(client.emit).toHaveBeenCalledWith(
        ServerEvents.VALID_ANSWER,
        expect.objectContaining({ newScore: 150, difficultyBonus: 50 }),
      );
      expect(game.players[0].score).toBe(150);
    });

    it.each(['easy', 'normal', undefined] as const)(
      'gives no bonus on a %s track even when enabled',
      (difficulty) => {
        const { game, client } = startRound(difficulty, true);

        expect(client.emit).toHaveBeenCalledWith(
          ServerEvents.VALID_ANSWER,
          expect.objectContaining({ newScore: 100, difficultyBonus: 0 }),
        );
        expect(game.players[0].score).toBe(100);
      },
    );

    it('gives no bonus on a hard track when the option is disabled', () => {
      const { game, client } = startRound('hard', false);

      expect(client.emit).toHaveBeenCalledWith(
        ServerEvents.VALID_ANSWER,
        expect.objectContaining({ newScore: 100, difficultyBonus: 0 }),
      );
      expect(game.players[0].score).toBe(100);
    });
  });

  describe('Audio Distortion Option', () => {
    it('is disabled by default and configurable via updateRoomSettings', () => {
      const code = service.createGame('master-1');
      let game = service.getGame(code)!;
      expect(game.audioDistortionEnabled).toBe(false);

      game = service.updateRoomSettings(code, { audioDistortionEnabled: true }, 'master-1')!;
      expect(game.audioDistortionEnabled).toBe(true);

      game = service.updateRoomSettings(code, { audioDistortionEnabled: false }, 'master-1')!;
      expect(game.audioDistortionEnabled).toBe(false);
    });

    it('does not change when another setting is updated', () => {
      const code = service.createGame('master-1');
      service.updateRoomSettings(code, { audioDistortionEnabled: true }, 'master-1');

      const game = service.updateRoomSettings(code, { totalRounds: 10 }, 'master-1')!;
      expect(game.audioDistortionEnabled).toBe(true);
    });

    it('refuses the setting from a non-host and once the game has started', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;

      expect(service.updateRoomSettings(code, { audioDistortionEnabled: true }, 'intrus')).toBeNull();
      expect(game.audioDistortionEnabled).toBe(false);

      game.state = GameState.PLAYING;
      expect(service.updateRoomSettings(code, { audioDistortionEnabled: true }, 'master-1')).toBeNull();
      expect(game.audioDistortionEnabled).toBe(false);
    });
  });

  describe('Room track history and replay non-duplication', () => {
    const mockTracks = [
      { id: '1', filename: 'song1.mp3', title: 'Song 1', url: '/music/song1.mp3' },
      { id: '2', filename: 'song2.mp3', title: 'Song 2', url: '/music/song2.mp3' },
      { id: '3', filename: 'song3.mp3', title: 'Song 3', url: '/music/song3.mp3' },
      { id: '4', filename: 'song4.mp3', title: 'Song 4', url: '/music/song4.mp3' },
      { id: '5', filename: 'song5.mp3', title: 'Song 5', url: '/music/song5.mp3' },
      { id: '6', filename: 'song6.mp3', title: 'Song 6', url: '/music/song6.mp3' },
      { id: '7', filename: 'song7.mp3', title: 'Song 7', url: '/music/song7.mp3' },
      { id: '8', filename: 'song8.mp3', title: 'Song 8', url: '/music/song8.mp3' },
      { id: '9', filename: 'song9.mp3', title: 'Song 9', url: '/music/song9.mp3' },
      { id: '10', filename: 'song10.mp3', title: 'Song 10', url: '/music/song10.mp3' },
    ];

    it('should not replay tracks already played in the same room when relaunching a game', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;

      // 1ère partie : 5 manches sur un catalogue de 10 morceaux
      const game1Tracks = service.selectTracksForGame(mockTracks, 5, game);
      expect(game1Tracks.length).toBe(5);

      const game1TrackIds = game1Tracks.map((t) => service.getTrackIdentifier(t));
      for (const id of game1TrackIds) {
        expect(game.hasTrackBeenPlayed(id)).toBe(true);
      }

      // Réinitialisation de la partie pour relance dans la même room (resetGame)
      game.resetGame();
      // L'historique des morceaux joués doit être conservé
      expect(game.playedTrackIds.size).toBe(5);

      // 2ème partie : 5 manches
      const game2Tracks = service.selectTracksForGame(mockTracks, 5, game);
      expect(game2Tracks.length).toBe(5);

      const game2TrackIds = game2Tracks.map((t) => service.getTrackIdentifier(t));

      // Vérification : aucun morceau de la 1ère partie ne doit être dans la 2ème partie
      for (const id of game2TrackIds) {
        expect(game1TrackIds).not.toContain(id);
      }

      // Après la 2ème partie, les 10 morceaux ont été joués
      expect(game.playedTrackIds.size).toBe(10);
    });

    it('should prioritize remaining unplayed tracks when unplayed count < totalRounds', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;

      // 8 morceaux disponibles, 5 manches par partie
      const eightTracks = mockTracks.slice(0, 8);

      // Partie 1 : 5 morceaux joués
      const game1Tracks = service.selectTracksForGame(eightTracks, 5, game);
      expect(game1Tracks.length).toBe(5);
      const game1TrackIds = game1Tracks.map((t) => service.getTrackIdentifier(t));

      // Il reste 3 morceaux non joués (8 - 5 = 3)
      const unplayedBeforeGame2 = eightTracks.filter(
        (t) => !game1TrackIds.includes(service.getTrackIdentifier(t)),
      );
      expect(unplayedBeforeGame2.length).toBe(3);

      game.resetGame();

      // Partie 2 : 5 manches demandées alors qu'il ne reste que 3 morceaux non joués
      const game2Tracks = service.selectTracksForGame(eightTracks, 5, game);
      expect(game2Tracks.length).toBe(5);

      const game2TrackIds = game2Tracks.map((t) => service.getTrackIdentifier(t));

      // Les 3 morceaux non joués DOIVENT TOUS être présents dans la 2ème partie
      for (const unplayedTrack of unplayedBeforeGame2) {
        expect(game2TrackIds).toContain(service.getTrackIdentifier(unplayedTrack));
      }
    });

    it('should reset history and recycle tracks when all catalog has been played in the room', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;

      const fiveTracks = mockTracks.slice(0, 5);

      // Partie 1 : joue les 5 morceaux
      const game1Tracks = service.selectTracksForGame(fiveTracks, 5, game);
      expect(game1Tracks.length).toBe(5);
      expect(game.playedTrackIds.size).toBe(5);

      game.resetGame();

      // Partie 2 : tous les 5 morceaux ont déjà été joués -> réinitialisation automatique du cycle
      const game2Tracks = service.selectTracksForGame(fiveTracks, 5, game);
      expect(game2Tracks.length).toBe(5);
      expect(game.playedTrackIds.size).toBe(5);
    });

    it('should isolate played tracks between different rooms', () => {
      const code1 = service.createGame('master-1');
      const code2 = service.createGame('master-2');
      const game1 = service.getGame(code1)!;
      const game2 = service.getGame(code2)!;

      service.selectTracksForGame(mockTracks, 5, game1);
      expect(game1.playedTrackIds.size).toBe(5);
      expect(game2.playedTrackIds.size).toBe(0);
    });
  });

  describe('Mashup mode', () => {
    function startMashup() {
      const code = sessionManager.createGame('master-1');
      const game = sessionManager.getGame(code)!;
      game.state = GameState.PLAYING;
      game.currentRound = 1;
      game.mashupEnabled = true;
      game.tracks = [
        {
          id: '1',
          filename: 'billie.mp3',
          title: 'Billie Jean',
          author: 'Michael Jackson',
          url: '/music/billie.mp3',
          difficulty: 'normal',
        },
      ];
      game.mashupTracks = [
        {
          id: '2',
          filename: 'africa.mp3',
          title: 'Africa',
          author: 'Toto',
          url: '/music/africa.mp3',
          difficulty: 'hard',
        },
      ];
      game.players = [{ id: 'client-1', name: 'Alice', score: 0 }];
      game.startRound();
      const client = { id: 'client-1', emit: jest.fn() } as unknown as Socket;
      return { code, game, client };
    }

    it('is disabled by default and configurable by the host', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;
      expect(game.mashupEnabled).toBe(false);

      service.updateRoomSettings(code, { mashupEnabled: true }, 'master-1');
      expect(game.mashupEnabled).toBe(true);
      expect(service.updateRoomSettings(code, { mashupEnabled: true }, 'intrus')).toBeNull();
    });

    it('awards points for each song and keeps the round open after the first one', () => {
      const { code, game, client } = startMashup();

      service.verifyAnswer(code, 'Billie Jean', client);
      const afterFirst = game.players[0].score ?? 0;
      expect(afterFirst).toBeGreaterThan(0);
      expect(game.hasPlayerAnsweredCorrectly('client-1')).toBe(false);
      expect(game.mashupFoundCounts()['client-1']).toBe(1);
      expect(game.canPlayerAnswer('client-1')).toBe(true);

      service.verifyAnswer(code, 'Africa', client);
      expect(game.players[0].score).toBeGreaterThan(afterFirst);
      expect(game.hasPlayerAnsweredCorrectly('client-1')).toBe(true);
      expect(game.mashupFoundCounts()['client-1']).toBe(2);
      expect(game.canPlayerAnswer('client-1')).toBe(false);
    });

    it('does not score the same song twice', () => {
      const { code, game, client } = startMashup();

      service.verifyAnswer(code, 'Billie Jean', client);
      const score = game.players[0].score;
      service.verifyAnswer(code, 'Billie Jean', client);

      expect(game.players[0].score).toBe(score);
      expect(client.emit).toHaveBeenCalledTimes(1);
    });

    it('scores both songs when one answer contains the two titles', () => {
      const { code, game, client } = startMashup();

      service.verifyAnswer(code, 'Billie Jean Africa', client);

      expect(game.mashupFoundCounts()['client-1']).toBe(2);
      expect(game.hasPlayerAnsweredCorrectly('client-1')).toBe(true);
      expect(client.emit).toHaveBeenCalledTimes(2);
    });

    it('adds the difficulty bonus of the guessed track only', () => {
      const { code, game, client } = startMashup();
      game.difficultyBonusEnabled = true;

      service.verifyAnswer(code, 'Billie Jean', client);
      expect(client.emit).toHaveBeenCalledWith(
        ServerEvents.VALID_ANSWER,
        expect.objectContaining({ difficultyBonus: 0 }),
      );

      service.verifyAnswer(code, 'Africa', client);
      expect(client.emit).toHaveBeenLastCalledWith(
        ServerEvents.VALID_ANSWER,
        expect.objectContaining({ difficultyBonus: 50 }),
      );
    });

    it('lets a teammate score the song the team has not found yet', () => {
      const { code, game } = startMashup();
      game.gameMode = GameMode.TEAM;
      game.players = [
        { id: 'client-1', name: 'Alice', score: 0, teamId: 'team-red' },
        { id: 'client-2', name: 'Bob', score: 0, teamId: 'team-red' },
      ];
      const alice = { id: 'client-1', emit: jest.fn() } as unknown as Socket;
      const bob = { id: 'client-2', emit: jest.fn() } as unknown as Socket;

      service.verifyAnswer(code, 'Billie Jean', alice);
      service.verifyAnswer(code, 'Billie Jean', bob);
      expect(game.players[1].score).toBe(0);

      service.verifyAnswer(code, 'Africa', bob);
      expect(game.players[1].score).toBeGreaterThan(0);
      expect(game.mashupTeamFoundCounts()['team-red']).toBe(2);
      expect(game.hasTeamAnsweredCorrectly('team-red')).toBe(true);
      expect(game.canPlayerAnswer('client-1')).toBe(false);
    });

    it('ends the round only once every player has found both songs', () => {
      const { code, game, client } = startMashup();
      game.players.push({ id: 'client-2', name: 'Bob', score: 0 });
      const bob = { id: 'client-2', emit: jest.fn() } as unknown as Socket;

      service.verifyAnswer(code, 'Billie Jean', client);
      service.verifyAnswer(code, 'Africa', client);
      expect(game.haveAllPlayersAnswered()).toBe(false);

      service.verifyAnswer(code, 'Africa', bob);
      service.verifyAnswer(code, 'Billie Jean', bob);
      expect(game.haveAllPlayersAnswered()).toBe(true);
    });

    it('scores each artist bonus separately', () => {
      const { code, game, client } = startMashup();
      game.artistBonusEnabled = true;

      service.verifyAnswer(code, 'Michael Jackson', client);
      expect(game.players[0].score).toBe(0);

      service.verifyAnswer(code, 'Billie Jean', client);
      service.verifyAnswer(code, 'Michael Jackson', client);
      expect(game.mashupBonusCounts()['client-1']).toBe(1);
      expect(game.haveAllPlayersAnswered()).toBe(false);

      service.verifyAnswer(code, 'Africa', client);
      service.verifyAnswer(code, 'Toto', client);
      expect(game.mashupBonusCounts()['client-1']).toBe(2);
      expect(game.hasPlayerAnsweredBonus('client-1')).toBe(true);
      expect(game.haveAllPlayersAnswered()).toBe(true);
    });

    it('pairs two different tracks per round', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;
      game.mashupEnabled = true;
      game.totalRounds = 2;

      const catalog = [
        { id: '1', filename: 'a.mp3', title: 'A', url: '/a' },
        { id: '2', filename: 'b.mp3', title: 'B', url: '/b' },
        { id: '3', filename: 'c.mp3', title: 'C', url: '/c' },
        { id: '4', filename: 'd.mp3', title: 'D', url: '/d' },
      ];
      service.assignRoundTracks(game, catalog);

      expect(game.tracks).toHaveLength(2);
      expect(game.mashupTracks[0]).toBeDefined();
      expect(game.mashupTracks[1]).toBeDefined();
      for (let i = 0; i < 2; i++) {
        expect(service.getTrackIdentifier(game.tracks[i])).not.toBe(
          service.getTrackIdentifier(game.mashupTracks[i]),
        );
      }
    });

    it('plays a single track when the catalog has only one song', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;
      game.mashupEnabled = true;
      game.totalRounds = 5;
      game.currentRound = 1;
      service.assignRoundTracks(game, [
        { id: '1', filename: 'only.mp3', title: 'Only', url: '/only' },
      ]);

      expect(game.tracks.length).toBeGreaterThan(0);
      expect(game.getCurrentMashupTrack()).toBeUndefined();
      expect(game.mashupSlotCount()).toBe(1);
    });
  });

  describe('elimination mode (battle royale)', () => {
    it('allows master to enable elimination mode in room settings', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;
      expect(game.eliminationEnabled).toBe(false);

      const updated = service.updateRoomSettings(
        code,
        { eliminationEnabled: true },
        'master-1',
      );
      expect(updated).not.toBeNull();
      expect(game.eliminationEnabled).toBe(true);
    });

    it('eliminates players who did not find the song in SOLO mode', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;
      game.eliminationEnabled = true;
      game.players = [
        { id: 'p1', name: 'Alice', score: 0 },
        { id: 'p2', name: 'Bob', score: 0 },
        { id: 'p3', name: 'Charlie', score: 0 },
      ];
      game.startRound();
      game.recordCorrectAnswer('p1');
      game.recordCorrectAnswer('p2');

      const result = service.applyRoundElimination(game);

      expect(result.eliminatedPlayers).toEqual(['p3']);
      expect(game.isPlayerEliminated('p3')).toBe(true);
      expect(game.players.find((p) => p.id === 'p3')?.eliminated).toBe(true);
      expect(game.isPlayerEliminated('p1')).toBe(false);
      expect(game.isPlayerEliminated('p2')).toBe(false);
      expect(game.isEliminationFinished()).toBe(false);
    });

    it('eliminates the last player to answer when all active players find the song', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;
      game.eliminationEnabled = true;
      game.players = [
        { id: 'p1', name: 'Alice', score: 0 },
        { id: 'p2', name: 'Bob', score: 0 },
      ];
      game.startRound();
      game.recordCorrectAnswer('p2');
      game.recordCorrectAnswer('p1');

      const result = service.applyRoundElimination(game);

      expect(result.eliminatedPlayers).toEqual(['p1']);
      expect(game.isPlayerEliminated('p1')).toBe(true);
      expect(game.isPlayerEliminated('p2')).toBe(false);
      expect(game.isEliminationFinished()).toBe(true);
    });

    it('eliminates nobody when no active player finds the song', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;
      game.eliminationEnabled = true;
      game.players = [
        { id: 'p1', name: 'Alice', score: 0 },
        { id: 'p2', name: 'Bob', score: 0 },
      ];
      game.startRound();

      const result = service.applyRoundElimination(game);

      expect(result.eliminatedPlayers).toEqual([]);
      expect(game.getActivePlayers()).toHaveLength(2);
      expect(game.isEliminationFinished()).toBe(false);
    });

    it('prevents eliminated players from answering and ignores them for early round end', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;
      game.eliminationEnabled = true;
      game.state = GameState.PLAYING;
      game.currentRound = 1;
      game.tracks = [
        { id: '1', name: 'test.mp3', title: 'Thriller', url: '/test.mp3' },
      ];
      game.players = [
        { id: 'p1', name: 'Alice', score: 0 },
        { id: 'p2', name: 'Bob', score: 0 },
      ];
      game.eliminatePlayer('p2');
      game.startRound();

      const eliminatedClient = { id: 'p2', emit: jest.fn() } as unknown as Socket;
      service.verifyAnswer(code, 'Thriller', eliminatedClient);
      expect(eliminatedClient.emit).not.toHaveBeenCalled();
      expect(game.hasPlayerAnsweredCorrectly('p2')).toBe(false);

      const activeClient = { id: 'p1', emit: jest.fn() } as unknown as Socket;
      service.verifyAnswer(code, 'Thriller', activeClient);
      expect(activeClient.emit).toHaveBeenCalledWith(
        ServerEvents.VALID_ANSWER,
        expect.anything(),
      );
      expect(game.haveAllPlayersAnswered()).toBe(true);
    });

    it('eliminates teams and their members in TEAM mode and resets on resetGame', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;
      game.eliminationEnabled = true;
      game.gameMode = GameMode.TEAM;
      game.teams = DEFAULT_TEAMS.slice(0, 2).map((t) => ({ ...t, score: 0 }));
      game.players = [
        { id: 'p1', name: 'Alice', score: 0, teamId: 'team-red' },
        { id: 'p2', name: 'Bob', score: 0, teamId: 'team-blue' },
      ];
      game.startRound();
      game.recordCorrectAnswer('p1');
      game.recordCorrectAnswer('p2');

      const result = service.applyRoundElimination(game);

      expect(result.eliminatedTeams).toEqual(['team-blue']);
      expect(result.eliminatedPlayers).toEqual(['p2']);
      expect(game.isTeamEliminated('team-blue')).toBe(true);
      expect(game.isPlayerEliminated('p2')).toBe(true);
      expect(game.isEliminationFinished()).toBe(true);

      game.resetGame();
      expect(game.eliminatedPlayers.size).toBe(0);
      expect(game.eliminatedTeams.size).toBe(0);
      expect(game.players.every((p) => !p.eliminated)).toBe(true);
    });
  });

  describe('year mode and metadata 4th line', () => {
    it('reads release year from the 4th line of metadata txt file', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'blindtest-year-'));
      const metaDir = path.join(tmpDir, 'metadata');
      fs.mkdirSync(metaDir, { recursive: true });
      fs.writeFileSync(
        path.join(metaDir, 'Bohemian Rhapsody.txt'),
        'Queen\n13, 30\nhard\n1975\n',
        'utf-8',
      );
      (musicService as any).musicDir = tmpDir;

      const meta = musicService.readTrackMetadata('Bohemian Rhapsody', 'Bohemian Rhapsody.mp3');
      expect(meta.author).toBe('Queen');
      expect(meta.difficulty).toBe('hard');
      expect(meta.year).toBe(1975);

      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it('awards proximity points based on year difference in year mode', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;
      service.updateRoomSettings(code, { yearModeEnabled: true }, 'master-1');
      game.state = GameState.PLAYING;
      game.currentRound = 1;
      game.tracks = [
        { id: '1', filename: 'a.mp3', title: 'Song A', url: '/a.mp3', year: 1998 },
      ];
      game.players = [
        { id: 'p1', name: 'Exact', score: 0 },
        { id: 'p2', name: 'Close1', score: 0 },
        { id: 'p3', name: 'Close4', score: 0 },
        { id: 'p4', name: 'Far', score: 0 },
      ];
      game.startRound();

      const c1 = { id: 'p1', emit: jest.fn() } as unknown as Socket;
      const c2 = { id: 'p2', emit: jest.fn() } as unknown as Socket;
      const c3 = { id: 'p3', emit: jest.fn() } as unknown as Socket;
      const c4 = { id: 'p4', emit: jest.fn() } as unknown as Socket;

      service.verifyAnswer(code, '1998', c1);
      service.verifyAnswer(code, '1999', c2);
      service.verifyAnswer(code, '1994', c3);
      service.verifyAnswer(code, '1970', c4);

      expect(game.players.find((p) => p.id === 'p1')?.score).toBe(100);
      expect(game.players.find((p) => p.id === 'p2')?.score).toBe(80);
      expect(game.players.find((p) => p.id === 'p3')?.score).toBe(40);
      expect(game.players.find((p) => p.id === 'p4')?.score).toBe(0);
    });
  });

  describe('timeline mode (chronologie solo et équipe)', () => {
    it('keeps current game mode (SOLO) and assigns timeline tracks per round', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;
      service.updateRoomSettings(code, { timelineEnabled: true }, 'master-1');

      expect(game.timelineEnabled).toBe(true);
      expect(game.gameMode).toBe(GameMode.SOLO);

      const catalog = [
        { id: '1', filename: 'a.mp3', title: 'A', url: '/a', year: 1980 },
        { id: '2', filename: 'b.mp3', title: 'B', url: '/b', year: 1990 },
        { id: '3', filename: 'c.mp3', title: 'C', url: '/c', year: 2000 },
        { id: '4', filename: 'd.mp3', title: 'D', url: '/d', year: 2010 },
      ];
      game.totalRounds = 2;
      service.assignRoundTracks(game, catalog);

      expect(game.getTimelineTracksForRound(1)).toHaveLength(4);
      expect(game.getTimelineTracksForRound(2)).toHaveLength(4);
    });

    it('awards 100 pts for exact chronological order and partial points otherwise', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;
      service.updateRoomSettings(code, { timelineEnabled: true }, 'master-1');
      game.state = GameState.PLAYING;
      game.currentRound = 1;
      game.teams = DEFAULT_TEAMS.slice(0, 2).map((t) => ({ ...t, score: 0 }));
      game.players = [
        { id: 'p1', name: 'Alice', score: 0, teamId: 'team-red' },
        { id: 'p2', name: 'Bob', score: 0, teamId: 'team-blue' },
      ];
      game.timelineTracksByRound = [
        [
          { id: 't3', filename: 'c.mp3', title: 'C', url: '/c', year: 2000 },
          { id: 't1', filename: 'a.mp3', title: 'A', url: '/a', year: 1980 },
          { id: 't4', filename: 'd.mp3', title: 'D', url: '/d', year: 2010 },
          { id: 't2', filename: 'b.mp3', title: 'B', url: '/b', year: 1990 },
        ],
      ];
      game.tracks = [game.timelineTracksByRound[0][0]];
      game.startRound();

      const c1 = { id: 'p1', emit: jest.fn() } as unknown as Socket;
      const c2 = { id: 'p2', emit: jest.fn() } as unknown as Socket;

      // Exact order: 1980, 1990, 2000, 2010
      service.verifyAnswer(code, 't1,t2,t3,t4', c1);
      // Partial order: 2 out of 4 right (t1 and t4 in right slots)
      service.verifyAnswer(code, 't1,t3,t2,t4', c2);

      expect(game.players.find((p) => p.id === 'p1')?.score).toBe(100);
      expect(game.players.find((p) => p.id === 'p2')?.score).toBe(40);
      expect(game.haveAllPlayersAnswered()).toBe(true);
    });
  });

  describe('typo tolerance (optional)', () => {
    function setupPlayingGame(
      title: string,
      author: string,
      typoToleranceEnabled: boolean,
      artistBonusEnabled = false,
    ) {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;
      service.updateRoomSettings(
        code,
        { typoToleranceEnabled, artistBonusEnabled },
        'master-1',
      );
      game.state = GameState.PLAYING;
      game.currentRound = 1;
      game.players = [{ id: 'p1', name: 'Alice', score: 0 }];
      game.tracks = [
        { id: 't1', filename: 'track.mp3', title, author, url: '/track.mp3' },
      ];
      game.startRound();
      const client = { id: 'p1', emit: jest.fn() } as unknown as Socket;
      return { code, game, client };
    }

    it('rejects a 1-letter typo when typoToleranceEnabled is false', () => {
      const { code, game, client } = setupPlayingGame(
        'Bohemian Rhapsody',
        'Queen',
        false,
      );

      service.verifyAnswer(code, 'Bohemien Rhapsody', client);

      expect(game.players[0].score).toBe(0);
    });

    it('accepts a 1-letter typo on words longer than 4 letters when enabled', () => {
      const { code, game, client } = setupPlayingGame(
        'Bohemian Rhapsody',
        'Queen',
        true,
      );

      service.verifyAnswer(code, 'Bohemien Rhapsodi', client);

      expect(game.players[0].score).toBeGreaterThan(0);
    });

    it('rejects 2 typos on a single word even when enabled', () => {
      const { code, game, client } = setupPlayingGame(
        'Thriller',
        'Michael Jackson',
        true,
      );

      service.verifyAnswer(code, 'Thryllar', client);

      expect(game.players[0].score).toBe(0);
    });

    it('rejects typos on words with 4 letters or fewer even when enabled', () => {
      const { code, game, client } = setupPlayingGame(
        'Star Wars',
        'John Williams',
        true,
      );

      service.verifyAnswer(code, 'Stat Wars', client);

      expect(game.players[0].score).toBe(0);
    });

    it('accepts 1-letter typo on artist bonus when enabled', () => {
      const { code, game, client } = setupPlayingGame(
        'Bohemian Rhapsody',
        'Queen',
        true,
        true,
      );

      service.verifyAnswer(code, 'Bohemien Rhapsody', client);
      const scoreAfterTitle = game.players[0].score!;
      service.verifyAnswer(code, 'Quenn', client);

      expect(game.players[0].score).toBeGreaterThan(scoreAfterTitle);
    });
  });

  describe('configurable round duration', () => {
    it('defaults to 30 seconds and allows 10, 20, or 30 seconds', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;

      expect(game.roundDurationSec).toBe(30);

      service.updateRoomSettings(code, { roundDurationSec: 10 }, 'master-1');
      expect(game.roundDurationSec).toBe(10);

      service.updateRoomSettings(code, { roundDurationSec: 20 }, 'master-1');
      expect(game.roundDurationSec).toBe(20);

      service.updateRoomSettings(code, { roundDurationSec: 30 }, 'master-1');
      expect(game.roundDurationSec).toBe(30);
    });

    it('ignores unsupported round durations', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;

      service.updateRoomSettings(code, { roundDurationSec: 15 }, 'master-1');
      expect(game.roundDurationSec).toBe(30);
    });
  });

  describe('host live statistics', () => {
    it('computes average response time per player and success rate per track', () => {
      const code = service.createGame('master-1');
      const game = service.getGame(code)!;
      game.state = GameState.PLAYING;
      game.players = [
        { id: 'p1', name: 'Alice', score: 0 },
        { id: 'p2', name: 'Bob', score: 0 },
      ];
      game.tracks = [
        { id: 't1', filename: 'a.mp3', title: 'Bohemian Rhapsody', author: 'Queen', url: '/a.mp3' },
        { id: 't2', filename: 'b.mp3', title: 'Thriller', author: 'Michael Jackson', url: '/b.mp3' },
      ];

      // Manche 1 : les deux joueurs trouvent
      game.currentRound = 1;
      game.startRound();
      game.initRoundTrackStats(1, 'Bohemian Rhapsody', 'Queen');
      game.recordAnswerStat('p1', 1, 2000);
      game.recordAnswerStat('p2', 1, 6000);

      // Manche 2 : seul Alice trouve
      game.currentRound = 2;
      game.startRound();
      game.initRoundTrackStats(2, 'Thriller', 'Michael Jackson');
      game.recordAnswerStat('p1', 2, 4000);

      const stats = game.buildHostStats();

      expect(stats.players).toHaveLength(2);
      expect(stats.players[0]).toMatchObject({
        playerId: 'p1',
        playerName: 'Alice',
        correctAnswers: 2,
        averageResponseTimeSec: 3,
        fastestResponseTimeSec: 2,
      });
      expect(stats.players[1]).toMatchObject({
        playerId: 'p2',
        playerName: 'Bob',
        correctAnswers: 1,
        averageResponseTimeSec: 6,
        fastestResponseTimeSec: 6,
      });

      expect(stats.tracks).toEqual([
        {
          round: 1,
          trackTitle: 'Bohemian Rhapsody',
          trackAuthor: 'Queen',
          foundCount: 2,
          totalEligiblePlayers: 2,
          successRate: 100,
          averageResponseTimeSec: 4,
        },
        {
          round: 2,
          trackTitle: 'Thriller',
          trackAuthor: 'Michael Jackson',
          foundCount: 1,
          totalEligiblePlayers: 2,
          successRate: 50,
          averageResponseTimeSec: 4,
        },
      ]);
    });

    it('emits HOST_STATS_UPDATED to the master room on valid answers', () => {
      const toMock = jest.fn().mockReturnValue({ emit: jest.fn() });
      const emitMock = jest.fn();
      toMock.mockReturnValue({ emit: emitMock });
      service.setServer({ to: toMock } as unknown as Server);

      const code = service.createGame('master-1');
      const game = service.getGame(code)!;
      game.state = GameState.PLAYING;
      game.currentRound = 1;
      game.players = [{ id: 'p1', name: 'Alice', score: 0 }];
      game.tracks = [
        { id: 't1', filename: 'a.mp3', title: 'Thriller', author: 'Michael Jackson', url: '/a.mp3' },
      ];
      game.startRound();
      game.initRoundTrackStats(1, 'Thriller', 'Michael Jackson');

      const client = { id: 'p1', emit: jest.fn() } as unknown as Socket;
      service.verifyAnswer(code, 'Thriller', client);

      expect(toMock).toHaveBeenCalledWith(`master:${code}`);
      expect(emitMock).toHaveBeenCalledWith(
        ServerEvents.HOST_STATS_UPDATED,
        expect.objectContaining({
          players: expect.arrayContaining([
            expect.objectContaining({ playerId: 'p1', correctAnswers: 1 }),
          ]),
          tracks: expect.arrayContaining([
            expect.objectContaining({ round: 1, foundCount: 1, successRate: 100 }),
          ]),
        }),
      );
    });
  });
});
