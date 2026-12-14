import { describe, expect, it } from 'vitest';

import { startsNavigation, type PressedLink } from './navigation-pending';

const here = new URL('https://work.test.munaxa.com/leave/types?lang=en');

const press = (overrides: Partial<PressedLink>): PressedLink => ({
  href: '/leave/balances?lang=en',
  target: null,
  download: false,
  button: 0,
  modified: false,
  defaultPrevented: false,
  ...overrides,
});

describe('startsNavigation', () => {
  it('starts on a plain press of a link to another admin page', () => {
    expect(startsNavigation(press({}), here)).toBe(true);
    expect(startsNavigation(press({ href: '/leave/types?lang=en&view=archived' }), here)).toBe(
      true,
    );
    expect(startsNavigation(press({ target: '_self' }), here)).toBe(true);
  });

  it('does not start for the same page or a jump within it', () => {
    expect(startsNavigation(press({ href: '/leave/types?lang=en' }), here)).toBe(false);
    expect(startsNavigation(press({ href: '/leave/types?lang=en#rules' }), here)).toBe(false);
    expect(startsNavigation(press({ href: '#rules' }), here)).toBe(false);
  });

  it('does not start for a new tab, a modified press or a cancelled one', () => {
    expect(startsNavigation(press({ target: '_blank' }), here)).toBe(false);
    expect(startsNavigation(press({ modified: true }), here)).toBe(false);
    expect(startsNavigation(press({ button: 1 }), here)).toBe(false);
    expect(startsNavigation(press({ defaultPrevented: true }), here)).toBe(false);
  });

  it('does not start for downloads, files, API answers or other sites', () => {
    expect(startsNavigation(press({ download: true }), here)).toBe(false);
    expect(startsNavigation(press({ href: '/api/v1/reports/leave.xlsx' }), here)).toBe(false);
    expect(startsNavigation(press({ href: '/payroll/bank-list.csv' }), here)).toBe(false);
    expect(startsNavigation(press({ href: 'https://maps.munaxa.com/' }), here)).toBe(false);
    expect(startsNavigation(press({ href: 'mailto:hr@example.com' }), here)).toBe(false);
    expect(startsNavigation(press({ href: null }), here)).toBe(false);
  });
});
