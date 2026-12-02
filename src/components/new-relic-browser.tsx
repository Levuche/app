import Script from 'next/script';
import { newRelicBootstrap, newRelicConfig } from '@/lib/new-relic';

/**
 * New Relic Browser on every app page (#161), or nothing at all when its
 * ids aren't set. The ids are public and read at build time; see
 * src/lib/new-relic.ts for what the agent is allowed to keep.
 */
export function NewRelicBrowser() {
  const config = newRelicConfig({
    accountId: process.env.NEXT_PUBLIC_NEW_RELIC_ACCOUNT_ID,
    licenseKey: process.env.NEXT_PUBLIC_NEW_RELIC_LICENSE_KEY,
    applicationId: process.env.NEXT_PUBLIC_NEW_RELIC_APP_ID,
    region: process.env.NEXT_PUBLIC_NEW_RELIC_REGION,
  });
  if (!config) return null;
  return (
    <Script id="new-relic-browser" strategy="afterInteractive">
      {newRelicBootstrap(config)}
    </Script>
  );
}
