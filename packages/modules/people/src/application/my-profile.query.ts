import { success, type Query, type QueryHandler } from '@work/kernel';

import type { LocalizedName } from '../contracts/views.js';
import type { PersonAddressState } from '../domain/person-address.js';
import type { PersonContactState } from '../domain/person-contact.js';
import type { PersonEmergencyContactState } from '../domain/person-emergency-contact.js';
import type { PersonHistoryState } from '../domain/person-history.js';

import { photoIdOf } from '../domain/person-photo.js';

import { noPeopleAudience, type OwnJobView } from './people-audience-port.js';
import { PeoplePermissions } from './people-permissions.js';
import { personView } from './people-views.js';
import type { PeopleDependencies } from './people-dependencies.js';

/**
 * A person's own record, as the Munaxa Work app shows it under "My profile".
 *
 * **No query here takes a `personId`.** Whose record is read is decided by `PeopleAudiencePort`,
 * which resolves the authenticated membership to its primary employment and that employment's
 * person, on the server. That resolution is the whole of the access control this handler adds,
 * behind `people.read-own`, which the employee role holds instead of the register's reads.
 *
 * **Narrower than the register's profile, on purpose.** What is here is what the person told HR
 * about themselves and would expect to check: their name, how to reach them, where they live, who
 * to call in an emergency, their education, their experience elsewhere and their certificates.
 * What is not here is everything the register holds *about* them: identifiers (the number on a
 * passport is not something a lost phone should show), the sensitive fields, tags and notes. No
 * internal identifier or version is returned either: the app reads, it does not edit.
 *
 * **Only what is in force today.** A closed address or a withdrawn certificate is history for HR,
 * not something to show a person as theirs.
 */

export interface ReadMyProfile extends Query {
  readonly queryName: 'people.my-profile';
}

export interface OwnContactView {
  readonly channel: string;
  readonly purpose: string;
  readonly value: string;
  readonly isPrimary: boolean;
}

export interface OwnAddressView {
  readonly kind: string;
  /** Each line in both languages, in the order the person wrote them. */
  readonly lines: readonly LocalizedName[];
  readonly city: LocalizedName;
  readonly region?: LocalizedName;
  readonly postalCode?: string;
  readonly countryCode: string;
}

export interface OwnEmergencyContactView {
  readonly name: LocalizedName;
  readonly relationshipCode: string;
  readonly telephone: string;
  readonly alternateTelephone?: string;
  readonly email?: string;
  readonly priority: number;
}

export interface OwnHistoryView {
  /** The university, the employer, or the body that issued the certificate. */
  readonly organizationName: LocalizedName;
  /** The degree, the job title, or the certificate's name. */
  readonly title: LocalizedName;
  readonly fieldOfStudy?: LocalizedName;
  readonly countryCode?: string;
  readonly fromDate: string;
  readonly toDate?: string;
  readonly expiresOn?: string;
}

export interface MyProfileView {
  /** False when this sign-in is not linked to an employment: the app says so instead of an empty page. */
  readonly linked: boolean;
  readonly personNumber?: string;
  /** Whether HR put a photo on the record; the app then reads it from `/me/profile/photo`. */
  readonly hasPhoto?: boolean;
  readonly legalName?: LocalizedName;
  readonly preferredName?: LocalizedName;
  readonly contacts: readonly OwnContactView[];
  readonly addresses: readonly OwnAddressView[];
  readonly emergencyContacts: readonly OwnEmergencyContactView[];
  readonly education: readonly OwnHistoryView[];
  readonly experience: readonly OwnHistoryView[];
  readonly certificates: readonly OwnHistoryView[];
  /** My grade, contract type and joining date (owner, 28 Dec 2026). Absent when unknown. */
  readonly job?: OwnJobView;
}

const UNLINKED: MyProfileView = {
  linked: false,
  contacts: [],
  addresses: [],
  emergencyContacts: [],
  education: [],
  experience: [],
  certificates: [],
};

/** A row is in force when it has begun and not yet ended. */
const inForce = (
  row: { readonly effectiveFrom: Date; readonly effectiveTo?: Date },
  now: Date,
): boolean =>
  row.effectiveFrom.getTime() <= now.getTime() &&
  (row.effectiveTo === undefined || row.effectiveTo.getTime() > now.getTime());

/** Whose profile this is, from the audience port only. Any failure is nobody. */
export const ownPerson = async (dependencies: PeopleDependencies): Promise<string | undefined> => {
  try {
    return await (dependencies.audience ?? noPeopleAudience).ownPerson();
  } catch {
    return undefined;
  }
};

