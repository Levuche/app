import type { DiscoverySite } from './agent-discovery';
import { agentsOn } from './buildbase-config';
import { appUrl, websiteUrl } from './site';

/** This copy of the app, for the agent discovery documents. */
export const discoverySite: DiscoverySite = {
  appUrl,
  websiteUrl,
  helpGuide: agentsOn,
};
