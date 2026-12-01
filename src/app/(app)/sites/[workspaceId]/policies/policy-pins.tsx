import Link from 'next/link';
import type { PolicySummary } from '@/lib/policy-store';

/** What the Publish sheet needs to know about each policy. */
export type PinChoice = Pick<PolicySummary, 'id' | 'title' | 'newest' | 'live'>;

/** The form field that says the creator chose (#10), so none ticked is none. */
export const CHOSE_POLICIES = 'policies';

/**
 * The policies a page publish takes out (#10): each one's newest published
 * version, ticked to start with, and those with only a draft, which can't
 * go yet. Unticking one takes it off the page. Read back by
 * `chosenPolicies`.
 */
export function PolicyPins({
  workspaceId,
  policies,
}: {
  workspaceId: string;
  policies: PinChoice[];
}) {
  if (policies.length === 0) return null;
  return (
    <fieldset data-policy-pins className="m-0 flex flex-col gap-2 border-0 p-0">
      <legend className="mb-1 p-0 font-semibold">Policies on your page</legend>
      <input type="hidden" name={CHOSE_POLICIES} value="chosen" />
      {policies.map((one) =>
        one.newest ? (
          <label key={one.id} className="flex items-start gap-2">
            <input
              type="checkbox"
              name="policy"
              value={one.id}
              defaultChecked
              className="accent-lv-primary mt-0.5 size-5 shrink-0"
            />
            <span>
              {one.title}, version {one.newest.number}
              {one.live === null ? (
                <span className="text-lv-text-2"> (new on your page)</span>
              ) : one.live.number !== one.newest.number ? (
                <span className="text-lv-text-2">
                  {' '}
                  (your page shows version {one.live.number})
                </span>
              ) : null}
            </span>
          </label>
        ) : (
          <p key={one.id} data-policy-draft className="text-lv-text-2 m-0">
            {one.title}: not included, publish it first.{' '}
            <Link
              href={`/sites/${workspaceId}/policies/${one.id}`}
              className="text-lv-link font-semibold underline-offset-4 hover:underline"
            >
              Open {one.title}
            </Link>
          </p>
        )
      )}
    </fieldset>
  );
}

/**
 * The policies ticked in a publish form, or undefined when the form had no
 * choice to make (then every published one goes out).
 */
export const chosenPolicies = (form: FormData) =>
  form.get(CHOSE_POLICIES) ? form.getAll('policy').map(String) : undefined;
