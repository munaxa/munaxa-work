import type { AttendanceExceptionView, CorrectionView } from '@work/attendance/contracts';

import type { PagePosition } from '../shell/page-numbers';

import type { ExceptionsList } from './exceptions-view';

/** What the To fix page holds; apart so the page and its side column share it without a loop. */

export interface Unmatched {
  readonly id: string;
  readonly number: string;
  readonly nameOnDevice?: string;
  readonly punches: number;
}

export interface ToFixList {
  readonly part: 'fix' | 'marks';
  readonly filters: Readonly<Record<string, string>>;
  readonly items: readonly AttendanceExceptionView[] | undefined;
  readonly position: PagePosition | undefined;
  readonly requests: readonly CorrectionView[];
  readonly requestsTotal: number;
  readonly unmatched: readonly Unmatched[];
  readonly marks: ExceptionsList | undefined;
}
