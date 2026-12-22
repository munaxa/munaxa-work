import { INTERVALS, KEEP_DAYS, type Config } from '../config.js';
import type { LogKind } from '../store.js';

import {
  button,
  checkbox,
  esc,
  field,
  form,
  header,
  ltr,
  secret,
  select,
  table,
  tag,
  text,
} from './html.js';
import { shell, type PageContext } from './layout.js';
import { logText, logTone, timeOf } from './status-page.js';

/** The Munaxa connection, Sync settings, Employees check, Activity log and password pages. */

export const keyHint = (key: string): string => key.slice(-4);

export const munaxaPage = (ctx: PageContext): string => {
  const { t, config } = ctx;
  const key = ctx.box.open(config.munaxa.key);
  const site = ctx.store.get('site') ?? '';
  const made = ctx.store.get('keyMadeAt') ?? '';
  const connected =
    site === ''
      ? ''
      : `<div class="card"><h3>${esc(t('munaxaOk'))}</h3>${table(
          ['', ''],
          [
            [esc(t('site')), `<bdi>${esc(site)}</bdi>`],
            [esc(t('keyMade')), ltr(made === '' ? '' : timeOf(ctx, Date.parse(made)))],
          ],
          '',
        )}</div>`;
  return shell(
    ctx,
    '/munaxa',
    t('menuMunaxa'),
    `${header(t('menuMunaxa'), t('munaxaLead'))}<div class="grid g2" style="align-items:start"><div>${form(
      '/munaxa',
      ctx.csrf,
      `<div class="card">${field(t('munaxaAddress'), text('address', config.munaxa.address, { required: true }), t('munaxaAddressHint'))}
${field(t('connectionKey'), `<input class="in mono" type="password" name="key" value="" maxlength="100" autocomplete="off">`, key === '' ? t('connectionKeyHint') : t('keySaved', { hint: keyHint(key) }))}
${checkbox('useProxy', config.munaxa.useProxy, t('useProxy'))}${field(t('proxy'), text('proxy', config.munaxa.proxy, { placeholder: 'http://proxy:8080' }), t('proxyHint'))}
<p class="hint">${esc(t('munaxaSafe'))}</p>
<div class="acts" style="margin-top:14px">${button(t('save'), 'p', 'then', 'save')}${button(t('saveAndTest'), 's', 'then', 'test')}</div></div>`,
    )}${connected}</div>
<div class="card"><h3>${esc(t('keyHelp'))}</h3><ol class="steps">${[
      'keyStep1',
      'keyStep2',
      'keyStep3',
      'keyStep4',
    ]
      .map((k) => `<li>${esc(t(k))}</li>`)
      .join('')}</ol></div></div>`,
  );
};

const zones = (): readonly string[] => {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['UTC'];
  }
};

export const syncPage = (ctx: PageContext): string => {
  const { t, config } = ctx;
  const s: Config['sync'] = config.sync;
  const today = new Date().toISOString().slice(0, 10);
  return shell(
    ctx,
    '/sync',
    t('menuSync'),
    `${header(t('menuSync'), t('syncLead'))}<div class="grid g2" style="align-items:start"><div>${form(
      '/sync',
      ctx.csrf,
      `<div class="card"><h3>${esc(t('schedule'))}</h3>
${field(
  t('sendEvery'),
  select(
    'everyMinutes',
    String(s.everyMinutes),
    INTERVALS.map((n) => [String(n), t('minutes', { n })]),
  ),
)}
${field(t('startFrom'), text('startFrom', s.startFrom, { type: 'date' }), t('startFromHint'))}
${field(
  t('zone'),
  select(
    'zone',
    s.zone,
    (zones().includes(s.zone) ? zones() : [s.zone, ...zones()]).map((z) => [z, z]),
  ),
  t('zoneHint'),
)}</div>
<div class="card"><h3>${esc(t('offline'))}</h3><p class="hint" style="margin:-6px 0 12px">${esc(t('offlineHint'))}</p>
${field(
  t('keepFor'),
  select(
    'keepDays',
    String(s.keepDays),
    KEEP_DAYS.map((n) => [String(n), t('days', { n })]),
  ),
)}</div>
<div class="card"><h3>${esc(t('thisPage'))}</h3>${field(t('port'), text('port', String(s.port), { type: 'number', max: 5 }), t('portHint'))}<p class="hint">${esc(t('localOnly'))}</p></div>
<div class="acts">${button(t('save'), 'p')}</div>`,
    )}</div><div class="card"><h3>${esc(t('sendOld'))}</h3><p class="hint" style="margin:-6px 0 12px">${esc(t('sendOldHint'))}</p>${form(
      '/send-old',
      ctx.csrf,
      `<div class="row">${field(t('from'), text('from', s.startFrom, { type: 'date' }))}${field(t('to'), text('to', today, { type: 'date' }))}</div>${button(t('sendOldButton'), 's')}`,
    )}</div></div>`,
  );
};

