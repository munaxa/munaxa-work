import { describe, expect, it } from 'vitest';

import { DEVICE_NUMBER } from './connector.dto.js';
import { fitsByDigits, pickMatch } from './device-number-store.js';

describe('device number matching (owner, 15 Dec 2026)', () => {
  it('takes numbers as the device table holds them', () => {
    for (const ok of ['222', 'xxx222', 'EMP-2023-000004', 'A.12/3'])
      expect(DEVICE_NUMBER.test(ok)).toBe(true);
    for (const bad of ['', ' 22', '-22', 'a b', '22\n', '2\t2', 'x'.repeat(33)])
      expect(DEVICE_NUMBER.test(bad)).toBe(false);
  });

  it('prefers the same employee number to the same digits', () => {
    const rows = [
      { id: 'exact', employment_number: '222', exact: true, current: true },
      { id: 'digits', employment_number: 'EMP-222', exact: false, current: true },
    ];
    expect(pickMatch('222', rows)).toEqual(['exact']);
  });

  it('matches by digits only when they fit one current employee', () => {
    expect(
      pickMatch('222', [{ id: 'a', employment_number: 'EMP-222', exact: false, current: true }]),
    ).toEqual(['a']);
    expect(
      pickMatch('222', [
        { id: 'a', employment_number: 'EMP-222', exact: false, current: true },
        { id: 'b', employment_number: 'EMP-222', exact: false, current: true },
      ]),
    ).toEqual([]);
    // The digits never fit someone who has left.
    expect(
      pickMatch('222', [
        { id: 'now', employment_number: 'EMP-222', exact: false, current: true },
        { id: 'before', employment_number: 'EMP-222', exact: false, current: false },
      ]),
    ).toEqual(['now']);
    expect(
      pickMatch('222', [
        { id: 'before', employment_number: 'EMP-222', exact: false, current: false },
      ]),
    ).toEqual([]);
  });

  it('compares by digits only when one of the numbers has no letters', () => {
    expect(fitsByDigits('222', 'xxx222')).toBe(true);
    expect(fitsByDigits('xxx222', '222')).toBe(true);
    expect(fitsByDigits('0042', 'EMP-42')).toBe(true);
    expect(fitsByDigits('2023000004', 'EMP-2023-000004')).toBe(true);
    expect(fitsByDigits('yyy222', 'xxx222')).toBe(false);
    expect(fitsByDigits('A1-22', 'A12-2')).toBe(false);
    expect(fitsByDigits('abc', 'EMP')).toBe(false);
    expect(
      pickMatch('yyy222', [{ id: 'x', employment_number: 'xxx222', exact: false, current: true }]),
    ).toEqual([]);
  });
});
