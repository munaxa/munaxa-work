'use client';

import { useEffect, type ReactNode } from 'react';

/**
 * Column widths a person drags, like a spreadsheet's (owner, 14 Dec 2026: "if the words is not
 * complete i can drag the column title to expand like excel column").
 *
 * Every table on the page gets a thin handle on the end edge of each column title. Dragging it
 * makes the column wider or narrower, taking the space from the columns after it so the table
 * keeps its width; a double click gives the table back its own widths. It reads
 * the page as drawn, like the identifier namer, so every table has it without each screen opting
 * in. The widths last until the page is left. A mouse or pen feature: the handle is hidden from
 * assistive technology, and nothing is lost without it, since the table still scrolls sideways.
 */

const HANDLE = 'work-col-handle';
/** The narrowest a column goes: room for a short word inside the cell's padding. */
const SMALLEST = 88;

/** One width for the column title, or none to give the column back its own. */
const setWidth = (title: HTMLTableCellElement, width: string): void => {
  for (const property of ['width', 'min-width', 'max-width']) {
    title.style.setProperty(property, width);
  }
};

/**
 * Pins every column at the width it has now, so the table keeps its own width while one column
 * grows: the space comes from the column after it, and the table never runs past its panel
 * (owner, 14 Dec 2026: "the last column is out of table after drag").
 */
const freeze = (table: HTMLTableElement): void => {
  if (table.getAttribute('data-columns-fixed') === 'true') return;
  const titles = [...table.querySelectorAll<HTMLTableCellElement>(':scope > thead > tr > th')];
  const widths = titles.map((title) => title.getBoundingClientRect().width);
  titles.forEach((title, index) => {
    setWidth(title, `${String(Math.round(widths[index] ?? SMALLEST))}px`);
  });
  table.style.setProperty('table-layout', 'fixed');
  table.setAttribute('data-columns-fixed', 'true');
};

/**
 * Shares `amount` pixels out of the columns after the dragged one, the widest first, none going
 * below the smallest width. Gives back the new widths, or none when there is not enough room.
 */
const shrink = (widths: readonly number[], amount: number): readonly number[] => {
  const next = [...widths];
  let left = amount;
  while (left > 0.5) {
    const roomy = next
      .map((width, index) => ({ index, room: width - SMALLEST }))
      .filter((one) => one.room > 0.5);
    if (roomy.length === 0) break;
    const share = left / roomy.length;
    for (const { index, room } of roomy) {
      const taken = Math.min(room, share);
      next[index] = (next[index] ?? SMALLEST) - taken;
      left -= taken;
    }
  }
  return next;
};

const resizeFrom = (title: HTMLTableCellElement, event: PointerEvent): void => {
  const table = title.closest('table');
  if (table === null) return;
  const titles = [...table.querySelectorAll<HTMLTableCellElement>(':scope > thead > tr > th')];
  const after = titles.slice(titles.indexOf(title) + 1);
  if (after.length === 0) return;
  event.preventDefault();
  freeze(table);
  const handle = event.currentTarget as HTMLElement;
  const startX = event.clientX;
  const startWidth = title.getBoundingClientRect().width;
  const afterWidths = after.map((each) => each.getBoundingClientRect().width);
  const room = afterWidths.reduce((sum, width) => sum + Math.max(0, width - SMALLEST), 0);
  const backwards = getComputedStyle(title).direction === 'rtl';
  handle.setPointerCapture(event.pointerId);
  document.documentElement.classList.add('work-col-resizing');

  const move = (next: PointerEvent): void => {
    const wanted = (next.clientX - startX) * (backwards ? -1 : 1);
    // What the dragged column gains, the columns after it give; a column made narrower gives its
    // space to the one right after it.
    const moved = Math.min(Math.max(wanted, SMALLEST - startWidth), room);
    const widths =
      moved >= 0
        ? shrink(afterWidths, moved)
        : afterWidths.map((width, index) => (index === 0 ? width - moved : width));
    setWidth(title, `${String(Math.round(startWidth + moved))}px`);
    after.forEach((each, index) => {
      setWidth(each, `${String(Math.round(widths[index] ?? SMALLEST))}px`);
    });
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

/** A double click gives the whole table back its own column widths. */
const fit = (title: HTMLTableCellElement): void => {
  const table = title.closest('table');
  if (table === null) return;
  for (const each of table.querySelectorAll<HTMLTableCellElement>(':scope > thead > tr > th')) {
    setWidth(each, '');
  }
  table.style.removeProperty('table-layout');
  table.removeAttribute('data-columns-fixed');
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
