import { createVerify, generateKeyPairSync } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { FcmPushTransport, parseServiceAccount, type PushMessage } from './push-transport.js';

/**
 * ADR-0089: Firebase Cloud Messaging HTTP v1 without a Google SDK. The properties: the access token
 * is asked for with a JWT signed by the service account's own key, and reused until near expiry;
 * the message carries only a title, a body and the screen; a 404 UNREGISTERED says forget the
 * token; and no failure throws.
 */

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const account = {
  project_id: 'munaxa-work-test',
  client_email: 'push@munaxa-work-test.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
};

const message: PushMessage = {
  token: 'a'.repeat(64),
  title: 'Leave approved',
  body: 'Your leave request was approved.',
  screen: 'requests',
  correlationId: 'corr-1',
  templateKey: 'leave.approved',
};

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

const stage = (sendAnswer: () => Response) => {
  const calls: Call[] = [];
  const transport = new FcmPushTransport(account, (url, init) => {
    calls.push({ url, init });
    if (url === 'https://oauth2.googleapis.com/token') {
      return Promise.resolve(Response.json({ access_token: 'ya29.test', expires_in: 3600 }));
    }
    return Promise.resolve(sendAnswer());
  });
  return { transport, calls };
};

describe('FCM push transport', () => {
  it('signs in with a JWT the service account signed, then sends title, body and screen only', async () => {
    const { transport, calls } = stage(() => Response.json({ name: 'projects/x/messages/1' }));

    await expect(transport.send(message)).resolves.toEqual({ delivered: true });

    const assertion = new URLSearchParams(calls[0]?.init.body as string).get('assertion') ?? '';
    const [header, claims, signature] = assertion.split('.');
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${header ?? ''}.${claims ?? ''}`);
    expect(verifier.verify(publicKey, Buffer.from(signature ?? '', 'base64url'))).toBe(true);
    expect(JSON.parse(Buffer.from(claims ?? '', 'base64url').toString())).toMatchObject({
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
    });

    expect(calls[1]?.url).toBe(
      'https://fcm.googleapis.com/v1/projects/munaxa-work-test/messages:send',
    );
    const sent = JSON.parse(calls[1]?.init.body as string) as { message: Record<string, unknown> };
    expect(sent.message['token']).toBe(message.token);
    expect(sent.message['notification']).toEqual({ title: message.title, body: message.body });
    expect(sent.message['data']).toEqual({ screen: 'requests' });
  });

  it('reuses the access token', async () => {
    const { transport, calls } = stage(() => Response.json({}));

    await transport.send(message);
    await transport.send(message);

    expect(calls.filter((call) => call.url.includes('oauth2')).length).toBe(1);
  });

  it('says forget the token when Firebase answers UNREGISTERED', async () => {
    const { transport } = stage(() =>
      Response.json(
        {
          error: {
            status: 'NOT_FOUND',
            details: [{ errorCode: 'UNREGISTERED' }],
          },
        },
        { status: 404 },
      ),
    );

    await expect(transport.send(message)).resolves.toEqual({
      delivered: false,
      unregistered: true,
    });
  });

  it('keeps the token on any other failure, and never throws', async () => {
    const failing = stage(() =>
      Response.json({ error: { status: 'INVALID_ARGUMENT' } }, { status: 400 }),
    );
    await expect(failing.transport.send(message)).resolves.toMatchObject({
      delivered: false,
      error: expect.stringContaining('400') as unknown,
    });

    // A 404 without UNREGISTERED (a wrong project id, for one) must not forget every phone.
    const wrongProject = stage(() =>
      Response.json({ error: { status: 'NOT_FOUND' } }, { status: 404 }),
    );
    await expect(wrongProject.transport.send(message)).resolves.toMatchObject({
      delivered: false,
      error: expect.stringContaining('404') as unknown,
    });

    const offline = new FcmPushTransport(account, () => Promise.reject(new TypeError('offline')));
    await expect(offline.send(message)).resolves.toMatchObject({ delivered: false });
  });

  it('reads only a complete service account key', () => {
    expect(parseServiceAccount(JSON.stringify(account))).toEqual(account);
    expect(parseServiceAccount('{"project_id":"x"}')).toBeUndefined();
    expect(parseServiceAccount('not json')).toBeUndefined();
  });
});
