'use client';

import { SellerAffiliatePrograms } from '@buildbase/sdk/react';
import { useEffect, useState, useTransition } from 'react';
import { Button } from '@/components/app-ui/button';
import { Card } from '@/components/app-ui/card';
import { CopyAddress } from '@/components/copy-address';
import {
  joinProgramPath,
  type OwnerProgram,
} from '@/lib/selling/owner-affiliates';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { type JoinLinks as Links, joinLinks } from './actions';

const WORDS = CREATOR_SELLING_WORDS.area.affiliates;
const FAILED: Links = { ok: false, error: '' };

/**
 * The page's own affiliate programs (app#1022): how it works in three
 * lines, Buildbase's own screen to make and change programs and to
 * approve, pause or ban fans, then each program's link to join.
 */
export function OwnerAffiliates({
  workspaceId,
  canManage,
  appUrl,
}: {
  workspaceId: string;
  canManage: boolean;
  appUrl: string;
}) {
  const [links, setLinks] = useState<Links | null>(null);
  const [reading, startReading] = useTransition();
  const read = () =>
    startReading(async () => {
      setLinks(await joinLinks(workspaceId).catch(() => FAILED));
    });
  // Opening the screen reads them once: it also keeps the page's footer link
  // to its programs in step (keepOwnerPrograms).
  useEffect(() => {
    let here = true;
    void joinLinks(workspaceId)
      .catch(() => FAILED)
      .then((found) => {
        if (here) setLinks((now) => now ?? found);
      });
    return () => {
      here = false;
    };
  }, [workspaceId]);
  return (
    <div data-owner-affiliates className="flex min-w-0 flex-col gap-5">
      <ul className="text-lv-text-2 m-0 flex max-w-180 flex-col gap-1 ps-5">
        {WORDS.how.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <SellerAffiliatePrograms
        subject={workspaceId}
        canManage={canManage}
        title={null}
        description={null}
      />
      <Card className="flex flex-col items-start gap-3">
        <h3 className="text-app-heading text-lv-text m-0 font-semibold">
          {WORDS.join}
        </h3>
        <p className="text-lv-text-2 m-0">{WORDS.joinHint}</p>
        {/* Read again when asked for, so a program made just now is there. */}
        <div aria-live="polite" className="w-full">
          {links?.ok ? (
            <JoinLinks
              programs={links.programs}
              page={links.page}
              appUrl={appUrl}
            />
          ) : links ? (
            <p className="m-0" role="alert">
              {links.error || WORDS.cantLoad}
            </p>
          ) : null}
        </div>
        <Button
          look="outline"
          loading={reading}
          onClick={read}
          data-owner-affiliates-show
        >
          {links ? WORDS.readAgain : WORDS.showLinks}
        </Button>
      </Card>
    </div>
  );
}

function JoinLinks({
  programs,
  page,
  appUrl,
}: {
  programs: readonly OwnerProgram[];
  page: string;
  appUrl: string;
}) {
  if (!programs.length) return <p className="m-0">{WORDS.noneYet}</p>;
  return (
    <div className="flex flex-col gap-4">
      {programs.some((program) => program.open) ? (
        <div className="flex min-w-0 flex-col gap-1" data-owner-program-page>
          <p className="text-lv-text m-0 font-semibold">{WORDS.page}</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-lv-text-2 min-w-0 break-all">
              {page.replace(/^https?:\/\//, '')}
            </span>
            <CopyAddress address={page} url={page} label={WORDS.copyPage} />
          </div>
          <p className="text-lv-text-2 m-0">{WORDS.pageHint}</p>
        </div>
      ) : null}
      <ul
        className="m-0 flex w-full list-none flex-col gap-3 p-0"
        data-owner-affiliates-links
      >
        {programs.map((program) => {
          const url = `${appUrl}${joinProgramPath(program.id)}`;
          return (
            <li key={program.id} className="flex min-w-0 flex-col gap-1">
              <p className="text-lv-text m-0 font-semibold">{program.name}</p>
              {program.active ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-lv-text-2 min-w-0 break-all">
                    {url.replace(/^https?:\/\//, '')}
                  </span>
                  <CopyAddress address={url} url={url} label={WORDS.copyJoin} />
                </div>
              ) : (
                <p className="text-lv-text-2 m-0">{WORDS.paused}</p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
