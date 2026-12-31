'use server';

import { revalidatePath } from 'next/cache';
import { domainStore } from '@/lib/domain-store';
import { domainState } from '@/lib/domains';
import {
  isToolName,
  pageTools,
  readToolId,
  type ToolName,
  toolIdProblem,
  TOOLS,
} from '@/lib/page-tools';
import { fromForm } from '@/lib/site-action';
import { database, siteAction } from '@/lib/sites';

/*
 * The tools on a page (src/lib/page-tools.ts). The owner and admins only
 * (`pageTools`), checked with Buildbase on every call, whatever the page
 * showed. What's pasted is only read for its ID: the rest is thrown away.
 */

export interface ToolState {
  /** What's in the box when it failed. */
  value?: string;
  said?: string;
  /** What's next: a second line. */
  detail?: string;
  failed?: string;
  /** Which part of the form to fix. */
  fix?: 'value' | 'sure';
}

type Site = { site: { id: string; workspaceId: string }; userId: string };

const NOT_THERE =
  'That tool isn’t on this page any more. Reload to see what is.';

const typed = (form: FormData) =>
  String(form.get('value') ?? '').slice(0, 10_000);

const guard = {
  workspace: fromForm,
  refused: (failed: string, _: ToolState, form: FormData): ToolState => ({
    value: typed(form),
    failed,
  }),
};

const toolOf = (form: FormData): ToolName | null => {
  const tool = form.get('tool');
  return isToolName(tool) ? tool : null;
};

const redraw = ({ site }: Site) =>
  revalidatePath(`/sites/${site.workspaceId}/tools`);

/**
 * When a tool that's on starts: visitors get it on the page's own domain
 * only, so without a ready one the message never says that it counts.
 */
async function whenItStarts({ site }: Site) {
  const domain = await domainStore(await database(), site.id).get();
  return domain && domainState(domain) === 'live'
    ? 'It counts from the next visit. No need to publish.'
    : 'It starts once your own domain is ready. Until then, try it with a test link.';
}

/** Keeps a tool's ID and turns it on. */
export const saveTool = siteAction(
  'pageTools',
  guard,
  async (access: Site, _: ToolState, form: FormData): Promise<ToolState> => {
    const tool = toolOf(form);
    if (!tool) return { failed: NOT_THERE };
    const value = typed(form);
    const id = readToolId(tool, value);
    if (!id) return { value, fix: 'value', failed: toolIdProblem(tool, value) };
    if (TOOLS[tool].sure && form.get('sure') !== 'yes')
      return { value: id, fix: 'sure', failed: 'Tick this to turn it on.' };
    const store = pageTools(await database(), access.site.id);
    const what = await store.save(tool, id, access.userId);
    redraw(access);
    const { name } = TOOLS[tool];
    if (what === 'same')
      return {
        said: `${name} already has this ID`,
        detail: 'Nothing changed.',
      };
    if (what === 'added')
      return {
        said: `${name} is on`,
        detail: await whenItStarts(access),
      };
    const on = (await store.list()).find((one) => one.tool === tool)?.on;
    return {
      said: 'ID changed',
      detail: on
        ? await whenItStarts(access)
        : `${name} is still off. Turn it on when you’re ready.`,
    };
  }
);

/** Turns a tool on or off, and keeps its ID. */
export const turnTool = siteAction(
  'pageTools',
  guard,
  async (access: Site, _: ToolState, form: FormData): Promise<ToolState> => {
    const tool = toolOf(form);
    if (!tool) return { failed: NOT_THERE };
    const on = form.get('on') === 'yes';
    const store = pageTools(await database(), access.site.id);
    if (!(await store.turn(tool, on, access.userId)))
      return { failed: NOT_THERE };
    redraw(access);
    return {
      said: `${TOOLS[tool].name} is ${on ? 'on' : 'off'}`,
      detail: on
        ? await whenItStarts(access)
        : 'Your page no longer loads it. Its ID is kept.',
    };
  }
);

/** Takes a tool off the page and forgets its ID. */
export const removeTool = siteAction(
  'pageTools',
  guard,
  async (access: Site, _: ToolState, form: FormData): Promise<ToolState> => {
    const tool = toolOf(form);
    if (!tool) return { failed: NOT_THERE };
    const store = pageTools(await database(), access.site.id);
    const gone = await store.remove(tool, access.userId);
    redraw(access);
    return {
      said: `${TOOLS[tool].name} removed`,
      detail: gone
        ? 'What it has already counted stays in your account there.'
        : 'It was already gone.',
    };
  }
);

/** Makes the page's test link, for a day; the one before stops. */
export const makeTestLink = siteAction(
  'pageTools',
  guard,
  async (access: Site, _: ToolState, _form: FormData): Promise<ToolState> => {
    const store = pageTools(await database(), access.site.id);
    const { tools, all } = await store.stops();
    const on = (await store.list()).some(
      (one) => one.on && !all && !tools.includes(one.tool)
    );
    if (!on) return { failed: 'Turn on a tool first, then make a test link.' };
    await store.makeTest(access.userId);
    redraw(access);
    return {
      said: 'Your test link is ready',
      detail: 'Open it to see your tools working. It works for a day.',
    };
  }
);

/** Stops the page's test link at once. */
export const stopTestLink = siteAction(
  'pageTools',
  guard,
  async (access: Site, _: ToolState, _form: FormData): Promise<ToolState> => {
    await pageTools(await database(), access.site.id).endTest();
    redraw(access);
    return { said: 'Test link stopped', detail: 'Nobody can open it now.' };
  }
);

/** Counts a page that wants tools without its own domain. */
export const wishForTools = siteAction(
  'pageTools',
  guard,
  async (access: Site, _: ToolState, _form: FormData): Promise<ToolState> => {
    await pageTools(await database(), access.site.id).wish(access.userId);
    redraw(access);
    return { said: 'Thanks, we’ve noted it' };
  }
);
