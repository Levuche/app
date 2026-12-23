'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BagIcon,
  CardIcon,
  ChartIcon,
  BulletListIcon,
  CheckIcon,
  LockIcon,
  PagesIcon,
  StoreIcon,
  UserIcon,
  UsersIcon,
} from '@/components/app-icons';
import { SubMenu } from '@/components/app-ui/sub-menu';
import {
  sellingTabAt,
  sellingTabPath,
  type SellingTab,
} from '@/lib/selling/tabs';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';

const AREA = CREATOR_SELLING_WORDS.area;

const ICONS: Record<SellingTab, React.ReactNode> = {
  overview: <ChartIcon />,
  products: <StoreIcon />,
  orders: <BagIcon />,
  affiliates: <UsersIcon />,
  payouts: <CardIcon />,
  documents: <PagesIcon />,
  details: <UserIcon />,
  bank: <LockIcon />,
  tax: <BulletListIcon />,
  setup: <CheckIcon />,
};

/** The sub-menu's groups (#1065): the screens, then setting up. */
const GROUPS: { title: string; tabs: SellingTab[] }[] = [
  {
    title: AREA.groups.selling,
    tabs: [
      'overview',
      'products',
      'orders',
      'affiliates',
      'payouts',
      'documents',
    ],
  },
  { title: AREA.groups.setUp, tabs: ['setup', 'details', 'bank', 'tax'] },
];

/**
 * Selling's own menu (#1065), as Settings' is: docked beside the screen
 * from 1024 px, and a row of links that scrolls sideways above it on
 * smaller screens. The screen open now is lit.
 */
export function SellingMenu({
  workspaceId,
  affiliates,
}: {
  workspaceId: string;
  /** Page owners' own affiliate programs are switched on (app#1018). */
  affiliates: boolean;
}) {
  const current = sellingTabAt(usePathname() ?? '');
  const groups = GROUPS.map((group) => ({
    title: group.title,
    items: group.tabs
      .filter((tab) => affiliates || tab !== 'affiliates')
      .map((tab) => ({
        key: tab,
        label: AREA.screens[tab].name,
        href: sellingTabPath(workspaceId, tab),
        icon: ICONS[tab],
      })),
  }));
  return (
    <>
      <SubMenu
        label={AREA.menuLabel}
        data-selling-menu
        className="w-app-sidebar hidden shrink-0 self-stretch lg:flex"
        current={current}
        groups={groups}
      />
      <nav
        aria-label={AREA.menuLabel}
        data-selling-menu-phone
        className="border-lv-line bg-lv-surface overflow-x-auto border-b px-2 lg:hidden"
      >
        <ul className="m-0 flex min-w-max list-none gap-1 p-0">
          {groups
            .flatMap((group) => group.items)
            .map((item) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  aria-current={current === item.key ? 'page' : undefined}
                  data-sub-menu-item={item.key}
                  className="text-lv-text-2 hover:text-lv-text aria-[current=page]:border-lv-brand aria-[current=page]:text-lv-text text-app-label inline-flex min-h-11 items-center border-b-2 border-transparent px-3 font-semibold no-underline"
                >
                  {item.label}
                </Link>
              </li>
            ))}
        </ul>
      </nav>
    </>
  );
}
