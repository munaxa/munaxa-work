import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { raiseLeaveRequest } from '../../../../leave/actions';
import { employmentChoices, leaveTypeChoices } from '../../../../shell/choices';
import {
  FieldRow,
  FormCard,
  ReadOnlyNote,
  SelectInput,
  TextAreaInput,
  TextInput,
  type Choice,
} from '../../../../shell/form-kit';
import { FormPage } from '../../../../shell/form-page';
import type { Translate } from '../../../../shell/locale';
import { pageContext, today, type SearchParameters } from '../../../../shell/page-context';
import { holds } from '../../../../shell/session-profile';

export const metadata: Metadata = { title: 'Record a leave request' };

/**
 * Recording a leave request on somebody's behalf (C-2), as HR does when an employee asks by phone.
 *
 * Leave counts the working days between the two dates against the person's work schedule, checks the
 * balance and the policy, and routes the request for approval; this form only says who, what kind,
 * and when. The request is submitted straight away, and the page that follows shows how many working
 * days Leave counted and who must decide.
 */
interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

const RequestFields = ({
  t,
  jobs,
  types,
}: {
  readonly t: Translate;
  readonly jobs: readonly Choice[];
  readonly types: readonly Choice[];
}): ReactNode => (
  <>
    <FieldRow>
      <SelectInput
        name="employmentId"
        label={t('admin.leaveSetup.employee')}
        choices={jobs}
        required
        placeholder={t('admin.form.choose')}
      />
      <SelectInput
        name="leaveTypeId"
        label={t('admin.leaveSetup.type')}
        choices={types}
        required
        placeholder={t('admin.form.choose')}
        hint={types.length === 0 ? t('admin.leaveSetup.needPublishedType') : undefined}
      />
    </FieldRow>
    <FieldRow>
      <TextInput
        name="fromDate"
        type="date"
        label={t('admin.leaveRequest.from')}
        required
        defaultValue={today()}
      />
      <TextInput
        name="toDate"
        type="date"
        label={t('admin.leaveRequest.to')}
        required
        defaultValue={today()}
      />
    </FieldRow>
    <TextAreaInput
      name="justification"
      label={t('admin.leaveRequest.reason')}
      hint={t('admin.leaveRequest.reasonHint')}
    />
  </>
);

const NewLeaveRequestPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/leave/requests/new', searchParams);
  const { language, t, profile, back } = context;
  const canRaise = holds(profile, 'leave.request');
  const [jobs, types] = canRaise
    ? await Promise.all([
        employmentChoices(language, { inForceOnly: true }),
        leaveTypeChoices(language, 'published'),
      ])
    : [[], []];

  return (
    <FormPage
      language={language}
      backHref={`/leave?lang=${language}`}
      backLabel={t('admin.leaveSetup.back')}
      title={t('admin.leaveRequest.title')}
      lead={t('admin.leaveRequest.lead')}
      flash={context.flash}
    >
      {canRaise ? (
        <FormCard
          title={t('admin.leaveRequest.details')}
          action={raiseLeaveRequest}
          back={back}
          submitLabel={t('admin.leaveRequest.submit')}
        >
          <input type="hidden" name="lang" value={language} />
          <RequestFields t={t} jobs={jobs} types={types} />
        </FormCard>
      ) : (
        <ReadOnlyNote language={language} />
      )}
    </FormPage>
  );
};

export default NewLeaveRequestPage;
