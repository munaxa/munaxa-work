import type { PersonFamily } from '../domain/person-family.js';
import type { AmendPersonBody } from './people.dto.js';

/** The family facts of a request (22 Dec 2026), only those it names. */
export const familyOf = (body: AmendPersonBody): PersonFamily => ({
  ...(body.motherName === undefined ? {} : { motherName: body.motherName }),
  ...(body.spouseName === undefined ? {} : { spouseName: body.spouseName }),
  ...(body.children === undefined
    ? {}
    : {
        children: body.children.map((child) => ({
          name: child.name,
          ...(child.dateOfBirth === undefined ? {} : { dateOfBirth: child.dateOfBirth }),
        })),
      }),
  ...(body.militaryServiceCode === undefined
    ? {}
    : { militaryServiceCode: body.militaryServiceCode }),
});
