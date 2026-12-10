import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { WorkSitesView } from '@work/attendance/contracts';

vi.mock('./work-site-actions', () => ({
  addWorkSite: vi.fn(),
  changeWorkSite: vi.fn(),
  removeWorkSite: vi.fn(),
  setSiteRule: vi.fn(),
}));

import { translator } from '../shell/locale';
import { circlePolygon } from './site-map-geometry';
import { CheckingNotice, PeopleRules, SiteForm, SitesList } from './work-sites';

/**
 * The clock-in areas screen (ADR-0084): it says plainly whether the check is on, lists the sites
 * with their radius, offers only active sites for a person's rule, and names people rather than
 * showing identifiers.
 */

const html = (node: ReactNode): string => renderToStaticMarkup(node);
const en = translator('en');
const ar = translator('ar');
const back = '/attendance/work-sites?lang=en';

const view: WorkSitesView = {
  checking: true,
  sites: [
    {
      id: '01920000-0000-7000-8000-0000000051e1',
      name: 'Head office',
      latitude: 31.9539,
      longitude: 35.9106,
      radiusMetres: 150,
      active: true,
      version: 3,
    },
    {
      id: '01920000-0000-7000-8000-0000000051e2',
      name: 'Old warehouse',
      latitude: 31.99,
      longitude: 35.87,
      radiusMetres: 300,
      active: false,
      version: 1,
    },
  ],
  rules: [
    { employmentId: 'job-remote', mode: 'remote', version: 1 },
    {
      employmentId: 'job-held',
      mode: 'site',
      siteId: '01920000-0000-7000-8000-0000000051e1',
      version: 1,
    },
  ],
};

describe('Clock-in areas screen', () => {
  it('says whether the check is on, in both languages', () => {
    expect(html(<CheckingNotice t={en} language="en" back={back} view={view} />)).toContain(
      'The check is on',
    );
    expect(
      html(<CheckingNotice t={en} language="en" back={back} view={{ ...view, checking: false }} />),
    ).toContain('The check is off');
    expect(html(<CheckingNotice t={ar} language="ar" back={back} view={view} />)).toContain(
      'التحقق مفعّل',
    );
  });

  it('lists each site with its radius, its state and a change link', () => {
    const markup = html(<SitesList t={en} language="en" back={back} sites={view.sites} />);

    expect(markup).toContain('Head office');
    expect(markup).toContain('150');
    expect(markup).toContain('Off');
    expect(markup).toContain('edit=01920000-0000-7000-8000-0000000051e1');
    expect(markup).toContain('name="expectedVersion" value="3"');
  });

  it('names people, and offers only active sites for a rule', () => {
    const markup = html(
      <PeopleRules
        t={en}
        language="en"
        back={back}
        sites={view.sites}
        rules={view.rules}
        page={1}
        people={[
          {
            employmentId: 'job-held',
            name: 'Lina Haddad',
            number: 'EMP-2026-000001',
            ended: false,
          },
          { employmentId: 'job-old', name: 'Old Leaver', number: 'EMP-2020-000009', ended: true },
        ]}
      />,
    );

    expect(markup).toContain('Lina Haddad');
    // The employee number is shown beside the name (owner ask 6 Dec 2026).
    expect(markup).toContain('EMP-2026-000001</bdi>');
    // People who left are not offered for a new rule.
    expect(markup).not.toContain('Old Leaver');
    // Several people can be chosen at once, with search and sort.
    expect(markup).toContain('Select all shown');
    expect(markup).toContain('Search by name or employee number');
    expect(markup).toContain('Works remotely, not checked');
    expect(markup).toContain('Only at Head office');
    expect(markup).toContain('value="site:01920000-0000-7000-8000-0000000051e1"');
    expect(markup).not.toContain('value="site:01920000-0000-7000-8000-0000000051e2"');
    // A job whose person the reader cannot see is described, never shown as an identifier.
    expect(markup).toContain('A job with no name shown</span>');
    expect(markup).not.toContain('job-remote</bdi>');
  });

  it('changing a site keeps its identifier and version in the form', () => {
    const editing = view.sites[0];
    const markup = html(
      <SiteForm t={en} language="en" back={back} sites={view.sites} editing={editing} />,
    );

    expect(markup).toContain('Change a work site');
    expect(markup).toContain('name="siteId" value="01920000-0000-7000-8000-0000000051e1"');
    expect(markup).toContain('name="radiusMetres"');
  });

  it('draws a site’s circle at its true size', () => {
    const ring = circlePolygon({ latitude: 31.9539, longitude: 35.9106, radiusMetres: 150 });
    const north = ring[0];

    expect(ring[0]).toEqual(ring[ring.length - 1]);
    // The first point is due north: 150 m is about 0.00135 degrees of latitude.
    expect(north?.[1]).toBeCloseTo(31.9539 + 150 / 111_195, 5);
  });
});
