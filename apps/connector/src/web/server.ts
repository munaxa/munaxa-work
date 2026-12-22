import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

import { hashPassword, MIN_PASSWORD, verifyPassword } from '../password.js';
import type { SecretBox } from '../secret-box.js';
import type { Store } from '../store.js';
import type { Syncer } from '../sync.js';

import { runAction, type Settings } from './actions.js';
import { translator, type Lang } from './html.js';
import { authPage, type PageContext } from './layout.js';
import {
  activityPage,
  employeesPage,
  LOG_KINDS,
  munaxaPage,
  passwordPage,
  syncPage,
} from './other-pages.js';
import { COOKIE, sameToken, Sessions, SignInLimit, type Session } from './sessions.js';
import { sourcePage, sourceViewOf } from './source-page.js';
import { logText, statusPage, timeOf } from './status-page.js';
import { STYLE } from './style.js';

/**
 * The settings website. It listens on 127.0.0.1 only and answers only when the address typed is
 * this computer (so another site cannot reach it through a renamed address). No page has a
 * script; every change is a form post carrying the session's anti-forgery token.
 */

const MAX_BODY = 64 * 1024;

const SECURITY_HEADERS = {
  'content-security-policy':
    "default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
  'cache-control': 'no-store',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
};

const cookies = (req: IncomingMessage): Map<string, string> =>
  new Map(
    (req.headers.cookie ?? '')
      .split(';')
      .map((part) => part.trim().split('='))
      .filter((pair): pair is [string, string] => pair.length === 2 && pair[0] !== '')
      .map(([k, v]) => [k, decodeURIComponent(v)]),
  );

const readBody = (req: IncomingMessage): Promise<URLSearchParams | undefined> =>
  new Promise((resolve) => {
    if (!(req.headers['content-type'] ?? '').startsWith('application/x-www-form-urlencoded')) {
      resolve(undefined);
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        req.destroy();
        resolve(undefined);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(new URLSearchParams(Buffer.concat(chunks).toString('utf8'))));
    req.on('error', () => resolve(undefined));
  });

export class SettingsWebsite {
  private readonly sessions = new Sessions();
  private readonly limit = new SignInLimit();
  private server: Server | undefined;
  private signIns: Promise<unknown> = Promise.resolve();

