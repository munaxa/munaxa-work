'use client';

import { useId, useRef, type ReactNode } from 'react';
import { Button } from '@munaxa/ui';

const Opener = ({
  plain,
  label,
  size,
  variant,
  className,
  onOpen,
}: {
  readonly plain: boolean;
  readonly label: ReactNode;
  readonly size: 'sm' | 'md';
  readonly variant: 'default' | 'outline' | 'destructive' | 'ghost' | 'secondary';
  readonly className?: string;
  readonly onOpen: () => void;
}): ReactNode =>
  plain ? (
    <button type="button" className={className} onClick={onOpen}>
      {label}
    </button>
  ) : (
    <Button type="button" size={size} variant={variant} className={className} onClick={onOpen}>
      {label}
    </Button>
  );

/**
 * A button that opens a panel sliding in from the side of the page (owner test 20 Dec 2026: edit
 * and decide "in a side box", not in a squeezed pop-up inside a table cell).
 *
 * The panel is a modal `<dialog>`, so Escape, a click on the dimmed page and the × close it with
 * nothing sent. Its content is rendered by the server and passed in, so a server-action form works
 * inside it unchanged. Any element inside marked `data-panel-close` (a Cancel button) closes it too.
 */
interface SidePanelProps {
  /** The opener is a plain button styled only by `className` (a whole card, 20 Dec 2026). */
  readonly plain?: boolean;
  /** The button on the page. */
  readonly label: ReactNode;
  /** The panel's heading. */
  readonly title: ReactNode;
  readonly children: ReactNode;
  readonly variant?: 'default' | 'outline' | 'destructive' | 'ghost' | 'secondary';
  readonly size?: 'sm' | 'md';
  readonly className?: string;
  readonly closeLabel?: string;
  /** A wider panel, for forms with tables inside. */
  readonly wide?: boolean;
}

export const SidePanel = ({
  label,
  title,
  children,
  variant = 'outline',
  size = 'sm',
  className,
  closeLabel = 'Close',
  wide = false,
  plain = false,
}: SidePanelProps): ReactNode => {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const close = (): void => dialog.current?.close();
  return (
    <>
      <Opener
        {...{ plain, label, size, variant }}
        {...(className === undefined ? {} : { className })}
        onOpen={() => dialog.current?.showModal()}
      />
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className={`munaxa-side-panel fixed inset-y-0 end-0 start-auto m-0 h-full max-h-none ${
          wide ? 'w-[min(44rem,100vw)]' : 'w-[min(30rem,100vw)]'
        } max-w-none overflow-y-auto border-s border-border bg-card p-0 text-start text-foreground shadow-2xl backdrop:bg-black/40`}
        onClick={(event) => {
          if (event.target === dialog.current) {
            close();
            return;
          }
          const target = event.target as HTMLElement;
          if (target.closest('[data-panel-close]') !== null) close();
        }}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-6 py-4">
          <h2 id={titleId} className="text-lg font-semibold">
            {title}
          </h2>
          <button
            type="button"
            aria-label={closeLabel}
            className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent"
            onClick={close}
          >
            ×
          </button>
        </div>
        <div className="flex flex-col gap-4 p-6">{children}</div>
      </dialog>
    </>
  );
};

/** A Cancel button for a form inside a `SidePanel`: closes the panel and sends nothing. */
export const PanelCancel = ({ label }: { readonly label: string }): ReactNode => (
  <Button type="button" size="sm" variant="outline" data-panel-close="">
    {label}
  </Button>
);
