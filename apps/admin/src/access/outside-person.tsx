'use client';

import { useId, useRef, type ReactNode } from 'react';
import { Button } from '@munaxa/ui';

import { removeMember, saveMemberName } from './outside-actions';

/**
 * The two pop-ups of an outside person's card (owner, 16 Dec 2026): their name in English and
 * Arabic, and "Remove from company", which asks first and takes a reason (owner, 14 Dec 2026:
 * every delete opens a confirmation). Words come from the server page, already in the reader's
 * language, so this file holds no text of its own.
 */

export interface OutsideWords {
  readonly addName: string;
  readonly editName: string;
  readonly nameLead: string;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly nameHint: string;
  readonly saveName: string;
  readonly removeTitle: string;
  readonly removeLead: string;
  readonly removeButton: string;
  readonly removeQuestion: string;
  readonly removeWithin: string;
  readonly removeRoles: string;
  readonly removeAccess: string;
  readonly removeElsewhere: string;
  readonly removeAgain: string;
  readonly reason: string;
  readonly cancel: string;
}

const DIALOG =
  'm-auto w-[min(30rem,calc(100vw-2rem))] rounded-2xl border border-border bg-card p-0 text-foreground shadow-xl backdrop:bg-black/50';
const INPUT = 'w-full rounded-xl border border-border bg-background px-3 py-2 text-sm';

const Modal = ({
  label,
  buttonClass,
  variant,
  children,
}: {
  readonly label: string;
  readonly buttonClass?: string;
  readonly variant: 'outline' | 'destructive';
  readonly children: (titleId: string, close: () => void) => ReactNode;
}): ReactNode => {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const close = (): void => dialog.current?.close();
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant={variant}
        className={`w-full ${buttonClass ?? ''}`}
        onClick={() => dialog.current?.showModal()}
      >
        {label}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className={DIALOG}
        onClick={(event) => {
          if (event.target === dialog.current) close();
        }}
      >
        {children(titleId, close)}
      </dialog>
    </>
  );
};

const Buttons = ({
  cancel,
  confirm,
  onCancel,
  destructive,
}: {
  readonly cancel: string;
  readonly confirm: string;
  readonly onCancel: () => void;
  readonly destructive: boolean;
}): ReactNode => (
  <div className="flex flex-wrap justify-end gap-2">
    <Button type="button" size="sm" variant="outline" onClick={onCancel}>
      {cancel}
    </Button>
    <Button type="submit" size="sm" variant={destructive ? 'destructive' : 'default'}>
      {confirm}
    </Button>
  </div>
);

export const EditNameButton = ({
  words,
  membershipId,
  back,
  named,
  nameEn,
  nameAr,
}: {
  readonly words: OutsideWords;
  readonly membershipId: string;
  readonly back: string;
  readonly named: boolean;
  readonly nameEn: string;
  readonly nameAr: string;
}): ReactNode => {
  const title = named ? words.editName : words.addName;
  return (
    <Modal label={`✏️ ${title}`} variant="outline">
      {(titleId, close) => (
        <form action={saveMemberName} className="flex flex-col gap-3 p-6 text-start">
          <input type="hidden" name="membershipId" value={membershipId} />
          <input type="hidden" name="back" value={back} />
          <h2 id={titleId} className="text-lg font-semibold">
            {title}
          </h2>
          <p className="text-sm text-muted-foreground">{words.nameLead}</p>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {words.nameEn}
            <input
              name="displayName.en"
              dir="ltr"
              required
              maxLength={200}
              defaultValue={nameEn}
              className={INPUT}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {words.nameAr}
            <input
              name="displayName.ar"
              dir="rtl"
              required
              maxLength={200}
              defaultValue={nameAr}
              className={INPUT}
            />
          </label>
          <p className="text-xs text-muted-foreground">{words.nameHint}</p>
          <Buttons
            cancel={words.cancel}
            confirm={words.saveName}
            onCancel={close}
            destructive={false}
          />
        </form>
      )}
    </Modal>
  );
};

export const RemoveFromCompany = ({
  words,
  membershipId,
  back,
  language,
}: {
  readonly words: OutsideWords;
  readonly membershipId: string;
  readonly back: string;
  readonly language: string;
}): ReactNode => (
  <div className="work-panel flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 text-start">
    <h2 className="font-semibold">{words.removeTitle}</h2>
    <p className="text-sm text-muted-foreground">{words.removeLead}</p>
    <Modal label={`🗑 ${words.removeButton}`} variant="destructive">
      {(titleId, close) => (
        <form action={removeMember} className="flex flex-col gap-3 p-6 text-start">
          <input type="hidden" name="membershipId" value={membershipId} />
          <input type="hidden" name="back" value={back} />
          <input type="hidden" name="lang" value={language} />
          <h2 id={titleId} className="text-lg font-semibold">
            {words.removeQuestion}
          </h2>
          <p className="text-sm">{words.removeWithin}</p>
          <ul className="list-disc ps-5 text-sm leading-7">
            <li>{words.removeRoles}</li>
            <li>{words.removeAccess}</li>
            <li>{words.removeElsewhere}</li>
          </ul>
          <p className="text-sm text-muted-foreground">{words.removeAgain}</p>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {words.reason}
            <input name="reason" required maxLength={500} className={INPUT} />
          </label>
          <Buttons
            cancel={words.cancel}
            confirm={words.removeButton}
            onCancel={close}
            destructive
          />
        </form>
      )}
    </Modal>
  </div>
);