/** My job, from the audience port only. Any failure is no job card, never someone else's. */
const ownJob = async (dependencies: PeopleDependencies): Promise<OwnJobView | undefined> => {
  try {
    return await dependencies.audience?.ownJob?.();
  } catch {
    return undefined;
  }
};

export const readMyProfileHandler = (
  dependencies: PeopleDependencies,
): QueryHandler<ReadMyProfile, MyProfileView> => ({
  queryName: 'people.my-profile',
  permission: PeoplePermissions.readOwn,

  handle: async () => {
    const personId = await ownPerson(dependencies);

    if (personId === undefined) return success(UNLINKED);

    return dependencies.unitOfWork.execute(async (transaction) => {
      const stores = dependencies.stores;
      const person = await stores.people.byId(transaction, personId);

      // Re-checked rather than trusted: the audience port's answer is an access decision, and a
      // record that is not there (or merged away) is nobody's profile.
      if (person === undefined || person.id !== personId) return success(UNLINKED);

      const now = dependencies.clock.now();
      const names = await stores.names.forPerson(transaction, personId);
      const view = personView(person, names, now, { sensitive: false, identifierValues: false });
      const mine = <TRow extends { readonly personId: string }>(rows: readonly TRow[]) =>
        rows.filter((row) => row.personId === personId);

      const contacts = mine(await stores.contacts.forPerson(transaction, personId)).filter((row) =>
        inForce(row, now),
      );
      const addresses = mine(await stores.addresses.forPerson(transaction, personId)).filter(
        (row) => inForce(row, now),
      );
      const emergency = mine(await stores.emergencyContacts.forPerson(transaction, personId))
        .filter((row) => inForce(row, now))
        .sort((left, right) => left.priority - right.priority);
      const history = mine(await stores.history.forPerson(transaction, personId))
        .filter((row) => row.withdrawnAt === undefined)
        .sort((left, right) => right.fromDate.localeCompare(left.fromDate));
      const historyOf = (kind: string): readonly OwnHistoryView[] =>
        history.filter((row) => row.kind === kind).map(ownHistory);
      const job = await ownJob(dependencies);

      return success({
        linked: true,
        personNumber: view.personNumber,
        hasPhoto: photoIdOf(person.photoDocumentId) !== undefined,
        legalName: view.legalName,
        ...(view.preferredName === undefined ? {} : { preferredName: view.preferredName }),
        contacts: contacts.map(ownContact),
        addresses: addresses.map(ownAddress),
        emergencyContacts: emergency.map(ownEmergencyContact),
        education: historyOf('education'),
        experience: historyOf('experience'),
        certificates: historyOf('certification'),
        ...(job === undefined ? {} : { job }),
      });
    });
  },
});

const ownContact = (row: PersonContactState): OwnContactView => ({
  channel: row.channel,
  purpose: row.purpose,
  value: row.displayValue,
  isPrimary: row.isPrimary,
});

const ownAddress = (row: PersonAddressState): OwnAddressView => ({
  kind: row.kind,
  lines: row.lines.map(bilingual),
  city: bilingual(row.city),
  ...(row.region === undefined ? {} : { region: bilingual(row.region) }),
  ...(row.postalCode === undefined ? {} : { postalCode: row.postalCode }),
  countryCode: row.countryCode,
});

const ownEmergencyContact = (row: PersonEmergencyContactState): OwnEmergencyContactView => ({
  name: bilingual(row.name),
  relationshipCode: row.relationshipCode,
  telephone: row.telephone,
  ...(row.alternateTelephone === undefined ? {} : { alternateTelephone: row.alternateTelephone }),
  ...(row.email === undefined ? {} : { email: row.email }),
  priority: row.priority,
});

const ownHistory = (row: PersonHistoryState): OwnHistoryView => ({
  organizationName: bilingual(row.organizationName),
  title: bilingual(row.title),
  ...(row.fieldOfStudy === undefined ? {} : { fieldOfStudy: bilingual(row.fieldOfStudy) }),
  ...(row.countryCode === undefined ? {} : { countryCode: row.countryCode }),
  fromDate: row.fromDate,
  ...(row.toDate === undefined ? {} : { toDate: row.toDate }),
  ...(row.expiresOn === undefined ? {} : { expiresOn: row.expiresOn }),
});

const bilingual = (value: LocalizedName): LocalizedName => ({ en: value.en, ar: value.ar });
