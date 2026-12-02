import {
  success,
  type Command,
  type CommandHandler,
  type Query,
  type QueryHandler,
  type Transaction,
  type ValidationFailure,
} from '@work/kernel';

import type { LetterTemplateState } from '../domain/letter-template.js';
import { conflicted, notFound } from './letters-context.js';
import { LettersPermissions } from './letters-permissions.js';
import { requestLetterHandler, type LetterRequested } from './letter-request.use-case.js';
import type { LettersDependencies } from './letters-dependencies.js';
import type { LettersAudiencePort } from './letters-ports.js';

/**
 * An employee asking for their own letters from the Munaxa Work app (a salary certificate, an
 * experience letter), and following them.
 *
 * **Nothing here accepts an employment or a person.** Whose letters they are comes from the
 * authenticated membership, resolved on the server to its primary employment and that
 * employment's person (`LettersAudiencePort`). A sign-in with no linked employment sees no letter
 * and asks for none. This is the self-service routing `letter.request-own` was declared for.
 *
 * **Only what HR offered.** A template is requestable here only when it is active, published and
 * marked `employeeRequestable`. A request goes through the very same path as one HR raises
 * (`letters.request`), so the template still decides whether approval is needed, the requester is
 * still the authenticated caller, and self-approval is still refused when HR decides. Whether a
 * salary may be printed is still decided at issue, by the issuer's `letter.include-salary`.
 *
 * **What the employee reads is narrow:** the letter's name, its status, when it was asked for and,
 * once issued, its reference number and date. Not the approval chain (who approved is HR's record),
 * not the substituted values (a salary is not something a lost phone should show), not the
 * verification token.
 */

/** Two years of letters is far more than anybody asks for; the list stays bounded. */
export const MAX_OWN_LETTERS = 50;

/** How many letters one employee may ask for in a day from the app: HR's queue is not a spam target. */
export const MAX_OWN_LETTERS_PER_DAY = 5;

/** A request HR has not finished with: asking again for the same letter adds nothing. */
const OPEN_STATUSES: readonly string[] = [
  'requested',
  'pending_approval',
  'approved',
  'generating',
  'generated',
];

const PURPOSE_LIMIT = 200;
const ADDRESSEE_LIMIT = 200;
const LOCALES = ['en', 'ar'] as const;

/** For a composition without Identity: nobody is "me", so nobody asks for a letter this way. */
const noLettersAudience: LettersAudiencePort = {
  ownEmployment: () => Promise.resolve(undefined),
};

export interface OwnLetterTypeView {
  readonly letterTemplateId: string;
  readonly name: { readonly en: string; readonly ar: string };
  readonly category: string;
  readonly requiresApproval: boolean;
}

export interface OwnLetterRequestView {
  readonly letterRequestId: string;
  readonly name: { readonly en: string; readonly ar: string };
  readonly status: string;
  readonly locale: string;
  readonly requestedAt: Date;
  readonly purpose?: string;
  /** Present once the letter is issued: what HR and a bank quote. */
  readonly referenceNumber?: string;
  readonly issuedAt?: Date;
}

export interface OwnLettersView {
  readonly linked: boolean;
  readonly types: readonly OwnLetterTypeView[];
  readonly requests: readonly OwnLetterRequestView[];
}

export interface ReadMyLetters extends Query {
  readonly queryName: 'letters.my-letters';
}

