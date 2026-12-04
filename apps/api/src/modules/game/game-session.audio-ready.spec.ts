import { GameSession } from './game-session';

describe('GameSession - audio ready handshake', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('resolves true as soon as the master confirms the round', async () => {
    const game = new GameSession('ABCD', 'master');
    const waiting = game.waitForAudioReady(1, 6000);

    expect(game.markAudioReady(1)).toBe(true);

    await expect(waiting).resolves.toBe(true);
  });

  it('resolves immediately when the confirmation arrived before the wait', async () => {
    const game = new GameSession('ABCD', 'master');
    game.markAudioReady(2);

    await expect(game.waitForAudioReady(2, 6000)).resolves.toBe(true);
  });

  it('resolves false after the timeout so the round is never blocked', async () => {
    const game = new GameSession('ABCD', 'master');
    const waiting = game.waitForAudioReady(1, 6000);

    jest.advanceTimersByTime(6000);

    await expect(waiting).resolves.toBe(false);
  });

  it('ignores stale or invalid confirmations', () => {
    const game = new GameSession('ABCD', 'master');
    game.markAudioReady(3);

    expect(game.markAudioReady(2)).toBe(false);
    expect(game.markAudioReady(3)).toBe(false);
    expect(game.markAudioReady(Number.NaN)).toBe(false);
    expect(game.audioReadyRound).toBe(3);
  });

  it('does not treat an earlier round confirmation as ready for a later round', async () => {
    const game = new GameSession('ABCD', 'master');
    game.markAudioReady(1);
    const waiting = game.waitForAudioReady(2, 6000);

    jest.advanceTimersByTime(6000);

    await expect(waiting).resolves.toBe(false);
  });

  it('resets the handshake state when the game is reset', () => {
    const game = new GameSession('ABCD', 'master');
    game.markAudioReady(4);
    game.pendingPrepare = { round: 5, track: { filename: 'a.mp3' }, startTime: 13 };

    game.resetGame();

    expect(game.audioReadyRound).toBe(0);
    expect(game.pendingPrepare).toBeNull();
  });

  it('finds the track of a given round', () => {
    const game = new GameSession('ABCD', 'master');
    game.tracks = [
      { id: '1', filename: 'a.mp3', title: 'a', url: '/music/a.mp3' },
      { id: '2', filename: 'b.mp3', title: 'b', url: '/music/b.mp3' },
    ];

    expect(game.getTrackForRound(1)?.filename).toBe('a.mp3');
    expect(game.getTrackForRound(2)?.filename).toBe('b.mp3');
    expect(game.getTrackForRound(0)).toBeUndefined();
  });
});
