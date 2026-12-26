import os from 'node:os';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import {
  configPath,
  newClientId,
  readConfig,
  serverOrigin,
  writeConfig,
} from './config.ts';
import { listDevices } from './mpv.ts';
import { signIn } from './server.ts';

/** Asks for the server, the account, the device and the player's name. */
export async function setup(): Promise<void> {
  const devices = await listDevices();
  if (!devices.length) throw new Error('mpv finds no audio device.');
  const before = await readConfig();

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
  const ask = async (question: string, fallback?: string) =>
    (
      await prompt.question(`${question}${fallback ? ` [${fallback}]` : ''}: `)
    ).trim() ||
    (fallback ?? '');
  try {
    const server = serverOrigin(
      await ask('Address of your node-mp3stream server', before?.server),
    );
    const account = await ask('Name of your account');
    process.stdout.write('Password: ');
    silent = true;
    const password = await prompt.question('');
    silent = false;
    process.stdout.write('\n');
    const tokens = await signIn(server, account, password);

    console.log('\nAudio devices:');
    devices.forEach(({ description }, i) =>
      console.log(`  ${i + 1}. ${description}`),
    );
    const known = devices.findIndex(({ device }) => device === before?.device);
    const chosen =
      devices[
        Number(
          await ask(
            'Number of the device',
            known < 0 ? undefined : String(known + 1),
          ),
        ) - 1
      ];
    if (!chosen) throw new Error('There is no device with that number.');
    const name = (
      await ask('Name of this player', before?.name ?? os.hostname())
    ).slice(0, 100);

    await writeConfig({
      server,
      name,
      device: chosen.device,
      clientId: before?.clientId ?? newClientId(),
      ...tokens,
    });
    console.log(`\nSaved in ${configPath()}`);
  } finally {
    prompt.close();
  }
}
