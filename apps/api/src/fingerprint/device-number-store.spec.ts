import { describe, expect, it } from 'vitest';

import { DEVICE_NUMBER } from './connector.dto.js';
import { pickMatch } from './device-number-store.js';

describe('device number matching (owner, 15 Dec 2026)', () => {
  it('takes numbers as the device table holds them', () => {
    for (const ok of ['222', 'xxx222', 'EMP-2023-000004', 'A.12/3'])
      expect(DEVICE_NUMBER.test(ok)).toBe(true);
    for (const bad of ['', ' 22', '-22', 'a b', '22\n', '2\t2', 'x'.repeat(33)])
      expect(DEVICE_NUMBER.test(bad)).toBe(false);
  });

  it('prefers the same employee number to the same digits', () => {
    const rows = [
      { id: 'exact', exact: true, current: true },
      { id: 'digits', exact: false, current: true },
    ];
    expect(pickMatch(rows)).toEqual(['exact']);
  });

  it('matches by digits only when they fit one current employee', () => {
    expect(pickMatch([{ id: 'a', exact: false, current: true }])).toEqual(['a']);
    expect(
      pickMatch([
        { id: 'a', exact: false, current: true },
        { id: 'b', exact: false, current: true },
      ]),
    ).toEqual([]);
    // The digits never fit someone who has left.
    expect(
      pickMatch([
        { id: 'now', exact: false, current: true },
        { id: 'before', exact: false, current: false },
      ]),
    ).toEqual(['now']);
    expect(pickMatch([{ id: 'before', exact: false, current: false }])).toEqual([]);
  });
});
