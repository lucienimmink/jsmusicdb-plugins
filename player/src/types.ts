// What the player uses of node-mp3stream's API (its openapi.yaml, 8.3.0 on; `sound` 8.9.0, `output` 8.10.0,
// `bufferedMs` 9.1.0).
import type { Sound } from './filters.ts';

export type Transport =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'stopped'
  | 'transitioning'
  | 'error';

export type ErrorCode =
  | 'TARGET_UNAVAILABLE'
  | 'MEDIA_NOT_FOUND'
  | 'MEDIA_NOT_REACHABLE'
  | 'UNSUPPORTED_MEDIA'
  | 'COMMAND_TIMEOUT'
  | 'TAKEN_OVER'
  | 'INTERNAL_ERROR';

export interface PlaybackState {
  transport: Transport;
  trackId?: string;
  /** In ms from the start of the track. */
  positionMs?: number;
  durationMs?: number;
  /** How far the track has loaded, from its start (9.1.0). */
  bufferedMs?: number;
}

export interface HandoverPlaylist {
  name?: string;
  trackIds: string[];
  index: number;
}

export type OutputMode = 'exclusive' | 'shared';

/** How the player uses its audio device, for the app. */
export interface OutputState {
  mode: OutputMode;
  canSwitch?: boolean;
  /** Why it is not in the mode that was asked for last. */
  problem?: string;
}

/** A `playback.command` event: what another device asks of this one. */
export interface Command {
  requestId: string;
  type:
    'load' | 'play' | 'pause' | 'stop' | 'seek' | 'next' | 'sound' | 'output';
  from?: string;
  trackId?: string;
  next?: string[];
  playlist?: HandoverPlaylist;
  positionMs?: number;
  autoplay?: boolean;
  sound?: Sound;
  mode?: OutputMode;
}

export interface Report {
  requestId?: string;
  error?: { code: ErrorCode; message: string };
  state: PlaybackState;
}

/** A command that could not be carried out, with the code the app gets. */
export class PlayerError extends Error {
  readonly code: ErrorCode;
  /** The device is in use: it may be free in a moment. */
  busy = false;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'PlayerError';
    this.code = code;
  }
}
