import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export interface Output {
  /** The name in the app's "Play on" list. */
  name: string;
  /** mpv's name of the audio device, such as `alsa/hw:CARD=II,DEV=0`. */
  device: string;
  /** Other programs can use the device too, through the system's mixer. */
  shared?: boolean;
  clientId: string;
}

export interface Account {
  server: string;
  jwt: string;
  refreshToken: string;
}

export interface Config extends Account {
  /** Each is a player of its own in the app. */
  outputs: Output[];
  /** False when the program is not to update itself. */
  autoUpdate?: boolean;
}

export function configPath(
  env = process.env,
  platform = process.platform,
): string {
  if (env.JSMUSICDB_PLAYER_CONFIG)
    return path.resolve(env.JSMUSICDB_PLAYER_CONFIG);
  const home = os.homedir();
  const folder =
    platform === 'win32'
      ? (env.APPDATA ?? path.join(home, 'AppData', 'Roaming'))
      : platform === 'darwin'
        ? path.join(home, 'Library', 'Application Support')
        : (env.XDG_CONFIG_HOME ?? path.join(home, '.config'));
  return path.join(folder, 'jsmusicdb-player', 'config.json');
}

export async function readConfig(
  file = configPath(),
): Promise<Config | undefined> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
  const { name, device, clientId, ...config } = JSON.parse(text) as Config &
    Partial<Output>;
  // the first version had one device
  if (!config.outputs)
    config.outputs =
      name && device && clientId ? [{ name, device, clientId }] : [];
  return config;
}

/** Readable by its owner only: it has the tokens. In one go, so it is never half written. */
export async function writeConfig(
  config: Config,
  file = configPath(),
): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(config, null, 2)}\n`, {
    mode: 0o600,
  });
  await rename(temporary, file);
}

/** Only the tokens: the devices may have changed since the player started. */
export async function saveTokens(
  account: Account,
  file = configPath(),
): Promise<void> {
  const config = await readConfig(file);
  if (!config) return;
  const { jwt, refreshToken } = account;
  await writeConfig({ ...config, jwt, refreshToken }, file);
}

/** The same device can be there twice: to itself, and shared. */
export const sameOutput = (
  a: Pick<Output, 'device' | 'shared'>,
  b: Pick<Output, 'device' | 'shared'>,
): boolean => a.device === b.device && !a.shared === !b.shared;

/** With the device, or with its new name when it was there already. */
export function withOutput(
  outputs: Output[],
  name: string,
  device: string,
  shared = false,
): Output[] {
  const same = (output: Output) => sameOutput(output, { device, shared });
  if (outputs.some(output => output.name === name && !same(output)))
    throw new Error(`There is already a player named ${name}.`);
  return outputs.some(same)
    ? outputs.map(output => (same(output) ? { ...output, name } : output))
    : [
        ...outputs,
        { name, device, ...(shared && { shared }), clientId: newClientId() },
      ];
}

/** A random id by which the server knows this player. */
export const newClientId = (): string => randomBytes(12).toString('base64url');

/** `music.local:16882` and `https://music.example/` as the server's origin. */
export function serverOrigin(text: string): string {
  const url = new URL(
    /^https?:\/\//i.test(text.trim()) ? text.trim() : `http://${text.trim()}`,
  );
  return url.origin;
}
