'use client';

import { useState, type ReactNode } from 'react';

/**
 * What's inside something folded or closed (a list item, a group, a sheet).
 * It isn't drawn until it's first opened, and once closed again it stays
 * exactly as it was left, so what was typed or picked in it is kept but
 * typing elsewhere doesn't draw it again.
 */
export function WhileOpen({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  const [kept, setKept] = useState<ReactNode>(open ? children : null);
  if (open && kept !== children) setKept(children);
  return open ? children : kept;
}
