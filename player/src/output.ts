import { type Output, switched } from './config.ts';
import type { Player } from './player.ts';
import type { OutputMode, OutputState } from './types.ts';

export interface OutputSwitchOptions {
  output: Output;
  player: Pick<Player, 'switchTo'>;
  /** Tells the app how the device is used now. */
  register: () => Promise<void>;
  save: (output: Output) => Promise<void>;
  log?: (message: string) => void;
  answerMs?: number;
}

/** The server waits 5 seconds for an answer. */
const ANSWER_MS = 4000;

/** One audio device: the player's alone, or shared with other programs. */
export class OutputSwitch {
  readonly #options: Required<OutputSwitchOptions>;
  #output: Output;
  #problem: string | undefined;

  constructor(options: OutputSwitchOptions) {
    this.#options = { log: () => {}, answerMs: ANSWER_MS, ...options };
    this.#output = options.output;
  }

  get state(): OutputState {
    return outputState(this.#output, this.#problem);
  }

  /** Resolves once it is so, or when that takes long: it goes on then. */
  async to(mode: OutputMode): Promise<void> {
    const { player, answerMs, log } = this.#options;
    const before = this.#output;
    if (mode === this.state.mode) return;
    const next = switched(before);
    if (!next) throw new Error('The device can only be used in one way.');
    this.#output = next;
    this.#problem = undefined;
    log(mode === 'shared' ? 'Shares the device.' : 'Has the device to itself.');
    await this.#register();
    const done = (async () => {
      const problem = await player.switchTo(next, before);
      // switched again meanwhile
      if (this.#output !== next) return;
      if (problem !== undefined) {
        this.#output = before;
        this.#problem = problem.slice(0, 200);
        await this.#register();
      }
      await this.#options.save(this.#output);
    })().catch((error: Error) => log(error.message));
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<void>(resolve => {
      timer = setTimeout(resolve, answerMs);
    });
    await Promise.race([done, late]);
    clearTimeout(timer);
  }

  /** When this fails, the next heartbeat tells it. */
  async #register(): Promise<void> {
    await this.#options
      .register()
      .catch((error: Error) => this.#options.log(error.message));
  }
}

export const outputState = (
  { shared, other }: Output,
  problem?: string,
): OutputState => ({
  mode: shared ? 'shared' : 'exclusive',
  ...(other !== undefined && { canSwitch: true }),
  ...(problem !== undefined && { problem }),
});
