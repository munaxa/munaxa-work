import type { AttendanceDependencies } from './attendance-dependencies.js';

/**
 * The same dependencies, with the reads that are the same for every person kept for one batch.
 *
 * Working out who is planned on a day resolves each active person in turn, and every resolution
 * asked again for the published policies, each schedule and its days, each shift and its segments,
 * and the calendar of each unit: about nine reads a person, one after another. For Munaxa Group's
 * 130 people the overview waited 1 to 2.5 seconds for it (owner test 31 Dec 2026, "attendance tab
 * is slow"). Those answers do not depend on the person, so within one batch (one transaction, one
 * date) each is read once. The reads that do depend on the person (roster entry, schedule
 * assignment, the employment) still run for each, so the answer is the one a single resolution
 * gives.
 *
 * Only for a read-only batch: nothing here is written, and the kept answers are dropped with it.
 */

type Read = (...parameters: never[]) => Promise<unknown>;

/** Keeps the answer of each listed method by its arguments after the first (the transaction). */
const kept = <TTarget extends object>(
  target: TTarget,
  methods: readonly string[],
  keyFrom: (parameters: readonly unknown[]) => string,
): TTarget => {
  const answers = new Map<string, Promise<unknown>>();
  return new Proxy(target, {
    get(object, property, receiver) {
      const value: unknown = Reflect.get(object, property, receiver);
      if (typeof value !== 'function') return value;
      const method = value as Read;
      if (typeof property !== 'string' || !methods.includes(property)) return method.bind(object);
      return (...parameters: never[]) => {
        const key = `${property}|${keyFrom(parameters)}`;
        let answer = answers.get(key);
        if (answer === undefined) {
          answer = method.apply(object, parameters);
          answers.set(key, answer);
        }
        return answer;
      };
    },
  });
};

const afterTransaction = (parameters: readonly unknown[]): string =>
  JSON.stringify(parameters.slice(1));
const allOf = (parameters: readonly unknown[]): string => JSON.stringify(parameters);

export const withBatchReads = (dependencies: AttendanceDependencies): AttendanceDependencies => {
  const { stores } = dependencies;
  return {
    ...dependencies,
    stores: {
      ...stores,
      policies: kept(stores.policies, ['published'], afterTransaction),
      schedules: kept(stores.schedules, ['byId'], afterTransaction),
      scheduleDays: kept(stores.scheduleDays, ['forSchedule'], afterTransaction),
      shifts: kept(stores.shifts, ['byId'], afterTransaction),
      segments: kept(stores.segments, ['forShift'], afterTransaction),
    },
    ...(dependencies.calendar === undefined
      ? {}
      : { calendar: kept(dependencies.calendar, ['calendarFor'], allOf) }),
  };
};
