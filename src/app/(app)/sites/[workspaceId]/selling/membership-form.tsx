'use client';

import {
  type ItemView,
  itemDraftOf,
  itemSlugFromTitle,
  type PublishedItemType,
  usePublishItem,
  useSaveItem,
} from '@buildbase/sdk/react';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/app-ui/button';
import { TextArea, TextField } from '@/components/app-ui/field';
import {
  type DraftTier,
  membershipDraftOf,
  membershipDraftProblems,
  newTier,
  WELCOME_MAX,
  withMembershipDraft,
} from '@/lib/selling/membership-draft';
import {
  MEMBERSHIP_TIERS_MAX,
  PERK_MAX,
  PERKS_MAX,
  TIER_NAME_MAX,
  TRIAL_DAYS_MAX,
} from '@/lib/selling/memberships';
import { PRODUCT_LIMITS } from '@/lib/selling/seller-items';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { membershipOnSale, membersOf } from './members/actions';
import { TakeOffSale } from './take-off-sale';

const WORDS = CREATOR_SELLING_WORDS.productsTable.sheet.membership;
const hint = 'text-lv-text-2 text-app-small m-0';

/** A short id for a new price, tier or benefit, as Buildbase's form makes. */
const newId = (prefix: string) =>
  `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 8)}`;

/** The days a free trial starts at when the creator turns it on. */
const TRIAL_START = '7';

/**
 * A membership's own form (#346, #382), in place of Buildbase's product
 * form: its tiers with a monthly and maybe a yearly price, what members
 * get, a free trial, and what only members see. Saved to the item as the
 * signed-in person, who Buildbase checks may manage selling; `canManage`
 * only hides what they couldn't do. Changing anything buyers see asks for a
 * new Put on sale press on the section (cardCurrent), so nothing here
 * reaches them by itself.
 */
