import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { PersonProfileView } from '@work/people/contracts';

vi.mock('./person-actions', () => ({
  addEmergencyContact: vi.fn(),
  addPersonAddress: vi.fn(),
  addPersonContact: vi.fn(),
  closePersonContact: vi.fn(),
  recordPersonName: vi.fn(),
}));

import { NameSection } from './person-name';
import { AddressesSection, ContactsSection, EmergencySection } from './person-profile';
import { translator } from '../shell/locale';
import type { SessionProfile } from '../shell/session-profile';

const t = translator('en');
const html = (node: ReactNode): string => renderToStaticMarkup(<>{node}</>);
const holding = (...grants: string[]): SessionProfile => ({
  tenantId: 't',
  membershipId: 'm',
  grants,
});

const aProfile = (overrides: Readonly<Record<string, unknown>> = {}): PersonProfileView => ({
  person: {
    personId: 'p-1',
    personNumber: 'P-0001',
    legalName: { en: 'Maya Haddad', ar: 'مايا حداد' },
    status: 'active',
    asOf: '2026-12-02',
    metadata: {},
    version: 3,
    sensitiveWithheld: false,
  },
  names: [],
  contacts: [
    {
      contactId: 'c-now',
      channel: 'mobile',
      purpose: 'personal',
      value: '+962790000001',
      isPrimary: true,
      effectiveFrom: '2026-01-01',
      version: 1,
    },
    {
      contactId: 'c-old',
      channel: 'email',
      purpose: 'work',
      value: 'old@example.test',
      isPrimary: false,
      effectiveFrom: '2025-01-01',
      effectiveTo: '2025-12-31',
      version: 2,
    },
  ],
  addresses: [],
  emergencyContacts: [],
  withheld: [],
  ...overrides,
});

const page = (profile: PersonProfileView, reader: SessionProfile, adding?: string) => ({
  t,
  language: 'en' as const,
  profile,
  reader,
  back: '/people/p-1?lang=en',
  adding,
});

/**
 * F11 (walkthrough 2 Dec): after a person was added nothing could change their contact details,
 * address, emergency contact or name. Each form shows only to somebody People would accept it from.
 */
describe('the person page', () => {
  it('lists the contact in force and not the ended one, with a way to stop using it', () => {
    const markup = html(
      <ContactsSection {...page(aProfile(), holding('people.contact.manage'))} />,
    );

    expect(markup).toContain('+962790000001');
    expect(markup).not.toContain('old@example.test');
    expect(markup).toContain(t('admin.person.stopUsing'));
    expect(markup).toContain(t('admin.person.addContact'));
    // The form itself opens in place only when asked for (owner pick 16 Dec 2026, design B).
    expect(markup).toContain('add=contact#contact');
    expect(markup).not.toContain('name="value"');
    expect(
      html(<ContactsSection {...page(aProfile(), holding('people.contact.manage'), 'contact')} />),
    ).toContain('name="value"');
  });

  it('offers no form to somebody who may only read', () => {
    const reader = holding('people.person.read');
    const profile = aProfile();

    for (const adding of [undefined, 'contact', 'address', 'emergency', 'name']) {
      expect(html(<ContactsSection {...page(profile, reader, adding)} />)).not.toContain('<form');
      expect(html(<AddressesSection {...page(profile, reader, adding)} />)).not.toContain('<form');
      expect(html(<EmergencySection {...page(profile, reader, adding)} />)).not.toContain('<form');
      expect(html(<NameSection {...page(profile, reader, adding)} />)).not.toContain('<form');
    }
    expect(html(<NameSection {...page(profile, reader)} />)).not.toContain('add=name');
  });

  it('says a withheld section was withheld, rather than showing it as empty', () => {
    const profile = aProfile({ addresses: undefined, withheld: ['addresses'] });
    const markup = html(<AddressesSection {...page(profile, holding())} />);

    expect(markup).toContain('see this part of the profile');
    expect(markup).not.toContain(t('admin.person.nothingYet'));
  });

  it('offers each form to the holder of its own permission', () => {
    const profile = aProfile();

    expect(
      html(<AddressesSection {...page(profile, holding('people.address.manage'))} />),
    ).toContain(t('admin.person.addAddress'));
    expect(
      html(<EmergencySection {...page(profile, holding('people.emergency-contact.manage'))} />),
    ).toContain(t('admin.person.addEmergency'));
    expect(html(<NameSection {...page(profile, holding('people.person.manage'))} />)).toContain(
      t('admin.person.changeName'),
    );
    expect(
      html(<AddressesSection {...page(profile, holding('people.address.manage'), 'address')} />),
    ).toContain('name="countryCode"');
    expect(
      html(
        <EmergencySection
          {...page(profile, holding('people.emergency-contact.manage'), 'emergency')}
        />,
      ),
    ).toContain('name="telephone"');
    expect(
      html(<NameSection {...page(profile, holding('people.person.manage'), 'name')} />),
    ).toContain(t('admin.person.saveName'));
  });
});
