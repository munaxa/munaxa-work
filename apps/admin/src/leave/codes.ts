/**
 * Leave codes are lowercase letters, digits and hyphens (Leave's own rule). A person types "ANNUAL"
 * or "Sick Leave"; both are turned into the code Leave accepts rather than refused with a pattern.
 */
export const leaveCode = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
