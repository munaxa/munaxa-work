import type { ReactNode } from 'react';

import { PolicySteps } from '../leave/approval-steps';
import { TimeLimitSide, limitText } from './time-limit';
import type { Language, Translate } from '../shell/locale';
import type { Flow } from './flows';

/**
 * Approval workflows, as rows and as one opened flow (owner, 13 Dec 2026): each flow's steps as a
 * chain from "Employee asks" to "Done"; opened, the same steps top to bottom with where to change
 * them beside it.
 */

const Chip = ({
  children,
  tone = 'step',
}: {
  readonly children: ReactNode;
  readonly tone?: 'start' | 'step' | 'done';
}): ReactNode => {
  const look =
    tone === 'done'
      ? 'border-[#cfe5d3] bg-[#eef7f0] text-[#2f6b3a]'
      : tone === 'start'
        ? 'border-border bg-muted text-muted-foreground'
        : 'border-border bg-white font-semibold';
  return <span className={`rounded-lg border px-2.5 py-1 text-xs ${look}`}>{children}</span>;
};

const Arrow = (): ReactNode => (
  <span aria-hidden="true" className="text-muted-foreground rtl:rotate-180">
    ›
  </span>
);

export const Chain = ({ t, flow }: { readonly t: Translate; readonly flow: Flow }): ReactNode => (
  <ol className="flex flex-wrap items-center gap-2" aria-label={t('admin.flows.steps')}>
    <li>
      <Chip tone="start">{t('admin.flows.employeeAsks')}</Chip>
    </li>
    {flow.steps.map((step, index) => (
      <li key={`${step}-${String(index)}`} className="flex items-center gap-2">
        <Arrow />
        <Chip>{step}</Chip>
      </li>
    ))}
    <li className="flex items-center gap-2">
      <Arrow />
      <Chip tone="done">{t('admin.flows.done')}</Chip>
    </li>
  </ol>
);

export const FlowRows = ({
  t,
  language,
  flows,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly flows: readonly Flow[];
}): ReactNode => (
  <ul className="flex flex-col gap-3">
    {flows.map((flow) => (
      <li
        key={flow.key}
        className="grid items-center gap-3 rounded-2xl border border-border bg-card px-5 py-4 md:grid-cols-[14rem_1fr_auto]"
      >
        <span className="flex flex-col">
          <span className="font-semibold">{flow.title}</span>
          <span className="text-xs text-muted-foreground">
            {t(`admin.flows.area.${flow.area}`)}
          </span>
          {flow.timeLimitHours === undefined ? null : (
            <span className="text-xs text-muted-foreground">
              {t('admin.flows.timeLimit.each').replace(
                '{limit}',
                limitText(t, flow.timeLimitHours),
              )}
            </span>
          )}
        </span>
        <Chain t={t} flow={flow} />
        <a
          href={`/workflow?flow=${flow.key}&lang=${language}`}
          className="text-sm font-semibold text-[#5b1a2b] hover:underline"
        >
          {flow.fixed === undefined ? t('admin.flows.change') : t('admin.flows.see')} →
        </a>
      </li>
    ))}
  </ul>
);

const Box = ({
  label,
  title,
  note,
  tone = 'step',
}: {
  readonly label: string;
  readonly title: string;
  readonly note?: string;
  readonly tone?: 'start' | 'step' | 'done';
}): ReactNode => {
  const look =
    tone === 'start'
      ? 'bg-[#3b0d22] text-white'
      : tone === 'done'
        ? 'border border-[#cfe5d3] bg-[#eef7f0]'
        : 'border border-border bg-white';
  return (
    <li className={`flex w-full max-w-md flex-col gap-1 rounded-xl px-4 py-3 shadow-sm ${look}`}>
      <span className="text-[11px] font-semibold tracking-wide uppercase opacity-70">{label}</span>
      <span className="font-semibold">{title}</span>
      {note === undefined ? null : <span className="text-xs opacity-80">{note}</span>}
    </li>
  );
};

/** The change side: the leave rule's step form, a link to where the steps live, or the rule. */
const ChangeSide = ({
  t,
  language,
  back,
  flow,
  canChangeLeave,
  canSetLimit,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly flow: Flow;
  readonly canChangeLeave: boolean;
  readonly canSetLimit: boolean;
}): ReactNode => (
  <aside className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
    <h2 className="text-base font-semibold">{t('admin.flows.whoApproves')}</h2>
    {flow.policy === undefined ? null : (
      <PolicySteps t={t} back={back} policy={flow.policy} canChange={canChangeLeave} />
    )}
    {flow.fixed === undefined ? null : <p className="text-sm">{flow.fixed}</p>}
    {flow.changeHref === undefined ? null : (
      <a href={flow.changeHref} className="text-sm font-semibold text-[#5b1a2b] hover:underline">
        {t('admin.flows.changeThere')} →
      </a>
    )}
    <TimeLimitSide t={t} back={back} flow={flow} canSet={canSetLimit} />
    <p className="text-xs text-muted-foreground">{t('admin.flows.standIn')}</p>
    <p className="text-xs text-muted-foreground">{t('admin.flows.running')}</p>
    <a
      href={`/workflow?lang=${language}`}
      className="text-sm text-muted-foreground hover:underline"
    >
      {t('admin.flows.back')}
    </a>
  </aside>
);

export const OpenedFlow = (props: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly flow: Flow;
  readonly canChangeLeave: boolean;
  readonly canSetLimit: boolean;
}): ReactNode => {
  const { t, flow } = props;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <ol className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-card p-6">
        <Box
          tone="start"
          label={t('admin.flows.start')}
          title={t('admin.flows.employeeAsksFor').replace('{flow}', flow.title)}
        />
        {flow.steps.map((step, index) => (
          <Box
            key={`${step}-${String(index)}`}
            label={t('admin.flows.stepNumber').replace('{number}', String(index + 1))}
            title={step}
          />
        ))}
        <Box tone="done" label={t('admin.flows.done')} title={t('admin.flows.doneNote')} />
      </ol>
      <ChangeSide {...props} />
    </div>
  );
};
