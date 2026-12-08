import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { countAudience, saveAnnouncement } from '../../../announcements/actions';
import { AnnouncementForm } from '../../../announcements/announcement-form';
import { audienceChoices, formLabels } from '../../../announcements/choices';
import { ReadOnlyNote } from '../../../shell/form-kit';
import { FormPage } from '../../../shell/form-page';
import { pageContext, type SearchParameters } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';

export const metadata: Metadata = { title: 'New announcement' };

interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

/** HR writes an announcement, as drawn on 8 Dec 2026. */
const NewAnnouncementPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/announcements/new', searchParams);
  const { language, t, profile, back } = context;
  const canWrite = holds(profile, 'announcements.announcement.manage');
  const choices = canWrite ? await audienceChoices(language) : { units: [], sites: [] };

  return (
    <FormPage
      language={language}
      backHref={`/announcements?lang=${language}`}
      backLabel={t('admin.announcements.back')}
      title={t('admin.announcements.newTitle')}
      lead={t('admin.announcements.newLead')}
      flash={context.flash}
    >
      {canWrite ? (
        <AnnouncementForm
          action={saveAnnouncement}
          count={countAudience}
          units={choices.units}
          sites={choices.sites}
          labels={formLabels(t)}
          language={language}
          back={back}
        />
      ) : (
        <ReadOnlyNote language={language} />
      )}
    </FormPage>
  );
};

export default NewAnnouncementPage;
