import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';

import { BilingualInput, TextInput } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';

import { hireNewPosition } from './position-actions';

const POPUP = 'hire-new-position';

/**
 * "New position", a pop-up beside the position list in step 2 (owner request, 3 Dec 2026).
 *
 * The browser's own popover (no script): the button opens it, Escape or a click outside closes it.
 * It sits inside the job form and its button sends that whole form to `hireNewPosition`, so what
 * the person already chose for the job comes back with the new position selected. `formNoValidate`
 * lets them add the position before the rest of the job is filled in.
 */
export const NewPosition = ({
  t,
  language,
}: {
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <div className="-mt-2">
    <button
      type="button"
      popoverTarget={POPUP}
      className="text-sm font-medium text-primary underline underline-offset-4"
    >
      {t('admin.hire.newPosition')}
    </button>
    <div
      id={POPUP}
      popover="auto"
      role="dialog"
      aria-labelledby={`${POPUP}-title`}
      className="m-auto w-[min(36rem,calc(100vw-2rem))] rounded-xl border border-border bg-background p-6 text-foreground shadow-xl backdrop:bg-black/40"
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id={`${POPUP}-title`} className="text-lg font-medium">
            {t('admin.hire.newPositionTitle')}
          </h2>
          <p className="text-sm text-muted-foreground">{t('admin.hire.newPositionLead')}</p>
        </div>
        <BilingualInput
          name="newPositionTitle"
          label={t('admin.org.positionTitle')}
          language={language}
          required={false}
        />
        <TextInput
          name="newPositionCode"
          label={t('admin.form.code')}
          hint={t('admin.hire.newPositionCodeHint')}
          dir="ltr"
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" formAction={hireNewPosition} formNoValidate>
            {t('admin.hire.newPositionSubmit')}
          </Button>
          <Button type="button" variant="outline" popoverTarget={POPUP} popoverTargetAction="hide">
            {t('admin.hire.cancel')}
          </Button>
        </div>
      </div>
    </div>
  </div>
);
