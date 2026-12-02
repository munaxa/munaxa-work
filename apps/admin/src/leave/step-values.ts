/**
 * Ordered approval steps on the admin forms (owner decision, 2 Dec 2026): up to three selects,
 * "First", "Then", "Then", read in order and with the blanks left out. Leave refuses a step named
 * twice or a step it does not know, and says so in words.
 */
export const APPROVAL_STEPS = ['line_manager', 'hr', 'company_doctor'] as const;
export type ApprovalStep = (typeof APPROVAL_STEPS)[number];

export const STEP_FIELDS = ['step1', 'step2', 'step3'] as const;

const isStep = (value: unknown): value is ApprovalStep =>
  typeof value === 'string' && (APPROVAL_STEPS as readonly string[]).includes(value);

export const stepsFrom = (form: FormData): readonly ApprovalStep[] =>
  STEP_FIELDS.map((field) => form.get(field)).filter(isStep);

/** The usual steps for a new rule: the doctor first for sick leave, as the owner asked. */
export const defaultSteps = (sick: boolean): readonly ApprovalStep[] =>
  sick ? ['company_doctor', 'line_manager', 'hr'] : ['line_manager', 'hr'];
