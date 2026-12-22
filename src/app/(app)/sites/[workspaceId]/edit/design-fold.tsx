'use client';

import { useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { ChevronDownIcon } from '@/components/app-icons';
import {
  DESIGN_FOLDS,
  DESIGN_FOLDS_KEY,
  readDesignFolds,
  withDesignFold,
  type DesignFold,
  type DesignFolds,
} from '@/lib/design-folds';

/** The panels drawn now, told when a group opens or closes. */
const watching = new Set<() => void>();
/** The groups as last left, for a device whose storage is off. */
let held: string | null = null;

function kept() {
  try {
    return localStorage.getItem(DESIGN_FOLDS_KEY) ?? held;
  } catch {
    return held;
  }
}

function watch(change: () => void) {
  watching.add(change);
  // Another tab of the editor opened or closed one.
  window.addEventListener('storage', change);
  return () => {
    watching.delete(change);
    window.removeEventListener('storage', change);
  };
}

/** Keeps a group open or closed on this device (#706). */
export function keepDesignFold(
  folds: DesignFolds,
  name: DesignFold,
  open: boolean
) {
  held = withDesignFold(folds, name, open);
  try {
    localStorage.setItem(DESIGN_FOLDS_KEY, held);
  } catch {
    // Storage off or full: it stays as left until the editor is closed.
  }
  for (const change of watching) change();
}

/**
 * The Design tab's groups as this device keeps them (#706). The server
 * draws Look open and the rest folded; what the creator left open shows
 * once the editor's script has loaded.
 */
export function useDesignFolds(): DesignFolds {
  const text = useSyncExternalStore(watch, kept, () => null);
  return useMemo(() => readDesignFolds(text), [text]);
}

/**
 * One group of the Design tab (#706): a row with its name and a line on
 * what's in it, and its settings under it when open. A native <details>,
 * so it opens before the editor's script has loaded, and a search in the
 * page opens the group that holds the match. With `fold` off (the Brand
 * screen's cards) the settings are drawn as they are.
 */
export function DesignGroup({
  fold,
  name,
  open,
  onOpen,
  children,
}: {
  fold: boolean;
  name: DesignFold;
  open: boolean;
  onOpen: (open: boolean) => void;
  children: ReactNode;
}) {
  if (!fold) return <>{children}</>;
  const group = DESIGN_FOLDS.find((one) => one.name === name);
  return (
    <details
      open={open}
      className="border-lv-line border-b"
      data-design-fold={name}
      onToggle={(event) => {
        if (event.currentTarget.open !== open) onOpen(event.currentTarget.open);
      }}
    >
      <summary className="group/fold flex min-h-14 list-none items-center gap-3 py-1.5 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-app-body font-semibold">{group?.title}</span>
          <span className="text-lv-text-2 text-app-small">{group?.about}</span>
        </span>
        <ChevronDownIcon
          size={18}
          aria-hidden
          className={`text-lv-text-2 group-hover/fold:text-lv-text shrink-0 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
        />
      </summary>
      <div className="flex flex-col gap-6 pt-1 pb-5">{children}</div>
    </details>
  );
}