  public constructor(
    private readonly settings: Settings,
    private readonly store: Store,
    private readonly syncer: Syncer,
    private readonly box: SecretBox,
    private readonly port: number,
  ) {}

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.signIns.then(work, work);
    this.signIns = next.catch(() => undefined);
    return next;
  }

  public listen(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server = createServer((req, res) => {
        this.handle(req, res).catch(() => {
          if (!res.headersSent) this.send(res, 500, 'text/plain; charset=utf-8', 'Error');
        });
      });
      this.server.headersTimeout = 20_000;
      this.server.requestTimeout = 120_000;
      this.server.once('error', reject);
      this.server.listen(this.port, '127.0.0.1', () => resolve());
    });
  }

  public close(): Promise<void> {
    return new Promise((resolve) => {
      if (this.server === undefined) resolve();
      else this.server.close(() => resolve());
    });
  }

  private hostAllowed(req: IncomingMessage): boolean {
    const host = (req.headers.host ?? '').toLowerCase();
    const port = String(this.port);
    return host === `localhost:${port}` || host === `127.0.0.1:${port}`;
  }

  /** A post must come from this website's own pages. */
  private sameOrigin(req: IncomingMessage): boolean {
    const site = req.headers['sec-fetch-site'];
    if (site !== undefined && site !== 'same-origin' && site !== 'none') return false;
    const origin = req.headers.origin;
    if (origin === undefined || origin === 'null') return origin === undefined;
    return origin === `http://${(req.headers.host ?? '').toLowerCase()}`;
  }

  private send(
    res: ServerResponse,
    status: number,
    type: string,
    body: string,
    headers: Record<string, string> = {},
  ): void {
    res.writeHead(status, { ...SECURITY_HEADERS, 'content-type': type, ...headers });
    res.end(body);
  }

  private redirect(res: ServerResponse, to: string, session?: Session): void {
    res.writeHead(303, {
      ...SECURITY_HEADERS,
      location: to,
      ...(session === undefined ? {} : { 'set-cookie': this.cookie(session) }),
    });
    res.end();
  }

  private cookie(session: Session): string {
    return `${COOKIE}=${session.id}; Path=/; HttpOnly; SameSite=Strict`;
  }

  private langOf(req: IncomingMessage): Lang {
    const chosen = cookies(req).get('mx_lang');
    if (chosen === 'ar' || chosen === 'en') return chosen;
    return this.settings.get().language;
  }

  private context(req: IncomingMessage, session: Session): PageContext {
    const lang = this.langOf(req);
    const flash = session.flash;
    delete session.flash;
    return {
      lang,
      t: translator(lang),
      csrf: session.csrf,
      ...(flash === undefined ? {} : { flash }),
      config: this.settings.get(),
      store: this.store,
      syncer: this.syncer,
      box: this.box,
    };
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!this.hostAllowed(req)) {
      this.send(res, 421, 'text/plain; charset=utf-8', 'This page opens only at http://localhost.');
      return;
    }
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;
    if (req.method === 'GET' && path === '/app.css') {
      this.send(res, 200, 'text/css; charset=utf-8', STYLE, { 'cache-control': 'max-age=3600' });
      return;
    }
    if (req.method === 'GET' && path === '/language') {
      const to = url.searchParams.get('to') === 'ar' ? 'ar' : 'en';
      const back = url.searchParams.get('back') ?? '/';
      res.writeHead(303, {
        ...SECURITY_HEADERS,
        location: /^\/[a-z-]*$/.test(back) ? back : '/',
        'set-cookie': `mx_lang=${to}; Path=/; Max-Age=31536000; SameSite=Strict`,
      });
      res.end();
      return;
    }
    let session = this.sessions.find(cookies(req).get(COOKIE));
    const fresh = session === undefined;
    session ??= this.sessions.start(false);
    const extra = fresh ? { 'set-cookie': this.cookie(session) } : {};
    const lang = this.langOf(req);
    const t = translator(lang);

    let form: URLSearchParams | undefined;
    if (req.method === 'POST') {
      form = await readBody(req);
      if (
        form === undefined ||
        !this.sameOrigin(req) ||
        !sameToken(form.get('csrf') ?? '', session.csrf)
      ) {
        session.flash = { tone: 'bad', text: t('form.expired') };
        this.redirect(res, session.signedIn ? path : '/', session);
        return;
      }
    } else if (req.method !== 'GET') {
      this.send(res, 405, 'text/plain; charset=utf-8', 'Method not allowed');
      return;
    }

    const html = (body: string): void =>
      this.send(res, 200, 'text/html; charset=utf-8', body, extra);
    const hasPassword = this.settings.get().passwordHash !== undefined;

    // --- not signed in ---------------------------------------------------------------------------
    if (!hasPassword) {
      if (form !== undefined && path === '/setup') {
        const password = form.get('password') ?? '';
        if (password.length < MIN_PASSWORD)
          return html(authPage(lang, t, session.csrf, 'setup', t('form.passwordShort')));
        if (password !== form.get('password2'))
          return html(authPage(lang, t, session.csrf, 'setup', t('form.passwordsDiffer')));
        this.settings.set(
          { ...this.settings.get(), passwordHash: await hashPassword(password), language: lang },
          'settings.firstRun',
        );
        this.sessions.end(session.id);
        this.redirect(res, '/', this.sessions.start(true));
        return;
      }
      if (path !== '/setup') return this.redirect(res, '/setup', session);
      return html(authPage(lang, t, session.csrf, 'setup'));
    }
    if (!session.signedIn) {
      if (form !== undefined && path === '/sign-in') {
        // One password check at a time, so parallel tries cannot get past the lock (review L-1).
        const problem = await this.serial(async () => {
          const locked = this.limit.lockedMinutes();
          if (locked > 0) return t('form.tooManyTries', { minutes: locked });
          if (await verifyPassword(form.get('password') ?? '', this.settings.get().passwordHash)) {
            return undefined;
          }
          this.limit.failed();
          return t('form.wrongPassword');
        });
        if (problem !== undefined) return html(authPage(lang, t, session.csrf, 'signIn', problem));
        this.limit.succeeded();
        this.sessions.end(session.id);
        this.redirect(res, '/', this.sessions.start(true));
        return;
      }
      if (path !== '/sign-in') return this.redirect(res, '/sign-in', session);
      return html(authPage(lang, t, session.csrf, 'signIn'));
    }

    // --- signed in -------------------------------------------------------------------------------
    if (form !== undefined) {
      const to = await runAction(
        {
          settings: this.settings,
          store: this.store,
          syncer: this.syncer,
          box: this.box,
          sessions: this.sessions,
        },
        path,
        form,
        session,
        t,
      );
      this.redirect(res, to);
      return;
    }
    const ctx = this.context(req, session);
    switch (path) {
      case '/':
        return html(statusPage(ctx));
      case '/source': {
        const tested = session.tested ?? [];
        delete session.tested;
        const shown = session.draft === undefined ? ctx : { ...ctx, config: session.draft };
        delete session.draft;
        return html(sourcePage(shown, sourceViewOf(url.searchParams, ctx), tested));
      }
      case '/munaxa':
        return html(munaxaPage(ctx));
      case '/sync':
        return html(syncPage(ctx));
      case '/employees':
        return html(employeesPage(ctx, url.searchParams.get('show') ?? 'bad'));
      case '/activity':
        return html(activityPage(ctx, url.searchParams.get('kind') ?? 'all'));
      case '/activity.csv':
        return this.send(res, 200, 'text/csv; charset=utf-8', this.csv(ctx), {
          'content-disposition': 'attachment; filename="connector-activity.csv"',
        });
      case '/password':
        return html(passwordPage(ctx));
      case '/setup':
      case '/sign-in':
        return this.redirect(res, '/');
      default:
        return this.send(res, 404, 'text/plain; charset=utf-8', 'Not found');
    }
  }

  private csv(ctx: PageContext): string {
    const cell = (value: string): string =>
      `"${value.replace(/"/g, '""').replace(/^[=+\-@]/, "'$&")}"`;
    const lines = this.store
      .logs(LOG_KINDS[0]?.[1], 100_000)
      .map((e) => [cell(timeOf(ctx, e.atMs)), cell(e.kind), cell(logText(ctx.t, e))].join(','));
    return `﻿${[`${cell(ctx.t('colTime'))},kind,${cell(ctx.t('whatHappened'))}`, ...lines].join('\r\n')}\r\n`;
  }
}
