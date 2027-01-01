// Every way into the app that changes something says what a guest may do
// (#1276). An action on a page goes through siteAction, whose answer for a
// guest is GUEST_RULES's row for that permission; anything else is listed
// here with how it treats a guest. A new action, or a new route that takes
// a POST, fails this test until it's decided; on dev's own push it only
// warns (../test/undecided.ts). Read from the code, as the actions need a
// real request. Run with `npm test`.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { GUEST_RULES } from './guest.ts';
import { ACTIONS } from './permissions.ts';
import { undecided } from '../test/undecided.ts';

const app = fileURLToPath(new URL('../app', import.meta.url));

/**
 * How an entry outside siteAction treats a guest:
 * - `email`: refuses them until they give an email, in its own file
 * - `may`: a guest may, as it stays on their own draft or account
 * - `team`: the Levuche team only, which no guest is on
 * - `public`: takes no account at all, or proves itself another way
 */
type How = 'email' | 'may' | 'team' | 'public';

const ENTRIES: Record<string, How> = {
  '(app)/(main)/affiliates/actions.ts affiliateJoined': 'email',
  '(app)/(main)/agents/actions.ts saveAgentSettings': 'email',
  // A guest's buy or invitation goes to the email step (agentRequestNeedsEmail).
  '(app)/(main)/agents/requests/[id]/actions.ts confirmAgentRequest': 'email',
  '(app)/(main)/agents/requests/[id]/actions.ts declineAgentRequest': 'may',
  '(app)/(main)/claim/actions.ts claimShowcase': 'email',
  '(app)/(main)/new/actions.ts createSite': 'may',
  '(app)/(main)/new/actions.ts quickCopy': 'may',
  '(app)/sites/[workspaceId]/leave-actions.ts leavePage': 'may',
  'affiliates/join/[programId]/actions.ts joinProgram': 'email',
  // The code from their own email, not an account.
  'confirm-news/[code]/actions.ts confirmNow': 'public',
  'report/[handle]/actions.ts sendReport': 'public',
  'stop-emails/[code]/actions.ts stopNow': 'public',
};

/** An action on a page that lets a guest through where its row says wait. */
const MAY_ANYWAY: Record<string, string> = {
  'answers/actions.ts deleteAnswers': 'manageAudience',
  'answers/actions.ts keepAnswersFor': 'manageAudience',
  'publish/actions.ts setPreviewLink': 'publish',
};

const files = readdirSync(app, { recursive: true, encoding: 'utf8' })
  .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path))
  .sort();
const read = (path: string) => readFileSync(join(app, path), 'utf8');

/** Each exported server action, with the code up to the next one. */
function actionsOf(path: string) {
  const code = read(path);
  const starts = [...code.matchAll(/^export (?:async function|const) (\w+)/gm)];
  return starts.map((start, i) => ({
    name: start[1],
    code: code.slice(start.index, starts[i + 1]?.index),
  }));
}

