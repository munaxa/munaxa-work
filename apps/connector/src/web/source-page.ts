import {
  ENGINES,
  PRESETS,
  READ_MODES,
  SOURCES,
  type Engine,
  type ReadMode,
  type SourceKind,
} from '../config.js';
import type { RawReading } from '../normalize.js';

import {
  box,
  button,
  checkbox,
  esc,
  field,
  form,
  header,
  hidden,
  ltr,
  secret,
  select,
  table,
  text,
} from './html.js';
import { shell, type PageContext } from './layout.js';

/**
 * Where punches come from: a database (SQL Server, MySQL, PostgreSQL or an Access file) read the
 * ready-made way, from a view or table, or with an own SELECT; or a system's web API (ZKBio Time,
 * BioStar 2). Matrix COSEC and Keytech show as coming later. Choices are links, so the page
 * needs no script: the form shows only the fields of what is chosen.
 */

export interface SourceView {
  readonly kind: SourceKind;
  readonly engine: Engine;
  readonly mode: ReadMode;
}

const cap = (value: string): string => `${value[0]?.toUpperCase() ?? ''}${value.slice(1)}`;

const pick = <T extends string>(value: string | null, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

export const sourceViewOf = (query: URLSearchParams, ctx: PageContext): SourceView => ({
  kind: pick(query.get('kind'), SOURCES, ctx.config.source),
  engine: pick(query.get('engine'), ENGINES, ctx.config.database.engine),
  mode: pick(query.get('mode'), READ_MODES, ctx.config.database.mode),
});

const link = (view: SourceView): string =>
  `/source?kind=${view.kind}&amp;engine=${view.engine}&amp;mode=${view.mode}`;

const tabs = (items: readonly (readonly [string, string, boolean])[]): string =>
  `<nav class="tabs">${items.map(([href, label, on]) => `<a href="${href}" class="${on ? 'on' : ''}">${esc(label)}</a>`).join('')}</nav>`;

const FORM_ID = 'source-form';

/**
 * Tabs that post what was typed, so a switch keeps it (owner, 22 Dec 2026: switching cleared the
 * fields). Each is a button of the source form; nothing is saved until Save.
 */
const switchTabs = (items: readonly (readonly [SourceView, string, boolean])[]): string =>
  `<nav class="tabs">${items
    .map(
      ([to, label, on]) =>
        `<button type="submit" form="${FORM_ID}" formnovalidate name="switch" value="${esc(`${to.kind}|${to.engine}|${to.mode}`)}" class="${on ? 'on' : ''}">${esc(label)}</button>`,
    )
    .join('')}</nav>`;

const latestTable = (ctx: PageContext, rows: readonly RawReading[]): string =>
  rows.length === 0
    ? ''
    : `<h3 style="margin-top:16px">${esc(ctx.t('latestRead'))}</h3>${table(
        [ctx.t('colNumber'), ctx.t('colDateTime'), ctx.t('colDirection'), ctx.t('colDevice')],
        rows.map((r) => [
          ltr(r.number),
          ltr(
            r.time instanceof Date ? r.time.toISOString().slice(0, 16).replace('T', ' ') : r.time,
          ),
          ltr(r.direction ?? ''),
          `<bdi>${esc(r.device ?? '')}</bdi>`,
        ]),
        '',
      )}`;

const databaseFields = (ctx: PageContext, view: SourceView): string => {
  const { t } = ctx;
  const d = ctx.config.database;
  const keep = t('keepPassword');
  if (view.engine === 'access') {
    return `${field(t('accessFile'), text('accessFile', d.accessFile), t('accessFileHint'))}
${field(t('accessPassword'), secret('accessPassword'), d.accessPassword === '' ? undefined : keep)}`;
  }
  return `<div class="grid" style="grid-template-columns:2fr 1fr;gap:12px">${field(t('server'), text('server', d.server), view.engine === 'sqlserver' ? t('serverHint') : undefined)}${field(t('port'), text('port', d.port, { max: 5 }))}</div>
<div class="grid g3" style="gap:12px">${field(t('databaseName'), text('database', d.database))}${field(t('userName'), text('user', d.user))}${field(t('password'), secret('password'), d.password === '' ? undefined : keep)}</div>
<h3 style="margin-top:6px">${esc(t('secure'))}</h3>
${checkbox('encrypt', d.encrypt, t('encrypt'))}${checkbox('trust', d.trustServerCertificate, t('trustCertificate'), t('trustHint'))}
${field(
  t('minTls'),
  select('minTls', d.minTls, [
    ['TLSv1.2', 'TLS 1.2'],
    ['TLSv1.3', 'TLS 1.3'],
  ]),
)}`;
};

const readFields = (ctx: PageContext, view: SourceView): string => {
  const { t } = ctx;
  const d = ctx.config.database;
  const modes = switchTabs(
    READ_MODES.map((m) => [{ ...view, mode: m }, t(`mode${cap(m)}`), m === view.mode]),
  );
  const hint = `<p class="hint" style="margin:-8px 0 14px">${esc(t(`mode${cap(view.mode)}Hint`))}</p>`;
  if (view.mode === 'preset') {
    return `${modes}${hint}${field(
      t('preset'),
      select(
        'preset',
        d.preset,
        PRESETS.map((p) => [p, t(`preset${cap(p)}`)]),
      ),
    )}`;
  }
  if (view.mode === 'table') {
    const c = d.columns;
    const col = (name: string, label: string, value: string, optional: boolean): string =>
      field(`${label}${optional ? ` (${t('optional')})` : ''}`, text(name, value, { max: 128 }));
    return `${modes}${hint}${field(t('table'), text('table', d.table, { max: 128 }))}<h3>${esc(t('columns'))}</h3>
<div class="grid g2" style="gap:0 12px">${col('colNumber', t('colNumber'), c.number, false)}${col('colTime', t('colDateTime'), c.time, false)}${col('colDirection', t('colDirection'), c.direction, true)}${col('colDevice', t('colDevice'), c.device, true)}${col('colName', t('colName'), c.name, true)}</div>`;
  }
  return `${modes}${hint}<div class="f"><label>${esc(t('query'))}<textarea class="in" name="query" maxlength="8000" spellcheck="false">${esc(d.query)}</textarea></label><p class="hint">${esc(t('queryHint'))}</p></div>`;
};

const webFields = (ctx: PageContext, view: SourceView): string => {
  const { t } = ctx;
  const w = ctx.config.web;
  const system = t(`kind${cap(view.kind)}`);
  const events =
    view.kind === 'biostar2'
      ? `<h3 style="margin-top:6px">${esc(t('events'))}</h3>${['fingerprint', 'card', 'face', 'pin']
          .map((e) =>
            checkbox('event', w.events.includes(e), t(`event${cap(e)}`)).replace(
              'value="1"',
              `value="${e}"`,
            ),
          )
          .join('')}`
      : '';
  return `<div class="card"><h3>${esc(t('webConnection', { system }))}</h3>
${field(t('address'), text('address', w.address, { placeholder: view.kind === 'zkbio' ? 'http://192.168.1.20:8081' : 'https://biostar.local' }), t(view.kind === 'zkbio' ? 'addressHintZkbio' : 'addressHintBiostar'))}
<div class="grid g2" style="gap:12px">${field(t('userName'), text('user', w.user))}${field(t('password'), secret('password'), w.password === '' ? t('webReadOnly') : t('keepPassword'))}</div>
${checkbox('trust', w.trustServerCertificate, t('trustCertificate'), t('trustWebHint'))}${events}</div>`;
};

export const sourcePage = (
  ctx: PageContext,
  view: SourceView,
  tested: readonly RawReading[],
): string => {
  const { t } = ctx;
  const later = view.kind === 'cosec' || view.kind === 'keytech';
  const kinds = later
    ? tabs(SOURCES.map((k) => [link({ ...view, kind: k }), t(`kind${cap(k)}`), k === view.kind]))
    : switchTabs(SOURCES.map((k) => [{ ...view, kind: k }, t(`kind${cap(k)}`), k === view.kind]));
  let body: string;
  if (later) {
    body = box('info', `${t('comingLater')}: ${t('comingLaterHint')}`);
  } else {
    const inner =
      view.kind === 'database'
        ? `<div class="grid g2" style="align-items:start"><div class="card"><h3>${esc(t('dbConnection'))}</h3>${switchTabs(
            ENGINES.map((e) => [{ ...view, engine: e }, t(`engine${cap(e)}`), e === view.engine]),
          )}${databaseFields(ctx, view)}<p class="hint">${esc(t('readOnlyHint'))}</p></div><div class="card"><h3>${esc(t('whatToRead'))}</h3>${readFields(ctx, view)}</div></div>`
        : webFields(ctx, view);
    body = form(
      '/source',
      ctx.csrf,
      `${hidden('kind', view.kind)}${hidden('engine', view.engine)}${hidden('mode', view.mode)}${inner}
<div class="acts">${button(t('save'), 'p', 'then', 'save')}${button(t('saveAndTest'), 's', 'then', 'test')}</div>`,
      ` id="${FORM_ID}"`,
    );
  }
  return shell(
    ctx,
    '/source',
    t('menuSource'),
    `${header(t('menuSource'), t('sourceLead'))}<div class="card"><h3>${esc(t('sourceFrom'))}</h3>${kinds}</div>${body}${latestTable(ctx, tested)}`,
  );
};
