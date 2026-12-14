import type { ReactNode } from 'react';

/**
 * Who decides, as a chain from "Employee asks" to "Done" (owner, 13 Dec 2026, Approval workflows).
 * The owner liked it (14 Dec 2026), so claim types and leave types show their steps the same way.
 */

const LOOK = {
  start: 'border-border bg-muted text-muted-foreground',
  step: 'border-border bg-white font-semibold dark:bg-card',
  done: 'border-[#cfe5d3] bg-[#eef7f0] text-[#2f6b3a]',
} as const;

const Chip = ({
  children,
  tone = 'step',
}: {
  readonly children: ReactNode;
  readonly tone?: keyof typeof LOOK;
}): ReactNode => (
  <span className={`rounded-lg border px-2.5 py-1 text-xs ${LOOK[tone]}`}>{children}</span>
);

const Arrow = (): ReactNode => (
  <span aria-hidden="true" className="text-muted-foreground rtl:rotate-180">
    ›
  </span>
);

export const StepChain = ({
  steps,
  label,
  start,
  done,
}: {
  /** Who decides, in order, as display labels. */
  readonly steps: readonly string[];
  readonly label: string;
  readonly start: string;
  readonly done: string;
}): ReactNode => (
  <ol className="flex flex-wrap items-center gap-2" aria-label={label}>
    <li>
      <Chip tone="start">{start}</Chip>
    </li>
    {steps.map((step, index) => (
      <li key={`${step}-${String(index)}`} className="flex items-center gap-2">
        <Arrow />
        <Chip>{step}</Chip>
      </li>
    ))}
    <li className="flex items-center gap-2">
      <Arrow />
      <Chip tone="done">{done}</Chip>
    </li>
  </ol>
);

/**
 * One row in the Approval workflows look: name and what it is on the left, the step chain in the
 * middle, actions on the right, and an opened Change form underneath, full width.
 */
export const FlowRow = ({
  title,
  lines,
  chain,
  actions,
  below,
  muted = false,
}: {
  readonly title: ReactNode;
  readonly lines: readonly ReactNode[];
  readonly chain: ReactNode;
  readonly actions?: ReactNode;
  readonly below?: ReactNode;
  readonly muted?: boolean;
}): ReactNode => (
  <li
    className={`flex flex-col gap-3 rounded-2xl border border-border px-5 py-4 ${
      muted ? 'bg-muted/40' : 'bg-card'
    }`}
  >
    <div className="grid items-center gap-3 md:grid-cols-[14rem_1fr_auto]">
      <span className="flex flex-col gap-0.5">
        <span className="font-semibold">{title}</span>
        {lines.map((line, index) => (
          <span key={index} className="text-xs text-muted-foreground">
            {line}
          </span>
        ))}
      </span>
      {chain}
      <span className="flex flex-wrap items-center justify-end gap-2">{actions}</span>
    </div>
    {below}
  </li>
);
