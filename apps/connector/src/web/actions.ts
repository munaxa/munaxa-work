import type { Config } from '../config.js';
import { MunaxaClient, MunaxaError } from '../munaxa-client.js';
import { hashPassword, MIN_PASSWORD, verifyPassword } from '../password.js';
import type { SecretBox } from '../secret-box.js';
import { makeSource } from '../sources/make-source.js';
import { SourceError } from '../sources/source.js';
import type { LogEntry, Store } from '../store.js';
import type { Syncer } from '../sync.js';

import {
  DAY_TEXT,
  munaxaForm,
  sourceDraft,
  sourceForm,
  syncForm,
  type FormResult,
} from './forms.js';
import { hasText, type Translate } from './html.js';
import type { Session, Sessions } from './sessions.js';

/** What the signed-in forms do: save settings, test connections, sync, check employees. */

export interface Settings {
  get(): Config;
  /** Saves and writes one line in the Activity log. */
  set(config: Config, logKey: string, params?: LogEntry['params']): void;
}

export interface ActionDeps {
  readonly settings: Settings;
  readonly store: Store;
  readonly syncer: Syncer;
  readonly box: SecretBox;
  readonly sessions: Sessions;
}

export const problemText = (t: Translate, error: unknown): string => {
  if (error instanceof SourceError || error instanceof MunaxaError) {
    const detail =
      error instanceof SourceError && error.detail !== undefined
        ? ` (${error.detail.slice(0, 200)})`
        : '';
    return `${t(error.key)}${detail}`;
  }
  return t('sync.failed');
};

/** Does what a form asks and answers where to go next, with a message for the next page. */
export const runAction = async (
  deps: ActionDeps,
  path: string,
  form: URLSearchParams,
  session: Session,
  t: Translate,
): Promise<string> => {
  const { settings, store, syncer, box, sessions } = deps;
  const say = (tone: 'ok' | 'bad' | 'info', text: string): void => {
    session.flash = { tone, text };
  };
  const config = settings.get();
  const saveForm = (result: FormResult, logKey: string): Config | undefined => {
    if (!result.ok) {
      say('bad', t(hasText(result.key) ? result.key : 'form.bad'));
      return undefined;
    }
    settings.set(result.config, logKey);
    say('ok', t('saved'));
    return result.config;
  };
  switch (path) {
    case '/sign-out':
      sessions.end(session.id);
      return '/sign-in';
    case '/password': {
      if (!(await verifyPassword(form.get('current') ?? '', config.passwordHash)))
        say('bad', t('form.wrongPassword'));
      else if ((form.get('password') ?? '').length < MIN_PASSWORD)
        say('bad', t('form.passwordShort'));
      else if (form.get('password') !== form.get('password2'))
        say('bad', t('form.passwordsDiffer'));
      else {
        settings.set(
          { ...config, passwordHash: await hashPassword(form.get('password') ?? '') },
          'settings.password',
        );
        sessions.endAllBut(session.id);
        say('ok', t('settings.password'));
        return '/';
      }
      return '/password';
    }
    case '/source': {
      // A switch of source, database type or read method: show the page again with what was
      // typed, nothing saved (owner, 22 Dec 2026).
      const to = (form.get('switch') ?? '').split('|');
      if (to.length === 3) {
        session.draft = sourceDraft(form, config);
        return `/source?kind=${to[0] ?? ''}&engine=${to[1] ?? ''}&mode=${to[2] ?? ''}`.replace(
          /[^\w/?=&.-]/g,
          '',
        );
      }
      const next = saveForm(sourceForm(form, config, box), 'settings.source');
      const back =
        `/source?kind=${form.get('kind') ?? ''}&engine=${form.get('engine') ?? ''}&mode=${form.get('mode') ?? ''}`.replace(
          /[^\w/?=&.-]/g,
          '',
        );
      if (next !== undefined && form.get('then') === 'test') {
        const source = makeSource(next, box);
        try {
          const result = await source.test();
          say(
            'ok',
            t(next.source === 'database' ? 'testOk' : 'testOkWeb', {
              count: result.count ?? result.latest.length,
            }),
          );
          session.tested = result.latest;
        } catch (error) {
          say('bad', problemText(t, error));
        } finally {
          await source.close();
        }
      }
      return back;
    }
    case '/munaxa': {
      const next = saveForm(munaxaForm(form, config, box), 'settings.munaxa');
      if (next !== undefined && form.get('then') === 'test') {
        try {
          const hello = await new MunaxaClient(
            next.munaxa.address,
            box.open(next.munaxa.key),
            next.munaxa.useProxy ? next.munaxa.proxy : undefined,
          ).hello();
          store.set('site', hello.site);
          store.set('keyMadeAt', hello.keyMadeAt ?? '');
          say('ok', t('munaxaOk'));
        } catch (error) {
          say('bad', problemText(t, error));
        }
      }
      return '/munaxa';
    }
    case '/sync':
      saveForm(syncForm(form, config), 'settings.sync');
      return '/sync';
    case '/send-old': {
      const from = form.get('from') ?? '';
      const until = form.get('to') ?? '';
      if (!DAY_TEXT.test(from) || !DAY_TEXT.test(until)) say('bad', t('sync.badDates'));
      else {
        try {
          const result = await syncer.sendOld(from, until);
          say('ok', t('sync.oldRead', { from, until, added: result.added }));
        } catch (error) {
          say('bad', problemText(t, error));
        }
      }
      return '/sync';
    }
    case '/sync-now': {
      const result = await syncer.runNow();
      if (result.problem === undefined) say('ok', t('sync.started'));
      else say('bad', t(result.problem));
      return '/';
    }
    case '/pause':
    case '/resume':
      settings.set(
        { ...config, sync: { ...config.sync, paused: path === '/pause' } },
        path === '/pause' ? 'sync.pausedNow' : 'sync.resumedNow',
      );
      say('ok', t(path === '/pause' ? 'sync.pausedNow' : 'sync.resumedNow'));
      return '/';
    case '/employees/check':
      try {
        const count = await syncer.checkEmployees();
        say('ok', `${t('deviceUsers')}: ${String(count)}`);
      } catch (error) {
        say('bad', problemText(t, error));
      }
      return '/employees';
    default:
      return '/';
  }
};
