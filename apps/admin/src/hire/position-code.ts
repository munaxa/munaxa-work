/** A code from the English title, `Sales Manager` → `SALES-MANAGER`, within the API's code rules. */
export const positionCodeFrom = (title: string): string => {
  const code = title
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return code === '' ? 'POSITION' : code;
};
