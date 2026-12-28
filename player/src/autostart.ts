import { execFile, spawn } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { launcher } from './system.ts';

const run = promisify(execFile);
const NAME = 'JSMusicDB player';

/** Where mpv is, and which settings: a service does not have them by itself. */
const environment = (): Record<string, string> => {
  const { PATH, JSMUSICDB_PLAYER_CONFIG } = process.env;
  return {
    ...(PATH && { PATH }),
    ...(JSMUSICDB_PLAYER_CONFIG && {
      JSMUSICDB_PLAYER_CONFIG: path.resolve(JSMUSICDB_PLAYER_CONFIG),
    }),
  };
};

// Linux: a service of systemd, for this user

const SERVICE = 'jsmusicdb-player.service';
const servicePath = () =>
  path.join(os.homedir(), '.config', 'systemd', 'user', SERVICE);

const quoted = (text: string) =>
  `"${text.replace(/[\\"]/g, '\\$&').replaceAll('%', '%%')}"`;

export const systemdUnit = (
  command: string[],
  env: Record<string, string>,
): string => `[Unit]
Description=${NAME}
After=network-online.target

[Service]
ExecStart=${command.map(part => quoted(part).replaceAll('$', '$$$$')).join(' ')}
${Object.entries(env)
  .map(([name, value]) => `Environment=${quoted(`${name}=${value}`)}\n`)
  .join('')}Restart=on-failure
RestartSec=10

[Install]
WantedBy=default.target
`;

// macOS: an agent of launchd

const LABEL = 'com.jsmusicdb.player';
const agentPath = () =>
  path.join(os.homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`);
const logPath = () =>
  path.join(os.homedir(), 'Library', 'Logs', 'jsmusicdb-player.log');

const xml = (text: string) =>
  `<string>${text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</string>`;

export const launchAgent = (
  command: string[],
  env: Record<string, string>,
  log: string,
): string => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  ${xml(LABEL)}
  <key>ProgramArguments</key>
  <array>
    ${command.map(xml).join('\n    ')}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    ${Object.entries(env)
      .map(([name, value]) => `<key>${name}</key>\n    ${xml(value)}`)
      .join('\n    ')}
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>StandardOutPath</key>
  ${xml(log)}
  <key>StandardErrorPath</key>
  ${xml(log)}
</dict>
</plist>
`;

// Windows: with the programs that start when the user signs in, which needs no
// administrator, and shows in Task Manager › Startup apps

const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';

/** In a window of its own, out of the way. */
export const windowsCommand = (command: string[]): string =>
  `cmd /c start "${NAME}" /min ${command.map(part => `"${part}"`).join(' ')}`;

/** Starts the player in a window that stays when this one is gone. */
const startWindow = (line: string) =>
  spawn('cmd', [line.slice('cmd '.length)], {
    windowsVerbatimArguments: true,
    detached: true,
    stdio: 'ignore',
  }).unref();

/** Starts the program anew, in the place of this one. */
export function restart(): never {
  const [program, ...args] = launcher();
  if (process.platform === 'win32') {
    startWindow(windowsCommand([program!, ...args]));
    process.exit();
  }
  // the same process: a terminal and systemd see it go on
  process.execve!(program!, [program!, ...args], process.env);
  throw new Error('unreachable');
}

async function save(file: string, text: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text);
}

/** Starts the player now, and each time the user signs in. */
export async function autostart(): Promise<string> {
  const command = launcher();
  if (process.platform === 'win32') {
    const line = windowsCommand(command);
    // prettier-ignore
    await run('reg', ['add', RUN_KEY, '/v', NAME, '/t', 'REG_SZ', '/d', line, '/f']);
    startWindow(line);
    return 'The player runs now, in a window of its own, and starts when you sign in to Windows.';
  }
  if (process.platform === 'darwin') {
    await save(agentPath(), launchAgent(command, environment(), logPath()));
    const domain = `gui/${process.getuid!()}`;
    await run('launchctl', ['bootout', `${domain}/${LABEL}`]).catch(() => {});
    await run('launchctl', ['bootstrap', domain, agentPath()]);
    return `The player runs now, and starts when you sign in. What it does is in ${logPath()}`;
  }
  await save(servicePath(), systemdUnit(command, environment()));
  await systemctl('daemon-reload');
  await systemctl('enable', SERVICE);
  await systemctl('restart', SERVICE);
  return `The player runs now, and starts when you sign in. To see what it does:
  journalctl --user -u jsmusicdb-player -f
To start it also when nobody signs in, as on a computer without a screen:
  loginctl enable-linger`;
}

export async function autostartOff(): Promise<string> {
  if (process.platform === 'win32') {
    await run('reg', ['delete', RUN_KEY, '/v', NAME, '/f']).catch(() => {});
    return 'The player no longer starts by itself. If it runs, close its window.';
  }
  if (process.platform === 'darwin') {
    const agent = `gui/${process.getuid!()}/${LABEL}`;
    await run('launchctl', ['bootout', agent]).catch(() => {});
    await rm(agentPath(), { force: true });
  } else {
    await systemctl('disable', '--now', SERVICE).catch(() => {});
    await rm(servicePath(), { force: true });
    await systemctl('daemon-reload');
  }
  return 'The player stopped, and no longer starts by itself.';
}

async function systemctl(...args: string[]): Promise<void> {
  try {
    await run('systemctl', ['--user', ...args]);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      throw new Error('This needs systemd, which this system does not have.', {
        cause: error,
      });
    throw error;
  }
}
