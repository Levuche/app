/*
 * What the Email tools screen says about each tool: where its key is, what
 * its list is called there, and the words for what went wrong. Kept apart
 * from React, the database and the calls so they have tests, and so the
 * browser can use them: nothing here holds a key.
 *
 * Where each key is was read in the tool's own help on 30 December 2026.
 */
import type { KeyProblem, Outcome } from './email-tool-calls.ts';
import { emailTool, type EmailToolId } from './email-tool-words.ts';
import type { SendState, SignupRun, StoppedFor } from './email-tools.ts';

export interface ToolHelp {
  /** What its lists are called on its own screens. */
  list: string;
  /** The same with its article: "an audience". */
  aList: string;
  /** Where to make a key, one step each. */
  steps: string[];
  /** The tool's own help on it. */
  link: string;
  /** What a key looks like, to tell it from something else copied. */
  looks: string;
  /** Something to know before connecting. */
  note?: string;
  /** Whether Levuche can have the tool ask each person to confirm. */
  canAsk: boolean;
  /** Who decides on asking people to confirm, where Levuche can't. */
  asks: string;
}

export const TOOL_HELP: Record<EmailToolId, ToolHelp> = {
  mailchimp: {
    list: 'audience',
    aList: 'an audience',
    // words-ok: API, API keys. It’s the name on Mailchimp’s own screen.
    steps: [
      'In Mailchimp, choose your profile picture, then Profile.',
      'Open Extras and choose API keys.',
      'Choose Create A Key, name it Levuche, and copy it.',
    ],
    link: 'https://mailchimp.com/help/about-api-keys/',
    looks: 'It ends in a dash and a few characters, such as -us21.',
    note: 'Mailchimp’s keys stop after a year. We email you when that happens, and you paste a new one here.',
    canAsk: true,
    asks: 'Mailchimp emails each new person a link, and they join once they press it.',
  },
  kit: {
    list: 'form',
    aList: 'a form',
    // words-ok: V4. It’s the name on Kit’s own screen.
    steps: [
      'In Kit, open Developer Settings.',
      'Under V4 Keys, choose Add a new key and name it Levuche.',
      'Copy it before you leave that screen.',
    ],
    link: 'https://help.kit.com/en/articles/9902901-kit-api-overview',
    looks: 'Take one from V4 Keys. The older kind doesn’t work here.',
    canAsk: false,
    asks: 'People you send from Levuche join as confirmed. Kit doesn’t ask them again.',
  },
  mailerlite: {
    list: 'group',
    aList: 'a group',
    // words-ok: API, token. They’re the names on MailerLite’s own screen.
    steps: [
      'In MailerLite, open Integrations, then choose Use beside MailerLite API.',
      'Choose Generate new token, name it Levuche, and allow any IP address.',
      'Copy it before you close the window.',
    ],
    link: 'https://www.mailerlite.com/help/where-to-find-the-mailerlite-api-key-groupid-and-documentation',
    looks: 'It’s a very long line of letters and numbers.',
    canAsk: false,
    asks: 'MailerLite asks people to confirm if that’s switched on in your account there.',
  },
  klaviyo: {
    list: 'list',
    aList: 'a list',
    // words-ok: API, API keys, API Key. They’re the names on Klaviyo’s own screen.
    steps: [
      'In Klaviyo, choose your company’s name at the bottom left, then Settings, then API keys.',
      'Choose Create Private API Key, name it Levuche, and pick Custom Key.',
      'Give it Read/Write Access to Lists, Profiles and Subscriptions, and Read Access to Accounts.',
      'Choose Create, then Copy Key.',
    ],
    link: 'https://help.klaviyo.com/hc/en-us/articles/7423954176283',
    looks: 'It starts with pk_.',
    canAsk: false,
    asks: 'Klaviyo asks people to confirm if your list there is set to.',
  },
  beehiiv: {
    list: 'publication',
    aList: 'a publication',
    // words-ok: API, API Key, Workspace. They’re the names on beehiiv’s own screen.
    steps: [
      'In beehiiv, open Settings, then API under Workspace Settings.',
      'Choose Create New API Key and name it Levuche.',
      'If it asks what the key may do, let it read publications and write subscriptions.',
      'Copy it before you close the window.',
    ],
    link: 'https://www.beehiiv.com/support/article/13091918395799-how-to-access-your-publication-id-or-api-keys',
    looks: 'It’s a long line of letters and numbers.',
    note: 'beehiiv asks you to prove who you are before your first key.',
    canAsk: true,
    asks: 'beehiiv emails each new person a link, and they join once they press it. Unticked, your own setting in beehiiv counts.',
  },
};

