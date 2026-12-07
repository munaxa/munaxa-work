/** What `GET /me/profile` answers with, as this website reads it (People's own-profile view). */
export interface Bilingual {
  readonly en?: string;
  readonly ar?: string;
}

export interface OwnContact {
  readonly channel: string;
  readonly purpose: string;
  readonly value: string;
  readonly isPrimary: boolean;
}

export interface OwnAddress {
  readonly kind: string;
  readonly lines: readonly Bilingual[];
  readonly city: Bilingual;
  readonly region?: Bilingual;
  readonly postalCode?: string;
  readonly countryCode: string;
}

export interface OwnEmergencyContact {
  readonly name: Bilingual;
  readonly relationshipCode: string;
  readonly telephone: string;
  readonly email?: string;
  readonly priority: number;
}

export interface OwnProfile {
  readonly linked: boolean;
  readonly personNumber?: string;
  readonly legalName?: Bilingual;
  readonly preferredName?: Bilingual;
  readonly contacts: readonly OwnContact[];
  readonly addresses: readonly OwnAddress[];
  readonly emergencyContacts: readonly OwnEmergencyContact[];
}
