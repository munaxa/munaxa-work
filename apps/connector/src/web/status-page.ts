import type { LogEntry } from '../store.js';
import { wallText } from '../time-zone.js';

import { button, esc, form, header, ltr, table, tag, type Tone, type Translate } from './html.js';
import { shell, type PageContext } from './layout.js';

/** The words of one log line, never the raw values alone. */
/** A sync logged before `ignored` was counted (22 Dec 2026) had none: 0. */
export const logText = (t: Translate, entry: LogEntry): string =>
  t(entry.key, entry.key === 'sync.done' ? { ignored: 0, ...entry.params } : entry.params);

export const logTone = (entry: LogEntry): Tone => {
  if (entry.kind === 'settings') return 'set';
  if (entry.kind === 'problem')
    return entry.key === 'sync.skipped' || entry.key === 'sync.tooManyRows' ? 'warn' : 'bad';
  return Number(entry.params['refused'] ?? 0) > 0 ? 'warn' : 'ok';
};

export const timeOf = (ctx: PageContext, ms: number): string =>
  ms > 0 ? wallText(new Date(ms), ctx.config.sync.zone) : ctx.t('never');

const SOURCE_PROBLEMS = /^(database|access|web|biostar|source)\./;

const sourceLabel = (ctx: PageContext): string => {
  const c = ctx.config;
  if (c.source !== 'database')
    return ctx.t(`kind${c.source[0]?.toUpperCase() ?? ''}${c.source.slice(1)}`);
  const engine = ctx.t(
    `engine${c.database.engine[0]?.toUpperCase() ?? ''}${c.database.engine.slice(1)}`,
  );
  const where =
    c.database.engine === 'access'
      ? c.database.accessFile
      : `${c.database.server} / ${c.database.database}`;
  return `${engine}: ${where}`;
};

export const statusPage = (ctx: PageContext): string => {
  const { t, store, config } = ctx;
  const lastRun = Number(store.get('lastRunMs') ?? '0');
  const problem = store.get('lastProblem') ?? '';
  const summary = ctx.syncer.summary();
  const every = config.sync.everyMinutes;
  const next = lastRun > 0 ? lastRun + every * 60_000 : 0;
  const stat = (k: string, v: string, s: string): string =>
    `<div class="card stat"><p class="k">${esc(k)}</p><p class="v">${v}</p><p class="s">${esc(s)}</p></div>`;
  const actions = `${form('/sync-now', ctx.csrf, button(t('syncNow'), 'p'))}${form(
    config.sync.paused ? '/resume' : '/pause',
    ctx.csrf,
    button(t(config.sync.paused ? 'resume' : 'pause')),
  )}`;
  const sourceSet =
    config.source === 'database'
      ? config.database.server !== '' || config.database.accessFile !== ''
      : config.web.address !== '';
  const sourceState = !sourceSet
    ? tag('warn', t('notSet'))
    : SOURCE_PROBLEMS.test(problem)
      ? tag('bad', t(problem))
      : tag('ok', t('working'));
  const keySet = ctx.box.open(config.munaxa.key) !== '';
  const munaxaState = !keySet
    ? tag('warn', t('notSet'))
    : problem.startsWith('munaxa.')
      ? tag('bad', t(problem))
      : tag('ok', t('working'));
  const site = store.get('site') ?? '';
  const connections = `<div class="card"><h3>${esc(t('connections'))}</h3>${table(
    ['', '', t('statusCol')],
    [
      [esc(t('attendanceSource')), `<bdi>${esc(sourceLabel(ctx))}</bdi>`, sourceState],
      [
        esc(t('munaxaWork')),
        `${ltr(config.munaxa.address)}${site === '' ? '' : ` · <bdi>${esc(site)}</bdi>`}`,
        munaxaState,
      ],
    ],
    '',
  )}</div>`;
  const attention =
    summary.unmatched > 0 || store.users().some((u) => !u.matched && u.ignored !== true)
      ? `<div class="warn-box"><div><b>${esc(t('unmatchedTitle', { n: store.users().filter((u) => !u.matched && u.ignored !== true).length || summary.unmatched }))}</b><span>${esc(t('unmatchedHint'))}</span></div><a class="b" href="/employees?show=bad">${esc(t('openEmployees'))}</a></div>`
      : '';
  const recent = store.logs('sync', 8).filter((e) => e.key === 'sync.done');
  const rows = recent.map((e) => [
    ltr(timeOf(ctx, e.atMs)),
    ltr(e.params['read'] ?? 0),
    ltr(e.params['added'] ?? 0),
    ltr(Number(e.params['recorded'] ?? 0) + Number(e.params['merged'] ?? 0)),
    tag(logTone(e), logText(t, e)),
  ]);
  return shell(
    ctx,
    '/',
    t('menuStatus'),
    `${header(t('menuStatus'), t('statusLead'), actions)}
<div class="grid g4">${stat(t('lastSync'), ltr(timeOf(ctx, lastRun)), problem === '' ? '' : t(problem))}${stat(
      t('nextSync'),
      config.sync.paused ? esc(t('paused')) : ltr(timeOf(ctx, next)),
      t('everyMinutes', { n: every }),
    )}${stat(t('sentToday'), ltr(summary.sentToday), '')}${stat(t('waiting'), ltr(summary.waiting), t('waitingHint'))}</div>
${attention}${connections}
<div class="card"><h3>${esc(t('recentSyncs'))}</h3>${table([t('colTime'), t('colRead'), t('colNew'), t('colSent'), t('colResult')], rows, t('nothingHere'))}</div>`,
  );
};
