import type { WorkSitesView } from '@work/attendance/contracts';

import { apiRead } from '../shell/api-request';
import { unitChoices } from '../shell/choices';
import type { Choice } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import type { AnnouncementFormLabels } from './announcement-form';

/** The departments and work sites an announcement can go to, each a bounded read as the caller. */
export const audienceChoices = async (
  language: Language,
): Promise<{ readonly units: Choice[]; readonly sites: Choice[] }> => {
  const [units, sites] = await Promise.all([
    unitChoices(language),
    apiRead<WorkSitesView>('/attendance/work-sites'),
  ]);
  return {
    units,
    sites: (sites?.sites ?? [])
      .filter((site) => site.active)
      .map((site) => ({ value: site.id, label: site.name })),
  };
};

/** The form's words in the reader's language. */
export const formLabels = (t: Translate): AnnouncementFormLabels => ({
  titleEn: t('admin.announcements.titleEn'),
  titleAr: t('admin.announcements.titleAr'),
  bodyEn: t('admin.announcements.bodyEn'),
  bodyAr: t('admin.announcements.bodyAr'),
  who: t('admin.announcements.who'),
  everyone: t('admin.announcements.audience.everyone'),
  units: t('admin.announcements.audience.units'),
  sites: t('admin.announcements.audience.sites'),
  noChoices: t('admin.announcements.noChoices'),
  people: t('admin.announcements.people'),
  when: t('admin.announcements.when'),
  now: t('admin.announcements.now'),
  later: t('admin.announcements.later'),
  at: t('admin.announcements.at'),
  draft: t('admin.announcements.draft'),
  send: t('admin.announcements.send'),
  sendTo: t('admin.announcements.sendTo'),
  schedule: t('admin.announcements.schedule'),
  phone: t('admin.announcements.phone'),
  phoneHint: t('admin.announcements.phoneHint'),
  phoneScreen: t('admin.announcements.phoneScreen'),
  phoneFrom: t('admin.announcements.phoneFrom'),
  stepWhat: t('admin.announcements.stepWhat'),
});
