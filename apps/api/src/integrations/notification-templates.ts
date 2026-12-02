/**
 * What a notification says, per template and language (H-6).
 *
 * **Only templates written here are ever sent.** A domain raising a template nobody wrote gets
 * "not delivered, no template" in the log, not a generic message with its variables pasted in:
 * every message a customer's staff receive was written on purpose, in both first-class languages.
 *
 * **No business content.** A reminder says that an approval is waiting and where to find it, not
 * what it is about, whose leave it is or why. The person opens Work, signs in and sees what their
 * permissions allow; an email is not a second, unchecked way to read HR data.
 */

export interface RenderedNotification {
  readonly subject: string;
  readonly text: string;
}

interface TemplateText {
  readonly subject: string;
  readonly body: string;
  readonly linkLabel: string;
  readonly signature: string;
}

type Language = 'en' | 'ar';

const TEMPLATES: Readonly<Record<string, Readonly<Record<Language, TemplateText>>>> = {
  'workflow.step.reminder': {
    en: {
      subject: 'An approval is waiting for you in Munaxa Work',
      body: 'A request in Munaxa Work is waiting for your decision and is now overdue.',
      linkLabel: 'Open your approvals:',
      signature: 'Munaxa Work',
    },
    ar: {
      subject: 'لديك طلب موافقة بانتظارك في Munaxa Work',
      body: 'يوجد طلب في Munaxa Work بانتظار قرارك وقد تجاوز موعده.',
      linkLabel: 'افتح طلبات الموافقة:',
      signature: 'Munaxa Work',
    },
  },
  // New-customer walkthrough E14 (2 Dec 2026). The same rule as above: no name, no dates, no
  // reason. The person signs in and reads the request, and the approver's comment, there.
  'leave.request.submitted': {
    en: {
      subject: 'A leave request is waiting for you in Munaxa Work',
      body: 'Somebody in your team asked for leave. It is waiting for your decision.',
      linkLabel: 'Open your team:',
      signature: 'Munaxa Work',
    },
    ar: {
      subject: 'طلب إجازة بانتظارك في Munaxa Work',
      body: 'طلب أحد أعضاء فريقك إجازة، وهو بانتظار قرارك.',
      linkLabel: 'افتح صفحة فريقك:',
      signature: 'Munaxa Work',
    },
  },
  'leave.request.approved': {
    en: {
      subject: 'Your leave request was approved',
      body: 'Your leave request in Munaxa Work was approved.',
      linkLabel: 'See your leave:',
      signature: 'Munaxa Work',
    },
    ar: {
      subject: 'تمت الموافقة على طلب إجازتك',
      body: 'تمت الموافقة على طلب إجازتك في Munaxa Work.',
      linkLabel: 'اطّلع على إجازاتك:',
      signature: 'Munaxa Work',
    },
  },
  'leave.request.rejected': {
    en: {
      subject: 'Your leave request was not approved',
      body: 'Your leave request in Munaxa Work was not approved. Your manager may have left a note with it.',
      linkLabel: 'See your leave:',
      signature: 'Munaxa Work',
    },
    ar: {
      subject: 'لم تتم الموافقة على طلب إجازتك',
      body: 'لم تتم الموافقة على طلب إجازتك في Munaxa Work، وقد يكون مديرك ترك ملاحظة عليه.',
      linkLabel: 'اطّلع على إجازاتك:',
      signature: 'Munaxa Work',
    },
  },
};

/** Where each template's link goes, relative to `WORK_PUBLIC_URL`. */
const PATHS: Readonly<Record<string, string>> = {
  'workflow.step.reminder': '/approvals',
  'leave.request.submitted': '/team',
  'leave.request.approved': '/me',
  'leave.request.rejected': '/me',
};

export const knownTemplate = (templateKey: string): boolean => templateKey in TEMPLATES;

const languageOf = (preferred: string | undefined): Language =>
  preferred?.toLowerCase().startsWith('ar') === true ? 'ar' : 'en';

export const renderNotification = (
  templateKey: string,
  preferredLanguage: string | undefined,
  publicUrl: string | undefined,
): RenderedNotification | undefined => {
  const template = TEMPLATES[templateKey];
  if (template === undefined) return undefined;

  const text = template[languageOf(preferredLanguage)];
  const path = PATHS[templateKey] ?? '/';
  const link =
    publicUrl === undefined ? [] : ['', text.linkLabel, new URL(path, publicUrl).toString()];

  return {
    subject: text.subject,
    text: [text.body, ...link, '', `— ${text.signature}`, ''].join('\n'),
  };
};
