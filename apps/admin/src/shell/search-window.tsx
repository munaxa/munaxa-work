'use client';

import { forwardRef, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Command, CommandInput } from '@munaxa/ui';
import { useFocusTrap } from '@munaxa/ui/hooks';

import { UiIcon } from './ui-icons';

/**
 * The window the top bar's search opens (owner test 29 Dec 2026: "global search has no exit or
 * cancel button"). Ideas taken, not code, from the command palettes people know on GitHub (cmdk,
 * kbar, react-cmdk): the window sits high on the page rather than in the middle, the field is
 * large, a visible "Esc" button closes it, a footer names the keys, and on a phone it fills the
 * screen with a "Cancel" word beside the field, the way phone search screens close.
 *
 * Escape, a click outside, the close button and Cancel all close it. The platform's focus trap keeps
 * Tab inside and hands focus back to the search field on the top bar when it closes. The list and
 * its keyboard are the platform's `Command` (cmdk), so arrow keys move through results while the
 * caret stays in the field.
 */

export interface SearchWindowLabels {
  /** The dialog's name for screen readers. */
  readonly title: string;
  readonly placeholder: string;
  readonly close: string;
  readonly cancel: string;
  readonly clear: string;
  readonly move: string;
  readonly open: string;
  readonly closeHint: string;
}

/** A key drawn as a keycap, for the footer and the close button. */
const Key = ({ children }: { readonly children: ReactNode }): ReactNode => (
  <kbd
    dir="ltr"
    className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-border bg-card px-1.5 font-sans text-[11px] font-semibold text-muted-foreground shadow-xs"
  >
    {children}
  </kbd>
);

/** The footer: which keys do what. Hidden on a phone, where there is no keyboard to explain. */
const KeyHints = ({ labels }: { readonly labels: SearchWindowLabels }): ReactNode => (
  <div
    aria-hidden="true"
    className="hidden items-center gap-5 border-t border-border bg-muted/50 px-5 py-2.5 text-xs text-muted-foreground sm:flex"
  >
    <span className="inline-flex items-center gap-1.5">
      <Key>↑</Key>
      <Key>↓</Key>
      {labels.move}
    </span>
    <span className="inline-flex items-center gap-1.5">
      <Key>↵</Key>
      {labels.open}
    </span>
    <span className="inline-flex items-center gap-1.5">
      <Key>Esc</Key>
      {labels.closeHint}
    </span>
  </div>
);

/** The field row: search mark, the field, Clear when there is text, and the way out. */
const FieldRow = forwardRef<
  HTMLInputElement,
  {
    readonly labels: SearchWindowLabels;
    readonly query: string;
    readonly onQuery: (value: string) => void;
    readonly onClose: () => void;
  }
>(function FieldRow({ labels, query, onQuery, onClose }, ref) {
  return (
    <div className="flex h-16 shrink-0 items-center gap-3 border-b border-border px-4 sm:px-5">
      <UiIcon name="search" size={22} className="shrink-0 text-primary" />
      <div className="min-w-0 flex-1 [&_[data-slot=command-input]]:border-0 [&_[data-slot=command-input]]:px-0 [&_input]:h-14 [&_input]:text-base">
        <CommandInput
          ref={ref}
          icon={false}
          placeholder={labels.placeholder}
          value={query}
          onValueChange={onQuery}
        />
      </div>
      {query.length > 0 ? (
        <button
          type="button"
          onClick={() => {
            onQuery('');
            if (ref !== null && typeof ref !== 'function') ref.current?.focus();
          }}
          aria-label={labels.clear}
          title={labels.clear}
          className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <UiIcon name="close" size={16} />
        </button>
      ) : null}
      {/* A phone has no Escape key: the word, as phone search screens have it. */}
      <button
        type="button"
        onClick={onClose}
        className="shrink-0 rounded-md px-1 text-sm font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden"
      >
        {labels.cancel}
      </button>
      {/* On a computer: a keycap that is also a button, named "Close" for screen readers. */}
      <button
        type="button"
        onClick={onClose}
        aria-label={labels.close}
        title={labels.close}
        className="hidden h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-muted/60 px-2 text-xs font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inline-flex"
      >
        <span dir="ltr">Esc</span>
        <UiIcon name="close" size={14} />
      </button>
    </div>
  );
});

export const SearchWindow = forwardRef<
  HTMLInputElement,
  {
    readonly open: boolean;
    readonly onClose: () => void;
    readonly query: string;
    readonly onQuery: (value: string) => void;
    readonly labels: SearchWindowLabels;
    /** The status line, the empty state and the `CommandList`. */
    readonly children: ReactNode;
  }
>(function SearchWindow({ open, onClose, query, onQuery, labels, children }, ref) {
  const panel = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  useFocusTrap({ active: open, containerRef: panel, onEscape: onClose });

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="work-search-window fixed inset-0 z-modal flex justify-center sm:items-start sm:px-4 sm:pt-[12vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="pointer-events-none fixed inset-0 bg-foreground/45 backdrop-blur-sm"
        aria-hidden="true"
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative z-modal flex h-dvh w-full flex-col overflow-hidden bg-card text-card-foreground shadow-2xl outline-none sm:h-auto sm:max-h-[min(40rem,80vh)] sm:max-w-2xl sm:rounded-2xl sm:border sm:border-border"
      >
        <h2 id={titleId} className="sr-only">
          {labels.title}
        </h2>
        <Command
          loop
          className={[
            'size-auto min-h-0 flex-1 rounded-none bg-transparent',
            '[&_[cmdk-list]]:max-h-none [&_[cmdk-list]]:min-h-0 [&_[cmdk-list]]:flex-1 [&_[cmdk-list]]:overscroll-contain [&_[cmdk-list]]:p-2',
          ].join(' ')}
        >
          <FieldRow ref={ref} labels={labels} query={query} onQuery={onQuery} onClose={onClose} />
          {children}
          <KeyHints labels={labels} />
        </Command>
      </div>
    </div>,
    document.body,
  );
});

/**
 * How every group name looks: calm words, not small capitals (owner taste, Dec 2026). Set on the
 * group itself so it replaces the platform's capitals rather than competing with them.
 */
export const SEARCH_GROUP = [
  '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:pt-3',
  '[&_[cmdk-group-heading]]:font-sans [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold',
  '[&_[cmdk-group-heading]]:normal-case [&_[cmdk-group-heading]]:tracking-normal',
].join(' ');

/**
 * How every row of the search looks: a rounded row with its mark in a soft square that turns teal
 * when the row is picked, and an ↵ on the picked row. Shared by the people and the screens.
 */
export const SEARCH_ROW =
  'group gap-3 rounded-xl px-3 py-2.5 text-sm data-[selected=true]:bg-primary/10 data-[selected=true]:text-foreground';

export const RowMark = ({ children }: { readonly children: ReactNode }): ReactNode => (
  <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted text-muted-foreground transition-colors group-data-[selected=true]:bg-primary group-data-[selected=true]:text-primary-foreground">
    {children}
  </span>
);

export const PickedHint = (): ReactNode => (
  <span
    aria-hidden="true"
    className="ms-auto hidden shrink-0 text-base leading-none text-primary group-data-[selected=true]:inline"
  >
    ↵
  </span>
);
