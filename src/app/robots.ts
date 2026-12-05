import type { MetadataRoute } from 'next';
import { robotsFor } from '@/lib/robots';
import { appUrl } from '@/lib/site';

/**
 * robots.txt: the app is for signed-in creators, so nothing is crawled,
 * except the public agent files on the production app (src/lib/robots.ts).
 */
export default function robots(): MetadataRoute.Robots {
  return robotsFor(appUrl);
}
