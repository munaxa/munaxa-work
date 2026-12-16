'use client';

import { useId, useRef, type ReactNode } from 'react';

import { DialogForm } from '../shell/confirm-delete';

/**
 * One role's on/off switch (owner pick 16 Dec 2026, design A "switch list").
 *
 * Off: pressing it gives the role at once, as the Give role button did. On: pressing it asks first
 * (owner rule 14 Dec 2026, every remove opens a confirmation pop-up), and only the pop-up's own
 * Take away sends the change; Cancel, Escape or a click outside leave the role where it was. Each
 * switch is its own form, so each role is still given or taken away on its own and a refusal from
 * Identity belongs to the one change it refuses.
 */

const TRACK =
  'relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5b1a2b]';
const KNOB =
  'absolute top-1 size-5 rounded-full bg-white shadow transition-[inset-inline-start] duration-150';

const Track = ({ on }: { readonly on: boolean }): ReactNode => (
  <span aria-hidden="true" className={`${KNOB} ${on ? 'start-6' : 'start-1'}`} />
);

interface SwitchProps {
  readonly give: (form: FormData) => Promise<void>;
  readonly take: (form: FormData) => Promise<void>;
  /** The hidden fields both forms send: which member, which role, where to come back to. */
  readonly fields: Readonly<Record<string, string>>;
  readonly held: boolean;
  /** What pressing does, read out: "Give role: HR officer" or "Take away: HR officer". */
  readonly label: string;
  readonly confirmTitle: string;
  readonly confirmMessage: string;
  readonly confirm: string;
  readonly cancel: string;
}

/** Off: one press gives the role. */
const GiveSwitch = ({ give, fields, label }: SwitchProps): ReactNode => (
  <form action={give}>
    {Object.entries(fields).map(([name, value]) => (
      <input key={name} type="hidden" name={name} value={value} />
    ))}
    <button
      type="submit"
      role="switch"
      aria-checked="false"
      aria-label={label}
      title={label}
      className={`${TRACK} bg-[#ddd3d8] hover:bg-[#cfc2c8] dark:bg-white/20`}
    >
      <Track on={false} />
    </button>
  </form>
);

/** On: the press opens the pop-up; only its Take away sends the change. */
const TakeSwitch = (props: SwitchProps): ReactNode => {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  return (
    <>
      <button
        type="button"
        role="switch"
        aria-checked="true"
        aria-label={props.label}
        title={props.label}
        aria-haspopup="dialog"
        className={`${TRACK} bg-[#5b1a2b] hover:bg-[#3b0d22]`}
        onClick={() => dialog.current?.showModal()}
      >
        <Track on />
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-border bg-card p-0 text-foreground shadow-xl backdrop:bg-black/50"
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current.close();
        }}
      >
        <DialogForm
          action={props.take}
          fields={props.fields}
          title={props.confirmTitle}
          message={props.confirmMessage}
          confirm={props.confirm}
          cancel={props.cancel}
          titleId={titleId}
          onCancel={() => dialog.current?.close()}
        />
      </dialog>
    </>
  );
};

export const RoleSwitch = (props: SwitchProps): ReactNode =>
  props.held ? <TakeSwitch {...props} /> : <GiveSwitch {...props} />;
