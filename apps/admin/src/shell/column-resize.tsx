'use client';

import { useEffect, type ReactNode } from 'react';

/**
 * Column widths a person drags, like a spreadsheet's (owner, 14 Dec 2026: "if the words is not
 * complete i can drag the column title to expand like excel column").
 *
 * Every table on the page gets a thin handle on the end edge of each column title. Dragging it
 * makes the column wider or narrower; a double click gives the column back its own width. It reads
 * the page as drawn, like the identifier namer, so every table has it without each screen opting
 * in. The widths last until the page is left. A mouse or pen feature: the handle is hidden from
 * assistive technology, and nothing is lost without it, since the table still scrolls sideways.
 */

const HANDLE = 'work-col-handle';
const SMALLEST = 48;

/** One width for the column title, or none to give the column back its own. */
const setWidth = (title: HTMLTableCellElement, width: string): void => {
  for (const property of ['width', 'min-width', 'max-width']) {
    title.style.setProperty(property, width);
  }
};

const resizeFrom = (title: HTMLTableCellElement, event: PointerEvent): void => {
  event.preventDefault();
  const handle = event.currentTarget as HTMLElement;
  const startX = event.clientX;
  const startWidth = title.getBoundingClientRect().width;
  const backwards = getComputedStyle(title).direction === 'rtl';
  handle.setPointerCapture(event.pointerId);
  document.documentElement.classList.add('work-col-resizing');

  const move = (next: PointerEvent): void => {
    const moved = (next.clientX - startX) * (backwards ? -1 : 1);
    const width = `${String(Math.max(SMALLEST, Math.round(startWidth + moved)))}px`;
    setWidth(title, width);
  };
  const stop = (): void => {
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', stop);
    handle.removeEventListener('pointercancel', stop);
    document.documentElement.classList.remove('work-col-resizing');
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', stop);
  handle.addEventListener('pointercancel', stop);
};

const fit = (title: HTMLTableCellElement): void => {
  setWidth(title, '');
};

const addHandles = (page: HTMLElement): void => {
  for (const title of page.querySelectorAll<HTMLTableCellElement>('table > thead > tr > th')) {
    if (title.querySelector(`:scope > .${HANDLE}`) !== null) continue;
    const handle = document.createElement('span');
    handle.className = HANDLE;
    handle.setAttribute('aria-hidden', 'true');
    handle.addEventListener('pointerdown', (event) => {
      resizeFrom(title, event);
    });
    handle.addEventListener('dblclick', () => {
      fit(title);
    });
    title.append(handle);
  }
};

export const ColumnResize = ({ pathname }: { readonly pathname: string }): ReactNode => {
  useEffect(() => {
    const page = document.querySelector<HTMLElement>('.work-page');
    if (page === null) return undefined;
    addHandles(page);
    // A table that opens or loads later (a tab, a details panel, a client list) gets handles too.
    const watcher = new MutationObserver(() => {
      addHandles(page);
    });
    watcher.observe(page, { childList: true, subtree: true });
    return () => {
      watcher.disconnect();
    };
  }, [pathname]);
  return null;
};
