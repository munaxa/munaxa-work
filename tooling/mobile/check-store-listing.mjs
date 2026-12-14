#!/usr/bin/env node
// Checks the Munaxa Work store listings before Fastlane uploads them (ADR-0101):
//  - every language has every file each store needs, and none is empty;
//  - no text is longer than the store allows (a longer one is refused at upload);
//  - links are https and stay on munaxa.com;
//  - "Munaxa" stays in Latin letters in Arabic (owner rule, 1 Dec 2026): never transliterated.
//
//   node tooling/mobile/check-store-listing.mjs [apps/mobile/fastlane/metadata]
//
// No dependencies, so it runs on a bare checkout.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] ?? 'apps/mobile/fastlane/metadata';

/** Google Play: title 30, short description 80, full description 4,000, release notes 500. */
const PLAY = {
  languages: ['en-US', 'ar'],
  files: {
    'title.txt': 30,
    'short_description.txt': 80,
    'full_description.txt': 4000,
    'changelogs/default.txt': 500,
  },
};

/** App Store: name and subtitle 30, keywords 100, promotional text 170, description 4,000. */
const APP_STORE = {
  languages: ['en-US', 'ar-SA'],
  files: {
    'name.txt': 30,
    'subtitle.txt': 30,
    'keywords.txt': 100,
    'promotional_text.txt': 170,
    'description.txt': 4000,
    'release_notes.txt': 4000,
    'privacy_url.txt': 255,
    'support_url.txt': 255,
    'marketing_url.txt': 255,
  },
  shared: [
    'primary_category.txt',
    'secondary_category.txt',
    'copyright.txt',
    'review_information/notes.txt',
  ],
};

/** "Munaxa" written in Arabic letters, in any of the ways it could be. */
const TRANSLITERATED = /م[ُو]?نا?[كخ]سا/;

const problems = [];

const read = (path) => {
  if (!existsSync(path)) {
    problems.push(`${path}: missing`);
    return undefined;
  }
  const text = readFileSync(path, 'utf8');
  if (text.trim() === '') problems.push(`${path}: empty`);
  return text;
};

const check = (store, folder) => {
  for (const language of store.languages) {
    for (const [file, limit] of Object.entries(store.files)) {
      const path = join(root, folder, language, file);
      const text = read(path);
      if (text === undefined) continue;
      // The stores count characters, not bytes.
      const length = [...text].length;
      if (length > limit) problems.push(`${path}: ${length} characters, the store allows ${limit}`);
      if (TRANSLITERATED.test(text)) problems.push(`${path}: "Munaxa" must stay in Latin letters`);
      if (
        language.startsWith('ar') &&
        /Munaxa/i.test(text) === false &&
        ['full_description.txt', 'description.txt'].includes(file)
      ) {
        problems.push(`${path}: the Arabic text should name Munaxa in Latin letters`);
      }
      if (file.endsWith('_url.txt') && !/^https:\/\/www\.munaxa\.com\/\S*$/.test(text.trim())) {
        problems.push(`${path}: must be an https://www.munaxa.com address`);
      }
    }
  }
  for (const file of store.shared ?? []) read(join(root, folder, file));
};

check(PLAY, 'android');
check(APP_STORE, 'ios');

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('Store listings: every file is there and within the store limits.');
