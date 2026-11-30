import { describe, expect, it } from 'vitest';

import { leaveCode } from './codes';

describe('leaveCode', () => {
  it('turns what a person types into the code Leave accepts', () => {
    expect(leaveCode('ANNUAL')).toBe('annual');
    expect(leaveCode('  Sick Leave ')).toBe('sick-leave');
    expect(leaveCode('ANNUAL_STD')).toBe('annual-std');
    expect(leaveCode('Hajj -- 2026!')).toBe('hajj-2026');
  });

  it('leaves a valid code as it is', () => {
    expect(leaveCode('annual-std')).toBe('annual-std');
  });
});
