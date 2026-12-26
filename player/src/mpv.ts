import { type ChildProcess, execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { rmSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

export interface MpvEvent {
  event: string;
  name?: string;
  data?: unknown;
  reason?: string;
  file_error?: string;
  playlist_entry_id?: number;
  prefix?: string;
  text?: string;
}

/** What the player asks of mpv; a test has one of its own. */
export interface Mpv {
  onevent: ((event: MpvEvent) => void) | undefined;
  /** mpv stopped by itself. */
  onexit: (() => void) | undefined;
  start(): Promise<void>;
  /** `reply` gets the answer at once, before any event that follows it. */
  command(args: unknown[], reply?: (data: unknown) => void): Promise<unknown>;
  close(): Promise<void>;
}

const START_MS = 5000;
/** How long mpv may take to stop by itself. */
const QUIT_MS = 1000;

/**
 * Nothing that touches the sound: no volume, no ReplayGain, no filters, and
 * straight to the device. `weak` keeps the device open from track to track,
 * and opens it anew for another sample rate.
 */
export const mpvArguments = (device: string, socket: string): string[] => [
  '--no-config',
  '--no-terminal',
  '--idle=yes',
  '--no-video',
  '--ytdl=no',
  '--load-scripts=no',
  '--sub-auto=no',
  '--audio-file-auto=no',
  `--audio-device=${device}`,
  '--audio-exclusive=yes',
  '--audio-fallback-to-null=no',
  '--gapless-audio=weak',
  '--prefetch-playlist=yes',
  '--volume=100',
  '--volume-max=100',
  '--replaygain=no',
  '--audio-pitch-correction=no',
  '--hr-seek=yes',
  '--cache=yes',
  '--cache-secs=600',
  '--demuxer-max-bytes=256MiB',
  '--demuxer-max-back-bytes=64MiB',
  '--network-timeout=30',
  '--stream-lavf-o=reconnect=1,reconnect_streamed=1,reconnect_on_network_error=1,reconnect_delay_max=20',
  `--input-ipc-server=${socket}`,
];

interface Pending {
  resolve: (data: unknown) => void;
  reject: (error: Error) => void;
  reply: ((data: unknown) => void) | undefined;
}

/** mpv as a program of its own, told what to do over its JSON socket. */
export class MpvProcess implements Mpv {
  onevent: ((event: MpvEvent) => void) | undefined;
  onexit: (() => void) | undefined;
  readonly #device: string;
  readonly #extra: string[];
  #process: ChildProcess | undefined;
  #socket: net.Socket | undefined;
  #folder: string | undefined;
  #pending = new Map<number, Pending>();
  #requestId = 0;
  #starting: Promise<void> | undefined;

  constructor(device: string, extra: string[] = []) {
    this.#device = device;
    this.#extra = extra;
  }

  start(): Promise<void> {
    if (this.#socket) return Promise.resolve();
    this.#starting ??= this.#start().finally(
      () => (this.#starting = undefined),
    );
    return this.#starting;
  }

  async #start(): Promise<void> {
    let address: string;
    if (process.platform === 'win32') {
      address = `\\\\.\\pipe\\jsmusicdb-player-${randomBytes(8).toString('hex')}`;
    } else {
      // a folder only this user can open: whoever has the socket has mpv
      this.#folder = await mkdtemp(path.join(os.tmpdir(), 'jsmusicdb-player-'));
      address = path.join(this.#folder, 'mpv.sock');
    }
    const child = spawn(
      'mpv',
      [...mpvArguments(this.#device, address), ...this.#extra],
      { stdio: 'ignore', windowsHide: true },
    );
    this.#process = child;
    const failed = new Promise<never>((_, reject) => {
      child.once('error', (error: NodeJS.ErrnoException) =>
        reject(
          error.code === 'ENOENT'
            ? new Error('mpv is not installed, or not in the PATH.')
            : error,
        ),
      );
      child.once('exit', code =>
        reject(new Error(`mpv stopped (${code ?? 'killed'}).`)),
      );
    });
    failed.catch(() => {});
    child.once('exit', () => this.#gone(child));
    child.once('error', () => this.#gone(child));
    this.#socket = await Promise.race([connect(address), failed]);
    let buffer = '';
    this.#socket.setEncoding('utf8');
    this.#socket.on('error', () => {});
    this.#socket.on('data', (chunk: string) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) if (line) this.#receive(line);
    });
  }

  #receive(line: string): void {
    const message = JSON.parse(line) as MpvEvent & {
      request_id?: number;
      error?: string;
    };
    if (message.event !== undefined) {
      this.onevent?.(message);
      return;
    }
    const pending = this.#pending.get(message.request_id ?? -1);
    if (!pending) return;
    this.#pending.delete(message.request_id!);
    if (message.error !== 'success')
      return pending.reject(new Error(`mpv: ${message.error}`));
    pending.reply?.(message.data);
    pending.resolve(message.data);
  }

  #gone(child: ChildProcess): void {
    if (this.#process !== child) return;
    this.#process = undefined;
    this.#socket?.destroy();
    this.#socket = undefined;
    for (const pending of this.#pending.values())
      pending.reject(new Error('mpv stopped.'));
    this.#pending.clear();
    if (this.#folder) rmSync(this.#folder, { recursive: true, force: true });
    this.#folder = undefined;
    this.onexit?.();
  }

  command(args: unknown[], reply?: (data: unknown) => void): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (!this.#socket) return reject(new Error('mpv does not run.'));
      const id = ++this.#requestId;
      this.#pending.set(id, { resolve, reject, reply });
      this.#socket.write(
        `${JSON.stringify({ command: args, request_id: id })}\n`,
      );
    });
  }

  async close(): Promise<void> {
    const child = this.#process;
    if (!child) return;
    this.onexit = undefined;
    const exited = new Promise(resolve => child.once('exit', resolve));
    // asked first: on Windows a kill ends it at once, with the device open
    void this.command(['quit']).catch(() => undefined);
    const timer = setTimeout(() => child.kill(), QUIT_MS);
    await exited;
    clearTimeout(timer);
  }
}

async function connect(address: string): Promise<net.Socket> {
  const until = Date.now() + START_MS;
  for (;;) {
    try {
      return await new Promise<net.Socket>((resolve, reject) => {
        const socket = net.connect(address);
        socket.once('connect', () => resolve(socket));
        socket.once('error', reject);
      });
    } catch (error) {
      if (Date.now() > until)
        throw new Error('mpv did not start in time.', { cause: error });
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }
}

export interface AudioDevice {
  device: string;
  description: string;
}

/** From 0.38 on `loadfile` has an index before its options; a git build is new. */
export function loadfileHasIndex(version: unknown): boolean {
  const match = /^mpv v?(\d+)\.(\d+)/.exec(String(version));
  return !match || Number(match[1]) > 0 || Number(match[2]) >= 38;
}

/** The devices to choose from in mpv's list: on Linux the hardware itself. */
export function parseDevices(
  text: string,
  platform: string = process.platform,
): AudioDevice[] {
  const devices: AudioDevice[] = [];
  for (const line of text.split('\n')) {
    const match = /^\s+'([^']+)' \((.*)\)\s*$/.exec(line);
    if (!match) continue;
    let [, device, description] = match as unknown as [string, string, string];
    if (platform === 'linux') {
      // plughw converts where the device can't; hw plays the file as it is
      if (!device.startsWith('alsa/plughw:')) continue;
      device = device.replace('plughw:', 'hw:');
      description = description.split('/')[0]!;
    } else if (
      !device.startsWith(platform === 'win32' ? 'wasapi/' : 'coreaudio/')
    )
      continue;
    devices.push({ device, description });
  }
  return devices;
}

export async function listDevices(): Promise<AudioDevice[]> {
  try {
    const { stdout } = await promisify(execFile)('mpv', [
      '--no-config',
      '--audio-device=help',
    ]);
    return parseDevices(stdout);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      throw new Error('mpv is not installed, or not in the PATH.', {
        cause: error,
      });
    throw error;
  }
}
