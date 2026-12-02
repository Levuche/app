'use client';

import { useSaaSAuth } from '@buildbase/sdk/react';
import { useEffect } from 'react';
import { setErrorUser } from '@/lib/new-relic';

/**
 * Gives New Relic the signed-in Buildbase user id, and takes it away on
 * sign-out (#168). Buildbase's own tracking passes the same id to the tags
 * it loads (GA4, Clarity) after consent, so this covers New Relic only.
 */
export function NewRelicUser() {
  const userId = useSaaSAuth().user?.id ?? null;
  useEffect(() => {
    setErrorUser(userId);
  }, [userId]);
  return null;
}
