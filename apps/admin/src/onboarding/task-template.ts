import { codeFrom } from '../letters/letter-text';
import { bilingual, optionalNumber, text } from '../shell/form-data';

/**
 * What the onboarding forms send, worked out from what HR typed. Pure, so it is tested without a
 * server: the codes the API asks for are made from the English name, and every choice is checked
 * against a fixed list so a form cannot post a value outside it.
 */

export const TASK_KINDS = ['checklist', 'acknowledgement', 'approval', 'external'] as const;
/** Who does the task: the joiner, their manager, or HR (a role queue). */
export const TASK_OWNERS = ['employee', 'manager', 'hr'] as const;

const MAX_DAYS = 365;

const pick = <TValue extends string>(value: string, allowed: readonly TValue[]): TValue =>
  (allowed as readonly string[]).includes(value) ? (value as TValue) : (allowed[0] as TValue);

/** A checklist's code: its English name, plus four letters so two similar names never clash. */
export const planCodeOf = (name: string, random: string = crypto.randomUUID()): string =>
  `${codeFrom(name)
    .slice(0, 55)
    .replace(/^letter$/u, 'checklist')}-${random.replace(/-/gu, '').slice(0, 4)}`;

/** A task's code, unique within its checklist version. */
export const taskCodeOf = (title: string, taken: ReadonlySet<string>): string => {
  const base = codeFrom(title)
    .slice(0, 56)
    .replace(/^letter$/u, 'task');
  if (!taken.has(base)) return base;
  let index = 2;
  while (taken.has(`${base}-${String(index)}`)) index += 1;
  return `${base}-${String(index)}`;
};

const daysOf = (form: FormData): number => {
  const days = Math.trunc(optionalNumber(form, 'dueOffsetDays') ?? 0);
  return Math.max(-MAX_DAYS, Math.min(MAX_DAYS, days));
};

/** The body of "add a task": title, kind, who does it, and how many days from the first day. */
export const taskBodyOf = (form: FormData, taken: ReadonlySet<string>): Record<string, unknown> => {
  const title = bilingual(form, 'title');
  const owner = pick(text(form, 'owner'), TASK_OWNERS);
  return {
    code: taskCodeOf(title.en, taken),
    sequence: Math.min(1000, (taken.size + 1) * 10),
    title,
    kind: pick(text(form, 'kind'), TASK_KINDS),
    ownerKind: owner === 'hr' ? 'role' : owner,
    ...(owner === 'hr' ? { ownerRole: 'hr' } : {}),
    required: text(form, 'required') !== 'no',
    dueAnchor: 'employment_start',
    dueOffsetDays: daysOf(form),
  };
};
