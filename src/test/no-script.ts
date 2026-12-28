/*
 * What on a drawn section would do nothing on a live page, which runs no
 * script (#254): a press that isn't a link with a real address, and any
 * control that waits for a script, frames another site or posts a form.
 * Reads the HTML renderToStaticMarkup writes (double-quoted attributes).
 */
import { playsInPage } from '@levuche/ui';

/** Elements that need a script, a frame or a form to do anything. */
const NEEDS_SCRIPT = [
  'button',
  'dialog',
  'form',
  'iframe',
  'script',
  'textarea',
  'input',
  'select',
  'object',
  'embed',
];

/** An opening tag and its attributes. */
const TAG = /<([a-zA-Z][\w-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*"[^"]*")?)*)\s*\/?>/g;
const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*"([^"]*)")?/g;

/** Addresses a link can go to with no script. */
const REAL_ADDRESS =
  /^(https?:\/\/\S+|mailto:\S+|tel:\S+|sms:\S+|\/(?!\/)\S*|#[\w-]+)$/i;

function attributesOf(text: string): Map<string, string> {
  const attributes = new Map<string, string>();
  for (const [, name, value] of text.matchAll(ATTRIBUTE))
    attributes.set(name.toLowerCase(), value ?? '');
  return attributes;
}

/**
 * A form a browser sends with no script: posted to an address on the same
 * site, as a form section posts to its own page (C7, `?form=<id>`).
 */
const POSTS_HERE = (attributes: Map<string, string>) =>
  attributes.get('method')?.toLowerCase() === 'post' &&
  /^(\?|\/(?!\/))\S*$/.test(attributes.get('action')?.trim() ?? '');

/** What works inside such a form: its boxes, and a button that sends it. */
const SENDS_WITH_FORM = (tag: string, attributes: Map<string, string>) =>
  tag === 'textarea' ||
  tag === 'select' ||
  (tag === 'input' &&
    !['button', 'file', 'image', 'reset'].includes(
      attributes.get('type')?.toLowerCase() ?? 'text'
    )) ||
  (tag === 'button' && (attributes.get('type') ?? 'submit') === 'submit');

/** Where an <object> loads from, with the HTML's `&amp;` read back as `&`. */
const playerAddress = (attributes: Map<string, string>) =>
  attributes.get('type') === 'text/html'
    ? (attributes.get('data') ?? '').replaceAll('&amp;', '&')
    : '';

/** Every closing </form> after `from`, to tell when a form ends. */
const FORM_END = /<\/form\s*>/gi;

/** One line for each element that wouldn't work, in page order. */
export function noScriptProblems(html: string): string[] {
  const problems: string[] = [];
  // Where the form that posts here ends, while inside one.
  let formEnd = -1;
  for (const match of html.matchAll(TAG)) {
    const [, rawTag, rawAttributes] = match;
    const at = match.index ?? 0;
    const tag = rawTag.toLowerCase();
    const attributes = attributesOf(rawAttributes);
    const action = attributes.get('data-action');
    const withAction = action ? ` data-action="${action}"` : '';
    if (at > formEnd) formEnd = -1;
    if (tag === 'form' && POSTS_HERE(attributes)) {
      FORM_END.lastIndex = at;
      formEnd = FORM_END.exec(html)?.index ?? html.length;
      continue;
    }
    if (formEnd >= 0 && SENDS_WITH_FORM(tag, attributes)) continue;
    // The next three rules are @levuche/ui's own (0.17.0, ui#149).
    // The summary of a <details> opens it with no script, however drawn.
    if (tag === 'summary') continue;
    // A control ui keeps hidden until the page runs a script, as a Copy
    // button or a play button over the browser's own player.
    if (attributes.has('hidden')) continue;
    // A tick box or radio that CSS alone reads, such as a moving strip's
    // pause or a Membership's Monthly and Yearly (#346).
    if (
      tag === 'input' &&
      ['checkbox', 'radio'].includes(
        attributes.get('type')?.toLowerCase() ?? ''
      ) &&
      attributes.has('data-css-switch')
    )
      continue;
    // Another site's player the page itself holds (ui 0.30.0, #1223): the
    // browser loads it with no script once the visitor opens its <details>
    // or its sheet. Only ui's fixed players, at their own addresses.
    if (tag === 'object' && playsInPage(playerAddress(attributes))) continue;
    // Sound or video plays with no script only on the browser's own player.
    if ((tag === 'video' || tag === 'audio') && !attributes.has('controls')) {
      problems.push(`a <${tag}> with no controls`);
      continue;
    }
    if (NEEDS_SCRIPT.includes(tag)) {
      problems.push(`a <${tag}${withAction}>`);
      continue;
    }
    if (tag === 'a') {
      const href = attributes.get('href')?.trim();
      if (!href) problems.push('a link with no address');
      else if (
        !REAL_ADDRESS.test(href) &&
        !(/^data:/i.test(href) && attributes.has('download'))
      )
        problems.push(`a link to “${href}”`);
      continue;
    }
    const role = attributes.get('role');
    if (role === 'button' || role === 'link')
      problems.push(`a <${tag} role="${role}">`);
    else if (action) problems.push(`a <${tag}${withAction}>`);
    else if (
      // The frame and the choices of such a switch are drawn round too.
      tag !== 'label' &&
      tag !== 'fieldset' &&
      /(^|\s)rounded-site-button(\s|$)/.test(attributes.get('class') ?? '')
    )
      problems.push(`a button drawn as a <${tag}> with no link`);
  }
  return problems;
}
