// One guard for every server action on a page (#436): it reads which page
// from the action's arguments, asks Buildbase once (getSite, cached per
// request) and either runs the action with that answer or returns the
// action's own refusal, worded from permissions.ts's WHO_CAN. Before, each
// action repeated "getSite, check, refuse" with its own wording; now the
// check and its words live here and in permissions.ts only.
//
// Plain TypeScript with only a relative import, so node's test runner loads
// it; the dashboard binds it to getSite in sites.ts (`siteAction`).
import { type Action, ACTIONS, type Need, WHO_CAN } from './permissions.ts';

/** What the guard needs from getSite's answer. */
export interface Access {
  may: (need: Need) => boolean;
}

/** The arguments of an action, after the access the guard hands it. */
type Rest<F> = F extends (access: never, ...args: infer A) => unknown
  ? A
  : never;

/** How a guarded action finds its page and says no. */
export interface Guard<Args extends unknown[], R> {
  /** The page's workspace id, from the action's arguments. */
  workspace: (...args: Args) => string;
  /** What the action returns when the person may not take it. */
  refused: (whoCan: string, ...args: Args) => R;
  /**
   * Set false for an action the saves-a-minute limit shouldn't count:
   * one whose refusal can't show TOO_FAST in words (buying an add-on
   * goes back to the page with a fixed outcome) or that only reads.
   */
  limited?: false;
  /**
   * Set 'may' for an action that only reads, which a guest may take although
   * the others under the same permission wait for an email (`needsEmail`,
   * #1275).
   */
  guest?: 'may';
  /**
   * What a guest gets instead of `refused` when the action waits for an
   * email: for an action whose refusal can't say it in words, or that opens
   * the email step itself (Buy and Publish, #1276).
   */
  emailFirst?: (words: string, ...args: Args) => R;
}

/** What else happens when the guard says no, whatever the action. */
export interface OnRefusal {
  /**
   * Called before the refusal is returned. The dashboard refreshes the
   * screen here (#437): a person whose role was lowered while the page was
   * open gets the action's own words, and the screen under them redraws
   * read-only, with the rest of what they typed still in its fields.
   */
  onRefused?: () => void;
}

/** What a save refused for coming too fast says (scale check, Dec 2026). */
export const TOO_FAST =
  "You're saving faster than Levuche allows. Wait a minute, then try again.";

/** How the guard knows a person is saving too fast. */
export interface TooFast<S> {
  /**
   * Whether the person has used up their saves a minute (SAVE_LIMITER, in
   * the dashboard). Asked only of an action they may take; refused with
   * TOO_FAST, and nothing is saved.
   */
  tooFast?: (access: S) => Promise<boolean>;
}

/** How the guard knows an action waits for the person's email (#1275). */
export interface NeedsEmail<S> {
  /**
   * What a guest is told instead of taking the action, or null when it
   * doesn't wait for an email (emailFirst in guest.ts, in the dashboard).
   * Asked only of an action their role lets them take; nothing is saved.
   */
  needsEmail?: (access: S, action: Action) => string | null;
}

/**
 * A guard bound to how a page's access is loaded. `guard(action, how, run)`
 * is a higher-order function: it returns the server action itself, with
 * the same arguments as `run` minus the access it's handed first. Types
 * come from `run` alone, so `how` is checked against it.
 */
export function guardWith<S extends Access>(
  load: (workspaceId: string) => Promise<S>,
  {
    onRefused,
    tooFast,
    needsEmail,
  }: OnRefusal & TooFast<S> & NeedsEmail<S> = {}
) {
  return function guard<
    F extends (access: S, ...args: never[]) => Promise<unknown>,
  >(
    action: Action,
    {
      workspace,
      refused,
      limited,
      guest,
      emailFirst,
    }: Guard<Rest<F>, Awaited<ReturnType<F>>>,
    run: F
  ): (...args: Rest<F>) => ReturnType<F> {
    const guarded = async (...args: Rest<F>) => {
      const access = await load(workspace(...args));
      if (access.may(ACTIONS[action])) {
        const email = guest === 'may' ? null : needsEmail?.(access, action);
        if (email) return (emailFirst ?? refused)(email, ...args);
        // Only an action that answers its refusal in words is limited: one
        // that can only throw (publish, the Seller terms) would show an
        // error page, and those are rare, deliberate presses anyway.
        if (
          limited !== false &&
          (refused as unknown) !== refusedByThrowing &&
          (await tooFast?.(access))
        )
          return refused(TOO_FAST, ...args);
        return run(access, ...(args as never[]));
      }
      onRefused?.();
      return refused(WHO_CAN[action], ...args);
    };
    return guarded as (...args: Rest<F>) => ReturnType<F>;
  };
}

/** The workspace id of a form action: its form's `workspaceId` field. */
export const fromForm = (...args: unknown[]) => {
  const form = args.at(-1);
  return form instanceof FormData ? String(form.get('workspaceId') ?? '') : '';
};

/** The workspace id of an action that takes it first. */
export const fromFirst = (workspaceId: string) => workspaceId;

/** A form-state action that refuses with `{ ok: false, message }`. */
export const refusedAsMessage = (message: string) => ({
  ok: false as const,
  message,
});

/** A plain form action, which can only refuse by throwing. */
export const refusedByThrowing = (message: string): never => {
  throw new Error(message);
};
