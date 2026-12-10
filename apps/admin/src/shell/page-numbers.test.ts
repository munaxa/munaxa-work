import { describe, expect, it } from 'vitest';

import { pageWindow, positionOf } from './page-numbers';

describe('page numbers under a list', () => {
  it('offers every page of a short list', () => {
    expect(pageWindow(2, 4)).toEqual([1, 2, 3, 4]);
  });

  it('keeps a long list to the ends and the open page, with gaps between', () => {
    expect(pageWindow(7, 20)).toEqual([1, 0, 6, 7, 8, 0, 20]);
    expect(pageWindow(1, 20)).toEqual([1, 2, 0, 20]);
  });

  it('says which rows a page shows, and keeps a page past the end on the last one', () => {
    expect(positionOf(9, 10, 23)).toEqual({ page: 3, pages: 3, from: 21, to: 23, total: 23 });
    expect(positionOf(1, 10, 0)).toEqual({ page: 1, pages: 1, from: 0, to: 0, total: 0 });
  });
});
