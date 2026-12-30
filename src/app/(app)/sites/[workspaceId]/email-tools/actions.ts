'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/buildbase';
import type { ToolList } from '@/lib/email-tool-calls';
import {
  againWords,
  allAgainWords,
  keyWords,
  TOOL_HELP,
} from '@/lib/email-tool-help';
import { sealSecret } from '@/lib/email-tool-keys';
import {
  emailTool,
  type EmailToolId,
  isEmailTool,
} from '@/lib/email-tool-words';
import { emailTools, sendSignups } from '@/lib/email-tools';
import { shownEmail } from '@/lib/guest';
import { fromForm } from '@/lib/site-action';
import { database, siteAction } from '@/lib/sites';

/*
 * The email tools a page's newsletter sign-ups go to (src/lib/email-tools.ts).
 * The owner and admins only (`connectEmailTools`), checked with Buildbase on
 * every call, whatever the page showed. A key comes in once, in saveToolKey,
 * and never goes back out: not in an answer, an error or a log.
 */

export interface ToolState {
  said?: string;
  /** Why, or what's next: a second line. */
  detail?: string;
  failed?: string;
  /** What to show now: the box for a key, the lists, or neither. */
  open?: 'key' | 'list' | null;
  /** The lists to pick from, as the tool gave them just now. */
  lists?: ToolList[];
}

const guard = {
  workspace: fromForm,
  refused: (failed: string, before: ToolState, form: FormData): ToolState => ({
    ...before,
    // The box for a key stays open, with what was pasted still in it.
    ...(form.get('press') === 'key' ? { open: 'key' as const } : {}),
    said: undefined,
    detail: undefined,
    failed,
  }),
};

type Site = { site: { id: string; workspaceId: string }; userId: string };

const idOf = (form: FormData) => String(form.get('id') ?? '').slice(0, 40);

/** Which tool the card is for: only names it in what's said. */
function toolOf(form: FormData): EmailToolId {
  const tool = form.get('tool');
  return isEmailTool(tool) ? tool : 'mailchimp';
}

const settings = () => ({ secret: sealSecret(process.env) });

const toolsOf = async ({ site }: Site) =>
  emailTools(await database(), site.id, settings());

const redraw = ({ site }: Site) =>
  revalidatePath(`/sites/${site.workspaceId}/email-tools`);

/** What to do when an account has no list yet. */
const noLists = (tool: EmailToolId) =>
  `Your ${emailTool(tool).name} account has no ${TOOL_HELP[tool].list} yet. Make one there, then look again.`;

/** Checks a key with its tool and keeps it, and asks which list to use. */
export const saveToolKey = siteAction(
  'connectEmailTools',
  guard,
  async (access: Site, _: ToolState, form: FormData): Promise<ToolState> => {
    const tool = form.get('tool');
    if (!isEmailTool(tool)) return { failed: 'Reload the page and try again.' };
    const saved = await (
      await toolsOf(access)
    ).saveKey(
      tool,
      // Longer than any key: what's cut wouldn't be one.
      String(form.get('key') ?? '').slice(0, 600),
      access.userId
    );
    if (!saved.ok) return { open: 'key', failed: keyWords(tool, saved.why) };
    redraw(access);
    const { name } = emailTool(tool);
    if (saved.kept)
      return {
        open: null,
        said: `${name} is connected again`,
        detail: 'Sign-ups that waited go to your list now.',
      };
    return {
      open: 'list',
      lists: saved.lists,
      said: 'The key works',
      detail: saved.lists.length
        ? 'Now choose where new sign-ups go.'
        : noLists(tool),
    };
  }
);

/** Asks the tool for its lists, to pick one or another. */
export const loadToolLists = siteAction(
  'connectEmailTools',
  guard,
  async (access: Site, _: ToolState, form: FormData): Promise<ToolState> => {
    const tool = toolOf(form);
    const answer = await (await toolsOf(access)).lists(idOf(form));
    if (!answer.ok) {
      redraw(access);
      return { open: null, failed: keyWords(tool, answer.why) };
    }
    return {
      open: 'list',
      lists: answer.lists,
      ...(answer.lists.length ? {} : { failed: noLists(tool) }),
    };
  }
);

