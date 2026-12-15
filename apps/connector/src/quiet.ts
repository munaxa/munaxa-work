/**
 * Node marks its built-in SQLite as experimental and says so on every start; the connector's log
 * should not show that to the customer. Imported first, before anything loads `node:sqlite`.
 */
const emit = process.emitWarning.bind(process);
process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
  const name =
    typeof rest[0] === 'string' ? rest[0] : (rest[0] as { type?: string } | undefined)?.type;
  if (
    name === 'ExperimentalWarning' ||
    (warning instanceof Error && warning.name === 'ExperimentalWarning')
  )
    return;
  (emit as (...args: unknown[]) => void)(warning, ...rest);
}) as typeof process.emitWarning;

/** Imported by name so the repository's dependency check sees it is used. */
export const QUIET_WARNINGS = true;
