import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Page, PageHeader } from '@munaxa/ui';

import { AddGrade, GradeList } from '../../grades/grade-list';
import { loadGrades } from '../../grades/grades-api';
import { FlashBanner } from '../../shell/form-kit';
import { directionOf } from '../../shell/locale';
import { pageContext, type SearchParameters } from '../../shell/page-context';
import { holds } from '../../shell/session-profile';

export const metadata: Metadata = { title: 'Staff grades' };

interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

/**
 * Settings > Staff grades (owner, 28 Dec 2026: "staff grade like A, B, C"; picked "Grade list,
 * label only"). The company's own list; each employee is given one on New employee or their page,
 * and the Employees list shows and filters by it. A label only: it sets no salary and no leave.
 */
const GradesPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/grades', searchParams);
  const { language, t, profile, back } = context;
  const grades = await loadGrades();
  const canManage = holds(profile, 'employment.employment.manage');

  return (
    <div dir={directionOf(language)} lang={language}>
      <Page width="wide">
        <PageHeader
          title={t('admin.grades.title')}
          description={t('admin.grades.lead')}
          actions={canManage ? <AddGrade t={t} back={back} /> : undefined}
        />
        <FlashBanner flash={context.flash} language={language} />
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">{t('admin.grades.labelOnly')}</p>
          <GradeList t={t} grades={grades} back={back} canManage={canManage} />
        </div>
      </Page>
    </div>
  );
};

export default GradesPage;
