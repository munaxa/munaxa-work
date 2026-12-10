import { redirect } from 'next/navigation';

import { pageContext, type SearchParameters } from '../../../shell/page-context';

interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

/**
 * Claims left Leave (owner, 10 Dec 2026): overtime and work from home are under Attendance,
 * expenses under Pay. An old link here lands on Attendance's Overtime, which also says where
 * expenses went.
 */
const ClaimsMoved = async ({ searchParams }: PageProps): Promise<never> => {
  const { language } = await pageContext('/leave/claims', searchParams);
  redirect(`/attendance?view=overtime&lang=${language}`);
};

export default ClaimsMoved;