const actionFiles = files.filter((path) =>
  /^\s*(?:\/\/.*\n|\/\*[\s\S]*?\*\/\s*)*['"]use server['"]/.test(read(path))
);

/** `siteAction('edit', …)` and `deletedSiteAction('delete', …)`. */
const GUARDED = /= (?:s|deletedS)iteAction\(\s*'(\w+)'/;

test('every action on a page asks GUEST_RULES, and says so when it lets a guest through', () => {
  let guarded = 0;
  const anyway: Record<string, string> = {};
  for (const path of actionFiles)
    for (const { name, code } of actionsOf(path)) {
      const action = GUARDED.exec(code)?.[1];
      if (!action) continue;
      guarded += 1;
      assert.ok(action in ACTIONS, `${path} ${name}: ${action}`);
      const waits = GUEST_RULES[action as keyof typeof ACTIONS] !== null;
      if (waits && /guest: 'may'/.test(code))
        anyway[`${path.split('[workspaceId]/')[1]} ${name}`] = action;
    }
  assert.ok(guarded > 50, `${guarded} guarded actions`);
  for (const [entry, action] of Object.entries(MAY_ANYWAY))
    assert.equal(anyway[entry], action, entry);
  // Selling's own screens read with it; anything else is decided above.
  for (const entry of Object.keys(anyway))
    assert.ok(
      entry in MAY_ANYWAY || anyway[entry] === 'sell',
      `${entry} lets a guest through: decide it in MAY_ANYWAY`
    );
});

test('every other server action is decided for a guest', () => {
  const seen: string[] = [];
  for (const path of actionFiles)
    for (const { name, code } of actionsOf(path)) {
      if (GUARDED.test(code)) continue;
      if (path.startsWith('(app)/(main)/staff/')) {
        assert.match(read(path), /Staff\(/, `${path} checks the team`);
        continue;
      }
      const entry = `${path} ${name}`;
      seen.push(entry);
      if (ENTRIES[entry] === 'email')
        assert.match(
          code + read(path),
          /isGuest\(|agentRequestNeedsEmail\(/,
          `${entry} refuses a guest`
        );
    }
  undecided([
    ...seen
      .filter((entry) => !(entry in ENTRIES))
      .map((entry) => `${entry}: say in ENTRIES what a guest may do`),
    ...Object.keys(ENTRIES)
      .filter((entry) => !seen.includes(entry))
      .map((entry) => `${entry} is gone: take it out of ENTRIES`),
  ]);
});

/** Routes that change something, and how each treats a guest. */
const ROUTES: Record<string, How> = {
  '(app)/sites/[workspaceId]/preview/route.ts': 'may',
  'api/agent/token/revoke/route.ts': 'public',
  'api/agent/token/route.ts': 'email',
  'api/auth/signout/route.ts': 'may',
  'api/auth/token/route.ts': 'public',
  'api/csp-report/route.ts': 'public',
  'api/font-uploads/[token]/route.ts': 'may',
  // A showcase's share link, not an account.
  'api/showcase/bring-back/route.ts': 'public',
  'api/showcase/claim/route.ts': 'public',
  'api/showcase/not-now/route.ts': 'public',
  'api/showcase/remove/route.ts': 'public',
  'api/showcase/undo/route.ts': 'team',
  'api/sites/[workspaceId]/fonts/route.ts': 'may',
  // Only a page somebody sells from, which a guest's never is.
  'api/sites/[workspaceId]/courses/media/[mediaId]/route.ts': 'may',
  'api/sites/[workspaceId]/courses/media/route.ts': 'may',
  'api/sites/[workspaceId]/fonts/uploads/[uploadId]/route.ts': 'may',
  'api/sites/[workspaceId]/fonts/uploads/route.ts': 'may',
  'api/sites/[workspaceId]/link-card/route.ts': 'may',
  'api/sites/[workspaceId]/read-section/route.ts': 'may',
  'api/sites/[workspaceId]/requests/[orderId]/route.ts': 'email',
  'api/sites/[workspaceId]/sale-card/route.ts': 'email',
  'api/sites/[workspaceId]/share-link/route.ts': 'may',
  'api/uploads/[token]/route.ts': 'may',
  'api/webhooks/buildbase/route.ts': 'public',
  // The video host's, signed.
  'api/webhooks/video/route.ts': 'public',
  // An agent's sign-in, which a guest never gets (api/agent/token).
  'mcp/[[...card]]/route.ts': 'email',
  // The Levuche team's own agents: a guest is never on the team (isStaff).
  'mcp-team/route.ts': 'team',
  // A mailbox's unsubscribe button: the code in the link, not an account.
  'stop-emails/[code]/now/route.ts': 'public',
};

test('every route that takes a change is decided for a guest', () => {
  const changing = files.filter(
    (path) =>
      // The Levuche team's own (staff-api.ts), which no guest is on.
      !path.startsWith('api/staff/') &&
      /(^|\/)route\.tsx?$/.test(path) &&
      /export (?:async function|const) (?:POST|PUT|PATCH|DELETE)\b/.test(
        read(path)
      )
  );
  undecided([
    ...changing
      .filter((path) => !(path in ROUTES))
      .map((path) => `${path}: say in ROUTES what a guest may do`),
    ...Object.keys(ROUTES)
      .filter((path) => !changing.includes(path))
      .map((path) => `${path} is gone: take it out of ROUTES`),
  ]);
  for (const [path, how] of Object.entries(ROUTES))
    if (how === 'email' && !path.startsWith('mcp/') && files.includes(path))
      assert.match(read(path), /emailFirst\(|isGuestGrant\(/, path);
});
