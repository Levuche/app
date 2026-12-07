'use client';

import { usePathname } from 'next/navigation';
import { isPrivatePath } from '@/lib/private-paths';

/**
 * Its children everywhere but the private preview link and a showcase's
 * share link (src/lib/private-paths.ts), which load nothing that tracks or
 * reports a visitor.
 */
export function NotOnPrivatePages({ children }: { children: React.ReactNode }) {
  return isPrivatePath(usePathname()) ? null : children;
}
