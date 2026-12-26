'use client';

import { useActionState, useMemo, useState } from 'react';
import { SeenField, useSeen } from '@/components/seen-field';
import { SettingsFields } from '@/components/settings-fields';
import { buttonClasses } from '@/lib/button';
import { OwnPages } from '@/components/settings/own-pages';
import { FOOTER_FIELDS, type FooterContent } from '@/lib/footer';
import type { OwnSite } from '@/lib/own-links';
import { saveFooter } from './footer-actions';

type Values = Record<string, unknown>;

/**
 * The site's own footer (C13), in Settings: small links, a copyright line,
 * credits and the layout, drawn from @levuche/ui's footer settings. Saved
 * in the draft; every page shows it above the policies once published.
 * Viewers see it with nothing to change.
 */
export function FooterSettings({
  workspaceId,
  editable,
  footer,
  own,
}: {
  workspaceId: string;
  editable: boolean;
  /** The footer as saved, cleaned (readFooter). */
  footer: FooterContent;
  /** The site's own pages, for a small link to one of them. */
  own: OwnSite;
}) {
  const [values, setValues] = useState<Values>(footer as Values);
  const [result, save, saving] = useActionState(saveFooter, null);
  const ownPages = useMemo(() => ({ site: own }), [own]);
  const seen = useSeen(footer, result?.seen);
  const errors = Object.entries(result?.errors ?? {});
  return (
    <form action={save} data-footer-settings className="flex flex-col gap-3">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="footer" value={JSON.stringify(values)} />
      <SeenField value={seen} />
      <OwnPages.Provider value={ownPages}>
        <SettingsFields
          fields={FOOTER_FIELDS}
          values={values}
          onChange={setValues}
          disabled={!editable || saving}
        />
      </OwnPages.Provider>
      {errors.length ? (
        <ul className="text-lv-danger text-app-small m-0 ps-5">
          {errors.map(([path, error]) => (
            <li key={path}>{error}</li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 empty:hidden">
        {editable ? (
          <button
            type="submit"
            disabled={saving}
            className={buttonClasses('primary')}
          >
            {saving ? 'Saving…' : 'Save footer'}
          </button>
        ) : null}
        {/* Kept when the screen turns read-only, so a refusal still shows. */}
        <p
          role="status"
          data-footer-status=""
          className={`text-app-small m-0 empty:hidden ${result?.ok === false ? 'text-lv-danger' : ''}`}
        >
          {result?.message ?? ''}
        </p>
      </div>
    </form>
  );
}
