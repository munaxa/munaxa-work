'use server';

import type { AssetView } from '@work/assets/contracts';

import { apiSend } from '../shell/api-write';
import {
  backOf,
  bilingual,
  defined,
  flag,
  optionalNumber,
  optionalText,
  segment,
  text,
} from '../shell/form-data';
import { finish } from '../shell/form-result';
import { codeFrom } from '../letters/letter-text';

/**
 * HR keeps the company's asset register and hands items to employees (owner, 9 Dec 2026). Every
 * write goes to the Assets API as the signed-in person, which checks the permission and the rules
 * (one holder at a time, a handover date not in the future).
 */

/** A new kind of item, such as Laptops or Phones. */
export const addAssetCategory = async (form: FormData): Promise<void> => {
  const name = bilingual(form, 'name');
  return finish(
    await apiSend('POST', '/assets/categories', {
      code: codeFrom(name.en),
      name,
      sequence: optionalNumber(form, 'sequence') ?? 0,
      hasMobileNumber: flag(form, 'hasMobileNumber'),
    }),
    backOf(form),
    'admin.assets.categoryAdded',
  );
};

const switchOf = (form: FormData, name: string): boolean | undefined => {
  const value = form.get(name);
  return value === 'true' ? true : value === 'false' ? false : undefined;
};

/** Turns a kind's mobile number switch, or the kind itself, on or off. */
export const amendAssetCategory = async (form: FormData): Promise<void> =>
  finish(
    await apiSend(
      'POST',
      `/assets/categories/${segment(form, 'assetCategoryId')}`,
      defined({
        expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
        hasMobileNumber: switchOf(form, 'hasMobileNumber'),
        active: switchOf(form, 'active'),
      }),
    ),
    backOf(form),
    'admin.assets.kinds.changed',
  );

/** A new item, and, unless HR unticks it, ready to hand out at once. */
export const addAsset = async (form: FormData): Promise<void> => {
  const registered = await apiSend<AssetView>(
    'POST',
    '/assets',
    defined({
      assetCategoryId: text(form, 'assetCategoryId'),
      assetTag: text(form, 'assetTag'),
      serialNumber: optionalText(form, 'serialNumber'),
      mobileNumber: optionalText(form, 'mobileNumber'),
      description: optionalText(form, 'description'),
      locationNote: optionalText(form, 'locationNote'),
    }),
  );
  if (registered.kind !== 'ok' || registered.value === undefined || !flag(form, 'ready')) {
    return finish(registered, backOf(form), 'admin.assets.added');
  }
  return finish(
    await apiSend('POST', `/assets/${encodeURIComponent(registered.value.assetId)}/status`, {
      status: 'available',
      expectedVersion: registered.value.version,
    }),
    backOf(form),
    'admin.assets.added',
  );
};

const STATUSES = new Set(['available', 'under_repair', 'retired']);

/** Ready to hand out, in repair, or retired. */
export const moveAsset = async (form: FormData): Promise<void> => {
  const status = text(form, 'status');
  return finish(
    await apiSend('POST', `/assets/${segment(form, 'assetId')}/status`, {
      status: STATUSES.has(status) ? status : 'available',
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
    }),
    backOf(form),
    'admin.assets.statusChanged',
  );
};

/** Hands the item to an employee on a day. */
export const handOverAsset = async (form: FormData): Promise<void> =>
  finish(
    await apiSend(
      'POST',
      `/assets/${segment(form, 'assetId')}/custody`,
      defined({
        employmentId: text(form, 'employmentId'),
        issuedOn: text(form, 'issuedOn'),
        issueNote: optionalText(form, 'issueNote'),
      }),
    ),
    backOf(form),
    'admin.assets.handedOver',
  );

/** The employee gave it back. */
export const returnAsset = async (form: FormData): Promise<void> =>
  finish(
    await apiSend(
      'POST',
      `/assets/custody/${segment(form, 'assetCustodyId')}/return`,
      defined({
        expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
        returnedOn: text(form, 'returnedOn'),
        returnNote: optionalText(form, 'returnNote'),
      }),
    ),
    backOf(form),
    'admin.assets.returned',
  );
