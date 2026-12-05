/*
 * What on a drawn section would do nothing on a live page, which runs no
 * script (#254): a press that isn't a link with a real address, and any
 * control that waits for a script, frames another site or posts a form.
 * Reads the HTML renderToStaticMarkup writes (double-quoted attributes).
 */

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

/** One line for each element that wouldn't work, in page order. */
export function noScriptProblems(html: string): string[] {
  const problems: string[] = [];
  for (const [, rawTag, rawAttributes] of html.matchAll(TAG)) {
    const tag = rawTag.toLowerCase();
    const attributes = attributesOf(rawAttributes);
    const action = attributes.get('data-action');
    const withAction = action ? ` data-action="${action}"` : '';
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
      /(^|\s)rounded-site-button(\s|$)/.test(attributes.get('class') ?? '')
    )
      problems.push(`a button drawn as a <${tag}> with no link`);
  }
  return problems;
}
