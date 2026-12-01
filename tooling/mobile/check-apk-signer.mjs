#!/usr/bin/env node
// Fails unless the APK is signed with the Munaxa Work Testing key, the one Testing's
// /.well-known/assetlinks.json names (apps/mobile/android/testing-signing/README.md).
//
//   node tooling/mobile/check-apk-signer.mjs <apk>
//
// Uses apksigner from the Android SDK the runner already has. Prints the certificate fingerprint.

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const TESTING_SHA256 = '2790292D9058BFC00243AAE5D55ED2432661C27E714A1EB76BA855F7FCB03D7F';

const apk = process.argv[2];
if (apk === undefined || !existsSync(apk)) {
  console.error('usage: check-apk-signer.mjs <apk>');
  process.exit(2);
}

const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
const tools = sdk === undefined ? [] : readdirSync(join(sdk, 'build-tools')).sort().reverse();
const apksigner = tools
  .map((version) => join(sdk, 'build-tools', version, 'apksigner'))
  .find((path) => existsSync(path));
if (apksigner === undefined) {
  console.error('apksigner not found under ANDROID_HOME/build-tools');
  process.exit(2);
}

const output = execFileSync(apksigner, ['verify', '--print-certs', apk], { encoding: 'utf8' });
const found = [...output.matchAll(/certificate SHA-256 digest: ([0-9a-f]{64})/gi)].map((m) =>
  m[1].toUpperCase(),
);
console.log(`APK signer SHA-256: ${found.join(', ') || 'none'}`);
if (found.length !== 1 || found[0] !== TESTING_SHA256) {
  console.error(`Expected exactly the Testing key ${TESTING_SHA256}.`);
  process.exit(1);
}
