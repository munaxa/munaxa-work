import type { UnitOfWork } from '@work/kernel';

import type {
  Clock,
  EmploymentDirectoryPort,
  LoansAudiencePort,
  LoanStore,
  RepaymentSourcePort,
} from './loans-ports.js';

export interface LoansDependencies {
  readonly unitOfWork: UnitOfWork;
  readonly loans: LoanStore;
  readonly repayments: RepaymentSourcePort;
  readonly employments: EmploymentDirectoryPort;
  readonly audience: LoansAudiencePort;
  readonly clock: Clock;
}
