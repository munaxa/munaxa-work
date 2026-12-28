import type { ReactNode } from 'react';
import { Button, TBody, TD, TH, THead, TR, Table } from '@munaxa/ui';

import { FieldRow, InlineAction, TextInput } from '../shell/form-kit';
import type { Translate } from '../shell/locale';
import { StatusPill } from '../shell/page-parts';
import { PanelCancel, SidePanel } from '../shell/side-panel';

import { addGrade, renameGrade, setGradeActive } from './grade-actions';
import type { GradeView } from './grades-api';

/**
 * Settings > Staff grades (owner, 28 Dec 2026, "Grade list, label only"): the company's own list,
 * A, B, C or its own words, in the order they were added. "Add a grade" and each grade's "Rename"
 * open side panels; "Retire" keeps the grade on the people who have it while no one new can be
 * given it, and "Bring back" undoes that.
 */

const NameFields = ({
  t,
  grade,
}: {
  readonly t: Translate;
  readonly grade?: GradeView;
}): ReactNode => (
  <FieldRow>
    <TextInput
      name="nameEn"
      label={t('admin.grades.nameEn')}
      required
      maxLength={64}
      {...(grade === undefined ? {} : { defaultValue: grade.name.en })}
    />
    <TextInput
      name="nameAr"
      label={t('admin.grades.nameAr')}
      hint={t('admin.grades.nameArHint')}
      maxLength={64}
      dir="rtl"
      {...(grade === undefined ? {} : { defaultValue: grade.name.ar })}
    />
  </FieldRow>
);

const Buttons = ({ t }: { readonly t: Translate }): ReactNode => (
  <div className="flex flex-wrap justify-end gap-2">
    <PanelCancel label={t('admin.confirmDelete.cancel')} />
    <Button type="submit" size="sm">
      {t('admin.grades.save')}
    </Button>
  </div>
);

export const AddGrade = ({
  t,
  back,
}: {
  readonly t: Translate;
  readonly back: string;
}): ReactNode => (
  <SidePanel
    label={`+ ${t('admin.grades.add')}`}
    title={t('admin.grades.add')}
    variant="default"
    closeLabel={t('admin.confirmDelete.cancel')}
  >
    <form action={addGrade} className="flex flex-col gap-4">
      <input type="hidden" name="back" value={back} />
      <NameFields t={t} />
      <p className="text-xs text-muted-foreground">{t('admin.grades.labelOnly')}</p>
      <Buttons t={t} />
    </form>
  </SidePanel>
);

const GradeActions = ({
  t,
  grade,
  back,
}: {
  readonly t: Translate;
  readonly grade: GradeView;
  readonly back: string;
}): ReactNode => (
  <div className="flex flex-wrap justify-end gap-2">
    <SidePanel
      label={t('admin.grades.rename')}
      title={t('admin.grades.rename')}
      closeLabel={t('admin.confirmDelete.cancel')}
    >
      <form action={renameGrade} className="flex flex-col gap-4">
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="gradeId" value={grade.gradeId} />
        <input type="hidden" name="expectedVersion" value={String(grade.version)} />
        <NameFields t={t} grade={grade} />
        <Buttons t={t} />
      </form>
    </SidePanel>
    <InlineAction
      action={setGradeActive}
      back={back}
      fields={{
        gradeId: grade.gradeId,
        active: grade.active ? 'false' : 'true',
        expectedVersion: String(grade.version),
      }}
      label={grade.active ? t('admin.grades.retire') : t('admin.grades.restore')}
    />
  </div>
);

export const GradeList = ({
  t,
  grades,
  back,
  canManage,
}: {
  readonly t: Translate;
  readonly grades: readonly GradeView[];
  readonly back: string;
  readonly canManage: boolean;
}): ReactNode =>
  grades.length === 0 ? (
    <p className="work-panel rounded-2xl border border-border bg-card px-5 py-8 text-center text-sm text-muted-foreground">
      {t('admin.grades.none')}
    </p>
  ) : (
    <div className="work-panel overflow-hidden rounded-2xl border border-border bg-card [&_table]:border-0">
      <Table>
        <THead>
          <TR>
            <TH>{t('admin.grades.grade')}</TH>
            <TH>{t('admin.grades.nameAr')}</TH>
            <TH>{t('admin.people.status')}</TH>
            {canManage ? <TH className="text-end">{t('admin.people.actions')}</TH> : null}
          </TR>
        </THead>
        <TBody>
          {grades.map((grade) => (
            <TR key={grade.gradeId}>
              <TD>
                <bdi className="font-semibold">{grade.name.en}</bdi>
              </TD>
              <TD>
                <bdi dir="rtl">{grade.name.ar}</bdi>
              </TD>
              <TD>
                <StatusPill tone={grade.active ? 'success' : 'muted'}>
                  {grade.active ? t('admin.grades.active') : t('admin.grades.retiredStatus')}
                </StatusPill>
              </TD>
              {canManage ? (
                <TD>
                  <GradeActions t={t} grade={grade} back={back} />
                </TD>
              ) : null}
            </TR>
          ))}
        </TBody>
      </Table>
    </div>
  );
