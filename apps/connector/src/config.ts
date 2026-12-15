import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { computerZone } from './time-zone.js';

/**
 * Everything the settings page sets, in one JSON file in the data folder. Passwords and the
 * connection key are stored sealed (see `secret-box.ts`), never in plain text.
 */

export const SOURCES = ['database', 'zkbio', 'biostar2', 'cosec', 'keytech'] as const;
export type SourceKind = (typeof SOURCES)[number];

export const ENGINES = ['sqlserver', 'mysql', 'postgres', 'access'] as const;
export type Engine = (typeof ENGINES)[number];

export const READ_MODES = ['preset', 'table', 'query'] as const;
export type ReadMode = (typeof READ_MODES)[number];

/** Ready-made layouts: ZKTime / ZKTime.Net (att2000) and the ZKBio Time database. */
export const PRESETS = ['zktime', 'zkbiotime'] as const;
export type Preset = (typeof PRESETS)[number];

export const INTERVALS = [1, 5, 10, 15, 30, 60] as const;
export const KEEP_DAYS = [7, 14, 30] as const;
export const DEFAULT_PORT = 8765;
export const DEFAULT_ADDRESS = 'https://sync.munaxa.com';

export interface Columns {
  readonly number: string;
  readonly time: string;
  readonly direction: string;
  readonly device: string;
  readonly name: string;
}

export interface DatabaseSettings {
  readonly engine: Engine;
  readonly server: string;
  readonly port: string;
  readonly database: string;
  readonly user: string;
  /** Sealed. */
  readonly password: string;
  readonly encrypt: boolean;
  readonly trustServerCertificate: boolean;
  readonly minTls: 'TLSv1.2' | 'TLSv1.3';
  readonly accessFile: string;
  /** Sealed. */
  readonly accessPassword: string;
  readonly mode: ReadMode;
  readonly preset: Preset;
  readonly table: string;
  readonly columns: Columns;
  readonly query: string;
}

export interface WebSystemSettings {
  readonly address: string;
  readonly user: string;
  /** Sealed. */
  readonly password: string;
  readonly trustServerCertificate: boolean;
  /** BioStar 2: which events count as a punch. */
  readonly events: readonly string[];
}

export interface Config {
  readonly language: 'en' | 'ar';
  readonly passwordHash?: string;
  readonly source: SourceKind;
  readonly database: DatabaseSettings;
  readonly web: WebSystemSettings;
  readonly munaxa: {
    readonly address: string;
    /** Sealed. */
    readonly key: string;
    readonly useProxy: boolean;
    readonly proxy: string;
  };
  readonly sync: {
    readonly everyMinutes: number;
    /** Wall-clock date (YYYY-MM-DD): punches before it are never sent. */
    readonly startFrom: string;
    readonly keepDays: number;
    readonly zone: string;
    readonly port: number;
    readonly paused: boolean;
  };
}

const today = (): string => new Date().toISOString().slice(0, 10);

export const defaults = (): Config => ({
  language: 'en',
  source: 'database',
  database: {
    engine: 'sqlserver',
    server: '',
    port: '',
    database: '',
    user: '',
    password: '',
    encrypt: true,
    trustServerCertificate: true,
    minTls: 'TLSv1.2',
    accessFile: '',
    accessPassword: '',
    mode: 'preset',
    preset: 'zktime',
    table: '',
    columns: { number: '', time: '', direction: '', device: '', name: '' },
    query: '',
  },
  web: {
    address: '',
    user: '',
    password: '',
    trustServerCertificate: false,
    events: ['fingerprint', 'card', 'face'],
  },
  munaxa: { address: DEFAULT_ADDRESS, key: '', useProxy: false, proxy: '' },
  sync: {
    everyMinutes: 5,
    startFrom: today(),
    keepDays: 30,
    zone: computerZone(),
    port: DEFAULT_PORT,
    paused: false,
  },
});

const FILE = 'config.json';

/** Merges what was saved over the defaults, so a newer version reads an older file. */
const merged = (saved: Partial<Config>): Config => {
  const base = defaults();
  return {
    ...base,
    ...saved,
    database: {
      ...base.database,
      ...saved.database,
      columns: { ...base.database.columns, ...saved.database?.columns },
    },
    web: { ...base.web, ...saved.web },
    munaxa: { ...base.munaxa, ...saved.munaxa },
    sync: { ...base.sync, ...saved.sync },
  };
};

export const loadConfig = (dataDir: string): Config => {
  const path = join(dataDir, FILE);
  if (!existsSync(path)) return defaults();
  return merged(JSON.parse(readFileSync(path, 'utf8')) as Partial<Config>);
};

/** Written to a new file first and then moved over the old one, so a power cut leaves one whole. */
export const saveConfig = (dataDir: string, config: Config): void => {
  const path = join(dataDir, FILE);
  const next = `${path}.new`;
  writeFileSync(next, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  renameSync(next, path);
};
