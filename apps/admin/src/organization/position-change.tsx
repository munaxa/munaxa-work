import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';
import type { PositionView } from '@work/organization/contracts';

import { BilingualTextArea } from '../shell/bilingual-text-area';
import { BilingualInput, FieldRow, TextInput } from '../shell/form-kit';
import type { Translate } from '../shell/locale';
import { holds, type SessionProfile } from '../shell/session-profile';
import { PanelCancel, SidePanel } from '../shell/side-panel';
import { textIn, type Language } from './locale';
import { revisePosition } from './structure-actions';

/**
 * "Change" on each row of Settings > Company structure > Positions (owner 22 Dec 2026): the title,
 * grade, family and the job description, pasted once here and shown read only on every holder's Job
 * tab. Offered only to someone who may manage positions; the API checks again.
 */
/** The form inside the panel: title, grade, family and the job description. */
const PositionChangeForm = ({
  t,
  language,
  position,
  back,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly position: PositionView;
  readonly back: string;
}): ReactNode => (
  <form action={revisePosition} className="flex flex-col gap-4">
    <input type="hidden" name="back" value={back} />
    <input type="hidden" name="positionId" value={position.id} />
    <input type="hidden" name="expectedVersion" value={String(position.version)} />
    <BilingualInput
      name="title"
      label={t('admin.org.positionTitle')}
      language={language}
      defaultValue={position.title}
    />
    <FieldRow>
      <TextInput
        name="grade"
        label={t('admin.org.grade')}
        {...(position.grade === undefined ? {} : { defaultValue: position.grade })}
      />
      <TextInput
        name="family"
        label={t('admin.org.family')}
        {...(position.family === undefined ? {} : { defaultValue: position.family })}
      />
    </FieldRow>
    <BilingualTextArea
      name="description"
      label={t('admin.org.description')}
      hint={t('admin.org.descriptionHint')}
      language={language}
      defaultValue={position.description}
    />
    <div className="flex flex-wrap justify-end gap-2">
      <PanelCancel label={t('admin.confirmDelete.cancel')} />
      <Button type="submit" size="sm">
        {t('admin.org.save')}
      </Button>
    </div>
  </form>
);

export const PositionChange = ({
  t,
  language,
  position,
  back,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly position: PositionView;
  readonly back?: string | undefined;
  readonly profile?: SessionProfile | undefined;
}): ReactNode => {
  if (back === undefined || !holds(profile, 'organization.position.manage')) {
    return <td className="px-4 py-3" />;
  }
  return (
    <td className="px-4 py-3 text-end">
      <SidePanel
        label={t('admin.org.change')}
        title={`${t('admin.org.changePosition')}: ${textIn(position.title, language) || position.code}`}
        closeLabel={t('admin.confirmDelete.cancel')}
        wide
      >
        <PositionChangeForm t={t} language={language} position={position} back={back} />
      </SidePanel>
    </td>
  );
};
