import type { ReactNode } from 'react';

import { apiOutcome } from '../shell/api-request';

/** One file of a request or claim: its id and name, never its content. */
export interface FileName {
  readonly attachmentId: string;
  readonly fileName: string;
}

/**
 * A link to each file, by its name, when there are several (owner, 8 Dec 2026: several files on
 * one request); one link with `label` when there is one, or the names could not be read.
 */
export const FileLinks = ({
  href,
  files,
  label,
  className,
}: {
  readonly href: string;
  readonly files: readonly FileName[] | undefined;
  readonly label: string;
  readonly className: string;
}): ReactNode =>
  files === undefined || files.length <= 1 ? (
    <a className={className} href={href} target="_blank" rel="noopener">
      {label}
    </a>
  ) : (
    <ul className="flex flex-col gap-1">
      {files.map((file) => (
        <li key={file.attachmentId}>
          <a
            className={className}
            href={`${href}?file=${encodeURIComponent(file.attachmentId)}`}
            target="_blank"
            rel="noopener"
          >
            {file.fileName}
          </a>
        </li>
      ))}
    </ul>
  );

/** The files on a leave request, read by name from `listPath` (`.../documents`), then linked. */
export const LeaveFiles = async ({
  listPath,
  href,
  label,
  className,
}: {
  readonly listPath: string;
  readonly href: string;
  readonly label: string;
  readonly className: string;
}): Promise<ReactNode> => {
  const listed = await apiOutcome<readonly FileName[]>(listPath);

  return (
    <FileLinks
      href={href}
      files={listed.kind === 'ok' ? listed.value : undefined}
      label={label}
      className={className}
    />
  );
};
