'use client';

import { useItemTypes } from '@buildbase/sdk/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import {
  BagIcon,
  CalendarIcon,
  CardIcon,
  ChartIcon,
  BulletListIcon,
  ChatIcon,
  CheckIcon,
  LockIcon,
  PagesIcon,
  PencilIcon,
  PlayIcon,
  StarIcon,
  StoreIcon,
  TagIcon,
  TruckIcon,
  UserIcon,
  UsersIcon,
} from '@/components/app-icons';
import { CountBadge } from '@/components/app-ui/status';
import { SubMenu } from '@/components/app-ui/sub-menu';
import {
  sellingTabAt,
  sellingTabPath,
  type SellingTab,
} from '@/lib/selling/tabs';
import { MEMBERSHIP_TYPE } from '@/lib/selling/memberships';
import { SERVICE_TYPE } from '@/lib/selling/services';
import { SHIPPED_TYPE } from '@/lib/selling/shipped';
import { CALL_TYPE } from '@/lib/selling/calls';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { useFansWaiting } from './affiliates/use-fans';

const AREA = CREATOR_SELLING_WORDS.area;

const ICONS: Record<SellingTab, React.ReactNode> = {
  overview: <ChartIcon />,
  products: <StoreIcon />,
  courses: <PlayIcon />,
  codes: <TagIcon />,
  orders: <BagIcon />,
  requests: <PencilIcon />,
  bookings: <CalendarIcon />,
  members: <StarIcon />,
  emails: <ChatIcon />,
  affiliates: <UsersIcon />,
  payouts: <CardIcon />,
  documents: <PagesIcon />,
  details: <UserIcon />,
  bank: <LockIcon />,
  tax: <BulletListIcon />,
  shipping: <TruckIcon />,
  setup: <CheckIcon />,
};

/** The sub-menu's groups (#1065): the screens, then setting up. */
const GROUPS: { title: string; tabs: SellingTab[] }[] = [
  {
    title: AREA.groups.selling,
    tabs: [
      'overview',
      'products',
      'courses',
      'codes',
      'orders',
      'requests',
      'bookings',
      'members',
      'emails',
      'affiliates',
      'payouts',
      'documents',
    ],
  },
  {
    title: AREA.groups.setUp,
    tabs: ['setup', 'details', 'bank', 'tax', 'shipping'],
  },
];

/**
 * Selling's own menu (#1065), as Settings' is: docked beside the screen
 * from 1024 px, and a row of links that scrolls sideways above it on
 * smaller screens. The screen open now is lit. Shipping (#349), Bookings
 * (#372), Members (#386) and Requests (#395) show only where pages can sell them, once
 * Buildbase has the type, as New shipped product, New call and New service do. Emails shows only
 * where the deploy has it on (`emails`, #279), as Discount codes (`codes`,
 * #263) and Courses (`courses`).
 */
export function SellingMenu({
  workspaceId,
  emails,
  codes,
  courses,
  affiliates,
}: {
  workspaceId: string;
  emails: boolean;
  /** Discount codes are switched on (#263). */
  codes: boolean;
  /** Courses are switched on (`COURSES`). */
  courses: boolean;
  /** Page owners' own affiliate programs are switched on (app#1018). */
  affiliates: boolean;
}) {
  const current = sellingTabAt(usePathname() ?? '');
  const { itemTypes } = useItemTypes();
  const ships =
    current === 'shipping' || itemTypes.some((one) => one.key === SHIPPED_TYPE);
  const calls =
    current === 'bookings' || itemTypes.some((one) => one.key === CALL_TYPE);
  const services =
    current === 'requests' || itemTypes.some((one) => one.key === SERVICE_TYPE);
  const memberships =
    current === 'members' ||
    itemTypes.some((one) => one.key === MEMBERSHIP_TYPE);
  const waiting = useFansWaiting(workspaceId, affiliates);
  // On a phone the row scrolls sideways: bring the screen open now into it.
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const tab = row.current?.querySelector<HTMLElement>('[aria-current=page]');
    if (!row.current || !tab) return;
    const box = row.current.getBoundingClientRect();
    const at = tab.getBoundingClientRect();
    row.current.scrollLeft += at.left - box.left - (box.width - at.width) / 2;
  }, [current]);
  const groups = GROUPS.map((group) => ({
    title: group.title,
    items: group.tabs
      .filter((tab) => tab !== 'shipping' || ships)
      .filter((tab) => tab !== 'bookings' || calls)
      .filter((tab) => tab !== 'requests' || services)
      .filter((tab) => tab !== 'members' || memberships)
      .filter((tab) => emails || tab !== 'emails')
      .filter((tab) => codes || tab !== 'codes')
      .filter((tab) => courses || tab !== 'courses')
      .filter((tab) => affiliates || tab !== 'affiliates')
      .map((tab) => ({
        key: tab,
        label: AREA.screens[tab].name,
        href: sellingTabPath(workspaceId, tab),
        icon: ICONS[tab],
        ...(tab === 'affiliates'
          ? { count: { count: waiting, words: AREA.affiliates.waiting } }
          : {}),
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
        ref={row}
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
                  className="text-lv-text-2 hover:text-lv-text aria-[current=page]:border-lv-brand aria-[current=page]:text-lv-text text-app-label inline-flex min-h-11 items-center gap-1.5 border-b-2 border-transparent px-3 font-semibold no-underline"
                >
                  {item.label}
                  {item.count?.count ? <CountBadge {...item.count} /> : null}
                </Link>
              </li>
            ))}
        </ul>
      </nav>
    </>
  );
}
