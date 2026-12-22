import {
  ENGINES,
  INTERVALS,
  KEEP_DAYS,
  PRESETS,
  READ_MODES,
  SOURCES,
  type Config,
  type DatabaseSettings,
} from '../config.js';
import { checkAddress } from '../munaxa-client.js';
import type { SecretBox } from '../secret-box.js';
import { isLocalFile } from '../sources/access-source.js';
import { BIOSTAR_EVENTS } from '../sources/biostar-source.js';
import { isPrivateHost } from '../sources/http-json.js';
import { isZone } from '../time-zone.js';

/**
 * Turns a posted settings form into the next settings, checking every value. A password or key
 * field left empty keeps what is saved. A value that fails a check answers a message key instead.
 */

export type FormResult =
  { readonly ok: true; readonly config: Config } | { readonly ok: false; readonly key: string };

const one = <T extends string>(value: string | null, allowed: readonly T[]): T | undefined =>
  allowed.includes(value as T) ? (value as T) : undefined;

const str = (form: URLSearchParams, name: string, max = 300): string =>
  (form.get(name) ?? '').trim().slice(0, max);

const on = (form: URLSearchParams, name: string): boolean => form.get(name) !== null;

/** A new secret when one was typed, else the saved one. */
const sealed = (box: SecretBox, typed: string | null, saved: string): string =>
  typed === null || typed === '' ? saved : box.seal(typed);

