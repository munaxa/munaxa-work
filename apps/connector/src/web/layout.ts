import type { Config } from '../config.js';
import { VERSION } from '../munaxa-client.js';
import type { SecretBox } from '../secret-box.js';
import type { Store } from '../store.js';
import type { Syncer } from '../sync.js';

import { box, button, esc, form, icon, secret, type Lang, type Translate } from './html.js';

/** What every page is drawn from. */
export interface PageContext {
  readonly lang: Lang;
  readonly t: Translate;
  readonly csrf: string;
  readonly flash?: { readonly tone: 'ok' | 'bad' | 'info'; readonly text: string };
  readonly config: Config;
  readonly store: Store;
  readonly syncer: Syncer;
  readonly box: SecretBox;
}

const head = (lang: Lang, t: Translate, title: string): string =>
  `<!doctype html><html lang="${lang}" dir="${t('dir')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · Munaxa ${esc(t('app'))}</title><link rel="stylesheet" href="/app.css"></head>`;

const languageLink = (lang: Lang, t: Translate, back: string): string =>
  `<a class="chip" href="/language?to=${lang === 'en' ? 'ar' : 'en'}&amp;back=${encodeURIComponent(back)}">${esc(t('otherLanguage'))}</a>`;

/** The first-run and sign-in pages: the brand on one side, the password on the other. */
export const authPage = (
  lang: Lang,
  t: Translate,
  csrf: string,
  kind: 'setup' | 'signIn',
  problem?: string,
): string => {
  const facts = ['fact1', 'fact2', 'fact3']
    .map((key) => `<div><span>${icon('check', 15)}</span>${esc(t(key))}</div>`)
    .join('');
  const fields =
    kind === 'setup'
      ? `<div class="f"><label>${esc(t('password'))}${secret('password', 'new-password')}</label><p class="hint">${esc(t('passwordRule'))}</p></div>
         <div class="f"><label>${esc(t('passwordAgain'))}${secret('password2', 'new-password')}</label></div>`
      : `<div class="f"><label>${esc(t('password'))}${secret('password', 'current-password')}</label></div>`;
  const title = t(kind === 'setup' ? 'setupTitle' : 'signInTitle');
  return `${head(lang, t, title)}<body><div class="split">
<section class="brand"><span class="word">Munaxa</span><p class="prod">${esc(t('app'))}</p><h2>${esc(t('tagline'))}</h2><div class="facts">${facts}</div></section>
<section class="auth"><div class="top">${languageLink(lang, t, kind === 'setup' ? '/setup' : '/sign-in')}</div>
<div class="inner"><div class="badge">${icon('lock', 26)}</div><h1>${esc(title)}</h1><p class="lead">${esc(t(kind === 'setup' ? 'setupLead' : 'signInLead'))}</p>
<div style="margin-top:24px">${problem === undefined ? '' : box('bad', problem)}${form(
    kind === 'setup' ? '/setup' : '/sign-in',
    csrf,
    `${fields}${button(t(kind === 'setup' ? 'setupButton' : 'signInButton'), 'p').replace('class="b p"', 'class="b p wide"')}`,
  )}</div>
<p class="hint" style="margin-top:22px">${esc(t(kind === 'setup' ? 'setupNote' : 'signInNote'))}</p></div>
<p class="foot">${esc(t('version', { version: VERSION }))}</p></section></div></body></html>`;
};

export const MENU = [
  ['/', 'menuStatus', 'home'],
  ['/source', 'menuSource', 'db'],
  ['/munaxa', 'menuMunaxa', 'cloud'],
  ['/sync', 'menuSync', 'sync'],
  ['/employees', 'menuEmployees', 'users'],
  ['/activity', 'menuActivity', 'log'],
] as const;

/** The signed-in pages: the menu on the start side, the state of the service on top. */
export const shell = (ctx: PageContext, path: string, title: string, inner: string): string => {
  const { t, lang } = ctx;
  const unmatched = ctx.store.users().filter((u) => !u.matched && u.ignored !== true).length;
  const nav = MENU.map(([href, key, ic]) => {
    const count =
      href === '/employees' && unmatched > 0 ? `<span class="cnt">${String(unmatched)}</span>` : '';
    return `<a href="${href}" class="${href === path ? 'on' : ''}">${icon(ic, 19)}${esc(t(key))}${count}</a>`;
  }).join('');
  const paused = ctx.config.sync.paused;
  return `${head(lang, t, title)}<body><div class="app">
<aside class="side"><span class="word">Munaxa</span><p class="prod">${esc(t('app'))}</p><nav class="nav">${nav}</nav>
<div class="bottom nav"><a href="/password" class="${path === '/password' ? 'on' : ''}">${icon('key', 19)}${esc(t('changePassword'))}</a>${form('/sign-out', ctx.csrf, `<button type="submit">${icon('out', 19)}${esc(t('signOut'))}</button>`)}<p class="ver">${esc(t('version', { version: VERSION }))}</p></div></aside>
<div class="main"><div class="bar"><span class="pill${paused ? ' off' : ''}"><i></i>${esc(t(paused ? 'paused' : 'running'))}</span>${languageLink(lang, t, path)}</div>
<main class="content">${ctx.flash === undefined ? '' : box(ctx.flash.tone, ctx.flash.text)}${inner}</main></div></div></body></html>`;
};
