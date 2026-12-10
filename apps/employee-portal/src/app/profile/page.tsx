import type { ReactNode } from 'react';

import { ProfileCards } from '../../profile/profile-cards';
import type { OwnProfile } from '../../profile/views';
import { apiGet } from '../../shell/api';
import { mePage, valueOf, type MeContext } from '../../shell/me-page';
import { PageBanner } from '../../shell/page-parts';

/** The reader's own record, read only (owner mockup "My Profile", 10 Dec 2026). */
const ProfilePage = async ({ profile, t, language }: MeContext): Promise<ReactNode> => {
  const own = await apiGet<OwnProfile>('/me/profile');

  return (
    <>
      <PageBanner icon="user" title={t('profile.heading')} lead={t('profile.lead')} />
      <ProfileCards profile={profile} own={valueOf(own)} t={t} language={language} />
    </>
  );
};

export default mePage('profile', ProfilePage);
