#!/usr/bin/env node
import { type Output, readConfig, saveTokens } from './config.ts';
import { ServerLibrary } from './library.ts';
import { listDevices, MpvProcess } from './mpv.ts';
import { Player } from './player.ts';
import { Receiver } from './receiver.ts';
import { Server } from './server.ts';
import { add, remove, setup } from './setup.ts';

const USAGE = `Usage: jsmusicdb-player [command]

  (none)    Play what JSMusicDB sends, until Ctrl+C
  setup     Sign in, and choose the audio device
  add       Add another audio device, or give one another name
  remove    Remove an audio device
  devices   List the audio devices`;

const log = (message: string) =>
  console.log(`${new Date().toLocaleTimeString('en-GB')}  ${message}`);

async function run(): Promise<void> {
  const config = await readConfig();
  if (!config?.outputs.length)
    throw new Error('Not set up yet: run the setup first.');
  const { outputs } = config;
  const server = new Server(config, account => saveTokens(account));
  const library = new ServerLibrary(server);
  const stop = new AbortController();
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.once(signal, () => stop.abort());
  void library.refresh().catch(() => undefined);

  const play = async (output: Output, first: boolean) => {
    const say = (message: string) =>
      log(outputs.length > 1 ? `${output.name}: ${message}` : message);
    const mpv = new MpvProcess(output.device);
    const receiver = new Receiver({
      server: server.output(output),
      log: say,
      // they share the collection
      ...(first && {
        rescanned: () =>
          void library.refresh().catch((error: Error) => log(error.message)),
      }),
    });
    receiver.attach(
      new Player({
        mpv,
        library,
        log: say,
        changed: state => receiver.changed(state),
      }),
    );
    log(`${output.name} on ${output.device}, for ${config.server}`);
    try {
      await receiver.run(stop.signal);
    } finally {
      // signed out: that goes for all of them
      stop.abort();
      await mpv.close();
    }
  };
  const ends = await Promise.allSettled(
    outputs.map((output, i) => play(output, i === 0)),
  );
  for (const end of ends) if (end.status === 'rejected') throw end.reason;
}

try {
  switch (process.argv[2]) {
    case undefined:
      await run();
      break;
    case 'setup':
      await setup();
      break;
    case 'add':
      await add();
      break;
    case 'remove':
      await remove();
      break;
    case 'devices':
      for (const { device, description } of await listDevices())
        console.log(`${description}\n  ${device}`);
      break;
    default:
      console.log(USAGE);
      process.exitCode = process.argv[2] === '--help' ? 0 : 1;
  }
  // the event stream's sockets would keep it alive
  process.exit();
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
