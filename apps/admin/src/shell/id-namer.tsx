'use client';

import { useEffect, type ReactNode } from 'react';

import { namesFor } from './id-names';

/**
 * Puts a person's name where a screen printed a bare identifier (owner ask 7 Dec 2026). It reads
 * the page as drawn, like "On this page": every text that is nothing but a `user:<id>` or a job's
 * id is asked about once, and replaced by "Name (EMP-…)" when the reader may see that person. The
 * identifier stays in the element's tooltip, so HR can still quote it.
 */

const IDENTIFIER =
  /^(?:user:)?[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/u;

/** Text a person reads, not a form's value or a script. */
const SKIPPED = 'input, textarea, select, option, script, style, [data-keep-id]';

const identifierTexts = (page: HTMLElement): Text[] => {
  const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  const found: Text[] = [];
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const text = node as Text;
    const value = text.data.trim();
    if (IDENTIFIER.test(value) && text.parentElement?.closest(SKIPPED) === null) found.push(text);
  }
  return found;
};

const rename = async (page: HTMLElement, language: string, asked: Set<string>): Promise<void> => {
  // An identifier that named nobody is not asked about again on this page.
  const texts = identifierTexts(page).filter((text) => !asked.has(text.data.trim()));
  if (texts.length === 0) return;
  const ids = texts.map((text) => text.data.trim());
  for (const id of ids) asked.add(id);
  const names = await namesFor(ids, language);
  for (const text of texts) {
    const id = text.data.trim();
    const name = names[id];
    if (name === undefined || !text.isConnected) continue;
    text.data = name;
    text.parentElement?.setAttribute('title', id);
  }
};

export const IdNamer = ({
  pathname,
  language,
}: {
  readonly pathname: string;
  readonly language: string;
}): ReactNode => {
  useEffect(() => {
    const page = document.querySelector<HTMLElement>('.work-page');
    if (page === null) return undefined;
    let stopped = false;
    const asked = new Set<string>();
    void rename(page, language, asked).catch(() => undefined);
    // A section that opens or loads later (a details panel, a client table) is named too.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watcher = new MutationObserver(() => {
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(() => {
        if (!stopped) void rename(page, language, asked).catch(() => undefined);
      }, 300);
    });
    watcher.observe(page, { childList: true, subtree: true });
    return () => {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
      watcher.disconnect();
    };
  }, [pathname, language]);
  return null;
};
