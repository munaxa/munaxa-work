'use server';

import { apiSend } from '../shell/api-write';
import { backOf, bilingual, segment, text } from '../shell/form-data';
import { finish, refuse } from '../shell/form-result';

/** "Change" a pay group (owner test 20 Dec 2026): its name in both languages. */
export const renameGroup = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const name = bilingual(form, 'name');
  if (name.en.trim() === '' || name.ar.trim() === '') {
    return refuse(back, 'admin.payGroup.nameRequired');
  }
  return finish(
    await apiSend('PATCH', `/payroll/groups/${segment(form, 'payrollGroupId')}/name`, {
      expectedVersion: Number.parseInt(text(form, 'version'), 10),
      name: { en: name.en.trim(), ar: name.ar.trim() },
    }),
    back,
    'admin.result.payGroupRenamed',
  );
};
