import type { ReactNode } from 'react';

/**
 * Colour for the Leave, Claims and Leave types screens (owner ask 7 Dec 2026: "designed better,
 * with some colours"). Colour is emphasis only: every chip still says its word, so a reader who
 * cannot tell the colours apart loses nothing.
 */

const SWATCHES = [
  'border-rose-200 bg-rose-50 text-rose-800',
  'border-sky-200 bg-sky-50 text-sky-800',
  'border-emerald-200 bg-emerald-50 text-emerald-800',
  'border-amber-200 bg-amber-50 text-amber-900',
  'border-violet-200 bg-violet-50 text-violet-800',
  'border-teal-200 bg-teal-50 text-teal-800',
  'border-orange-200 bg-orange-50 text-orange-800',
  'border-fuchsia-200 bg-fuchsia-50 text-fuchsia-800',
] as const;

/** The same colour for the same thing on every screen: a leave type keeps its colour. */
export const swatchOf = (seed: string): string => {
  let hash = 0;
  for (const character of seed) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return SWATCHES[hash % SWATCHES.length] ?? SWATCHES[0];
};

/** A coloured label: a leave type, a claim kind. */
export const ColorChip = ({
  label,
  seed,
}: {
  readonly label: string;
  readonly seed: string;
}): ReactNode => (
  <span
    className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${swatchOf(seed)}`}
  >
    {label}
  </span>
);

/** The colour a claim's kind always has: overtime violet, an expense teal. */
export const KIND_SWATCH: Readonly<Record<string, string>> = {
  overtime: 'border-violet-200 bg-violet-50 text-violet-800',
  expense: 'border-teal-200 bg-teal-50 text-teal-800',
  remote_work: 'border-sky-200 bg-sky-50 text-sky-800',
};

/** A left edge in the colour of where a request or claim stands. */
export const stateEdge = (state: string): string =>
  state === 'approved'
    ? 'border-s-4 border-s-emerald-500'
    : state === 'rejected'
      ? 'border-s-4 border-s-red-500'
      : state === 'pending_approval' || state === 'submitted'
        ? 'border-s-4 border-s-amber-500'
        : 'border-s-4 border-s-border';

/** A small figure in a coloured tile, for the top of a screen. */
export const Figure = ({
  label,
  value,
  tone,
}: {
  readonly label: string;
  readonly value: string;
  readonly tone: 'amber' | 'sky' | 'emerald' | 'rose' | 'violet' | 'teal';
}): ReactNode => (
  <div className={`flex flex-col gap-1 rounded-2xl border p-4 ${TILE[tone]}`}>
    <span className="text-xs font-semibold tracking-wide uppercase opacity-80">{label}</span>
    <span className="text-2xl font-bold">{value}</span>
  </div>
);

const TILE = {
  amber: 'border-amber-200 bg-amber-50 text-amber-900',
  sky: 'border-sky-200 bg-sky-50 text-sky-900',
  emerald: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  rose: 'border-rose-200 bg-rose-50 text-rose-900',
  violet: 'border-violet-200 bg-violet-50 text-violet-900',
  teal: 'border-teal-200 bg-teal-50 text-teal-900',
} as const;

/** The burgundy band a screen opens with: where it sits, what it is and what it is for. */
export const Hero = ({
  back,
  backLabel,
  title,
  lead,
  children,
}: {
  readonly back: string;
  readonly backLabel: string;
  readonly title: string;
  readonly lead: string;
  readonly children?: ReactNode;
}): ReactNode => (
  <header className="flex flex-col gap-2 rounded-2xl bg-gradient-to-br from-primary to-primary/80 p-6 text-primary-foreground shadow-sm">
    <a className="text-sm underline underline-offset-4 opacity-90" href={back}>
      {backLabel}
    </a>
    <h1 className="text-2xl font-semibold">{title}</h1>
    <p className="text-sm opacity-90">{lead}</p>
    {children}
  </header>
);
