'use client';

import Link from 'next/link';
import { useId } from 'react';
import { LockIcon } from '@/components/app-icons';
import { buttonClasses } from '@/lib/button';
import { packOnSale } from '@/lib/packs';
import type { PaidPack } from '@/lib/section-menu';
import { SECTION_PACK_WORDS } from '@/lib/selling-copy';
import { packWord } from '@/lib/selling/gates';

const WORDS = SECTION_PACK_WORDS;

/**
 * A pack section in the draft of a page without its pack (#197,
 * PackLockFlow): it can be edited and previewed, and goes live once the
 * pack is bought, from Settings > Section packs (`href`). A pack not on
 * sale yet (Media, Feeds) says so instead.
 */
export function PackInDraft({ pack, href }: { pack: PaidPack; href: string }) {
  const word = packWord(pack);
  const onSale = packOnSale(pack);
  return (
    <div
      data-pack-in-draft={pack}
      className="border-lv-border rounded-tile flex flex-col gap-1.5 border-2 p-3"
    >
      <p className="m-0 inline-flex items-center gap-1.5 font-semibold">
        <LockIcon size={16} />
        {WORDS.inDraft.title(word)}
      </p>
      <p className="text-lv-text-2 text-small m-0">
        {onSale ? WORDS.inDraft.body : WORDS.inDraft.notOnSale(word)}
      </p>
      {onSale ? (
        <Link
          href={href}
          className="text-lv-link text-small self-start font-semibold underline-offset-4 hover:underline"
        >
          {WORDS.inDraft.button}
        </Link>
      ) : null}
    </div>
  );
}

/** A player kept from before packs (`pack_grants`, #197): it stays. */
export function KeptPlayer() {
  return (
    <p data-kept-player className="text-lv-text-2 text-small m-0">
      {WORDS.keptPlayer}
    </p>
  );
}

/**
 * On a link card whose link a Media pack player plays (#197): "Show it as a
 * player with the Media pack" swaps the card for the player in the draft,
 * where it goes live once the pack is bought. While the pack can't be
 * tried (not on sale yet, or not readable) the button is off and says why.
 */
export function ShowAsPlayer({
  pack,
  canTry,
  onShow,
}: {
  pack: PaidPack;
  canTry: boolean;
  onShow: () => void;
}) {
  const id = useId();
  const word = packWord(pack);
  return (
    <div data-show-as-player={pack} className="flex flex-col gap-1.5">
      <button
        type="button"
        disabled={!canTry}
        aria-describedby={canTry ? undefined : id}
        onClick={onShow}
        className={buttonClasses('outline', 'self-start px-3')}
      >
        {WORDS.showAsPlayer(word)}
      </button>
      {canTry ? null : (
        <p id={id} className="text-lv-text-2 text-small m-0">
          {WORDS.playerNotOnSale(word)}
        </p>
      )}
    </div>
  );
}
