import Link from 'next/link';
import { cn } from '@levuche/kit';
import { LocalTime } from '@/components/local-time';
import { buttonClasses } from '@/lib/button';
import { siteAddress } from '@/lib/handle';
import type { LeadPage } from '@/lib/lead-pages';
import { LEAD_PLATFORMS, PLATFORM_NAMES } from '@/lib/leads';
import { SHARE_FOR, SHOWCASE_STATES } from '@/lib/showcase';
import { appUrl } from '@/lib/site';
import {
  linkLeadPage,
  makeLeadPageShowcase,
  makeLeadShareLink,
  recordLeadShowcaseTest,
  unlinkLeadPage,
} from '../actions';

const field =
  'border-lv-field-border bg-lv-bg text-lv-text rounded-tile min-h-control w-full min-w-0 border-2 px-3 font-[inherit]';
const label = 'text-small font-semibold';
const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';
const step = 'border-lv-border flex flex-col gap-2 border-t-2 pt-4';

/**
 * The lead's page, showcase, check and share link (leads, phase 2, plan
 * section 6 and C1 to C10), each step a plain form that works without
 * script. A lead marked do not contact shows what it has, read-only.
 */
export function PagePanel({
  id,
  page,
  locked,
  primary,
}: {
  id: string;
  page: LeadPage | null;
  locked: boolean;
  /** The lead's primary account in words, for the showcase field's hint. */
  primary: string | null;
}) {
  return (
    <section
      aria-labelledby="page"
      className="bg-lv-card border-lv-border rounded-card p-card flex flex-col gap-4 border-2"
      data-lead-page
    >
      <h2 id="page" className="text-lead m-0 font-bold">
        Page and showcase
      </h2>
      {!page ? (
        locked ? (
          <p className="text-lv-text-2 m-0">No page.</p>
        ) : (
          <form action={linkLeadPage} className="flex flex-col gap-2">
            <input type="hidden" name="id" value={id} />
            <label className="flex flex-col gap-1">
              <span className={label}>The page’s address</span>
              <input
                name="address"
                required
                maxLength={200}
                placeholder="maya-makes.levuche.page"
                className={field}
                autoComplete="off"
              />
            </label>
            <p className="text-lv-text-2 text-small m-0">
              No page yet?{' '}
              <Link href="/new" className={link}>
                Make one
              </Link>
              , then link it here.
            </p>
            <div>
              <button type="submit" className={buttonClasses('primary')}>
                Link page
              </button>
            </div>
          </form>
        )
      ) : (
        <>
          <div className="flex flex-col gap-1" data-lead-page-site>
            {page.missing ? (
              <p
                role="note"
                className="text-lv-danger m-0 font-semibold"
                data-page-missing
              >
                This lead’s page is missing: it was deleted.
              </p>
            ) : (
              <p className="m-0 break-all">
                {page.handle ? siteAddress(page.handle) : 'A page'}
                {page.workspaceId ? (
                  <>
                    {' · '}
                    <Link
                      href={`/sites/${encodeURIComponent(page.workspaceId)}/edit`}
                      className={link}
                    >
                      Open in the editor
                    </Link>
                  </>
                ) : null}
              </p>
            )}
            {locked ? null : (
              <form action={unlinkLeadPage}>
                <input type="hidden" name="id" value={id} />
                <button
                  type="submit"
                  className={buttonClasses('quiet', 'px-0')}
                >
                  Unlink this page
                </button>
              </form>
            )}
          </div>

          {page.claimed ? (
            <p className={cn(step, 'm-0 font-semibold')} data-lead-claimed>
              The creator claimed this page.
            </p>
          ) : page.missing ? null : (
            <div className={step} data-lead-showcase>
              <h3 className="m-0 font-bold">Showcase</h3>
              {page.showcase ? (
                <p className="m-0">
                  For{' '}
                  <a
                    href={page.showcase.profile}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={link}
                  >
                    {page.showcase.name}
                  </a>{' '}
                  · {SHOWCASE_STATES[page.showcase.state].label}
                  {page.showcase.permanent ? null : page.showcase.endsAt ? (
                    <>
                      {' · ends '}
                      <LocalTime iso={page.showcase.endsAt} />
                    </>
                  ) : null}
                </p>
              ) : locked ? (
                <p className="text-lv-text-2 m-0">Not a showcase.</p>
              ) : (
                <form
                  action={makeLeadPageShowcase}
                  className="flex flex-col gap-2"
                >
                  <input type="hidden" name="id" value={id} />
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)]">
                    <label className="flex flex-col gap-1">
                      <span className={label}>Platform</span>
                      <select name="platform" className={field}>
                        {LEAD_PLATFORMS.map((platform) => (
                          <option key={platform} value={platform}>
                            {PLATFORM_NAMES[platform]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className={label}>Account it’s for</span>
                      <input
                        name="account"
                        maxLength={200}
                        placeholder={primary ?? 'Profile link or @name'}
                        className={field}
                        autoComplete="off"
                      />
                    </label>
                  </div>
                  <p className="text-lv-text-2 text-small m-0">
                    Leave the account empty to use{' '}
                    {primary ?? 'the account to message first'}.
                  </p>
                  <div>
                    <button type="submit" className={buttonClasses('primary')}>
                      Make showcase
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {page.showcase && !page.claimed && !page.missing ? (
            <>
              <div className={step} data-lead-test>
                <h3 className="m-0 font-bold">Checked on every screen</h3>
                {page.tested ? (
                  <p className="m-0">
                    <LocalTime iso={page.tested.at} />
                    {page.tested.notes ? `: ${page.tested.notes}` : ''}
                  </p>
                ) : (
                  <p className="text-lv-text-2 m-0">Not checked yet.</p>
                )}
                {locked ? null : (
                  <form
                    action={recordLeadShowcaseTest}
                    className="flex flex-col gap-2"
                  >
                    <input type="hidden" name="id" value={id} />
                    <label className="flex flex-col gap-1">
                      <span className={label}>
                        What you saw on a phone, a tablet and a computer
                      </span>
                      <textarea
                        name="notes"
                        maxLength={2000}
                        rows={2}
                        placeholder="e.g. email card hidden, all links work"
                        className={cn(field, 'py-2')}
                      />
                    </label>
                    <div>
                      <button
                        type="submit"
                        className={buttonClasses('outline')}
                      >
                        Record the check
                      </button>
                    </div>
                  </form>
                )}
              </div>

              <div className={step} data-lead-link>
                <h3 className="m-0 font-bold">Share link</h3>
                {page.link ? (
                  <>
                    <label className="flex flex-col gap-1">
                      <span className={label}>
                        Send only to {page.showcase.name}, by direct message
                      </span>
                      <input
                        readOnly
                        value={`${appUrl}/showcase/${page.link.token}`}
                        className={cn(field, 'font-mono text-sm')}
                        data-share-link
                      />
                    </label>
                    <p className="text-lv-text-2 text-small m-0">
                      {page.link.permanent ? (
                        'Never ends: this showcase is permanent.'
                      ) : (
                        <>
                          Works until <LocalTime iso={page.link.endsAt} />.
                        </>
                      )}
                    </p>
                  </>
                ) : page.lastLinkEndedAt ? (
                  <p
                    className="text-lv-danger m-0 font-semibold"
                    data-link-expired
                  >
                    The share link ended{' '}
                    <LocalTime iso={page.lastLinkEndedAt} />. Make a new one
                    before messaging again.
                  </p>
                ) : (
                  <p className="text-lv-text-2 m-0">No share link yet.</p>
                )}
                {locked || page.showcase.state === 'ended' ? null : (
                  <form action={makeLeadShareLink}>
                    <input type="hidden" name="id" value={id} />
                    {page.link ? (
                      <input type="hidden" name="fresh" value="1" />
                    ) : null}
                    <button
                      type="submit"
                      className={buttonClasses(
                        page.link ? 'outline' : 'primary'
                      )}
                    >
                      {page.link ? 'Make a new link' : 'Make share link'}
                    </button>
                    <span className="text-lv-text-2 text-small ml-2">
                      Works for {SHARE_FOR}.
                    </span>
                  </form>
                )}
              </div>
            </>
          ) : null}
        </>
      )}
    </section>
  );
}
