// First: it silences Node's experimental notice before `node:sqlite` loads.
import { QUIET_WARNINGS } from './quiet.js';

import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { loadConfig, saveConfig, type Config } from './config.js';
import { checkDataFolder } from './folder-guard.js';
import { VERSION } from './munaxa-client.js';
import { SecretBox } from './secret-box.js';
import { Store } from './store.js';
import { Syncer } from './sync.js';
import type { Settings } from './web/actions.js';
import { SettingsWebsite } from './web/server.js';

/**
 * Munaxa Attendance Connector.
 *
 *   connector run [--data <folder>]             the service (what Windows starts)
 *   connector reset-password [--data <folder>]  forget the settings password (an administrator
 *                                               on this computer; the page then asks for a new one)
 *   connector version
 *
 * The data folder holds the settings, the key that opens their secrets, and the punch queue. On
 * Windows it is %ProgramData%\Munaxa\Attendance Connector, which the installer lets only the
 * service and administrators open.
 */

const dataDirOf = (args: readonly string[]): string => {
  const at = args.indexOf('--data');
  if (at >= 0 && args[at + 1] !== undefined) return resolve(args[at + 1] ?? '.');
  if (process.platform === 'win32') {
    return join(process.env['ProgramData'] ?? 'C:\\ProgramData', 'Munaxa', 'Attendance Connector');
  }
  return resolve('data');
};

const run = async (dataDir: string, chosen: boolean): Promise<void> => {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  // The installed service's own folder must be locked; a folder given with --data is a test's.
  const unsafe = chosen ? undefined : checkDataFolder(dataDir);
  if (unsafe !== undefined) {
    throw new Error(
      `The data folder ${dataDir} is not locked (${unsafe}). Reinstall the connector to lock it.`,
    );
  }
  const box = new SecretBox(dataDir);
  const store = new Store(dataDir);
  let config: Config = loadConfig(dataDir);
  const settings: Settings = {
    get: () => config,
    set: (next, logKey, params = {}) => {
      saveConfig(dataDir, next);
      config = next;
      store.log({ atMs: Date.now(), kind: 'settings', key: logKey, params });
    },
  };
  const syncer = new Syncer(store, () => config, box);
  const website = new SettingsWebsite(settings, store, syncer, box, config.sync.port);
  await website.listen();
  store.log({ atMs: Date.now(), kind: 'settings', key: 'service.started', params: {} });
  syncer.start();
  process.stdout.write(
    `Munaxa Attendance Connector ${VERSION}: settings at http://localhost:${String(config.sync.port)}\n`,
  );
  const stop = (): void => {
    syncer.stop();
    void website.close().finally(() => {
      store.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
};

const resetPassword = (dataDir: string): void => {
  const config = loadConfig(dataDir);
  const { passwordHash: _old, ...rest } = config;
  saveConfig(dataDir, rest);
  process.stdout.write(
    `The settings password is cleared. Open http://localhost:${String(config.sync.port)} on this computer now and choose a new one.\n` +
      'If the service is running, restart it so it reads this: sc stop MunaxaAttendanceConnector, then sc start MunaxaAttendanceConnector.\n',
  );
};

const main = async (): Promise<void> => {
  if (!QUIET_WARNINGS) return;
  const args = process.argv.slice(2);
  const dataAt = args.indexOf('--data');
  const command =
    args.find((arg, i) => !arg.startsWith('--') && (dataAt < 0 || i !== dataAt + 1)) ?? 'run';
  const dataDir = dataDirOf(args);
  if (command === 'version') {
    process.stdout.write(`${VERSION}\n`);
    return;
  }
  if (command === 'reset-password') {
    resetPassword(dataDir);
    return;
  }
  if (command !== 'run') {
    process.stderr.write('Use: connector run | reset-password | version  [--data <folder>]\n');
    process.exitCode = 2;
    return;
  }
  await run(dataDir, dataAt >= 0);
};

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
