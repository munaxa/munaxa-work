import { describe, expect, it } from 'vitest';

import { androidAppLinkConfig, assetLinks, openInAppAddress, signedInPage } from './app-links';

const KEY =
  '27:90:29:2D:90:58:BF:C0:02:43:AA:E5:D5:5E:D2:43:26:61:C2:7E:71:4A:1E:B7:6B:A8:55:F7:FC:B0:3D:7F';

describe('the mobile app links', () => {
  it('publishes nothing until a fingerprint is configured', () => {
    expect(androidAppLinkConfig({})).toBeUndefined();
    expect(androidAppLinkConfig({ WORK_MOBILE_ANDROID_SHA256: 'not-a-key' })).toBeUndefined();
  });

  it('vouches for well-formed fingerprints only, for the Work package', () => {
    const config = androidAppLinkConfig({
      WORK_MOBILE_ANDROID_SHA256: ` ${KEY.toLowerCase()} , junk, ${KEY}`,
    });
    expect(config).toEqual({ packageName: 'com.munaxa.work', fingerprints: [KEY] });
    expect(assetLinks(config!)).toEqual([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'com.munaxa.work',
          sha256_cert_fingerprints: [KEY],
        },
      },
    ]);
  });

  it('refuses a package name that is not one', () => {
    expect(
      androidAppLinkConfig({
        WORK_MOBILE_ANDROID_SHA256: KEY,
        WORK_MOBILE_ANDROID_PACKAGE: 'com.x;end',
      }),
    ).toBeUndefined();
  });

  it('hands only the sign-in answer to the named app', () => {
    const search = new URLSearchParams({
      code: 'abc',
      state: 's-1',
      iss: 'https://id.test.munaxa.com',
      other: '<script>',
    });
    expect(openInAppAddress('work.test.munaxa.com', search, 'com.munaxa.work')).toBe(
      'intent://work.test.munaxa.com/app/signed-in?code=abc&state=s-1&iss=https%3A%2F%2Fid.test.munaxa.com#Intent;scheme=https;package=com.munaxa.work;end',
    );
  });

  it('escapes the address in the page and offers no button without an app', () => {
    const page = signedInPage('intent://x/app/signed-in?code="><script>#Intent;end');
    expect(page).not.toContain('<script>');
    expect(page).toContain('&#34;&#62;&#60;script&#62;');
    expect(signedInPage(undefined)).not.toContain('class="b"');
    expect(page).toContain('Munaxa Work');
  });
});
