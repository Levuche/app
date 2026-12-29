# AI assistants

Connect an AI app, such as ChatGPT or Claude, to Levuche and ask it to work
on your pages for you: add and change sections, put them in order and bring
in pictures. Nothing it does goes live until you publish it yourself, unless
you allow it to publish without asking.

Levuche works with any AI app that can connect to other services. This is
the address to give it:

```
https://app.levuche.com/mcp
```

[levuche.com/agents](https://levuche.com/agents) shows what people do with
it, and [levuche.com/agents/tools](https://levuche.com/agents/tools) lists
everything an assistant can do.

## Connect an assistant

The quickest way is from your page's editor: choose **Ask an AI assistant** in
the bar at the top, beside **Publish** (on a phone, the robot button). It
opens four steps beside your page:

1. **Connect your AI app**: copy the address and add it in your AI app's
   settings, where it adds connections.
2. **Ask it to work on this page**: say what you'd like, then copy the
   prompt. It already names your page, so the assistant starts there.
3. **See what it changed**: reload the editor, or open your private
   preview link if it's on.
4. **Check it and publish**: look over what changed, then publish.

Choose **Done** at the end of each step to move on. Your steps stay there
if you close it, and the button shows how far you got, such as "2 of 4".

Or connect one from your account:

1. Choose **AI assistants** in the side menu (on a phone, in the bar at the
   bottom or under **More**), then **See and disconnect your assistants**.

![The AI assistants screen, with See and disconnect your assistants under its first lines and What your assistants may do below](pictures/ai-agents-screen.png)

2. Choose **Connect an agent**, then your AI app, and follow its steps. Or
   copy the **Server address** and add it in your AI app's connectors.
3. Your AI app opens a Levuche sign-in. Sign in, look over what it asks to
   do, and allow it.

### Where to add the address in your AI app

You sign in to Levuche in each one. There's no key to copy. Menus move, so if
yours looks different, look for **Connectors** or **MCP servers** in its
settings. MCP is what some apps call connections like this one.

- **Claude**: open the connectors page at claude.ai/customize/connectors.
  Choose **Add**, then **Add custom connector**, and paste the address. On a
  Team or Enterprise plan, an owner adds it for everyone first.
- **ChatGPT**: add it as a custom connector in its settings. Not every plan
  has this, and a work account may need its admin to turn it on.
- **Cursor**: add a new MCP server in its settings, with the address as its
  URL.
- **VS Code**: open the Command Palette, run **MCP: Add Server**, choose
  **HTTP** and paste the address.

Then tell it what you'd like, such as "Add a section with my three newest
videos to my page." Many apps also offer a `build_my_page` prompt: say
what your page is for, and the assistant works through it step by step.

## What an assistant can do

- See your pages and their sections, and every kind of section a page can
  hold with all its settings.
- See your published versions, and your short links with their clicks.
- Read your Stats: views, link clicks and where visitors came from, for
  the last 7, 30 or 90 days or 12 months.
- Add, change, remove and reorder sections in your draft, as you can in the
  editor. It works with your role on each page and never more, so it can't
  change anything in a page where you're a viewer (see
  [Working as a team](team.md)).
- Add, copy, rename, move, hide and remove the pages of a site with
  [several pages](more-pages.md), and pick the menu between them.
- Add a picture, sent as a file or from a public web address, kept with
  your page's own pictures.
- Fill a link card from the page it links to: its title, description and
  picture, as the editor does.
- Change your page's design, as on the **Design** tab: a look, light or
  dark, your colours, colours and fonts for headings and words, the text size and the
  page background. Ask it for fonts that feel a certain way, like "a calm
  Hindi pair", and it shows you a few pairs of free fonts with words in
  your language to choose from, and uses the one you pick. An assistant can
  also upload a font file you give it, once
  you tell it you may use the font on web pages. Levuche reads the font's
  name and weights from the file, makes it smaller, and tells the assistant if
  it can't be used, the same as when you upload one.
- Change your page's layout on bigger screens, and the title and
  description search engines and apps show.
- Write drafts of your policies, such as a Privacy policy or Terms, and
  link to policy pages you keep elsewhere.
- See what your draft changes since the version your visitors see, and
  discard some of those changes, or all of them, when you ask it to, as
  **Discard** does on **Publish** (see
  [See what changed, and discard some of it](publishing.md#see-what-changed-and-discard-some-of-it)).
  Your live page doesn't change. **Publish** then says an AI assistant
  discarded them, with **Put the changes back**, until the draft is
  changed again. So if it discarded the wrong thing, put it back before
  you or the assistant change anything else.

- Publish your page, go back to an earlier version, take it offline or
  hide it from search, make or change short links, and publish a policy or
  put it on your live page. By default it asks you first: it gives you a link,
  and nothing happens until you confirm it in Levuche. See **Choose what an
  assistant may do without asking** below.
- Make a new page, change a page's address, turn its private preview link
  on or off, and ask us to look again at a paused page. It asks you first
  in the same way. It never sees your preview link: you share that from
  **Publish**.
- Delete a page you own, which you can bring back for 30 days, and bring it
  back. A page that people bought or got something from can't be deleted,
  by you or by your AI assistant.
  It asks you first in the same way, and has to name the page's address.

- See who works on your page, invite someone, change what a teammate can
  do, remove a teammate, or withdraw an invitation, if you're the owner or
  an admin of the page. It asks you first in the same way, and it can never
  change or remove you or the page's owner.

- Ask you to buy a page so it can go live. This always waits for you,
  whatever you chose: you confirm in Levuche and pay on the checkout page
  yourself. The assistant never sees the payment.

It can't remove a short link or a published policy, as neither can be
undone: you do that in Levuche. An assistant can make up to 120 requests a minute.

## Publish what it changed

When an assistant has changed your draft, the **Publish** screen lists its
changes under **Changed by an AI assistant**: each section it added, changed or
removed, and the design, layout, search words, policy links or footer if it changed them. **See
it** opens a section in the editor, and its links are written out in full,
so you can see where each one goes. Look them over, then choose
**Publish**.

If the assistant changes your draft again while you're looking, or discards
part of it, nothing is published: the screen shows what it did for you to
check first.

## Choose what an assistant may do without asking

Open **AI assistants** from the side menu. Under **What your assistants may do**,
each group of actions (your live page, your pages, deleting and your team)
has two choices:

- **Ask me each time** (the first choice): the assistant gives you a link, and
  nothing happens until you look it over and confirm it in Levuche.
- **Allow without asking**: the assistant does it when you ask it to.

Buying a page always asks, and you pay on the checkout page. Your choice
covers every page you can change. Below it, **What your assistants asked for** lists
what your assistants asked to do and what came of it.

## Disconnect an assistant

Open **AI assistants** from the side menu, choose **See and disconnect your
assistants**, find the assistant under **Connected agents** and choose
**Disconnect**. It loses access at once. What it already
changed stays in your draft until you change or remove it, and nothing goes
live until you publish.

## If something goes wrong

- **The assistant says it can't find your page**: it only sees pages you're on.
  Ask it to list your pages, and check you signed in with the same account.
- **The assistant says it isn't allowed**: it may not have been given the
  permission it needs. Disconnect it and connect it again, and allow what
  it asks for.
- **"Too many requests"**: the assistant went over 120 requests a minute. It
  can carry on after a minute.
- **A picture won't come in**: it must be a public JPEG, PNG or WebP, up to
  5 MB and 4096 pixels a side, and your page must have room left for
  pictures.
- **"This section was changed somewhere else"**: an assistant changed it
  while you were editing, so your last change wasn't saved over it. Reload
  to see the newest version, then make your change again.
