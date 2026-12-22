import type { ReactNode } from 'react';
import { notFound, redirect } from 'next/navigation';

import { loadEmployment } from '../../../employment/record-api';
import { personHref, tabForJobTab } from '../../../people/person-tabs';
import { pageContext, type SearchParameters } from '../../../shell/page-context';

/**
 * A job's old address (owner 22 Dec 2026: no separate job page). Everything the job page showed is
 * on the person's own page now, so this opens that page on the tab that holds what was asked for.
 * The job's payroll profile and tax certificate keep their own pages below this address.
 *
 * The employment is still read first, as the signed-in person: an identifier the API will not
 * resolve for this reader is a 404 rather than a redirect that names somebody.
 */

interface PageProps {
  readonly params: Promise<{ readonly employmentId: string }>;
  readonly searchParams: Promise<SearchParameters>;
}

const EmploymentAddress = async ({ params, searchParams }: PageProps): Promise<ReactNode> => {
  const { employmentId } = await params;
  const context = await pageContext(
    `/employment/${encodeURIComponent(employmentId)}`,
    searchParams,
  );
  const employment = await loadEmployment(employmentId);
  if (employment === undefined) notFound();
  redirect(
    personHref(employment.personId, context.language, tabForJobTab(context.parameter('tab'))),
  );
};

export default EmploymentAddress;
