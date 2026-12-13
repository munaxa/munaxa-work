'use client';

import { useEffect, useState, type ReactNode } from 'react';

import {
  Chips,
  kindOf,
  localInput,
  PhonePreview,
  Step,
  Targets,
  TextFields,
  When,
  type AnnouncementChoice,
  type AnnouncementFormLabels,
  type AnnouncementFormValues,
  type Kind,
} from './announcement-form-parts';

export type { AnnouncementChoice, AnnouncementFormLabels, AnnouncementFormValues };

/**
 * HR writes an announcement (owner, 8 Dec 2026, as drawn): title and message in English and
 * Arabic, who gets it as chips (Everyone / Departments / Work sites) with how many people that is,
 * send now or later, "Save as draft" or "Send to N people", and what a phone's lock screen shows.
 *
 * The form posts to a server action like every form here. The people count asks a server action
 * as the choice changes; the time to send is turned into ISO 8601 here, in the reader's own time
 * zone, because the server does not know it.
 */

/** Asks how many people the audience reaches each time it changes; `undefined` while unknown. */
const usePeople = (
  kind: Kind,
  chosen: ReadonlySet<string>,
  count: (kind: string, ids: readonly string[]) => Promise<number | undefined>,
): number | undefined => {
  const [people, setPeople] = useState<number | undefined>(undefined);
  const idsKey = [...chosen].sort().join(',');
  useEffect(() => {
    let current = true;
    setPeople(undefined);
    void count(kind, idsKey === '' ? [] : idsKey.split(',')).then((answer) => {
      if (current) setPeople(answer);
    });
    return () => {
      current = false;
    };
  }, [kind, idsKey, count]);
  return people;
};

/** The date the preview shows: the planned time, or now. */
const previewWhen = (at: string | undefined, language: 'en' | 'ar'): string =>
  new Intl.DateTimeFormat(language === 'ar' ? 'ar-JO' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(at === undefined || at === '' ? new Date() : new Date(at));

const sendLabel = (labels: AnnouncementFormLabels, later: boolean, people?: number): string =>
  later
    ? labels.schedule
    : people === undefined
      ? labels.send
      : labels.sendTo.replace('{count}', String(people));

const Audience = ({
  labels,
  kind,
  chosen,
  people,
  units,
  sites,
  onKind,
  onToggle,
}: {
  readonly labels: AnnouncementFormLabels;
  readonly kind: Kind;
  readonly chosen: ReadonlySet<string>;
  readonly people: number | undefined;
  readonly units: readonly AnnouncementChoice[];
  readonly sites: readonly AnnouncementChoice[];
  readonly onKind: (kind: Kind) => void;
  readonly onToggle: (id: string) => void;
}): ReactNode => (
  <Step number={2} title={labels.who}>
    <Chips
      name="audience"
      value={kind}
      options={[
        { value: 'everyone', label: labels.everyone },
        { value: 'units', label: labels.units },
        { value: 'sites', label: labels.sites },
      ]}
      onChange={onKind}
    />
    <Targets
      kind={kind}
      choices={kind === 'units' ? units : sites}
      chosen={chosen}
      labels={labels}
      onToggle={onToggle}
    />
    <span className="text-sm text-muted-foreground" aria-live="polite">
      {people === undefined ? '' : labels.people.replace('{count}', String(people))}
    </span>
  </Step>
);

const Buttons = ({
  labels,
  send,
}: {
  readonly labels: AnnouncementFormLabels;
  readonly send: string;
}): ReactNode => (
  <div className="flex flex-wrap justify-end gap-3">
    <button
      type="submit"
      name="intent"
      value="draft"
      formNoValidate
      className="h-10 rounded-xl border border-border bg-background px-4 text-sm font-semibold hover:bg-muted"
    >
      {labels.draft}
    </button>
    <button
      type="submit"
      name="intent"
      value="send"
      className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
    >
      {send}
    </button>
  </div>
);

const Identity = ({
  values,
  back,
  language,
}: {
  readonly values: AnnouncementFormValues;
  readonly back: string;
  readonly language: string;
}): ReactNode => (
  <>
    <input type="hidden" name="back" value={back} />
    <input type="hidden" name="lang" value={language} />
    {values.announcementId === undefined ? null : (
      <>
        <input type="hidden" name="announcementId" value={values.announcementId} />
        <input type="hidden" name="expectedVersion" value={String(values.version ?? 0)} />
      </>
    )}
  </>
);

/** The audience the form holds: which kind, which units or sites. */
const useAudience = (values: AnnouncementFormValues) => {
  const [kind, setKind] = useState<Kind>(kindOf(values.kind));
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set(values.ids ?? []));
  const toggle = (id: string): void => {
    setChosen((before) => {
      const next = new Set(before);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const pick = (next: Kind): void => {
    setKind(next);
    setChosen(new Set());
  };
  return { kind, chosen, toggle, pick };
};

/** The words as typed, for the phone preview. */
const useWords = (values: AnnouncementFormValues) => {
  const [title, setTitle] = useState({ en: values.title?.en ?? '', ar: values.title?.ar ?? '' });
  const [body, setBody] = useState({ en: values.body?.en ?? '', ar: values.body?.ar ?? '' });
  return {
    title,
    body,
    onTitle: (which: 'en' | 'ar', value: string) => {
      setTitle((before) => ({ ...before, [which]: value }));
    },
    onBody: (which: 'en' | 'ar', value: string) => {
      setBody((before) => ({ ...before, [which]: value }));
    },
  };
};

export interface AnnouncementFormProps {
  readonly action: (form: FormData) => Promise<void>;
  readonly count: (kind: string, ids: readonly string[]) => Promise<number | undefined>;
  readonly units: readonly AnnouncementChoice[];
  readonly sites: readonly AnnouncementChoice[];
  readonly labels: AnnouncementFormLabels;
  readonly language: 'en' | 'ar';
  readonly back: string;
  readonly values?: AnnouncementFormValues;
}

export const AnnouncementForm = (props: AnnouncementFormProps): ReactNode => {
  const { labels, language, values = {} } = props;
  const audience = useAudience(values);
  const words = useWords(values);
  const [later, setLater] = useState(values.publishAt !== undefined);
  const [at, setAt] = useState(localInput(values.publishAt));
  const people = usePeople(audience.kind, audience.chosen, props.count);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
      <form
        action={props.action}
        className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-6"
      >
        <Identity values={values} back={props.back} language={language} />
        <Step number={1} title={labels.stepWhat}>
          <TextFields
            labels={labels}
            values={values}
            onTitle={words.onTitle}
            onBody={words.onBody}
          />
        </Step>
        <Audience
          labels={labels}
          kind={audience.kind}
          chosen={audience.chosen}
          people={people}
          units={props.units}
          sites={props.sites}
          onKind={audience.pick}
          onToggle={audience.toggle}
        />
        <Step number={3} title={labels.when}>
          <When labels={labels} later={later} at={at} onLater={setLater} onAt={setAt} />
        </Step>
        <Buttons labels={labels} send={sendLabel(labels, later, people)} />
      </form>
      <PhonePreview
        labels={labels}
        title={words.title}
        body={words.body}
        when={previewWhen(later ? at : undefined, language)}
      />
    </div>
  );
};