export function MembershipForm({
  workspaceId,
  type,
  item,
  canManage,
  onSaved,
}: {
  workspaceId: string;
  type: PublishedItemType;
  /** The membership to change, or null for a new one. */
  item: ItemView | null;
  canManage: boolean;
  /** After a save or a change of status; null once a draft is deleted. */
  onSaved: (item: ItemView | null) => void;
}) {
  const currency = type.definition.pricing.currencies[0] ?? 'usd';
  const code = currency.toUpperCase();
  const saver = useSaveItem(workspaceId);
  const mover = usePublishItem(workspaceId);
  const [draft, setDraft] = useState(() =>
    membershipDraftOf(item as unknown as Record<string, unknown> | null)
  );
  const [tried, setTried] = useState(false);
  const found = tried ? membershipDraftProblems(draft, currency) : null;
  /** Reading how many members it has, and the question that follows. */
  const [counting, setCounting] = useState(false);
  const [off, setOff] = useState<{ members: number | null } | null>(null);
  const busy = saver.saving || mover.pending !== null || counting;
  const live = item?.status === 'published' || item?.status === 'unlisted';
  const everLive = Boolean(
    item && (item.publishedAt || item.status !== 'draft')
  );

  const change = (at: number, patch: Partial<DraftTier>) =>
    setDraft((was) => ({
      ...was,
      tiers: was.tiers.map((one, n) => (n === at ? { ...one, ...patch } : one)),
    }));
  const move = (at: number, by: 1 | -1) =>
    setDraft((was) => {
      const tiers = [...was.tiers];
      [tiers[at], tiers[at + by]] = [tiers[at + by], tiers[at]];
      return { ...was, tiers };
    });

  /** Saves the form; the item as saved, or null when it wasn't. */
  const save = async (): Promise<ItemView | null> => {
    setTried(true);
    saver.reset();
    mover.reset();
    if (!canManage || busy) return null;
    const content = withMembershipDraft(
      (item ? itemDraftOf(item) : {}) as unknown as Record<string, unknown>,
      draft,
      {
        workspaceId,
        currency,
        published: everLive,
        soldPriceIds: item?.soldPriceIds ?? [],
        newId,
      }
    );
    if (!content) return null;
    const saved = await saver.save(
      {
        ...content,
        ...(item
          ? {}
          : { typeKey: type.key, slug: itemSlugFromTitle(draft.title.trim()) }),
      } as unknown as ReturnType<typeof itemDraftOf>,
      item?._id
    );
    if (!saved) return null;
    setTried(false);
    setDraft(membershipDraftOf(saved as unknown as Record<string, unknown>));
    return saved;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const saved = await save();
    if (saved) onSaved(saved);
  };
  /** Saved first, so what goes on sale is what the form shows. */
  const putOnSale = async () => {
    const saved = await save();
    if (!saved) return;
    const next = await mover.run(saved._id, 'publish');
    // Whoever is a member now stays one, even if it was taken off before.
    if (next && everLive) void membershipOnSale(workspaceId, saved._id);
    onSaved(next ?? saved);
  };
  /** Asks first while people pay for it: nobody pays for it by accident. */
  const takeOff = async () => {
    if (!item || busy) return;
    setCounting(true);
    const members = await membersOf(workspaceId, item._id).catch(() => null);
    setCounting(false);
    if (members === 0) await run('archive');
    else setOff({ members });
  };
  const run = async (action: 'archive' | 'delete') => {
    if (!item || busy) return;
    const next = await mover.run(item._id, action);
    if (next !== undefined) onSaved(next);
  };
  const failed = saver.error ?? mover.error;
  const reasons = [...saver.problems, ...mover.problems].map(
    (one) => one.message
  );

  return (
    <>
      <form
        noValidate
        onSubmit={(event) => void submit(event)}
        className="flex min-w-0 flex-col gap-6"
        data-membership-form
      >
        <fieldset
          disabled={!canManage || busy}
          className="m-0 flex min-w-0 flex-col gap-6 border-0 p-0"
        >
          <TextField
            label={WORDS.name}
            hint={WORDS.nameHint}
            error={found?.title ? WORDS.nameProblem : undefined}
            value={draft.title}
            maxLength={PRODUCT_LIMITS.title}
            onChange={(event) =>
              setDraft({ ...draft, title: event.target.value })
            }
            data-membership-name
          />
          <TextField
            label={WORDS.summary}
            optional
            value={draft.summary}
            maxLength={200}
            onChange={(event) =>
              setDraft({ ...draft, summary: event.target.value })
            }
          />

          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h3 className="text-app-body m-0 font-semibold">{WORDS.tiers}</h3>
              <p className={hint}>{WORDS.tiersLead(MEMBERSHIP_TIERS_MAX)}</p>
            </div>
            {draft.tiers.map((tier, at) => {
              const wrong = found?.tiers[at];
              const name = tier.name.trim() || WORDS.tier(at + 1);
              return (
                <fieldset
                  key={tier.id ?? `new-${at}`}
                  className="border-lv-line m-0 flex min-w-0 flex-col gap-4 border-0 border-t p-0 pt-4"
                  data-membership-tier
                >
                  <legend className="sr-only">{WORDS.tier(at + 1)}</legend>
                  <TextField
                    label={WORDS.tierName}
                    error={
                      wrong?.name === 'missing'
                        ? WORDS.tierMissing
                        : wrong?.name === 'same'
                          ? WORDS.tierSame
                          : undefined
                    }
                    value={tier.name}
                    maxLength={TIER_NAME_MAX}
                    onChange={(event) =>
                      change(at, { name: event.target.value })
                    }
                    data-membership-tier-name
                  />
                  <div className="grid items-start gap-4 sm:grid-cols-2">
                    <TextField
                      label={WORDS.month(code)}
                      error={wrong?.month ? WORDS.monthProblem : undefined}
                      value={tier.month}
                      inputMode="decimal"
                      autoComplete="off"
                      onChange={(event) =>
                        change(at, { month: event.target.value })
                      }
                      data-membership-month
                    />
                    <TextField
                      label={WORDS.year(code)}
                      optional
                      hint={WORDS.yearHint}
                      error={wrong?.year ? WORDS.yearProblem : undefined}
                      value={tier.year}
                      inputMode="decimal"
                      autoComplete="off"
                      onChange={(event) =>
                        change(at, { year: event.target.value })
                      }
                      data-membership-year
                    />
                  </div>
                  <TextArea
                    label={WORDS.perks}
                    optional
                    error={
                      wrong?.perks
                        ? WORDS.perksProblem(PERKS_MAX, PERK_MAX)
                        : undefined
                    }
                    rows={4}
                    value={tier.perks}
                    onChange={(event) =>
                      change(at, { perks: event.target.value })
                    }
                    data-membership-perks
                  />
                  {draft.tiers.length > 1 ? (
                    <div className="flex flex-wrap gap-2">
                      {at > 0 ? (
                        <Button look="ghost" onClick={() => move(at, -1)}>
                          {WORDS.up(name)}
                        </Button>
                      ) : null}
                      {at < draft.tiers.length - 1 ? (
                        <Button look="ghost" onClick={() => move(at, 1)}>
                          {WORDS.down(name)}
                        </Button>
                      ) : null}
                      <Button
                        look="ghost"
                        onClick={() =>
                          setDraft((was) => ({
                            ...was,
                            tiers: was.tiers.filter((_, n) => n !== at),
                          }))
                        }
                        data-membership-remove
                      >
                        {WORDS.remove(name)}
                      </Button>
                    </div>
                  ) : null}
                </fieldset>
              );
            })}
            {draft.tiers.length < MEMBERSHIP_TIERS_MAX ? (
              <Button
                className="self-start"
                onClick={() =>
                  setDraft((was) => ({
                    ...was,
                    tiers: [...was.tiers, newTier()],
                  }))
                }
                data-membership-add
              >
                {WORDS.add}
              </Button>
            ) : (
              <p className={hint}>{WORDS.full(MEMBERSHIP_TIERS_MAX)}</p>
            )}
            {everLive ? <p className={hint}>{WORDS.keep}</p> : null}
          </div>

          <div className="flex flex-col gap-3">
            <label className="flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={draft.trial !== null}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    trial: event.target.checked ? TRIAL_START : null,
                  })
                }
                data-membership-trial-on
              />
              {WORDS.trial}
            </label>
            <p className={hint}>{WORDS.trialHint}</p>
            {draft.trial === null ? null : (
              <TextField
                label={WORDS.trialDays}
                error={
                  found?.trial ? WORDS.trialProblem(TRIAL_DAYS_MAX) : undefined
                }
                value={draft.trial}
                inputMode="numeric"
                autoComplete="off"
                onChange={(event) =>
                  setDraft({ ...draft, trial: event.target.value })
                }
                data-membership-trial
              />
            )}
          </div>

          <TextArea
            label={WORDS.welcome}
            optional
            hint={WORDS.welcomeHint}
            rows={4}
            value={draft.welcome}
            maxLength={WELCOME_MAX}
            onChange={(event) =>
              setDraft({ ...draft, welcome: event.target.value })
            }
            data-membership-welcome
          />
          <TextField
            label={WORDS.community}
            optional
            hint={WORDS.communityHint}
            error={found?.community ? WORDS.communityProblem : undefined}
            type="url"
            placeholder="https://"
            value={draft.community}
            maxLength={2000}
            onChange={(event) =>
              setDraft({ ...draft, community: event.target.value })
            }
            data-membership-community
          />
          <TextArea
            label={WORDS.refunds}
            optional
            hint={WORDS.refundsHint}
            rows={3}
            value={draft.refundPolicy}
            maxLength={2000}
            onChange={(event) =>
              setDraft({ ...draft, refundPolicy: event.target.value })
            }
          />
        </fieldset>

        {found ? (
          <p role="alert" className="m-0" data-membership-fix>
            {WORDS.fix}
          </p>
        ) : null}
        {failed ? (
          <p role="alert" className="m-0" data-membership-failed>
            {[WORDS.failed, failed, ...reasons].join(' ')}
          </p>
        ) : null}
        {canManage ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                look={live ? 'primary' : 'secondary'}
                loading={saver.saving}
                data-membership-save
              >
                {live ? WORDS.saveLive : WORDS.save}
              </Button>
              {live ? (
                <Button
                  loading={counting || mover.pending === 'archive'}
                  onClick={() => void takeOff()}
                  data-membership-archive
                >
                  {WORDS.unpublish}
                </Button>
              ) : (
                <Button
                  look="primary"
                  loading={mover.pending === 'publish'}
                  onClick={() => void putOnSale()}
                  data-membership-publish
                >
                  {WORDS.publish}
                </Button>
              )}
              {item && !everLive ? (
                <Button
                  look="ghost"
                  loading={mover.pending === 'delete'}
                  onClick={() => void run('delete')}
                  data-membership-delete
                >
                  {WORDS.deleteDraft}
                </Button>
              ) : null}
            </div>
            <p className={hint}>
              {live ? WORDS.unpublishHint : WORDS.publishHint}
            </p>
          </div>
        ) : (
          <p className={hint}>{WORDS.readOnly}</p>
        )}
      </form>
      {item ? (
        <TakeOffSale
          workspaceId={workspaceId}
          itemId={item._id}
          members={off ? off.members : undefined}
          archive={() => mover.run(item._id, 'archive')}
          onClose={() => setOff(null)}
          onDone={onSaved}
        />
      ) : null}
    </>
  );
}
