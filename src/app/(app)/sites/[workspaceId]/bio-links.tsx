'use client';

import { useId, useState } from 'react';
import { CopyAddress } from '@/components/copy-address';
import { buttonClasses } from '@/lib/button';
import { bioAddress, bioTagProblem } from '@/lib/bio-links';

const field =
  'min-h-app-control border-lv-line-strong bg-lv-surface text-lv-text aria-invalid:border-lv-danger w-full rounded-app-md border px-3 text-base focus-visible:border-lv-primary sm:text-app-body';

/** One place's tagged address, as Settings shows it. */
export interface ShownBioLink {
  id: string;
  name: string;
  href: string;
  /** Its QR code as an SVG data address, drawn on the server. */
  qr?: string;
}

/** The address as it's read and copied, with its Copy and QR code. */
function Row({ id, name, href, qr }: ShownBioLink) {
  return (
    <li
      data-bio-link={id}
      className="border-lv-line flex flex-col gap-2 border-t pt-3 first:border-t-0 first:pt-0"
    >
      <span className="font-semibold">{name}</span>
      <code className="text-app-small break-all" data-bio-address>
        {href}
      </code>
      <div className="flex flex-wrap items-center gap-3">
        <CopyAddress address={href} url={href} compact />
        {qr ? (
          <a
            href={qr}
            download={`${id}-qr-code.svg`}
            className={buttonClasses('outline')}
            data-bio-qr
          >
            Download QR code
          </a>
        ) : null}
      </div>
    </li>
  );
}

const TAGS = [
  {
    name: 'source',
    label: 'Where you share it',
    hint: 'Such as podcast',
  },
  {
    name: 'medium',
    label: 'What kind of place',
    hint: 'Such as audio',
  },
  {
    name: 'campaign',
    label: 'What it’s for',
    hint: 'Optional, such as spring',
  },
] as const;

/**
 * Links for your bios (#462): the page's address tagged for each place a
 * creator pastes it, and one row to tag it for anywhere else. Everyone on
 * the team can copy them (membership, like short links): nothing is saved.
 */
export function BioLinks({
  address,
  links,
}: {
  /** The page's address, without https://. */
  address: string;
  links: ShownBioLink[];
}) {
  const id = useId();
  const [tags, setTags] = useState({ source: '', medium: '', campaign: '' });
  const custom = bioAddress(address, tags);
  const ready = custom !== `https://${address}/`;
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0">
        Paste a different address in each bio, so your Stats show which one
        visitors came from. Each opens your page as it is.
      </p>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {links.map((link) => (
          <Row key={link.id} {...link} />
        ))}
      </ul>
      <section
        aria-labelledby={`${id}-custom`}
        data-bio-custom
        className="border-lv-line rounded-app-md flex flex-col gap-3 border p-3"
      >
        <h3 id={`${id}-custom`} className="m-0 font-semibold">
          Somewhere else
        </h3>
        <div className="grid gap-3 sm:grid-cols-3">
          {TAGS.map((tag) => {
            const box = `${id}-${tag.name}`;
            const problem = bioTagProblem(tags[tag.name]);
            return (
              <div key={tag.name} className="flex min-w-0 flex-col gap-2">
                <label htmlFor={box} className="font-semibold">
                  {tag.label}
                </label>
                <input
                  id={box}
                  value={tags[tag.name]}
                  onChange={(event) =>
                    setTags({ ...tags, [tag.name]: event.target.value })
                  }
                  maxLength={64}
                  autoCapitalize="none"
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={problem ? true : undefined}
                  aria-describedby={`${box}-hint`}
                  className={field}
                />
                <p
                  id={`${box}-hint`}
                  data-bio-hint={tag.name}
                  className={
                    problem
                      ? 'text-lv-danger text-app-small m-0 font-semibold'
                      : 'text-lv-text-2 text-app-small m-0'
                  }
                >
                  {problem || tag.hint}
                </p>
              </div>
            );
          })}
        </div>
        {ready ? (
          <ul className="m-0 list-none p-0">
            <Row id="custom" name="Your address" href={custom} />
          </ul>
        ) : (
          <p className="text-lv-text-2 text-app-small m-0">
            Type a source to get your address.
          </p>
        )}
        <p className="text-lv-text-2 text-app-small m-0">
          For a QR code of it, make a short link that goes to it.
        </p>
      </section>
    </div>
  );
}
