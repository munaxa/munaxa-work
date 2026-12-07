import { Section } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { ProfileCards } from '../../profile/profile-cards';
import type { OwnProfile } from '../../profile/views';
import { apiGet } from '../../shell/api';
import { mePage, valueOf, type MeContext } from '../../shell/me-page';

/** The reader's own record, read only. */
const ProfilePage = async ({ profile, t, language }: MeContext): Promise<ReactNode> => {
  const own = await apiGet<OwnProfile>('/me/profile');

  return (
    <Section title={t('profile.heading')} description={t('profile.lead')}>
      <ProfileCards profile={profile} own={valueOf(own)} t={t} language={language} />
    </Section>
  );
};

export default mePage('profile', ProfilePage);