/** Picks the list new sign-ups join. */
export const pickToolList = siteAction(
  'connectEmailTools',
  guard,
  async (
    access: Site,
    before: ToolState,
    form: FormData
  ): Promise<ToolState> => {
    const tool = toolOf(form);
    const { list, aList, canAsk } = TOOL_HELP[tool];
    const listId = String(form.get('list') ?? '').slice(0, 100);
    if (!listId)
      return {
        open: 'list',
        lists: before.lists,
        failed: `Choose ${aList} first.`,
      };
    const picked = await (
      await toolsOf(access)
    ).pickList(idOf(form), listId, canAsk && form.get('ask') === 'yes');
    if (!picked.ok) {
      redraw(access);
      return picked.why === 'no-list'
        ? {
            open: 'list',
            lists: picked.lists,
            failed: `That ${list} isn’t there any more. Choose another.`,
          }
        : { open: null, failed: keyWords(tool, picked.why) };
    }
    redraw(access);
    return {
      open: null,
      said: `New sign-ups go to ${picked.list.name}`,
      detail: 'It counts from now on.',
    };
  }
);

/** Asks the tool if the connection works. Adds nobody. */
export const checkTool = siteAction(
  'connectEmailTools',
  guard,
  async (access: Site, _: ToolState, form: FormData): Promise<ToolState> => {
    const tool = toolOf(form);
    const { name } = emailTool(tool);
    const answer = await (await toolsOf(access)).check(idOf(form));
    redraw(access);
    if (answer.ok)
      return {
        open: null,
        said: `${name} answers, and your ${TOOL_HELP[tool].list} is there.`,
        detail: 'To see one arrive, choose Add my email.',
      };
    return {
      open: null,
      failed:
        answer.why === 'list'
          ? `The ${TOOL_HELP[tool].list} you picked isn’t in ${name} any more. Choose another.`
          : keyWords(tool, answer.why),
    };
  }
);

/** Adds the address of whoever presses it, to see one arrive. */
export const addMyEmail = siteAction(
  'connectEmailTools',
  guard,
  async (access: Site, _: ToolState, form: FormData): Promise<ToolState> => {
    const tool = toolOf(form);
    const { name } = emailTool(tool);
    const { list } = TOOL_HELP[tool];
    // Their own account's address: never one the form gives.
    const email = shownEmail(await requireUser());
    if (!email)
      return { open: null, failed: 'Your account has no email address yet.' };
    const outcome = await (await toolsOf(access)).addMe(idOf(form), email);
    redraw(access);
    switch (outcome) {
      case 'added':
        return {
          open: null,
          said: `It works: ${name} has ${email}.`,
          detail: `Look for it in your ${list}. If you’re asked to confirm, check your inbox.`,
        };
      case 'left':
        return {
          open: null,
          failed: `${name} says ${email} has left your emails, so it isn’t added again. The connection works.`,
        };
      case 'refused':
        return { open: null, failed: `${name} doesn’t take ${email}.` };
      case 'wait':
      case 'down':
        return {
          open: null,
          failed: `${name} is busy or didn’t answer. Try again in a few minutes.`,
        };
      case 'list':
        return {
          open: null,
          failed: `The ${list} you picked isn’t in ${name} any more. Choose another.`,
        };
      default:
        return { open: null, failed: keyWords(tool, outcome) };
    }
  }
);

/** Deletes the key and what was still to be sent. */
export const disconnectTool = siteAction(
  'connectEmailTools',
  guard,
  async (access: Site, _: ToolState, form: FormData): Promise<ToolState> => {
    const { name } = emailTool(toolOf(form));
    const gone = await (await toolsOf(access)).disconnect(idOf(form));
    redraw(access);
    return {
      open: null,
      said: `${name} is disconnected`,
      detail: gone
        ? 'Its key is deleted, and no more sign-ups go there.'
        : 'It was already gone.',
    };
  }
);

/** Sends one that was given up on again. */
export const sendSignupAgain = siteAction(
  'connectEmailTools',
  guard,
  async (access: Site, _: ToolState, form: FormData): Promise<ToolState> => {
    const id = idOf(form);
    if (!(await (await toolsOf(access)).again(id)))
      return { failed: 'There’s nothing left to send again here.' };
    const run = await sendSignups(await database(), settings(), { ids: [id] });
    redraw(access);
    return againWords(toolOf(form), run);
  }
);

/** Puts all of a tool's that were given up on back in line. */
export const sendAllAgain = siteAction(
  'connectEmailTools',
  guard,
  async (access: Site, _: ToolState, form: FormData): Promise<ToolState> => {
    const count = await (await toolsOf(access)).againAll(idOf(form));
    redraw(access);
    // The timer sends them: a long day's worth takes longer than a press may.
    return { open: null, ...allAgainWords(toolOf(form), count) };
  }
);
