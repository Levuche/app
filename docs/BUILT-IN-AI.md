# The AI built into the editor

Above a page's sections is a box: **Tell the AI what to make or change**. A
person types what they want, in any language, and an AI makes the page or
changes it. They connect nothing and need no AI account.

It works through the same tools an outside agent uses at `/mcp`
([AGENTS.md](AGENTS.md)), called inside the app, so every check on a section,
a link or a picture holds for it too.

## What happens on a request

1. `POST /api/sites/<workspace id>/ask-ai` with what was typed and the open
   page. The person needs `edit` on the site, as for any change to a draft.
2. Limits (`notNow` in `src/lib/ai/store.ts`): one request at a time on a
   site, 30 a day for a person, the month's spending limit, and a tenth of it
   in one day.
3. Web links that were typed (three at most) are read by the app and given to
   the AI as words. Instagram, Facebook and Threads are never read: Meta
   doesn't allow it.
4. The AI whose turn it is gets the page and six tools: read a section's
   settings, add, change, remove and reorder sections, and change the look.
   The app fills in the site and the page itself. It can't publish, sell, set
   a webhook, add custom code or reach another page. A Message button that
   says "Call me" is turned down, since it opens a text: a link to `tel:`
   calls.
5. Each change goes back to the browser as a line, the moment it's saved.
   **Stop** is written down and stops before the next one. **Undo this** puts the whole page back,
   unless someone changed it since.
6. When the AI stops, what it says is checked against the page. If a section
   it touched still misses something, if nothing changed, or if it said
   nothing, it's told so once and may put it right (`lookBack` in
   `src/lib/ai/run.ts`). Whatever it then says, our own line under its answer
   says when nothing changed, and which section visitors won't see and why.
7. A request ends after 14 answers, 150 seconds or 5 US cents, whichever
   comes first (`src/lib/ai/run.ts`).

Changes are drafts. The Publish screen lists them under "Changed by an AI
assistant", under the client id `levuche-ai`.

## The AIs, and who answers

| AI                     | Model                           | Paid from                                    |
| ---------------------- | ------------------------------- | -------------------------------------------- |
| Cloudflare's (Gemma 4) | `@cf/google/gemma-4-26b-a4b-it` | Workers AI: a free amount a day, then billed |
| Claude Haiku 5.5       | `anthropic/claude-haiku-5.5`    | AI credit in Cloudflare's AI Gateway         |
| OpenAI GPT-6 Luna      | `openai/gpt-6-luna`             | AI credit in Cloudflare's AI Gateway         |

Prices live in `src/lib/ai/providers.ts` only. When a company changes one,
change it there.

All three are called through one Worker binding, `AI`, so there is no key to
keep. The gateway is told to keep no log of what was said.

**The split** (`split.ts`) is counted, not drawn by lot: each request goes to
the AI furthest behind its share, so 50 and 50 over 100 requests is exactly
50 and 50. New shares count from zero.

**When an AI can't answer,** the next one does, and the first is left alone
for a while (ten minutes without credit, a minute when busy, a day when its
model is gone, two minutes on any other error). Its turn still counts, so the
split stays fair. Once an AI has changed the page no other takes over, and a
request one AI declines isn't taken to another.

To add an AI: a row in `PROVIDERS`, and a migration that adds its id to the
`CHECK` and its row to `ai_providers`. `src/lib/ai/ai.test.ts` fails until
both agree.

## The staff screen

`/staff/ai` (the Team menu's Built-in AI), for the Levuche team only
(`requireStaff`, the same check as Running cost):

- each AI's share, 0 to 100. They needn't add up to 100. All at 0 turns the
  AI off for everyone.
- who sees the box: the team only, as it starts, or everyone who can edit.
- the most to spend a month, $20 to start with.
- what was spent, and the AIs side by side: cost, time, how many requests
  finished, how many changes our checks turned down, undos and thumbs.

**Before it's opened to everyone,** the privacy page and the list of
subprocessors must name Anthropic and OpenAI, since what people type goes to
them. Write its help guide (`docs/help/`) then too.

## What is kept

`ai_requests` holds numbers: who asked, on which page, which AI, tokens, cost,
time, how it ended, the thumb. Never what was typed or answered. Rows go after
400 days, or with the site. `ai_undo` holds one copy of a page, as it was
before its last request, for seven days.

## Cloudflare

`wrangler.jsonc` declares `AI` under `unsafe.bindings` and not as `ai`: with
`ai`, every local start and test asks for a Cloudflare sign-in. What is
deployed is the same.

Claude and OpenAI need credit: in Cloudflare, **AI** > **AI Gateway**, load
credit (Cloudflare adds 5%). Until then they answer "insufficient balance",
Cloudflare's AI answers for them, and `/staff/ai` says so.

Locally and in the tests there is no AI: `AI_STANDIN=1` (`e2e/e2e.env`) puts a
made-up one in its place (`src/lib/ai/stand-in.ts`). Without it the box says
the AI can't be reached.
