// Page stats for agents (#463, docs/ANALYTICS.md): the same totals and
// lists as the Stats tab (#461), read through the same reader (#460). An
// agent sees what its person sees: anyone on the page's team, through
// siteAccess. Read-only; only daily totals, never a single visit.
import { defineMcpTool, McpToolError } from '@buildbase/sdk/mcp';
import {
  isRange,
  type Count,
  type Range,
  type ReaderConfig,
  statsZone,
  type StatsReport,
  UTC,
  visitsOf,
} from '../page-stats.ts';
import { readStats } from '../page-stats-rollup.ts';
import { isZone } from '../selling/calls.ts';
import {
  channelName,
  clickRate,
  DEVICE_NAMES,
  pageName,
  sectionName,
  STATS_WORDS,
  targetName,
} from '../stats-words.ts';
import {
  type AgentContext,
  inputOf,
  openSite,
  SCOPES,
  siteIdInput,
} from './tools.ts';
import { describeTool } from './tool-words.ts';

/** How many of each list an agent gets: the Stats tab's first ten, and more. */
const TOP = 20;

/** The reader's settings: a stand-in in tests, else the Worker's own. */
async function readerOf(ctx: { custom: AgentContext }): Promise<ReaderConfig> {
  if (ctx.custom.stats) return ctx.custom.stats;
  const { statsReader } = await import('../page-stats-env.ts');
  return statsReader();
}

const counts = (rows: Count[], name: (value: string) => string = (v) => v) =>
  rows.slice(0, TOP).map((row) => ({
    value: row.value,
    name: name(row.value),
    count: row.count,
  }));

/** The report as an agent reads it: plain names next to each raw value. */
export function statsAnswer(report: StatsReport) {
  const clicks = report.totals.links + report.totals.clicks;
  return {
    range: report.range,
    time_zone: report.zone,
    from: report.from,
    to: report.days.at(-1)?.day ?? report.to,
    totals: {
      views: report.totals.views,
      visits: visitsOf(report).now,
      link_clicks: clicks,
      click_rate: clickRate(clicks, visitsOf(report).now),
    },
    before: {
      views: report.previous.views,
      visits: visitsOf(report).before,
      link_clicks: report.previous.links + report.previous.clicks,
    },
    own_visits: report.self,
    by_day:
      report.range === 365
        ? undefined
        : report.days.map((day) => ({
            day: day.day,
            views: day.views,
            link_clicks: day.links + day.clicks,
          })),
    channels: counts(report.channels, channelName),
    referring_sites: counts(report.referrers),
    campaigns: report.campaigns.slice(0, TOP).map((one) => ({
      source: one.source || null,
      medium: one.medium || null,
      campaign: one.campaign || null,
      count: one.count,
    })),
    pages: counts(report.pages, pageName),
    countries: counts(report.countries),
    devices: counts(report.devices, (v) => DEVICE_NAMES[v] ?? v),
    links: report.links.slice(0, TOP).map((one) => ({
      label: one.label || null,
      section: sectionName(one.blockType),
      ...(one.page && report.pages.length > 1 ? { page: one.page } : {}),
      goes_to: targetName(one.targetHost, one.targetPath),
      clicks: one.count,
    })),
    short_links: report.shortLinks.slice(0, TOP).map((one) => ({
      name: one.name,
      clicks: one.count,
      from: counts(one.channels, channelName),
    })),
    estimates: report.sampled,
  };
}

export const getPageStats = defineMcpTool<never, AgentContext>({
  name: 'get_page_stats',
  title: 'Get page stats',
  description: describeTool(
    'Shows how many people visited a site, where they came from and what they clicked. It never says who a visitor is.',
    'reads',
    `for the last 7, 30 or 90 days or 12 months, as the Stats tab: views (pages opened), visits (views that didn’t come from another page of the site), link clicks and click rate (clicks per visit) with the same length of time before, views by day, where visitors came from (channels such as instagram or search, referring sites, campaigns from utm tags), pages, countries, devices, the links pressed most and each short link’s clicks by source. Own visits are counted apart. Only daily totals. ${STATS_WORDS.explainer} What visitors wrote in forms is in list_form_answers, and where each short link goes in list_short_links.`
  ),
  inputSchema: {
    type: 'object',
    properties: {
      site_id: siteIdInput,
      range: {
        type: 'integer',
        enum: [7, 30, 90, 365],
        description: 'Days: 7, 30 or 90, or 365 for 12 months. 30 if left out.',
      },
      time_zone: {
        type: 'string',
        maxLength: 64,
        description:
          'The person’s time zone, such as Europe/London, so days start at their midnight. UTC if left out, and always for 12 months.',
      },
    },
    required: ['site_id'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  requiredScopes: [SCOPES.read],
  async execute(input, ctx) {
    const { site_id, range, time_zone } = inputOf(input, [
      'site_id',
      'range',
      'time_zone',
    ]);
    if (range !== undefined && !isRange(range))
      throw new McpToolError('range is 7, 30, 90 or 365.', {
        code: 'invalid_arguments',
      });
    if (time_zone !== undefined && !isZone(time_zone))
      throw new McpToolError(
        'time_zone is a time zone’s name, such as Europe/London.',
        { code: 'invalid_arguments' }
      );
    const { site } = await openSite(ctx, site_id);
    const answer = await readStats(
      await readerOf(ctx),
      ctx.custom.db,
      site.id,
      (range ?? 30) as Range,
      undefined,
      undefined,
      time_zone === undefined ? UTC : statsZone(time_zone)
    );
    if (!answer.ok)
      throw new McpToolError(
        `${STATS_WORDS.unavailable} Try again in a few minutes.`,
        { code: 'not_now' }
      );
    return {
      site_id,
      ...statsAnswer(answer.report),
      ...(answer.history
        ? {
            note: `${STATS_WORDS.history} Try again in a few minutes for today.`,
          }
        : {}),
    };
  },
});

export const statsTools = [getPageStats];
