import type { Metadata } from 'next';
import { TableFilters, type TableFilter } from '@/components/data-table';
import { currentSessionId } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { readAllMembers } from '@/lib/selling';
import { membershipPresses, soldTiers } from '@/lib/selling/member-tiers';
import {
  MEMBER_GROUPS,
  memberRow,
  membersShown,
} from '@/lib/selling/members-list';
import { ORDERS_READ_MAX } from '@/lib/selling/orders-view';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { database, getSite } from '@/lib/sites';
import { readTableQuery } from '@/lib/table';
import { SellingFrame, SetupPending, sellingScreen } from '../screen';
import { MembersTable } from './members-table';

const AREA = CREATOR_SELLING_WORDS.area;
const WORDS = CREATOR_SELLING_WORDS.members;

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `${AREA.screens.members.name}: ${site.name}` };
}

/**
 * Selling > Members (#386): who pays for the page's memberships, how each
 * stands and when they pay next, to end one. For the owner and admins
 * (`seeSales`, checked by sellingScreen); ending needs `sell`, and Buildbase
 * checks both again. A page that can't sell now still shows its members:
 * they go on paying.
 */
export default async function SellingMembers({ params, searchParams }: Props) {
  const { workspaceId } = await params;
  const { access, start, pending } = await sellingScreen(workspaceId);
  const sold = soldTiers(
    await membershipPresses(await database(), access.site.id)
  );
  if (pending && start && !sold.tiers.length)
    return (
      <SellingFrame tab="members" workspaceId={workspaceId} start={start}>
        <SetupPending workspaceId={workspaceId} tab="members" start={start} />
      </SellingFrame>
    );
  const base = `/sites/${workspaceId}/selling/members`;
  const query = readTableQuery(await searchParams);
  const read = sold.tiers.length
    ? await readAllMembers({
        serverUrl: buildbase.serverUrl,
        sessionId: await currentSessionId(),
        workspaceId,
        max: ORDERS_READ_MAX,
      }).catch((error: unknown) => {
        console.error(
          'selling members: read',
          error instanceof Error ? error.name : 'unknown'
        );
        return null;
      })
    : { members: [], more: false };
  const all = (read?.members ?? [])
    .map((one) => memberRow(one, sold))
    .filter((row) => row !== null);
  const shown = membersShown(all, query.state);
  const filters: TableFilter[] = [
    { key: '', label: WORDS.all, count: all.length },
    ...MEMBER_GROUPS.map((group) => ({
      key: group,
      label: WORDS.groups[group],
      count: shown.counts[group],
    })),
  ];
  return (
    <SellingFrame tab="members" workspaceId={workspaceId} start={start}>
      <MembersTable
        workspaceId={workspaceId}
        canEnd={access.allows('sell')}
        rows={shown.rows}
        empty={!read ? 'error' : !all.length ? 'first-use' : 'no-results'}
        base={base}
        toolbar={
          <TableFilters
            base={base}
            query={{ ...query, state: shown.group, page: 1 }}
            filters={filters}
            label={WORDS.filtersLabel}
          />
        }
        footer={
          read?.more ? (
            <p className="text-lv-text-2 text-app-small m-0">
              {WORDS.more(read.members.length)}
            </p>
          ) : null
        }
      />
    </SellingFrame>
  );
}
