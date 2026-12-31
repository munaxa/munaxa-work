import type { ReactNode } from 'react';
import { FlowNumber } from './flow-number';

/**
 * The figures at the top of a page, in the owner's approved design (13 Dec 2026: "the coloured
 * cards are AI typical design, unify the colour and make one card big with the rest as
 * rectangles"): one large maroon card for what needs doing, and white rectangles for the rest.
 *
 * Clearer text on every card (owner, 13 Dec 2026): the labels are dark ink, 15-16 px and semibold,
 * and the numbers are large. Every figure is the caller's, from the server; a dash when absent.
 */

export interface StatFigure {
  readonly key: string;
  readonly label: string;
  readonly value: number | string | undefined;
  /** A short second line under the label. */
  readonly hint?: string;
  /** Where the card opens, when it opens anything. */
  readonly href?: string;
  /** True while the list this card opens is showing on the page (Attendance's day counts). */
  readonly open?: boolean;
}

export interface StatLead extends StatFigure {
  /** The button on the big card. */
  readonly action?: { readonly label: string; readonly href: string };
}

/** A count rolls into place (owner, 31 Dec 2026: NumberFlow); text shows as it is, a dash when absent. */
const shown = (value: number | string | undefined): ReactNode =>
  value === undefined ? '—' : typeof value === 'number' ? <FlowNumber value={value} /> : value;

const Lead = ({ lead }: { readonly lead: StatLead }): ReactNode => (
  <div
    data-stat={lead.key}
    className="flex h-full min-h-48 flex-col justify-between gap-4 rounded-2xl bg-[#3b0d22] p-6 text-white shadow-sm"
  >
    <div className="flex flex-col gap-2">
      <span className="font-display text-5xl leading-none font-semibold tabular-nums">
        <bdi>{shown(lead.value)}</bdi>
      </span>
      <span className="text-lg font-semibold">{lead.label}</span>
      {lead.hint === undefined ? null : <span className="text-sm text-[#f3e3ea]">{lead.hint}</span>}
    </div>
    {lead.action === undefined ? null : (
      <a
        href={lead.action.href}
        className="inline-flex w-fit items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-base font-semibold text-[#3b0d22] hover:bg-[#f7eef2]"
      >
        {lead.action.label}{' '}
        <span aria-hidden="true" className="inline-block rtl:-scale-x-100">
          →
        </span>
      </a>
    )}
  </div>
);

const RectangleBody = ({ figure }: { readonly figure: StatFigure }): ReactNode => (
  <>
    <span className="flex items-center gap-3">
      <span aria-hidden="true" className="h-9 w-1 shrink-0 rounded-full bg-[#c9a3b4]" />
      <span className="flex flex-col">
        <span className="text-[15px] leading-snug font-semibold text-[#1a1a1f]">
          {figure.label}
        </span>
        {figure.hint === undefined ? null : (
          <span className="text-[13px] text-[#4a4450]">{figure.hint}</span>
        )}
      </span>
    </span>
    <span className="font-display text-4xl font-semibold whitespace-nowrap text-[#3b0d22] tabular-nums">
      <bdi>{shown(figure.value)}</bdi>
    </span>
  </>
);

const RECTANGLE =
  'flex h-full min-h-[5.5rem] items-center justify-between gap-4 rounded-2xl border border-[#e6dfe3] bg-white px-5 py-4 shadow-sm';

const Rectangle = ({ figure }: { readonly figure: StatFigure }): ReactNode =>
  figure.href === undefined ? (
    <div data-stat={figure.key} className={RECTANGLE}>
      <RectangleBody figure={figure} />
    </div>
  ) : (
    <a
      data-stat={figure.key}
      href={figure.href}
      {...(figure.open === undefined ? {} : { 'aria-expanded': figure.open })}
      className={`${RECTANGLE} transition-colors hover:border-[#b8457a] ${
        figure.open === true ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : ''
      }`}
    >
      <RectangleBody figure={figure} />
    </a>
  );

/** One big card and up to four rectangles in two rows beside it. */
export const StatBoard = ({
  lead,
  figures,
}: {
  readonly lead: StatLead;
  readonly figures: readonly StatFigure[];
}): ReactNode => (
  <section className="grid gap-4 lg:grid-cols-[1.25fr_2fr]">
    <Lead lead={lead} />
    <ul className="grid gap-4 sm:grid-cols-2">
      {figures.map((figure) => (
        <li key={figure.key}>
          <Rectangle figure={figure} />
        </li>
      ))}
    </ul>
  </section>
);

/** Rectangles alone, in one row, for a settings page with nothing waiting (Company structure). */
export const StatRow = ({ figures }: { readonly figures: readonly StatFigure[] }): ReactNode => (
  <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
    {figures.map((figure) => (
      <li key={figure.key}>
        <Rectangle figure={figure} />
      </li>
    ))}
  </ul>
);
