import type { ReactNode } from 'react';
import { Page, PageHeader } from '@munaxa/ui';

import { loadWorkforce } from '../../employment/api';
import { directionOf, isLanguage, translator, type Language } from '../../employment/locale';
import { BoundariesSection, TimelineSection, WorkforceSection } from '../../employment/sections';
import { AccessState } from '../../shell/access-state';
import { translator as adminTranslator } from '../../shell/locale';
import { accessOf } from '../../shell/screen-access';
import { currentProfile, holds } from '../../shell/session-profile';

/**
 * The employment administration screen.
 *
 * Presentation only: it consumes the module's published contracts and the API, and holds no
 * business logic of its own — no rule about which transitions are permitted, no idea what makes an
 * assignment primary. Those live in the domain and the application service, and a screen that
 * reimplemented them would be a second, weaker answer to a question the API already decided.
 *
 * Three things on this page are the phase's claims made visible:
 *
 * **`?asOf=`** renders the workforce as at a date — each employment's department and manager as
 * they stood then, not as they stand now. That is the whole of effective dating, on a screen.
 *
 * **`?lang=ar`** switches language *and* direction together. Direction follows language and is
 * never a separate control — separating them is how a page ends up left-aligned in Arabic.
 *
 * **It is read-only**, consistent with the organization and people screens. Every mutation goes
 * through the API; the write screens are Phase 18/19's, and building them only here would make
 * Employment the one module with them.
 */

interface PageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const EmploymentPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const parameters = await searchParams;
  const requested = single(parameters['lang']);
  const language: Language = isLanguage(requested) ? requested : 'en';
  const asOf = single(parameters['asOf']);
  const t = translator(language);
  const workforce = await loadWorkforce(asOf);
  const admin = adminTranslator(language);
  // H-3: an empty directory says why — not permitted, signed out, or unavailable.
  const access = workforce.unavailable ? await accessOf('/employments?page=1&size=1') : 'ok';
  const canCreate = holds(await currentProfile(), 'employment.employment.manage');

  return (
    <div dir={directionOf(language)} lang={language}>
      <Page width="wide">
        <PageHeader
          title={t('employment.label.workforce')}
          description={t('employment.hint.everyRowOpens')}
          actions={
            canCreate ? (
              <a
                href={`/employment/new?lang=${language}`}
                className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground"
              >
                {admin('admin.employment.add')}
              </a>
            ) : undefined
          }
        />

        {access !== 'ok' ? (
          <AccessState state={access} language={language} screen={admin('admin.nav.employment')} />
        ) : null}

        <WorkforceSection
          t={t}
          language={language}
          employments={workforce.employments}
          unavailable={workforce.unavailable}
          asOf={asOf}
        />
        <TimelineSection t={t} language={language} history={workforce.history} />
        <BoundariesSection t={t} language={language} />
      </Page>
    </div>
  );
};

export default EmploymentPage;
