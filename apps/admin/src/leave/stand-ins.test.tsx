import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { JobPerson } from '../shell/choices';
import { translator, type Language } from '../shell/locale';
import {
  StandInForm,
  StandInList,
  coveredDays,
  standInChoices,
  type StandInView,
} from './stand-ins';

/**
 * Approvers' stand-ins (owner ask and decision, 6 Dec 2026): named people, whole days as HR typed
 * them, withdraw only for who may change them, and no key left in either language.
 */

const RAMI: JobPerson = {
  employmentId: '01900000-0000-7000-8000-00000000e001',
  name: 'Rami Haddad',
  number: 'EMP-2021-000004',
  ended: false,
};
const DANA: JobPerson = {
  employmentId: '01900000-0000-7000-8000-00000000e002',
  name: 'Dana Saleh',
  number: 'EMP-2023-000004',
  ended: false,
};
const GONE: JobPerson = {
  employmentId: '01900000-0000-7000-8000-00000000e003',
  name: 'Omar Left',
  number: 'EMP-2019-000001',
  ended: true,
};

const COVER: StandInView = {
  delegationId: '01900000-0000-7000-8000-0000000000d1',
  approverEmploymentId: RAMI.employmentId,
  standInEmploymentId: DANA.employmentId,
  effectiveFrom: '2026-12-06T21:00:00.000Z',
  effectiveTo: '2026-12-14T21:00:00.000Z',
  fromDate: '2026-12-07',
  toDate: '2026-12-14',
  status: 'scheduled',
  reason: 'Annual leave',
  version: 3,
};

const jobs = new Map([RAMI, DANA].map((person) => [person.employmentId, person]));

describe.each<Language>(['en', 'ar'])('stand-ins (%s)', (language) => {
  const t = translator(language);

  it('lists each stand-in by name with the days covered', () => {
    const html = renderToStaticMarkup(
      <StandInList t={t} back="/leave/stand-ins" covers={[COVER]} jobs={jobs} canChange />,
    );
    expect(html).toContain('Rami Haddad');
    expect(html).toContain('Dana Saleh');
    expect(html).toContain('2026-12-07');
    expect(html).toContain('2026-12-14');
    expect(html).toContain(`value="${COVER.delegationId}"`);
    expect(html).toContain('name="expectedVersion" value="3"');
    expect(html).not.toMatch(/admin\.standIns\./);
  });

  it('offers no withdraw to a reader, and says when there are none', () => {
    const html = renderToStaticMarkup(
      <StandInList t={t} back="/" covers={[COVER]} jobs={jobs} canChange={false} />,
    );
    expect(html).not.toContain('name="delegationId"');
    expect(
      renderToStaticMarkup(
        <StandInList t={t} back="/" covers={[]} jobs={jobs} canChange={false} />,
      ),
    ).toContain(t('admin.standIns.none'));
  });

  it('asks for both people, both days and why, from people who still work here', () => {
    const html = renderToStaticMarkup(
      <StandInForm
        t={t}
        language={language}
        back="/"
        people={[RAMI, DANA, GONE]}
        today="2026-12-06"
      />,
    );
    for (const name of [
      'approverEmploymentId',
      'standInEmploymentId',
      'fromDate',
      'toDate',
      'reason',
    ]) {
      expect(html).toContain(`name="${name}"`);
    }
    expect(html).not.toContain('Omar Left');
    expect(html).not.toMatch(/admin\.standIns\./);
  });
});

describe('stand-in values', () => {
  it('gives the last day included, as HR typed it', () => {
    expect(coveredDays(COVER)).toEqual({ from: '2026-12-07', to: '2026-12-14' });
  });

  it('sorts people by name and drops who has left', () => {
    expect(standInChoices([RAMI, GONE, DANA], 'en').map((choice) => choice.value)).toEqual([
      DANA.employmentId,
      RAMI.employmentId,
    ]);
  });
});
