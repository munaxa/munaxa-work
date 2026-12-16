'use client';

import { useId, useRef, type ReactNode } from 'react';
import { Button } from '@munaxa/ui';

interface DialogFormProps {
  readonly action: (form: FormData) => Promise<void>;
  readonly fields: Readonly<Record<string, string>>;
  readonly title: string;
  readonly message: string;
  readonly confirm: string;
  readonly cancel: string;
  readonly titleId: string;
  readonly onCancel: () => void;
}

/** The pop-up's form: what will happen, Cancel, and the one button that sends it. */
export const DialogForm = ({
  action,
  fields,
  title,
  message,
  confirm,
  cancel,
  titleId,
  onCancel,
}: DialogFormProps): ReactNode => (
  <form action={action} className="flex flex-col gap-4 p-6 text-start">
    {Object.entries(fields).map(([name, value]) => (
      <input key={name} type="hidden" name={name} value={value} />
    ))}
    <h2 id={titleId} className="text-lg font-semibold">
      {title}
    </h2>
    <p className="text-sm text-muted-foreground">{message}</p>
    <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" size="sm" variant="outline" onClick={onCancel}>
        {cancel}
      </Button>
      <Button type="submit" size="sm" variant="destructive">
        {confirm}
      </Button>
    </div>
  </form>
);

/**
 * A Delete button that asks first (owner, 14 Dec 2026: "Whenever there is a delete button there
 * should be a confirmation popup dialogue to confirm"). The button opens a pop-up saying what will
 * happen; only its own Delete sends the form, and Cancel, Escape or a click outside close it with
 * nothing sent.
 */
export const ConfirmDelete = ({
  action,
  fields,
  label,
  title,
  message,
  confirm,
  cancel,
}: {
  readonly action: (form: FormData) => Promise<void>;
  /** The hidden fields the form sends: which record, which version, where to come back to. */
  readonly fields: Readonly<Record<string, string>>;
  /** The button on the page. */
  readonly label: string;
  readonly title: string;
  readonly message: string;
  /** The pop-up's own Delete button. */
  readonly confirm: string;
  readonly cancel: string;
}): ReactNode => {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
        onClick={() => dialog.current?.showModal()}
      >
        {label}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-border bg-card p-0 text-foreground shadow-xl backdrop:bg-black/50"
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current.close();
        }}
      >
        <DialogForm
          {...{ action, fields, title, message, confirm, cancel, titleId }}
          onCancel={() => dialog.current?.close()}
        />
      </dialog>
    </>
  );
};
