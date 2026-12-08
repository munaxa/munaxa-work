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
  | 'claim.rejected'
  | 'overtime.waiting'
  | 'overtime.received'
  | 'overtime.next-step'
  | 'overtime.approved'
  | 'overtime.rejected'
  | 'expense.waiting'
  | 'expense.received'
  | 'expense.next-step'
  | 'expense.approved'
  | 'expense.rejected'
  | 'remote_work.waiting'
  | 'remote_work.received'
  | 'remote_work.next-step'
  | 'remote_work.approved'
  | 'remote_work.rejected';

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
  // The claim's kind, named (owner, 8 Dec 2026): "Overtime claim" or "Expense claim" instead of a
  // generic "overtime or expense claim". The kind is not business content: no amount, no date.
  'overtime.waiting': {
    en: {
      title: 'Overtime claim to approve',
      body: 'An overtime claim is waiting for your approval.',
    },
    ar: { title: 'طلب عمل إضافي بانتظار موافقتك', body: 'يوجد طلب عمل إضافي بانتظار موافقتك.' },
  },
  'overtime.received': {
    en: {
      title: 'Overtime claim sent',
      body: 'Your overtime claim was received and sent for approval.',
    },
    ar: { title: 'تم إرسال طلب العمل الإضافي', body: 'استلمنا طلب العمل الإضافي وأُرسل للموافقة.' },
  },
  'overtime.next-step': {
    en: {
      title: 'Overtime claim moved on',
      body: 'Your overtime claim passed one approval and is waiting for the next.',
    },
    ar: {
      title: 'تقدّم طلب العمل الإضافي',
      body: 'اجتاز طلب العمل الإضافي إحدى الموافقات وهو بانتظار الموافقة التالية.',
    },
  },
  'overtime.approved': {
    en: { title: 'Overtime claim approved', body: 'Your overtime claim was approved.' },
    ar: { title: 'تمت الموافقة على العمل الإضافي', body: 'تمت الموافقة على طلب العمل الإضافي.' },
  },
  'overtime.rejected': {
    en: {
      title: 'Overtime claim not approved',
      body: 'Your overtime claim was not approved. Open the app for the note.',
    },
    ar: {
      title: 'لم تتم الموافقة على العمل الإضافي',
      body: 'لم تتم الموافقة على طلب العمل الإضافي. افتح التطبيق لقراءة الملاحظة.',
    },
  },
  'expense.waiting': {
    en: {
      title: 'Expense claim to approve',
      body: 'An expense claim is waiting for your approval.',
    },
    ar: { title: 'طلب مصاريف بانتظار موافقتك', body: 'يوجد طلب مصاريف بانتظار موافقتك.' },
  },
  'expense.received': {
    en: {
      title: 'Expense claim sent',
      body: 'Your expense claim was received and sent for approval.',
    },
    ar: { title: 'تم إرسال طلب المصاريف', body: 'استلمنا طلب المصاريف وأُرسل للموافقة.' },
  },
  'expense.next-step': {
    en: {
      title: 'Expense claim moved on',
      body: 'Your expense claim passed one approval and is waiting for the next.',
    },
    ar: {
      title: 'تقدّم طلب المصاريف',
      body: 'اجتاز طلب المصاريف إحدى الموافقات وهو بانتظار الموافقة التالية.',
    },
  },
  'expense.approved': {
    en: { title: 'Expense claim approved', body: 'Your expense claim was approved.' },
    ar: { title: 'تمت الموافقة على المصاريف', body: 'تمت الموافقة على طلب المصاريف.' },
  },
  'expense.rejected': {
    en: {
      title: 'Expense claim not approved',
      body: 'Your expense claim was not approved. Open the app for the note.',
    },
    ar: {
      title: 'لم تتم الموافقة على المصاريف',
      body: 'لم تتم الموافقة على طلب المصاريف. افتح التطبيق لقراءة الملاحظة.',
    },
  },
  // A day of work from home (owner, 8 Dec 2026): its own request, not a leave.
  'remote_work.waiting': {
    en: {
      title: 'Work from home to approve',
      body: 'A work from home request is waiting for your approval.',
    },
    ar: {
      title: 'طلب عمل من المنزل بانتظار موافقتك',
      body: 'يوجد طلب عمل من المنزل بانتظار موافقتك.',
    },
  },
  'remote_work.received': {
    en: {
      title: 'Work from home request sent',
      body: 'Your work from home request was received and sent for approval.',
    },
    ar: {
      title: 'تم إرسال طلب العمل من المنزل',
      body: 'استلمنا طلب العمل من المنزل وأُرسل للموافقة.',
    },
  },
  'remote_work.next-step': {
    en: {
      title: 'Work from home request moved on',
      body: 'Your work from home request passed one approval and is waiting for the next.',
    },
    ar: {
      title: 'تقدّم طلب العمل من المنزل',
      body: 'اجتاز طلب العمل من المنزل إحدى الموافقات وهو بانتظار الموافقة التالية.',
    },
  },
  'remote_work.approved': {
    en: { title: 'Work from home approved', body: 'Your work from home request was approved.' },
    ar: {
      title: 'تمت الموافقة على العمل من المنزل',
      body: 'تمت الموافقة على طلب العمل من المنزل.',
    },
  },
  'remote_work.rejected': {
    en: {
      title: 'Work from home not approved',
      body: 'Your work from home request was not approved. Open the app for the note.',
    },
    ar: {
      title: 'لم تتم الموافقة على العمل من المنزل',
      body: 'لم تتم الموافقة على طلب العمل من المنزل. افتح التطبيق لقراءة الملاحظة.',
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
