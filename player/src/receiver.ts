import { isSound } from './filters.ts';
import type { Player } from './player.ts';
import type { SignedOutError } from './server.ts';
import type { ServerEvent } from './sse.ts';
import {
  type Command,
  type OutputMode,
  type PlaybackState,
  PlayerError,
  type Report,
} from './types.ts';

export interface ReceiverServer {
  events(signal: AbortSignal): AsyncIterable<ServerEvent>;
  register(): Promise<void>;
  unregister(): Promise<void>;
  report(report: Report): Promise<void>;
}

export interface ReceiverOptions {
  server: ReceiverServer;
  /** The app wants the device shared, or not. */
  switchTo?: (mode: OutputMode) => Promise<void>;
  /** The collection changed on the server. */
  rescanned?: () => void;
  log?: (message: string) => void;
  reportEveryMs?: number;
  heartbeatMs?: number;
  reconnectMs?: number;
}

const REPORT_EVERY_MS = 5000;
/** The server drops a player it hasn't heard from in 90 seconds. */
const HEARTBEAT_MS = 20_000;
const RECONNECT_MS = 3000;

/** Puts the player in the app's "Play on" list, and does what the app asks. */
export class Receiver {
  readonly #options: Required<ReceiverOptions>;
  #player: Player | undefined;
  /** Whether another device plays here now. */
  #controlled = false;
  /** Commands run one after the other, in the order they came. */
  #queue: Promise<void> = Promise.resolve();
  #sent: { state: PlaybackState; at: number } | undefined;

  constructor(options: ReceiverOptions) {
    this.#options = {
      switchTo: async () => {},
      rescanned: () => {},
      log: () => {},
      reportEveryMs: REPORT_EVERY_MS,
      heartbeatMs: HEARTBEAT_MS,
      reconnectMs: RECONNECT_MS,
      ...options,
    };
  }

  attach(player: Player): void {
    this.#player = player;
  }

  /** Until `signal` aborts, or the server signs the player out. */
  async run(signal: AbortSignal): Promise<void> {
    const { server, log } = this.#options;
    let lost = false;
    while (!signal.aborted) {
      let heartbeat: NodeJS.Timeout | undefined;
      try {
        for await (const { event, data } of server.events(signal)) {
          if (event === 'open') {
            await server.register();
            log(
              lost
                ? 'Connected again.'
                : 'Ready: choose this player under Play on in JSMusicDB.',
            );
            lost = false;
            heartbeat = setInterval(
              () =>
                void server
                  .register()
                  .catch((error: Error) => log(error.message)),
              this.#options.heartbeatMs,
            );
          } else if (event === 'playback.command') {
            void this.handle((JSON.parse(data) as { data: Command }).data);
          } else if (event === 'library.scan-progress') {
            if (
              (JSON.parse(data) as { data: { status?: string } }).data
                .status === 'ready'
            )
              this.#options.rescanned();
          }
        }
      } catch (error) {
        if (signal.aborted) break;
        if ((error as SignedOutError).name === 'SignedOutError') throw error;
        if (!lost)
          log(`No connection: ${(error as Error).message} Trying again.`);
      } finally {
        clearInterval(heartbeat);
      }
      if (signal.aborted) break;
      lost = true;
      await new Promise<void>(resolve => {
        const timer = setTimeout(resolve, this.#options.reconnectMs);
        signal.addEventListener(
          'abort',
          () => (clearTimeout(timer), resolve()),
          { once: true },
        );
      });
    }
    await server.unregister().catch(() => undefined);
  }

  /** The player's state changed: the server hears of it while it is controlled. */
  changed(state: PlaybackState): void {
    if (!this.#controlled) return;
    const last = this.#sent;
    const loadedAll = ({ bufferedMs, durationMs }: PlaybackState) =>
      bufferedMs !== undefined && bufferedMs === durationMs;
    if (
      last &&
      // often within a second: not 5 seconds late
      loadedAll(last.state) === loadedAll(state) &&
      last.state.transport === state.transport &&
      last.state.trackId === state.trackId &&
      Date.now() - last.at < this.#options.reportEveryMs
    )
      return;
    void this.#report({ state });
  }

  handle(command: Command): Promise<void> {
    this.#queue = this.#queue.then(() => this.#run(command));
    return this.#queue;
  }

  async #run(command: Command): Promise<void> {
    const player = this.#player!;
    const { sound } = command;
    let error: Report['error'];
    try {
      if (sound && !isSound(sound))
        throw new PlayerError('INTERNAL_ERROR', 'The sound is out of range.');
      if (command.type === 'load') this.#controlled = true;
      // also while nothing plays
      if (command.type === 'output') {
        if (command.mode) await this.#options.switchTo(command.mode);
      } else if (this.#controlled) await this.#carryOut(player, command);
      // after a restart the server still thinks it plays here
      else if (!['stop', 'next', 'sound'].includes(command.type))
        throw new PlayerError('TAKEN_OVER', 'Nothing plays here any more.');
    } catch (thrown) {
      const { message } = thrown as Error;
      error = {
        code: thrown instanceof PlayerError ? thrown.code : 'INTERNAL_ERROR',
        message,
      };
      this.#options.log(message);
    }
    if (command.type === 'stop') this.#controlled = false;
    await this.#report({
      requestId: command.requestId,
      ...(error && { error }),
      state: player.state(),
    });
  }

  async #carryOut(player: Player, command: Command): Promise<void> {
    switch (command.type) {
      case 'load':
        if (command.trackId === undefined)
          throw new PlayerError('MEDIA_NOT_FOUND', 'No track to play.');
        this.#options.log(
          `Playing${command.from ? ` from ${command.from}` : ''}.`,
        );
        return player.load(command.trackId, {
          positionMs: command.positionMs ?? 0,
          autoplay: command.autoplay ?? true,
          next: command.next,
          playlist: command.playlist,
          sound: command.sound,
        });
      case 'sound':
        return player.setSound(command.sound);
      case 'next':
        return player.setUpcoming({
          next: command.next,
          playlist: command.playlist,
        });
      case 'play':
        return player.play();
      case 'pause':
        return player.pause();
      case 'stop':
        return player.stop();
      case 'seek':
        return player.seek(command.positionMs ?? 0);
    }
  }

  async #report(report: Report): Promise<void> {
    this.#sent = { state: report.state, at: Date.now() };
    try {
      await this.#options.server.report(report);
    } catch (error) {
      this.#options.log((error as Error).message);
    }
  }
}
