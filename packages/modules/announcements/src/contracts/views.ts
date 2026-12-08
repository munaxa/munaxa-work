/** Text in each language HR wrote. A reader whose language is missing is shown the other. */
export interface BilingualText {
  readonly en?: string;
  readonly ar?: string;
}

/** One announcement as HR's screens show it. No read count (owner's choice). */
export interface AnnouncementView {
  readonly announcementId: string;
  readonly title: BilingualText;
  readonly body: BilingualText;
  readonly audience: { readonly kind: string; readonly ids: readonly string[] };
  /** `draft`, `scheduled`, `sent` or `withdrawn`. */
  readonly state: string;
  /** When it goes or went out. Absent on a draft. */
  readonly publishAt?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
}

export interface AnnouncementPageView {
  readonly items: readonly AnnouncementView[];
  readonly total: number;
}

/** One announcement on its reader's own list. */
export interface MyAnnouncementView {
  readonly announcementId: string;
  readonly title: BilingualText;
  readonly body: BilingualText;
  readonly sentAt: string;
  /** Whether this reader opened it. Theirs only; HR never sees it. */
  readonly read: boolean;
}