/** Why a key wasn't saved, or a check failed: what to do about it. */
export function keyWords(
  tool: EmailToolId,
  why: KeyProblem | 'no-secret' | 'gone'
): string {
  const { name } = emailTool(tool);
  switch (why) {
    case 'shape':
      return `That doesn’t look like a key from ${name}. ${TOOL_HELP[tool].looks}`;
    case 'key':
      return `${name} doesn’t know this key. Copy it again, or make a new one there.`;
    case 'access':
      return `${name} knows this key, but doesn’t let it do what’s needed. Make a new one with the steps here.`;
    case 'wait':
      return `${name} is getting too many questions at once. Wait a minute, then try again.`;
    case 'down':
      return `${name} didn’t answer. Try again in a few minutes.`;
    case 'no-secret':
      return 'We can’t keep keys safely right now, so nothing was saved. Try again later, or write to us.';
    case 'gone':
      return `${name} isn’t connected to this page any more. Reload to see what is.`;
  }
}

/** Why a connection stopped, and what puts it right. */
export function stoppedWords(tool: EmailToolId, why: StoppedFor): string {
  const { name } = emailTool(tool);
  if (why === 'list')
    return `The ${TOOL_HELP[tool].list} you picked isn’t in ${name} any more. Choose another.`;
  return why === 'access'
    ? `The key isn’t allowed to add people in ${name}. Make a new one with the steps here, and paste it.`
    : `${name} no longer accepts the key. Paste a new one.`;
}

/** How one send stands, in words. */
export function sendWords(
  tool: EmailToolId,
  state: SendState,
  outcome: Outcome | null
): string {
  const { name } = emailTool(tool);
  if (state === 'sent') return `Sent to ${name}`;
  if (state === 'left')
    return `Not added, because they had left your emails in ${name}`;
  if (state === 'gone') return 'Not sent, because the sign-up was deleted';
  if (state === 'stopped')
    return 'Not sent, because they stopped your page’s emails';
  const why =
    outcome === 'refused'
      ? `${name} didn’t take this email address`
      : outcome === 'wait'
        ? `${name} was getting too much at once`
        : `${name} didn’t answer`;
  if (state === 'failed') return `Not sent: ${why}`;
  return outcome ? `Trying again: ${why}` : 'On its way';
}

/** What came of sending one again by hand. */
export function againWords(
  tool: EmailToolId,
  run: SignupRun
): { said: string; detail: string } | { failed: string } {
  const { name } = emailTool(tool);
  if (run.sent) return { said: 'Sent', detail: `${name} took it this time.` };
  if (run.left)
    return {
      said: 'Not added',
      detail: `They had left your emails in ${name}, so they stay out.`,
    };
  return {
    failed:
      'It didn’t go through. The list says why, and we keep trying where that can help.',
  };
}

/** What came of putting all that were given up on back in line. */
export function allAgainWords(
  tool: EmailToolId,
  count: number
): { said: string; detail: string } | { failed: string } {
  const { name } = emailTool(tool);
  if (!count) return { failed: 'There’s nothing left to send again here.' };
  return {
    said:
      count === 1
        ? '1 sign-up is on its way again'
        : `${count} sign-ups are on their way again`,
    detail: `They go to ${name} a few at a time, starting in a few minutes.`,
  };
}

/** How many a tool never got, after all their tries. */
export const gaveUpWords = (tool: EmailToolId, count: number) =>
  count === 1
    ? `1 sign-up didn’t reach ${emailTool(tool).name}. We tried for about a day.`
    : `${count} sign-ups didn’t reach ${emailTool(tool).name}. We tried for about a day.`;

/** The state of a connection, as its card's chip says it. */
export type Standing =
  'needs-key' | 'pick-list' | 'not-tried' | 'working' | 'failed';

export function standingOf(connection: {
  keyAt: string;
  listId: string | null;
  stoppedFor: StoppedFor | null;
  last: { state: SendState; at: string } | null;
}): Standing {
  if (connection.stoppedFor && connection.stoppedFor !== 'list')
    return 'needs-key';
  if (connection.stoppedFor === 'list' || !connection.listId)
    return 'pick-list';
  const { last } = connection;
  // What an earlier key did says nothing about this one.
  if (!last || last.at < connection.keyAt) return 'not-tried';
  return last.state === 'sent' || last.state === 'left' ? 'working' : 'failed';
}

export const STANDING_WORDS: Record<Standing, string> = {
  'needs-key': 'Needs connecting again',
  'pick-list': 'Choose a list',
  'not-tried': 'Not tried yet',
  working: 'Working',
  failed: 'Last one failed',
};
