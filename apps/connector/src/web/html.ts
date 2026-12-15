import { AR } from './text-ar.js';
import { EN, type TextKey } from './text-en.js';

/**
 * Small HTML helpers for the settings website. Every value that came from a person, a database
 * or Munaxa goes through `esc`. The pages have no script at all: plain forms that post back.
 */

export type Lang = 'en' | 'ar';
export type Params = Readonly<Record<string, string | number>>;
export type Translate = (key: string, params?: Params) => string;

export const esc = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const fill = (text: string, params: Params | undefined): string =>
  text.replace(/\{(\w+)\}/g, (all, name: string) =>
    params?.[name] === undefined ? all : String(params[name]),
  );

/** Answers the words for a key, or the key itself when there are none (never shown raw text). */
export const translator =
  (lang: Lang): Translate =>
  (key, params) => {
    const table: Readonly<Record<string, string>> = lang === 'ar' ? AR : EN;
    return fill(table[key] ?? EN[key as TextKey] ?? key, params);
  };

export const hasText = (key: string): boolean => key in EN;

const ICONS: Readonly<Record<string, string>> = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  db: '<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13"/><path d="M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
  cloud: '<path d="M7 18h10a4.5 4.5 0 0 0 .6-9A6 6 0 0 0 6.3 10 4 4 0 0 0 7 18z"/>',
  sync: '<path d="M20 11a8 8 0 0 0-14.3-4.3L4 9"/><path d="M4 4v5h5"/><path d="M4 13a8 8 0 0 0 14.3 4.3L20 15"/><path d="M20 20v-5h-5"/>',
  users:
    '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M18 14.8c2 .7 3.2 2.4 3.5 5.2"/>',
  log: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M9 12h7M9 16h7"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>',
  out: '<path d="M14 4h5v16h-5"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  warn: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/>',
};

export const icon = (name: string, size = 18): string =>
  `<svg viewBox="0 0 24 24" width="${String(size)}" height="${String(size)}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ''}</svg>`;

export type Tone = 'ok' | 'warn' | 'bad' | 'set';

export const tag = (tone: Tone, text: string): string =>
  `<span class="tag ${tone}">${icon(tone === 'ok' ? 'check' : tone === 'set' ? 'sync' : 'warn', 13)}${esc(text)}</span>`;

export const box = (tone: 'ok' | 'bad' | 'info', text: string): string =>
  `<div class="box ${tone}" role="${tone === 'bad' ? 'alert' : 'status'}">${icon(tone === 'ok' ? 'check' : tone === 'bad' ? 'warn' : 'info', 18)}<span>${esc(text)}</span></div>`;

export const hidden = (name: string, value: string): string =>
  `<input type="hidden" name="${esc(name)}" value="${esc(value)}">`;

export const field = (label: string, input: string, hint?: string): string =>
  `<div class="f"><label>${esc(label)}${input}</label>${hint === undefined ? '' : `<p class="hint">${esc(hint)}</p>`}</div>`;

export const text = (
  name: string,
  value: string,
  options: {
    type?: string;
    ltr?: boolean;
    placeholder?: string;
    required?: boolean;
    max?: number;
  } = {},
): string =>
  `<input class="in${options.ltr === false ? '' : ' mono'}" type="${options.type ?? 'text'}" name="${esc(name)}" value="${esc(value)}"${options.placeholder === undefined ? '' : ` placeholder="${esc(options.placeholder)}"`}${options.required === true ? ' required' : ''} maxlength="${String(options.max ?? 300)}" autocomplete="off" spellcheck="false">`;

export const secret = (name: string, autocomplete = 'off'): string =>
  `<input class="in" type="password" name="${esc(name)}" value="" maxlength="300" autocomplete="${autocomplete}">`;

export const select = (
  name: string,
  value: string,
  choices: readonly (readonly [string, string])[],
): string =>
  `<select class="in" name="${esc(name)}">${choices
    .map(
      ([v, label]) =>
        `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(label)}</option>`,
    )
    .join('')}</select>`;

export const checkbox = (name: string, on: boolean, label: string, hint?: string): string =>
  `<label class="tog-row"><input type="checkbox" name="${esc(name)}" value="1"${on ? ' checked' : ''}><span><b>${esc(label)}</b>${hint === undefined ? '' : `<small>${esc(hint)}</small>`}</span></label>`;

export const radio = (
  name: string,
  value: string,
  on: boolean,
  label: string,
  hint: string,
): string =>
  `<label class="choice"><input type="radio" name="${esc(name)}" value="${esc(value)}"${on ? ' checked' : ''}><span><b>${esc(label)}</b><small>${esc(hint)}</small></span></label>`;

export const button = (
  label: string,
  kind: 'p' | 's' | '' = '',
  name?: string,
  value?: string,
): string =>
  `<button class="b ${kind}" type="submit"${name === undefined ? '' : ` name="${esc(name)}" value="${esc(value ?? '')}"`}>${esc(label)}</button>`;

/** A form that posts to `action` with the page's anti-forgery token. */
export const form = (action: string, csrf: string, body: string, extra = ''): string =>
  `<form method="post" action="${esc(action)}"${extra}>${hidden('csrf', csrf)}${body}</form>`;

/** Tables use the same look everywhere: one header row, light lines, numbers left to right. */
export const table = (
  heads: readonly string[],
  rows: readonly (readonly string[])[],
  empty: string,
): string =>
  `<div class="tbl"><table><thead><tr>${heads.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${
    rows.length === 0
      ? `<tr><td colspan="${String(heads.length)}" class="muted">${esc(empty)}</td></tr>`
      : rows.map((cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')
  }</tbody></table></div>`;

export const ltr = (value: unknown): string => `<bdi class="mono">${esc(value)}</bdi>`;

export const header = (title: string, lead: string, actions = ''): string =>
  `<div class="hd"><div><h1>${esc(title)}</h1><p>${esc(lead)}</p></div><div class="acts">${actions}</div></div>`;
