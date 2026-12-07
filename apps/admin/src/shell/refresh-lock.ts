/**
 * The one renewal at a time that every tab of this website shares (security review of
 * munaxa-work#121 and of the 7 Dec fixes): two refreshes of one token at once look like token reuse
 * to Identity and end the session. The keep-alive and the refresh page both renew through
 * `exclusively`, and both write the time of a renewal that worked, so a tab that waited for the lock
 * can see another tab already renewed.
 */

const LOCK = 'munaxa-work-refresh';
const LAST_RENEWED = 'munaxa-work-last-refresh';

/** When any tab last renewed the session, or `fallback` where nothing is stored or readable. */
export const lastRenewed = (fallback: number): number => {
  try {
    const stored = Number(window.localStorage.getItem(LAST_RENEWED));
    return Number.isFinite(stored) && stored > 0 ? stored : fallback;
  } catch {
    return fallback;
  }
};

/** Records a renewal that worked, for the other tabs. */
export const remember = (at: number): void => {
  try {
    window.localStorage.setItem(LAST_RENEWED, String(at));
  } catch {
    // Storage refused (private mode): each tab keeps its own clock.
  }
};

/** Runs `work` holding the shared lock where the browser has one, else directly. */
export const exclusively = async (work: () => Promise<void>): Promise<void> => {
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  if (locks === undefined) {
    await work();
    return;
  }
  await locks.request(LOCK, work);
};
