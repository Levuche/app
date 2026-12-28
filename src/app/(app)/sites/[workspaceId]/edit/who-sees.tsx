'use client';

import { SelectField } from '@/components/app-ui';
import { takesMembersOnly } from '@/lib/blocks';
import {
  ANY_MEMBER,
  MEMBERS_ONLY,
  membersOnlyOf,
} from '@/lib/selling/members-only';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';

const WORDS = CREATOR_SELLING_WORDS.section.whoSees;

/** A tier a section can be for, the lowest price first. */
export interface TierChoice {
  itemId: string;
  id: string;
  name: string;
}

const whoWords = (who: string, tiers: readonly TierChoice[]) => {
  if (who === ANY_MEMBER) return WORDS.any;
  const tier = tiers.find((one) => one.id === who);
  return tier ? WORDS.from(tier.name) : WORDS.gone;
};

/** The line under a members-only section's name; null for one for everyone. */
export function membersNote(props: unknown, tiers: readonly TierChoice[]) {
  const who = membersOnlyOf(props);
  return who === null ? null : WORDS.note(whoWords(who, tiers));
}

/**
 * Who sees a section (#383): everyone, or members from a tier up. Shown
 * once the page has had a membership on sale, and on a section already set
 * so, which can always be made public again.
 */
export function WhoSees({
  block,
  tiers,
  disabled,
  onChange,
}: {
  block: { type: string; props: Record<string, unknown> };
  tiers: readonly TierChoice[];
  disabled: boolean;
  onChange: (props: Record<string, unknown>) => void;
}) {
  const who = membersOnlyOf(block.props);
  if (who === null && (!tiers.length || !takesMembersOnly(block.type)))
    return null;
  // The lowest tier of the only membership is every member.
  const several = tiers.some((one) => one.itemId !== tiers[0].itemId);
  const known = !who || who === ANY_MEMBER || tiers.some((t) => t.id === who);
  return (
    <SelectField
      label={WORDS.label}
      hint={who === null ? WORDS.hint : `${WORDS.hint} ${WORDS.pictures}`}
      value={who ?? ''}
      disabled={disabled}
      onChange={(event) => {
        const next = { ...block.props };
        if (event.target.value) next[MEMBERS_ONLY] = event.target.value;
        else delete next[MEMBERS_ONLY];
        onChange(next);
      }}
    >
      <option value="">{WORDS.everyone}</option>
      <option value={ANY_MEMBER}>{WORDS.any}</option>
      {tiers
        .filter((tier, at) => at > 0 || several || tier.id === who)
        .map((tier) => (
          <option key={tier.id} value={tier.id}>
            {WORDS.from(tier.name)}
          </option>
        ))}
      {known ? null : <option value={who}>{WORDS.gone}</option>}
    </SelectField>
  );
}
