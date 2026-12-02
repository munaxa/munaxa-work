/** The choices on the "New leave type" form, and what each means to Leave. */

export const UNITS = ['days', 'hours'] as const;
export type Unit = (typeof UNITS)[number];

export const unitOf = (value: string): Unit => (value === 'hours' ? 'hours' : 'days');

/** Whether a document is needed: never, always, or beyond so many days of leave. */
export const DOCUMENT_RULES = ['none', 'always', 'after1', 'after2', 'after3'] as const;
export type DocumentRule = (typeof DOCUMENT_RULES)[number];

const MINUTES_PER_DAY = 480;

/** The policy's `attachmentRequiredBeyondMinutes` for a choice; `undefined` is "never needed". */
export const documentLimitMinutes = (value: string): number | undefined => {
  switch (value) {
    case 'always':
      return 0;
    case 'after1':
      return MINUTES_PER_DAY;
    case 'after2':
      return 2 * MINUTES_PER_DAY;
    case 'after3':
      return 3 * MINUTES_PER_DAY;
    default:
      return undefined;
  }
};
