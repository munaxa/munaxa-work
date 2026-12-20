import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';

import { ConfirmDelete } from '../shell/confirm-delete';
import { BilingualInput, CheckboxInput, InlineAction } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { PanelCancel, SidePanel } from '../shell/side-panel';
import { addUsualClaimTypes, changeClaimType, setClaimTypeActive } from './claim-actions';
import type { ClaimTypeView } from './claim-values';
import { ClaimSteps, ClaimTypeForm } from './claims';

/**
 * Settings › Claim types as cards (owner, 20 Dec 2026, approved mockup): full page width, three
 * to a row, grouped Expenses / Overtime / Work from home by the kind each type was made with.
 * Clicking a card opens it in a side panel: name, who approves in order, whether a receipt is
 * needed, whether employees can choose it, Save or Cancel, and Delete, which asks first. Changes
 * count for new claims; claims already sent keep their steps.
 */

interface Shared {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
}

const GROUPS = ['expense', 'overtime', 'remote_work'] as const;

const CARD =
  'flex w-full flex-col gap-2 rounded-2xl border border-border bg-card p-5 text-start shadow-sm transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const otherName = (type: ClaimTypeView, language: Language): string =>
  language === 'ar' ? type.name.en : type.name.ar;

const Face = ({ t, language, type }: Omit<Shared, 'back'> & { readonly type: ClaimTypeView }) => (
  <>
    <span className="flex items-start justify-between gap-2">
      <span className="flex flex-col">
        <span className="font-semibold">{type.name[language] || type.name.en}</span>
        <span className="text-sm text-muted-foreground">{otherName(type, language)}</span>
      </span>
      <span
        className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
          type.active ? 'bg-emerald-100 text-emerald-800' : 'bg-muted text-muted-foreground'
        }`}
      >
        {t(type.active ? 'admin.claimCards.inUse' : 'admin.claims.deleted')}
      </span>
    </span>
    <span className="flex flex-wrap items-center gap-1">
      {type.approvalSteps.map((step, index) => (
        <span key={`${step}-${String(index)}`} className="flex items-center gap-1">
          {index === 0 ? null : <span aria-hidden="true">→</span>}
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
            {t(`admin.leaveSteps.step.${step}`)}
          </span>
        </span>
      ))}
    </span>
    <span className="text-sm text-muted-foreground">
      {t(type.attachmentRequired ? 'admin.claimCards.receipt' : 'admin.claimCards.noDocument')}
    </span>
  </>
);

const ChangeForm = ({ t, language, back, type }: Shared & { readonly type: ClaimTypeView }) => (
  <>
    <p className="text-sm text-muted-foreground">{t(`admin.claims.kind.${type.kind}`)}</p>
    <form action={changeClaimType} className="flex flex-col gap-4">
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="claimTypeId" value={type.claimTypeId} />
      <input type="hidden" name="expectedVersion" value={String(type.version)} />
      <BilingualInput
        name="name"
        label={t('admin.leaveSetup.typeName')}
        language={language}
        defaultValue={type.name}
      />
      <ClaimSteps t={t} steps={type.approvalSteps} />
      <CheckboxInput
        name="attachmentRequired"
        label={t('admin.claims.documentRequired')}
        defaultChecked={type.attachmentRequired}
      />
      <CheckboxInput
        name="active"
        label={t('admin.claimCards.employeesChoose')}
        defaultChecked={type.active}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm">
          {t('admin.leaveSteps.save')}
        </Button>
        <PanelCancel label={t('admin.confirmDelete.cancel')} />
      </div>
    </form>
    <ConfirmDelete
      action={setClaimTypeActive}
      fields={{ back, claimTypeId: type.claimTypeId, expectedVersion: String(type.version) }}
      label={t('admin.claimCards.delete')}
      title={t('admin.claims.deleteTitle')}
      message={t('admin.claims.deleteHint')}
      confirm={t('admin.confirmDelete.yes')}
      cancel={t('admin.confirmDelete.cancel')}
    />
    <p className="text-xs text-muted-foreground">{t('admin.claimCards.fromNow')}</p>
  </>
);

const TypeCard = ({
  type,
  canManage,
  ...shared
}: Shared & { readonly type: ClaimTypeView; readonly canManage: boolean }): ReactNode => {
  const face = <Face t={shared.t} language={shared.language} type={type} />;
  if (!canManage) return <div className={CARD}>{face}</div>;
  if (!type.active) {
    return (
      <div className={`${CARD} opacity-80`}>
        {face}
        <InlineAction
          action={setClaimTypeActive}
          back={shared.back}
          fields={{
            claimTypeId: type.claimTypeId,
            expectedVersion: String(type.version),
            active: 'on',
          }}
          label={shared.t('admin.claims.bringBack')}
          variant="outline"
        />
      </div>
    );
  }
  return (
    <SidePanel
      plain
      className={CARD}
      label={face}
      title={type.name[shared.language] || type.name.en}
      closeLabel={shared.t('admin.confirmDelete.cancel')}
    >
      <ChangeForm {...shared} type={type} />
    </SidePanel>
  );
};

const Grid = ({
  types,
  canManage,
  ...shared
}: Shared & { readonly types: readonly ClaimTypeView[]; readonly canManage: boolean }) => (
  <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
    {types.map((type) => (
      <li key={type.claimTypeId} className="flex">
        <TypeCard {...shared} type={type} canManage={canManage} />
      </li>
    ))}
  </ul>
);

const AddButtons = ({ kinds, ...shared }: Shared & { readonly kinds: readonly string[] }) => (
  <div className="flex flex-wrap justify-end gap-2">
    <InlineAction
      action={addUsualClaimTypes}
      back={shared.back}
      fields={{}}
      label={shared.t('admin.claims.addUsual')}
      variant="outline"
    />
    <SidePanel
      label={`+ ${shared.t('admin.claimCards.add')}`}
      title={shared.t('admin.claimCards.add')}
      variant="default"
      closeLabel={shared.t('admin.confirmDelete.cancel')}
    >
      <ClaimTypeForm {...shared} kinds={kinds} />
    </SidePanel>
  </div>
);

export const ClaimTypeCards = ({
  types,
  kinds,
  canManage,
  ...shared
}: Shared & {
  readonly types: readonly ClaimTypeView[];
  readonly kinds: readonly string[];
  readonly canManage: boolean;
}): ReactNode => {
  const live = types.filter((type) => type.active);
  const deleted = types.filter((type) => !type.active);
  return (
    <section className="flex flex-col gap-6">
      {canManage ? <AddButtons {...shared} kinds={kinds} /> : null}
      {live.length === 0 ? (
        <p className="text-sm text-muted-foreground">{shared.t('admin.claims.noTypes')}</p>
      ) : null}
      {GROUPS.map((kind) => {
        const group = live.filter((type) => type.kind === kind);
        return group.length === 0 ? null : (
          <div key={kind} className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">{shared.t(`admin.claimCards.group.${kind}`)}</h2>
            <Grid {...shared} types={group} canManage={canManage} />
          </div>
        );
      })}
      {deleted.length === 0 ? null : (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            {`${shared.t('admin.claims.deletedTypes')} (${String(deleted.length)})`}
          </summary>
          <div className="mt-3">
            <Grid {...shared} types={deleted} canManage={canManage} />
          </div>
        </details>
      )}
      <p className="text-xs text-muted-foreground">{shared.t('admin.claimCards.foot')}</p>
    </section>
  );
};
