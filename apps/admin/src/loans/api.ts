import type { LoanPageView, LoanView } from '@work/loans/contracts';

import { apiOutcome, type ApiOutcome } from '../shell/api-request';

/** HR's loans, newest first (owner, 8 Dec 2026: "HR records loans, payroll deducts"). */
export const loadLoans = (page: number): Promise<ApiOutcome<LoanPageView>> =>
  apiOutcome<LoanPageView>(`/loans?page=${String(page)}&size=50`);

export const loadLoan = (loanId: string): Promise<ApiOutcome<LoanView>> =>
  apiOutcome<LoanView>(`/loans/${encodeURIComponent(loanId)}`);