export interface RequestMyLetter extends Command {
  readonly commandName: 'letters.request-own';
  readonly letterTemplateId: string;
  readonly locale: string;
  readonly purpose?: string;
  readonly addressee?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const optionalText = (
  value: unknown,
  field: string,
  limit: number,
): readonly ValidationFailure[] =>
  value === undefined ||
  (typeof value === 'string' && value.trim().length > 0 && value.length <= limit)
    ? []
    : [{ field, message: `1 to ${String(limit)} characters` }];

/** The request's own checks, beside the transport's: a command can reach the dispatcher otherwise. */
export const validateOwnLetter = (command: RequestMyLetter): readonly ValidationFailure[] => [
  ...(typeof command.letterTemplateId === 'string' && UUID.test(command.letterTemplateId)
    ? []
    : [{ field: 'letterTemplateId', message: 'a letter type' }]),
  ...((LOCALES as readonly unknown[]).includes(command.locale)
    ? []
    : [{ field: 'locale', message: 'en or ar' }]),
  ...optionalText(command.purpose, 'purpose', PURPOSE_LIMIT),
  ...optionalText(command.addressee, 'addressee', ADDRESSEE_LIMIT),
];

const ownEmployment = async (
  dependencies: LettersDependencies,
): Promise<{ readonly employmentId: string; readonly personId: string } | undefined> => {
  try {
    return await (dependencies.audience ?? noLettersAudience).ownEmployment();
  } catch {
    return undefined;
  }
};

/** A template an employee may ask for: offered, live and with something published to say. */
const requestable = (template: LetterTemplateState): boolean =>
  template.active && template.employeeRequestable && template.currentVersionId !== undefined;

const nameOf = (template: LetterTemplateState | undefined) => ({
  en: template?.name.en ?? '',
  ar: template?.name.ar ?? '',
});

export const readMyLettersHandler = (
  dependencies: LettersDependencies,
): QueryHandler<ReadMyLetters, OwnLettersView> => ({
  queryName: 'letters.my-letters',
  permission: LettersPermissions.requestOwn,

  handle: async () => {
    const own = await ownEmployment(dependencies);

    if (own === undefined) return success({ linked: false, types: [], requests: [] });

    return dependencies.unitOfWork.execute(async (transaction) => {
      const templates = await dependencies.stores.templates.all(transaction);
      const byId = new Map(templates.map((template) => [template.letterTemplateId, template]));
      const page = await dependencies.stores.requests.search(
        transaction,
        { employmentId: own.employmentId },
        { limit: MAX_OWN_LETTERS, offset: 0 },
      );
      const requests: OwnLetterRequestView[] = [];

      for (const request of page.items) {
        // Re-checked rather than trusted: an access decision should not rest on a store filter.
        if (request.employmentId !== own.employmentId) continue;

        const issued =
          request.status === 'issued'
            ? await dependencies.stores.issued.byRequest(transaction, request.letterRequestId)
            : undefined;
        const current = issued !== undefined && issued.employmentId === own.employmentId;

        requests.push({
          letterRequestId: request.letterRequestId,
          name: nameOf(byId.get(request.letterTemplateId)),
          status: request.status,
          locale: request.locale,
          requestedAt: request.requestedAt,
          ...(request.purpose === undefined ? {} : { purpose: request.purpose }),
          ...(current
            ? { referenceNumber: issued.referenceNumber, issuedAt: issued.issuedAt }
            : {}),
        });
      }

      return success({
        linked: true,
        types: templates
          .filter(requestable)
          .map((template) => ({
            letterTemplateId: template.letterTemplateId,
            name: nameOf(template),
            category: template.category,
            requiresApproval: template.requiresApproval,
          }))
          .sort((left, right) => left.name.en.localeCompare(right.name.en)),
        requests,
      });
    });
  },
});

export const requestMyLetterHandler = (
  dependencies: LettersDependencies,
): CommandHandler<RequestMyLetter, LetterRequested> => {
  const requesting = requestLetterHandler(dependencies);

  return {
    commandName: 'letters.request-own',
    permission: LettersPermissions.requestOwn,
    validate: validateOwnLetter,

    handle: async (command) => {
      const own = await ownEmployment(dependencies);

      if (own === undefined) return conflicted<LetterRequested>('no_own_employment');

      const standing = await dependencies.unitOfWork.execute(async (transaction) => {
        const template = await dependencies.stores.templates.byId(
          transaction,
          command.letterTemplateId,
        );

        if (template === undefined || !requestable(template)) return 'not_offered' as const;

        return ownLimit(dependencies, transaction, own.employmentId, command.letterTemplateId);
      });

      // A template HR did not offer to employees is not found, exactly as a missing one is: its
      // existence is not the caller's business.
      if (standing === 'not_offered') return notFound<LetterRequested>('letter_template');
      if (standing !== undefined) return conflicted<LetterRequested>(standing);

      return requesting.handle({
        commandName: 'letters.request',
        letterTemplateId: command.letterTemplateId,
        employmentId: own.employmentId,
        personId: own.personId,
        locale: command.locale,
        ...(command.purpose === undefined ? {} : { purpose: command.purpose.trim() }),
        ...(command.addressee === undefined ? {} : { addressee: command.addressee.trim() }),
      });
    },
  };
};

/**
 * Why this employee may not ask for this letter now, or undefined when they may: the same letter
 * is already open, or the day's allowance is used.
 */
const ownLimit = async (
  dependencies: LettersDependencies,
  transaction: Transaction,
  employmentId: string,
  letterTemplateId: string,
): Promise<'own_letter_already_open' | 'own_letter_daily_limit' | undefined> => {
  const page = await dependencies.stores.requests.search(
    transaction,
    { employmentId },
    { limit: MAX_OWN_LETTERS, offset: 0 },
  );
  const mine = page.items.filter((request) => request.employmentId === employmentId);
  const dayAgo = dependencies.clock.now().getTime() - 24 * 60 * 60 * 1000;

  if (
    mine.some(
      (request) =>
        request.letterTemplateId === letterTemplateId && OPEN_STATUSES.includes(request.status),
    )
  ) {
    return 'own_letter_already_open';
  }
  if (
    mine.filter((request) => request.requestedAt.getTime() > dayAgo).length >=
    MAX_OWN_LETTERS_PER_DAY
  ) {
    return 'own_letter_daily_limit';
  }
  return undefined;
};
