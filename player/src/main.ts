#!/usr/bin/env node
import { readConfig, writeConfig } from './config.ts';
import { ServerLibrary } from './library.ts';
import { listDevices, MpvProcess } from './mpv.ts';
import { Player } from './player.ts';
import { Receiver } from './receiver.ts';
import { Server } from './server.ts';
import { setup } from './setup.ts';

const USAGE = `Usage: jsmusicdb-player [command]

  (none)    Play what JSMusicDB sends, until Ctrl+C
  setup     Sign in, and choose the audio device
  devices   List the audio devices`;

const log = (message: string) =>
  console.log(`${new Date().toLocaleTimeString('en-GB')}  ${message}`);

async function run(): Promise<void> {
  const config = await readConfig();
  if (!config) throw new Error('Not set up yet: run `pnpm run setup` first.');
  const server = new Server(config, changed => writeConfig(changed));
  const library = new ServerLibrary(server);
  const mpv = new MpvProcess(config.device);
  const receiver = new Receiver({
    server,
    log,
    rescanned: () =>
      void library.refresh().catch((error: Error) => log(error.message)),
  });
  receiver.attach(
    new Player({
      mpv,
      library,
      log,
      changed: state => receiver.changed(state),
    }),
  );

  const stop = new AbortController();
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.once(signal, () => stop.abort());
  log(`${config.name} on ${config.device}, for ${config.server}`);
  void library.refresh().catch(() => undefined);
  try {
    await receiver.run(stop.signal);
  } finally {
    await mpv.close();
  }
}

try {
  switch (process.argv[2]) {
    case undefined:
      await run();
      break;
    case 'setup':
      await setup();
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
