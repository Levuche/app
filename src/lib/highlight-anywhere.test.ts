// C15: the profile tagline's "Highlighted words" on section headings,
// card titles and text sections, from @levuche/ui's shared `highlight`
// setting. The editor, the page and agents take it from ui's registry; a
// section that doesn't set it draws exactly as before. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const ui = await import('@levuche/ui');
const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { OFFERED_BLOCKS, blockPanel, readyProps, settingsProblems } =
  await import('./blocks.ts');
const { sectionSettingsSchema } = await import('./agent/draft-tools.ts');

/** The offered sections that take words to set apart, profile aside. */
const TAKING = OFFERED_BLOCKS.filter(
  (type) =>
    type !== 'creator-header' &&
    blockPanel(type)!.settings.some((field) => field.name === 'highlight')
);

const COMPONENTS: Record<string, unknown> = {
  'section-heading': ui.SectionHeading,
  'text-block': ui.TextBlock,
  'link-card': ui.LinkCard,
  'featured-link': ui.FeaturedLink,
  // Offered since 24 Dec 2026 (#1187).
  'action-card': ui.ActionCard,
  'event-card': ui.EventCard,
  'booking-card': ui.BookingCard,
  'membership-card': ui.MembershipCard,
  // With the collection (C8) and form (C7) sections in the app.
  collection: ui.Collection,
  'form-section': ui.FormSection,
  // With the contact form and newsletter sign-up (#513).
  'contact-form': ui.ContactForm,
  'newsletter-band': ui.NewsletterBand,
};

const SAMPLE: Record<string, Record<string, unknown>> = {
  'section-heading': {},
  'text-block': {},
  'link-card': { href: 'https://example.com' },
  'featured-link': { href: 'https://example.com' },
  'action-card': { buttonLabel: 'Book a call', href: 'https://example.com' },
  // No calendar button: ui names it, and the calendar entry, with the title
  // as typed, marks and all.
  'event-card': { start: '2027-02-13T10:00', calendar: false },
  'booking-card': { duration: '15 min', price: 'Free' },
  'membership-card': { price: '$49', perks: ['All guides'] },
  collection: { items: [{ title: 'Notion starter guide' }] },
  'form-section': { fields: [{ label: 'Your name' }] },
  'contact-form': {},
  'newsletter-band': {},
};

/** A section as the page draws it, from what's saved, as HTML. */
function drawn(type: string, props: Record<string, unknown>) {
  const words = type === 'text-block' ? 'text' : 'title';
  const ready = readyProps(type, {
    ...SAMPLE[type],
    [words]: 'Want me to set this up *for you?*',
    ...props,
  });
  assert.deepEqual(ready.missing, [], type);
  return renderToStaticMarkup(
    createElement(COMPONENTS[type] as never, ready.props)
  );
}

test('headings, card titles and text sections in the editor take it', () => {
  assert.deepEqual([...TAKING].sort(), Object.keys(COMPONENTS).sort());
  for (const type of TAKING) {
    const field = blockPanel(type)!.settings.find(
      (one) => one.name === 'highlight'
    )!;
    assert.equal(field.label, 'Highlighted words', type);
    assert.equal(field.type, 'text', type);
  }
});

test('the page sets the words apart, with no asterisks shown', () => {
  for (const type of TAKING) {
    const html = drawn(type, { highlight: 'for you?' });
    assert.match(html, /<em class="[^"]*italic[^"]*">for you\?<\/em>/, type);
    assert.doesNotMatch(html, />[^<]*\*[^<]*</, type);
  }
});

test('a section without words to set apart draws as it always has', () => {
  for (const type of TAKING.filter((one) => one !== 'text-block')) {
    const html = drawn(type, {});
    // The title as typed, marks and all, as before C15.
    assert.match(html, />Want me to set this up \*for you\?\*</, type);
    assert.doesNotMatch(html, /<em/, type);
  }
});

test('agents see it in each section’s settings, with its limit', () => {
  for (const type of TAKING) {
    const schema = sectionSettingsSchema(type) as {
      properties: Record<string, { type?: string; maxLength?: number }>;
    };
    const property = schema.properties.highlight;
    assert.ok(property, type);
    assert.equal(property.type, 'string', type);
    assert.equal(property.maxLength, 120, type);
  }
  assert.deepEqual(
    settingsProblems('section-heading', { highlight: 'for you?' }),
    []
  );
  assert.equal(
    settingsProblems('section-heading', { highlight: 'x'.repeat(121) }).length,
    1
  );
});
