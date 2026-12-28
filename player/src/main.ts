#!/usr/bin/env node
import { createInterface } from 'node:readline/promises';
import manifest from '../package.json' with { type: 'json' };
import path from 'node:path';
import { autostart, autostartOff, restart } from './autostart.ts';
import {
  type Config,
  type Output,
  pairOutputs,
  readConfig,
  saveOutput,
  saveTokens,
  writeConfig,
} from './config.ts';
import { ServerLibrary } from './library.ts';
import { lock } from './lock.ts';
import { listDacs, MpvProcess } from './mpv.ts';
import { OutputSwitch } from './output.ts';
import { Player } from './player.ts';
import { Receiver } from './receiver.ts';
import { Server } from './server.ts';
import { add, dacLabel, NOT_SET_UP, remove, setup } from './setup.ts';
import { isProgram, launcher } from './system.ts';
import { autoUpdate, cleanUp, findUpdate, install } from './update.ts';

const USAGE = `Usage: jsmusicdb-player [command]

  (none)          Play what JSMusicDB sends, until Ctrl+C
  setup           Sign in, and choose the audio device
  add             Add another audio device, or give one another name
  remove          Remove an audio device
  devices         List the audio devices
  autostart       Start now, and each time you sign in to this computer
  autostart off   No longer do that
  update          Get the newest version now
  update off      No longer update by itself; "update on" undoes that
  --version       Which version this is`;

const log = (message: string) =>
  console.log(`${new Date().toLocaleTimeString('en-GB')}  ${message}`);

/** The settings; the first time, it asks for them. */
async function settings(): Promise<Config> {
  let config = await readConfig();
  if (!config?.outputs.length) {
    if (!process.stdin.isTTY) throw new Error(NOT_SET_UP);
    console.log('Welcome. A few questions first.\n');
    await setup();
    config = await readConfig();
  }
  if (!config?.outputs.length) throw new Error(NOT_SET_UP);
  return config;
}

/** Installs a newer version when there is one, and says which. */
async function update(signal?: AbortSignal): Promise<string | undefined> {
  const [program] = launcher();
  const folder = path.dirname(program!);
  await cleanUp(folder);
  const release = await findUpdate(manifest.version, signal);
  if (release) await install(release, folder, path.basename(program!), signal);
  return release?.version;
}

async function updateNow(): Promise<string> {
  if (!isProgram)
    return 'This player runs from its source: update that with git pull.';
  const unlock = await lock().catch((error: Error) => {
    throw new Error(
      `${error.message} It updates by itself once nothing plays. To do it now, stop it first.`,
    );
  });
  try {
    const version = await update();
    return version
      ? `Updated to version ${version}.`
      : `Version ${manifest.version} is the newest.`;
  } finally {
    await unlock();
  }
}

async function setAutoUpdate(on: boolean): Promise<string> {
  const config = await readConfig();
  if (!config) throw new Error(NOT_SET_UP);
  const { autoUpdate: _, ...rest } = config;
  await writeConfig(on ? rest : { ...rest, autoUpdate: false });
  return `The player ${on ? 'updates itself' : 'no longer updates itself'}. If it runs, start it again.`;
}

/** The devices, each with what it is called in the other way, if it has one. */
async function paired(config: Config): Promise<Output[]> {
  const outputs = pairOutputs(config.outputs, await listDacs().catch(() => []));
  if (JSON.stringify(outputs) !== JSON.stringify(config.outputs))
    await writeConfig({ ...config, outputs });
  return outputs;
}

async function run(): Promise<void> {
  const config = await settings();
  const unlock = await lock();
  const outputs = await paired(config);
  const server = new Server(config, account => saveTokens(account));
  const library = new ServerLibrary(server);
  const stop = new AbortController();
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.once(signal, () => stop.abort());
  void library.refresh().catch(() => undefined);
  const players: Player[] = [];

  const play = async (output: Output, first: boolean) => {
    const say = (message: string) =>
      log(outputs.length > 1 ? `${output.name}: ${message}` : message);
    const mpv = new MpvProcess(output);
    const connection = server.output(output, () => device.state);
    const receiver = new Receiver({
      server: connection,
      log: say,
      switchTo: mode => device.to(mode),
      // they share the collection
      ...(first && {
        rescanned: () =>
          void library.refresh().catch((error: Error) => log(error.message)),
      }),
    });
    const player = new Player({
      mpv,
      library,
      log: say,
      shared: output.shared ?? false,
      changed: state => receiver.changed(state),
    });
    const device = new OutputSwitch({
      output,
      player,
      log: say,
      register: () => connection.register(),
      save: saveOutput,
    });
    players.push(player);
    receiver.attach(player);
    log(
      `${output.name} on ${output.device}${output.shared ? ' (shared)' : ''}, for ${config.server}`,
    );
    try {
      await receiver.run(stop.signal);
    } finally {
      // signed out: that goes for all of them
      stop.abort();
      await mpv.close();
    }
  };
  let updated = false;
  if (isProgram && config.autoUpdate !== false)
    void autoUpdate(stop.signal, {
      update: () => update(stop.signal),
      busy: () => players.some(({ loaded }) => loaded),
      log,
    }).then(ready => {
      updated = ready;
      if (ready) stop.abort();
    });
  else if (isProgram) void cleanUp(path.dirname(launcher()[0]!));
  const ends = await Promise.allSettled(
    outputs.map((output, i) => play(output, i === 0)),
  );
  for (const end of ends) if (end.status === 'rejected') throw end.reason;
  if (updated) {
    log('Starting the new version.');
    await unlock();
    restart();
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
    case 'add':
      await add();
      break;
    case 'remove':
      await remove();
      break;
    case 'autostart':
      if (process.argv[3] === 'off') console.log(await autostartOff());
      else {
        await settings();
        console.log(await autostart());
      }
      break;
    case 'update':
      console.log(
        process.argv[3] === 'on' || process.argv[3] === 'off'
          ? await setAutoUpdate(process.argv[3] === 'on')
          : await updateNow(),
      );
      break;
    case '--version':
      console.log(manifest.version);
      break;
    case 'devices':
      for (const dac of await listDacs())
        console.log(
          [dacLabel(dac), dac.exclusive, dac.shared]
            .filter((line, i, all) => line && all.indexOf(line) === i)
            .join('\n    '),
        );
      break;
    default:
      console.log(USAGE);
      process.exitCode = process.argv[2] === '--help' ? 0 : 1;
  }
  // the event stream's sockets would keep it alive
  process.exit();
} catch (error) {
  console.error((error as Error).message);
  // started with a double click, its window would be gone before it is read
  if (
    process.platform === 'win32' &&
    isProgram &&
    process.stdin.isTTY &&
    process.argv[2] === undefined
  )
    await createInterface(process.stdin, process.stdout).question(
      '\nPress Enter to close.',
    );
  process.exit(1);
}
