import type { NextConfig } from 'next';
import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare';
import { securityHeaders } from './src/lib/csp.ts';

const nextConfig: NextConfig = {
  // No `x-powered-by: Next.js` header.
  poweredByHeader: false,
  // Browser source maps only for New Relic (#165): the deploy job sends them
  // and deletes them before deploying (scripts/new-relic-sourcemaps.mjs).
  productionBrowserSourceMaps: Boolean(
    process.env.NEW_RELIC_USER_API_KEY?.trim()
  ),
  // @levuche/kit and @levuche/ui ship TypeScript source
  // (github.com/Levuche/kit, github.com/Levuche/ui).
  transpilePackages: ['@levuche/kit', '@levuche/ui'],
  turbopack: {
    rules: {
      // The help guides (docs/help/*.md) come into the build as plain text,
      // so the Worker carries them and never reads a file at run time.
      // src/lib/help.ts reads them; nothing in them is drawn as HTML.
      '*.md': { type: 'text' },
    },
  },
  experimental: {
    // unauthorized() and src/app/unauthorized.tsx: a signed-out visitor gets
    // the sign-in screen, with a 401, in place of anything a page renders
    // (src/lib/buildbase.ts, requireUser).
    authInterrupts: true,
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders(process.env) },
      // Private draft previews (#21): never indexed or kept by a cache.
      {
        source: '/draft/:token',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Cache-Control', value: 'private, no-store' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
    ];
  },
};

export default nextConfig;

// Gives `next dev` the Cloudflare bindings from wrangler.jsonc.
initOpenNextCloudflareForDev();
