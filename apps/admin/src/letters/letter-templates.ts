/**
 * The ready text of each kind of letter, in English and Arabic (owner, 17 Dec 2026: every kind
 * showed the employment certificate's text). HR edits it freely; "Other" starts blank. Only the
 * placeholders the Letters API fills in today are used (see PLACEHOLDERS in letter-text.ts).
 */
export const LETTER_TEMPLATES: Readonly<
  Record<string, { readonly en: string; readonly ar: string }>
> = {
  employment: {
    en: 'To whom it may concern,\n\nThis is to certify that {{ person.fullName }}, employee number {{ employment.employmentNumber }}, has worked at {{ organization.legalName }} since {{ employment.startDate }}.\n\nThis letter was issued at the employee’s request.',
    ar: 'إلى من يهمه الأمر،\n\nنشهد بأن {{ person.fullNameAr }}، الرقم الوظيفي {{ employment.employmentNumber }}، يعمل لدى {{ organization.legalNameAr }} منذ {{ employment.startDate }}.\n\nأعطيت هذه الشهادة بناءً على طلبه.',
  },
  salary: {
    en: 'To whom it may concern,\n\nThis is to certify that {{ person.fullName }}, employee number {{ employment.employmentNumber }}, has worked at {{ organization.legalName }} since {{ employment.startDate }}, with a monthly salary of {{ salary.monthly }}.\n\nThis letter was issued at the employee’s request.',
    ar: 'إلى من يهمه الأمر،\n\nنشهد بأن {{ person.fullNameAr }}، الرقم الوظيفي {{ employment.employmentNumber }}، يعمل لدى {{ organization.legalNameAr }} منذ {{ employment.startDate }}، ويتقاضى راتباً شهرياً قدره {{ salary.monthly }}.\n\nأعطيت هذه الشهادة بناءً على طلبه.',
  },
  experience: {
    en: 'To whom it may concern,\n\n{{ organization.legalName }} certifies that {{ person.fullName }}, employee number {{ employment.employmentNumber }}, has worked with us since {{ employment.startDate }}, and has carried out their duties with care and commitment.\n\nThis experience certificate was issued at their request. We wish them every success.',
    ar: 'إلى من يهمه الأمر،\n\nتشهد {{ organization.legalNameAr }} بأن {{ person.fullNameAr }}، الرقم الوظيفي {{ employment.employmentNumber }}، عمل لديها منذ {{ employment.startDate }}، وقد أدى مهامه بكفاءة والتزام.\n\nأعطيت له شهادة الخبرة هذه بناءً على طلبه، مع تمنياتنا له بالتوفيق.',
  },
  embassy: {
    en: 'To the Embassy,\n\n{{ organization.legalName }} certifies that {{ person.fullName }}, employee number {{ employment.employmentNumber }}, has worked with us since {{ employment.startDate }}, with a monthly salary of {{ salary.monthly }}.\n\nWe kindly ask you to grant the visa they applied for. They will return to their work with us at the end of their trip.\n\nThis letter was issued at the employee’s request.',
    ar: 'إلى السفارة المحترمة،\n\nتشهد {{ organization.legalNameAr }} بأن {{ person.fullNameAr }}، الرقم الوظيفي {{ employment.employmentNumber }}، يعمل لديها منذ {{ employment.startDate }} براتب شهري قدره {{ salary.monthly }}.\n\nنرجو التكرم بمنحه التأشيرة التي تقدم بطلبها، علماً بأنه سيعود إلى عمله لدينا بعد انتهاء رحلته.\n\nأعطيت هذه الرسالة بناءً على طلبه.',
  },
  other: { en: '', ar: '' },
};

/** The ready text of [kind] in [language]; blank for a kind with none. */
export const templateText = (kind: string, language: 'en' | 'ar'): string =>
  LETTER_TEMPLATES[kind]?.[language] ?? '';

/**
 * The text to show once HR picks [next] after [previous]: the new kind's text when HR has not
 * changed the old one (or cleared it), else HR's own text, untouched.
 */
export const swappedText = (
  current: string,
  previous: string,
  next: string,
  language: 'en' | 'ar',
): string =>
  current.trim() === '' || current === templateText(previous, language)
    ? templateText(next, language)
    : current;