const NAME = /^[\p{L}\p{N}_ .\[\]"`$#@-]{0,128}$/u;

export const sourceForm = (form: URLSearchParams, config: Config, box: SecretBox): FormResult => {
  const kind = one(form.get('kind'), SOURCES);
  if (kind === undefined) return { ok: false, key: 'form.bad' };
  if (kind === 'database') {
    const engine = one(form.get('engine'), ENGINES);
    const mode = one(form.get('mode'), READ_MODES);
    if (engine === undefined || mode === undefined) return { ok: false, key: 'form.bad' };
    const d = config.database;
    const port = str(form, 'port', 5);
    if (port !== '' && !/^[0-9]{1,5}$/.test(port)) return { ok: false, key: 'form.bad' };
    const columns = {
      number: form.has('colNumber') ? str(form, 'colNumber', 128) : d.columns.number,
      time: form.has('colTime') ? str(form, 'colTime', 128) : d.columns.time,
      direction: form.has('colDirection') ? str(form, 'colDirection', 128) : d.columns.direction,
      device: form.has('colDevice') ? str(form, 'colDevice', 128) : d.columns.device,
      name: form.has('colName') ? str(form, 'colName', 128) : d.columns.name,
    };
    const table = form.has('table') ? str(form, 'table', 128) : d.table;
    if (![table, ...Object.values(columns)].every((n) => NAME.test(n))) {
      return { ok: false, key: 'database.badName' };
    }
    const network = engine !== 'access';
    // A new place must not get the saved password (review M-3): type it again.
    const moved = engine !== d.engine || str(form, 'server') !== d.server || port !== d.port;
    if (network && moved && d.password !== '' && (form.get('password') ?? '') === '') {
      return { ok: false, key: 'form.retypeSecret' };
    }
    if (!network && !isLocalFile(str(form, 'accessFile', 260))) {
      return { ok: false, key: 'access.localOnly' };
    }
    const database: DatabaseSettings = {
      ...d,
      engine,
      mode,
      ...(network
        ? {
            server: str(form, 'server'),
            port,
            database: str(form, 'database', 128),
            user: str(form, 'user', 128),
            password: sealed(box, form.get('password'), d.password),
            encrypt: on(form, 'encrypt'),
            trustServerCertificate: on(form, 'trust'),
            minTls: form.get('minTls') === 'TLSv1.3' ? 'TLSv1.3' : 'TLSv1.2',
          }
        : {
            accessFile: str(form, 'accessFile', 260),
            accessPassword: sealed(box, form.get('accessPassword'), d.accessPassword),
          }),
      preset: one(form.get('preset'), PRESETS) ?? d.preset,
      table,
      columns,
      query: form.has('query') ? (form.get('query') ?? '').slice(0, 8000) : d.query,
    };
    return { ok: true, config: { ...config, source: kind, database } };
  }
  if (kind === 'cosec' || kind === 'keytech') return { ok: false, key: 'source.later' };
  const address = str(form, 'address');
  if (address !== '') {
    try {
      const url = new URL(address);
      if (url.protocol !== 'http:' && url.protocol !== 'https:')
        return { ok: false, key: 'web.missing' };
    } catch {
      return { ok: false, key: 'web.missing' };
    }
  }
  const w = config.web;
  if (
    (address !== w.address || kind !== config.source) &&
    w.password !== '' &&
    (form.get('password') ?? '') === ''
  ) {
    return { ok: false, key: 'form.retypeSecret' };
  }
  if (on(form, 'trust') && !isPrivateHost(address))
    return { ok: false, key: 'web.trustPrivateOnly' };
  const events = form.getAll('event').filter((e) => e in BIOSTAR_EVENTS);
  return {
    ok: true,
    config: {
      ...config,
      source: kind,
      web: {
        address,
        user: str(form, 'user', 128),
        password: sealed(box, form.get('password'), config.web.password),
        trustServerCertificate: on(form, 'trust'),
        events: kind === 'biostar2' ? events : config.web.events,
      },
    },
  };
};

/**
 * What was typed on the source page, for showing it again after a switch of source, database type
 * or read method (owner, 22 Dec 2026: switching cleared the fields). Never saved and never checked:
 * Save runs `sourceForm` as before. Typed passwords are not carried; the saved ones stay.
 */
export const sourceDraft = (form: URLSearchParams, config: Config): Config => {
  const d = config.database;
  const keep = (name: string, saved: string, max = 300): string =>
    form.has(name) ? str(form, name, max) : saved;
  const kind = one(form.get('kind'), SOURCES);
  if (kind === 'database') {
    return {
      ...config,
      database: {
        ...d,
        server: keep('server', d.server),
        port: keep('port', d.port, 5),
        database: keep('database', d.database, 128),
        user: keep('user', d.user, 128),
        encrypt: form.has('server') ? on(form, 'encrypt') : d.encrypt,
        trustServerCertificate: form.has('server') ? on(form, 'trust') : d.trustServerCertificate,
        minTls: form.has('minTls')
          ? form.get('minTls') === 'TLSv1.3'
            ? 'TLSv1.3'
            : 'TLSv1.2'
          : d.minTls,
        accessFile: keep('accessFile', d.accessFile, 260),
        preset: one(form.get('preset'), PRESETS) ?? d.preset,
        table: keep('table', d.table, 128),
        columns: {
          number: keep('colNumber', d.columns.number, 128),
          time: keep('colTime', d.columns.time, 128),
          direction: keep('colDirection', d.columns.direction, 128),
          device: keep('colDevice', d.columns.device, 128),
          name: keep('colName', d.columns.name, 128),
        },
        query: form.has('query') ? (form.get('query') ?? '').slice(0, 8000) : d.query,
      },
    };
  }
  if (kind === 'zkbio' || kind === 'biostar2') {
    const w = config.web;
    return {
      ...config,
      web: {
        ...w,
        address: keep('address', w.address),
        user: keep('user', w.user, 128),
        trustServerCertificate: form.has('address') ? on(form, 'trust') : w.trustServerCertificate,
        events:
          kind === 'biostar2' ? form.getAll('event').filter((e) => e in BIOSTAR_EVENTS) : w.events,
      },
    };
  }
  return config;
};

const KEY = /^mxk_[A-Za-z0-9_-]{20,95}$/;

export const munaxaForm = (form: URLSearchParams, config: Config, box: SecretBox): FormResult => {
  const address = str(form, 'address');
  try {
    checkAddress(address);
  } catch {
    return { ok: false, key: 'munaxa.httpsOnly' };
  }
  const key = (form.get('key') ?? '').trim();
  if (key !== '' && !KEY.test(key)) return { ok: false, key: 'munaxa.keyRefused' };
  // The saved key goes only to the address it was saved for (review M-3).
  if (address !== config.munaxa.address && key === '' && config.munaxa.key !== '') {
    return { ok: false, key: 'form.retypeSecret' };
  }
  const useProxy = on(form, 'useProxy');
  const proxy = str(form, 'proxy');
  if (useProxy) {
    try {
      if (new URL(proxy).protocol !== 'http:') return { ok: false, key: 'form.bad' };
    } catch {
      return { ok: false, key: 'form.bad' };
    }
  }
  return {
    ok: true,
    config: {
      ...config,
      munaxa: { address, key: key === '' ? config.munaxa.key : box.seal(key), useProxy, proxy },
    },
  };
};

export const DAY_TEXT = /^\d{4}-\d{2}-\d{2}$/;

export const syncForm = (form: URLSearchParams, config: Config): FormResult => {
  const every = Number(form.get('everyMinutes'));
  const keep = Number(form.get('keepDays'));
  const port = Number(form.get('port'));
  const startFrom = str(form, 'startFrom', 10);
  const zone = str(form, 'zone', 64);
  if (
    !(INTERVALS as readonly number[]).includes(every) ||
    !(KEEP_DAYS as readonly number[]).includes(keep) ||
    !Number.isInteger(port) ||
    port < 1024 ||
    port > 65535 ||
    !DAY_TEXT.test(startFrom) ||
    !isZone(zone)
  ) {
    return { ok: false, key: 'form.bad' };
  }
  return {
    ok: true,
    config: {
      ...config,
      sync: { ...config.sync, everyMinutes: every, keepDays: keep, port, startFrom, zone },
    },
  };
};
