/**
 * What a push notification says, per template and language (ADR-0089).
 *
 * The rule the email templates keep (`notification-templates.ts`), and stricter, because a push is
 * read on a lock screen: **no name, no dates, no reason, no amount.** It says that something
 * happened to a request and the person opens the app, signs in and sees what their permissions
 * allow. "Munaxa" is a name and stays in Latin letters in Arabic (owner rule, 1 Dec 2026).
 */

export type PushTemplateKey =
  | 'leave.waiting'
  | 'leave.received'
  | 'leave.next-step'
  | 'leave.approved'
  | 'leave.rejected'
  | 'claim.waiting'
  | 'claim.received'
  | 'claim.next-step'
  | 'claim.approved'
  | 'claim.rejected';

interface PushText {
  readonly title: string;
  readonly body: string;
}

type Language = 'en' | 'ar';

const TEXTS: Readonly<Record<PushTemplateKey, Readonly<Record<Language, PushText>>>> = {
  'leave.waiting': {
    en: {
      title: 'Leave request to approve',
      body: 'A leave request is waiting for your approval.',
    },
    ar: { title: 'طلب إجازة بانتظار موافقتك', body: 'يوجد طلب إجازة بانتظار موافقتك.' },
  },
  'leave.received': {
    en: {
      title: 'Leave request sent',
      body: 'Your leave request was received and sent for approval.',
    },
    ar: { title: 'تم إرسال طلب الإجازة', body: 'استلمنا طلب إجازتك وأُرسل للموافقة.' },
  },
  'leave.next-step': {
    en: {
      title: 'Leave request moved on',
      body: 'Your leave request passed one approval and is waiting for the next.',
    },
    ar: {
      title: 'تقدّم طلب إجازتك',
      body: 'اجتاز طلب إجازتك إحدى الموافقات وهو بانتظار الموافقة التالية.',
    },
  },
  'leave.approved': {
    en: { title: 'Leave approved', body: 'Your leave request was approved.' },
    ar: { title: 'تمت الموافقة على الإجازة', body: 'تمت الموافقة على طلب إجازتك.' },
  },
  'leave.rejected': {
    en: {
      title: 'Leave not approved',
      body: 'Your leave request was not approved. Open the app for the note.',
    },
    ar: {
      title: 'لم تتم الموافقة على الإجازة',
      body: 'لم تتم الموافقة على طلب إجازتك. افتح التطبيق لقراءة الملاحظة.',
    },
  },
  'claim.waiting': {
    en: {
      title: 'Claim to approve',
      body: 'An overtime or expense claim is waiting for your approval.',
    },
    ar: { title: 'طلب بانتظار موافقتك', body: 'يوجد طلب عمل إضافي أو مصاريف بانتظار موافقتك.' },
  },
  'claim.received': {
    en: { title: 'Claim sent', body: 'Your claim was received and sent for approval.' },
    ar: { title: 'تم إرسال طلبك', body: 'استلمنا طلبك وأُرسل للموافقة.' },
  },
  'claim.next-step': {
    en: {
      title: 'Claim moved on',
      body: 'Your claim passed one approval and is waiting for the next.',
    },
    ar: { title: 'تقدّم طلبك', body: 'اجتاز طلبك إحدى الموافقات وهو بانتظار الموافقة التالية.' },
  },
  'claim.approved': {
    en: { title: 'Claim approved', body: 'Your claim was approved.' },
    ar: { title: 'تمت الموافقة على طلبك', body: 'تمت الموافقة على طلبك.' },
  },
  'claim.rejected': {
    en: {
      title: 'Claim not approved',
      body: 'Your claim was not approved. Open the app for the note.',
    },
    ar: {
      title: 'لم تتم الموافقة على طلبك',
      body: 'لم تتم الموافقة على طلبك. افتح التطبيق لقراءة الملاحظة.',
    },
  },
};

export const renderPush = (
  key: PushTemplateKey,
  preferredLanguage: string | undefined,
): PushText & { readonly screen: 'approvals' | 'requests' } => {
  const language: Language =
    preferredLanguage?.toLowerCase().startsWith('ar') === true ? 'ar' : 'en';
  return { ...TEXTS[key][language], screen: key.endsWith('.waiting') ? 'approvals' : 'requests' };
};
