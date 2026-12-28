// What the player uses of node-mp3stream's API (its openapi.yaml, 8.3.0 on; `sound` 8.9.0).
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
}

export interface HandoverPlaylist {
  name?: string;
  trackIds: string[];
  index: number;
}

/** A `playback.command` event: what another device asks of this one. */
export interface Command {
  requestId: string;
  type: 'load' | 'play' | 'pause' | 'stop' | 'seek' | 'next' | 'sound';
  from?: string;
  trackId?: string;
  next?: string[];
  playlist?: HandoverPlaylist;
  positionMs?: number;
  autoplay?: boolean;
  sound?: Sound;
}

export interface Report {
  requestId?: string;
  error?: { code: ErrorCode; message: string };
  state: PlaybackState;
}

/** A command that could not be carried out, with the code the app gets. */
export class PlayerError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'PlayerError';
    this.code = code;
  }
}
