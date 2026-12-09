import { createSign } from 'node:crypto';

import type { IntegrationLogger } from '../integrations/email-transport.js';

/**
 * How a push notification leaves the process (ADR-0089). Like the email transport: one method, so
 * a deployment chooses Firebase Cloud Messaging, the log, or nothing, and the code that decides
 * *what* to say never learns which.
 */
export interface PushMessage {
  readonly token: string;
  readonly title: string;
  readonly body: string;
  /** Where the app opens when the notification is tapped. */
  readonly screen: 'approvals' | 'requests' | 'announcements' | 'missed-punches' | 'home';
  readonly correlationId: string;
  readonly templateKey: string;
}

export type PushOutcome =
  | { readonly delivered: true }
  /** The token no longer reaches an installation; the caller forgets it. */
  | { readonly delivered: false; readonly unregistered: true }
  | { readonly delivered: false; readonly unregistered?: false; readonly error: string };

export interface PushTransport {
  readonly name: string;
  send(message: PushMessage): Promise<PushOutcome>;
}

/** Writes every push into the application log. For a developer machine; refused in production. */
export class LoggingPushTransport implements PushTransport {
  public readonly name = 'log';

  public constructor(private readonly logger: IntegrationLogger) {}

  public send(message: PushMessage): Promise<PushOutcome> {
    this.logger.info(
      {
        templateKey: message.templateKey,
        correlationId: message.correlationId,
        title: message.title,
        body: message.body,
        screen: message.screen,
      },
      'push (log transport)',
    );
    return Promise.resolve({ delivered: true });
  }
}

/** The fields of a Google service account key this transport reads. */
export interface FcmServiceAccount {
  readonly project_id: string;
  readonly client_email: string;
  readonly private_key: string;
}

export const parseServiceAccount = (json: string): FcmServiceAccount | undefined => {
  try {
    const value = JSON.parse(json) as Record<string, unknown>;
    const { project_id: projectId, client_email: email, private_key: key } = value;
    if (typeof projectId !== 'string' || typeof email !== 'string' || typeof key !== 'string') {
      return undefined;
    }
    if (!key.includes('PRIVATE KEY')) return undefined;
    return { project_id: projectId, client_email: email, private_key: key };
  } catch {
    return undefined;
  }
};

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const TIMEOUT_MS = 10_000;
/** Renew the access token this long before Google's one hour runs out. */
const RENEW_MARGIN_MS = 5 * 60_000;

const base64Url = (value: string | Buffer): string =>
  Buffer.from(value).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

/**
 * Firebase Cloud Messaging, HTTP v1 API, signed in as a Google service account whose key comes
 * from the task's secret (`FCM_SERVICE_ACCOUNT_JSON`, from AWS Secrets Manager). No Google SDK: a
 * signed JWT is exchanged for a one-hour access token (RFC 7523), which is kept in memory only.
 *
 * The message carries a title, a body and the screen to open — never a name, a date, a reason or a
 * record identifier — so a lock screen shows nothing an employee's HR file would not. The one
 * exception is an announcement (ADR-0097): its title and the start of its message are what HR wrote
 * for the whole audience, and HR's screen says it shows on lock screens.
 */
export class FcmPushTransport implements PushTransport {
  public readonly name = 'fcm';
  #accessToken: { readonly value: string; readonly expiresAt: number } | undefined;

  public constructor(
    private readonly account: FcmServiceAccount,
    private readonly fetcher: Fetch = (url, init) => fetch(url, init),
    private readonly now: () => number = () => Date.now(),
  ) {}

  public async send(message: PushMessage): Promise<PushOutcome> {
    let accessToken: string;
    try {
      accessToken = await this.#token();
    } catch (error: unknown) {
      return {
        delivered: false,
        error: `auth: ${error instanceof Error ? error.message : 'unknown'}`,
      };
    }
    try {
      const response = await this.fetcher(
        `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(this.account.project_id)}/messages:send`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${accessToken}`,
            'content-type': 'application/json; charset=utf-8',
          },
          body: JSON.stringify({
            message: {
              token: message.token,
              notification: { title: message.title, body: message.body },
              data: { screen: message.screen },
              android: { priority: 'HIGH' },
              apns: { payload: { aps: { sound: 'default' } } },
            },
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
      if (response.ok) return { delivered: true };
      const status = await errorStatusOf(response);
      // UNREGISTERED (sent with a 404): the app was removed or its data cleared; the token will
      // never work again. Only that error code forgets the phone: a bare 404 can also mean a wrong
      // project id, and forgetting every phone of every member because of one misconfiguration
      // would be worse than failed pushes (security review of work#113, L-2). A 400 is not treated
      // so either: it may be this message.
      if (status === 'UNREGISTERED') {
        return { delivered: false, unregistered: true };
      }
      if (response.status === 401) this.#accessToken = undefined;
      return { delivered: false, error: `fcm ${String(response.status)} ${status ?? ''}`.trim() };
    } catch (error: unknown) {
      return { delivered: false, error: error instanceof Error ? error.name : 'UnknownError' };
    }
  }

  async #token(): Promise<string> {
    const cached = this.#accessToken;
    if (cached !== undefined && cached.expiresAt - RENEW_MARGIN_MS > this.now())
      return cached.value;

    const issuedAt = Math.floor(this.now() / 1000);
    const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claims = base64Url(
      JSON.stringify({
        iss: this.account.client_email,
        scope: SCOPE,
        aud: TOKEN_URL,
        iat: issuedAt,
        exp: issuedAt + 3600,
      }),
    );
    const signer = createSign('RSA-SHA256');
    signer.update(`${header}.${claims}`);
    const assertion = `${header}.${claims}.${base64Url(signer.sign(this.account.private_key))}`;

    const response = await this.fetcher(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`token endpoint ${String(response.status)}`);
    const answer = (await response.json()) as { access_token?: unknown; expires_in?: unknown };
    if (typeof answer.access_token !== 'string') throw new Error('no access token');
    const lifetime = typeof answer.expires_in === 'number' ? answer.expires_in : 3600;
    this.#accessToken = { value: answer.access_token, expiresAt: this.now() + lifetime * 1000 };
    return answer.access_token;
  }
}

/** FCM's error status (`UNREGISTERED`, `INVALID_ARGUMENT`, ...), from either error shape. */
const errorStatusOf = async (response: Response): Promise<string | undefined> => {
  try {
    const body = (await response.json()) as {
      error?: { status?: unknown; details?: readonly { errorCode?: unknown }[] };
    };
    const detail = body.error?.details?.find((one) => typeof one.errorCode === 'string');
    if (typeof detail?.errorCode === 'string') return detail.errorCode;
    return typeof body.error?.status === 'string' ? body.error.status : undefined;
  } catch {
    return undefined;
  }
};
