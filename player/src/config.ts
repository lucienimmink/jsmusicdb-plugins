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
  /** The same device in the other way; left out when it has none. */
  other?: string;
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
  const { jwt, refreshToken } = account;
  await change(config => ({ ...config, jwt, refreshToken }), file);
}

/** How one device is used now. */
export async function saveOutput(
  output: Output,
  file = configPath(),
): Promise<void> {
  await change(
    config => ({
      ...config,
      outputs: config.outputs.map(each =>
        each.clientId === output.clientId
          ? { ...output, name: each.name }
          : each,
      ),
    }),
    file,
  );
}

let changing: Promise<void> = Promise.resolve();
/** One after the other: each keeps what the one before it wrote. */
function change(edit: (config: Config) => Config, file: string): Promise<void> {
  const done = changing.then(async () => {
    const config = await readConfig(file);
    if (config) await writeConfig(edit(config), file);
  });
  changing = done.catch(() => undefined);
  return done;
}

/** What an audio device is called for the player alone, and shared. */
export interface Dac {
  description: string;
  exclusive?: string;
  shared?: string;
}

/** The device in the other way, when it has one. */
export const switched = ({
  other,
  shared,
  device,
  ...output
}: Output): Output | undefined =>
  other === undefined
    ? undefined
    : {
        ...output,
        device: other,
        ...(!shared && { shared: true }),
        other: device,
      };

const isOf = ({ exclusive, shared }: Dac, output: Output): boolean =>
  output.device === (output.shared ? shared : exclusive);

export const outputOf = (outputs: Output[], dac: Dac): Output | undefined =>
  outputs.find(output => isOf(dac, output));

/**
 * With the device, or with its new name when it was there already. It begins
 * as the player's alone, if it can be.
 */
export function withOutput(
  outputs: Output[],
  name: string,
  dac: Dac,
): Output[] {
  const before = outputOf(outputs, dac);
  if (outputs.some(output => output.name === name && output !== before))
    throw new Error(`There is already a player named ${name}.`);
  if (before)
    return outputs.map(output =>
      output === before ? { ...output, name } : output,
    );
  const { exclusive, shared } = dac;
  const device = exclusive ?? shared!;
  return [
    ...outputs,
    {
      name,
      device,
      ...(exclusive === undefined
        ? { shared: true }
        : shared !== undefined && { other: shared }),
      clientId: newClientId(),
    },
  ];
}

/**
 * The devices with what each is called in the other way. One that was there
 * twice, for the player alone and shared, is one from now on: the first of
 * those that is the player's alone.
 */
export function pairOutputs(outputs: Output[], dacs: Dac[]): Output[] {
  const paired = outputs.map(output => {
    const dac = dacs.find(each => isOf(each, output));
    const other = output.shared ? dac?.exclusive : dac?.shared;
    // a device that is off now keeps what was found before
    return other === undefined ? output : { ...output, other };
  });
  return paired.filter(
    output =>
      !output.shared ||
      !paired.some(
        each => !each.shared && each.other === output.device && each !== output,
      ),
  );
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
