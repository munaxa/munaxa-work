'use server';

import { apiPost } from '../shell/api';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The reader opened an announcement: their own dot goes. Nobody else sees this mark (owner: no
 * read count). The API resolves "own" from the session; an id the reader cannot see is refused.
 */
export const markAnnouncementRead = async (announcementId: string): Promise<void> => {
  if (!UUID.test(announcementId)) return;
  await apiPost(`/me/announcements/${encodeURIComponent(announcementId)}/read`, {});
};
