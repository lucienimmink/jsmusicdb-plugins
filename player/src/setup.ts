import os from 'node:os';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import {
  type Config,
  configPath,
  type Dac,
  readConfig,
  outputOf,
  serverOrigin,
  withOutput,
  writeConfig,
} from './config.ts';
import { listDacs } from './mpv.ts';
import { signIn } from './server.ts';

export const NOT_SET_UP = 'Not set up yet: run the setup first.';

interface Prompt {
  ask(question: string, fallback?: string): Promise<string>;
  /** What is typed is not shown. */
  askSecret(question: string): Promise<string>;
}

async function prompting(work: (prompt: Prompt) => Promise<void>) {
  let silent = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!silent) process.stdout.write(chunk);
      done();
    },
  });
  const prompt = createInterface({
    input: process.stdin,
    output,
    terminal: process.stdin.isTTY,
  });
  try {
    await work({
      ask: async (question, fallback = '') =>
        (
          await prompt.question(
            `${question}${fallback ? ` [${fallback}]` : ''}: `,
          )
        ).trim() || fallback,
      askSecret: async question => {
        process.stdout.write(`${question}: `);
        silent = true;
        const secret = await prompt.question('');
        silent = false;
        process.stdout.write('\n');
        return secret;
      },
    });
  } finally {
    prompt.close();
  }
}

async function choose<T>(
  { ask }: Prompt,
  title: string,
  items: T[],
  label: (item: T) => string,
): Promise<T> {
  console.log(`\n${title}:`);
  items.forEach((item, i) => console.log(`  ${i + 1}. ${label(item)}`));
  const chosen = items[Number(await ask('Number of the device')) - 1];
  if (!chosen) throw new Error('There is no device with that number.');
  return chosen;
}

export const dacLabel = ({ description, exclusive }: Dac): string =>
  description + (exclusive === undefined ? ' (always shared)' : '');

/** Asks for a device and its name, and saves them. */
async function addOutput(prompt: Prompt, config: Config): Promise<void> {
  const dacs = await listDacs();
  if (!dacs.length) throw new Error('mpv finds no audio device.');
  const dac = await choose(prompt, 'Audio devices', dacs, each => {
    const name = outputOf(config.outputs, each)?.name;
    return dacLabel(each) + (name ? ` (now ${name})` : '');
  });
  const name = (
    await prompt.ask(
      'Name of this player',
      outputOf(config.outputs, dac)?.name ??
        (config.outputs.length ? dac.description.split(',')[0] : os.hostname()),
    )
  ).slice(0, 100);
  await save({
    ...config,
    outputs: withOutput(config.outputs, name, dac),
  });
}

async function save(config: Config): Promise<void> {
  const first = !(await readConfig())?.outputs.length;
  await writeConfig(config);
  console.log(
    `\nSaved in ${configPath()}.${first ? '' : ' If the player runs, start it again.'}`,
  );
}

async function existing(): Promise<Config> {
  const config = await readConfig();
  if (!config) throw new Error(NOT_SET_UP);
  return config;
}

/** Asks for the server and the account, and for a device when there is none. */
export const setup = () =>
  prompting(async prompt => {
    const before = await readConfig();
    const server = serverOrigin(
      await prompt.ask('Address of your node-mp3stream server', before?.server),
    );
    const account = await prompt.ask('Name of your account');
    const password = await prompt.askSecret('Password');
    const config = {
      server,
      ...(await signIn(server, account, password)),
      outputs: before?.outputs ?? [],
    };
    if (config.outputs.length) await save(config);
    else await addOutput(prompt, config);
  });

/** Another device, with the same sign-in. */
export const add = () =>
  prompting(async prompt => addOutput(prompt, await existing()));

export const remove = () =>
  prompting(async prompt => {
    const config = await existing();
    const gone = await choose(
      prompt,
      'Players',
      config.outputs,
      ({ name, device, shared }) =>
        `${name}, ${device}${shared ? ' (shared)' : ''}`,
    );
    await save({
      ...config,
      outputs: config.outputs.filter(output => output !== gone),
    });
  });