export const employeesPage = (ctx: PageContext, show: string): string => {
  const { t } = ctx;
  const users = ctx.store.users();
  const bad = users.filter((u) => !u.matched && u.ignored !== true);
  const shown = show === 'ok' ? users.filter((u) => u.matched) : show === 'all' ? users : bad;
  const checked = Number(ctx.store.get('usersCheckedMs') ?? '0');
  const tab = (key: string, label: string, n: number): string =>
    `<a href="/employees?show=${key}" class="${show === key || (key === 'bad' && show !== 'ok' && show !== 'all') ? 'on' : ''}">${esc(label)} (${String(n)})</a>`;
  const rows = shown.map((u) => [
    ltr(u.number),
    `<bdi>${esc(u.name ?? '')}</bdi>`,
    u.matched
      ? `<bdi>${esc(u.employeeName ?? '')}</bdi>${u.employeeNumber === undefined ? '' : `, ${ltr(u.employeeNumber)}`}`
      : '',
    u.matched
      ? tag('ok', t('matched'))
      : u.ignored === true
        ? tag('set', t('ignoredInMunaxa'))
        : tag('bad', t('noEmployee')),
  ]);
  return shell(
    ctx,
    '/employees',
    t('menuEmployees'),
    `${header(t('menuEmployees'), t('employeesLead'), form('/employees/check', ctx.csrf, button(t('checkAgain'), 'p')))}
<div class="box info"><span>${esc(t('employeesRule'))}</span></div>
<div class="grid g3"><div class="card stat"><p class="k">${esc(t('deviceUsers'))}</p><p class="v">${String(users.length)}</p></div><div class="card stat"><p class="k">${esc(t('matched'))}</p><p class="v">${String(users.filter((u) => u.matched).length)}</p></div><div class="card stat"><p class="k">${esc(t('notMatched'))}</p><p class="v">${String(bad.length)}</p></div></div>
<p class="hint" style="margin-bottom:10px">${esc(checked > 0 ? t('checkedAt', { time: timeOf(ctx, checked) }) : t('notChecked'))}</p>
<nav class="tabs">${tab('bad', t('notMatched'), bad.length)}${tab('ok', t('matched'), users.filter((u) => u.matched).length)}${tab('all', t('all'), users.length)}</nav>
${table([t('colNumber'), t('colName'), t('employeeInMunaxa'), t('statusCol')], rows, t('nothingHere'))}
<div class="card" style="margin-top:16px"><h3>${esc(t('howToFix'))}</h3><p class="hint">${esc(t('howToFixHint'))}</p></div>`,
  );
};

export const LOG_KINDS: readonly (readonly [string, LogKind | undefined, string])[] = [
  ['all', undefined, 'kindAll'],
  ['sync', 'sync', 'kindSync'],
  ['problem', 'problem', 'kindProblem'],
  ['settings', 'settings', 'kindSettings'],
];

export const activityPage = (ctx: PageContext, kind: string): string => {
  const { t } = ctx;
  const chosen = LOG_KINDS.find(([k]) => k === kind) ?? LOG_KINDS[0];
  const entries = ctx.store.logs(chosen?.[1], 300);
  return shell(
    ctx,
    '/activity',
    t('menuActivity'),
    `${header(t('menuActivity'), t('activityLead'), `<a class="b" href="/activity.csv">${esc(t('download'))}</a>`)}
<nav class="tabs">${LOG_KINDS.map(([k, , label]) => `<a href="/activity?kind=${k}" class="${k === chosen?.[0] ? 'on' : ''}">${esc(t(label))}</a>`).join('')}</nav>
${table(
  [t('colTime'), t('whatHappened')],
  entries.map((e) => [ltr(timeOf(ctx, e.atMs)), tag(logTone(e), logText(t, e))]),
  t('nothingHere'),
)}`,
  );
};

export const passwordPage = (ctx: PageContext): string => {
  const { t } = ctx;
  return shell(
    ctx,
    '/password',
    t('changePassword'),
    `${header(t('changePassword'), t('passwordRule'))}<div class="card" style="max-width:480px">${form(
      '/password',
      ctx.csrf,
      `${field(t('currentPassword'), secret('current', 'current-password'))}${field(t('newPassword'), secret('password', 'new-password'), t('passwordRule'))}${field(t('passwordAgain'), secret('password2', 'new-password'))}${button(t('save'), 'p')}`,
    )}</div>`,
  );
};
