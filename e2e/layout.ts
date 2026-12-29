import { expect, type Page, type TestInfo } from '@playwright/test';

/**
 * The layout check: finds what a person would call a broken page, the kind
 * of break a sideways-scroll test misses because the page itself still fits.
 *
 * - `page-scroll`: the page scrolls sideways.
 * - `off-screen`: a card, button or field running past the side of the
 *   screen, where the page hides its overflow so it doesn't scroll.
 * - `text-escapes`: words drawn outside the card, button or box around them,
 *   such as a long address running out of a pricing card or a label wider
 *   than its button.
 * - `text-cut`: words cut off by a box that hides its overflow, unless the
 *   cut is meant (`text-overflow: ellipsis` or a line clamp).
 * - `squeezed`: a column so narrow its words stack one or two to a line.
 * - `text-overlap`: two pieces of text drawn on top of each other.
 *
 * It reads the page as drawn, so it covers words that come from Buildbase
 * (prices, offers, FAQs) as well as our own. To leave a part out on purpose
 * (a marquee, a picture of a page), put `data-layout-ignore="<why>"` on it.
 *
 * The same file is in Levuche/app and Levuche/website (e2e/layout.ts); keep
 * them alike. How to use it: the `ui-review` skill in Levuche/design.
 */

export type LayoutProblem = {
  kind:
    | 'page-scroll'
    | 'off-screen'
    | 'text-escapes'
    | 'text-cut'
    | 'squeezed'
    | 'text-overlap';
  /** A CSS path to the element, short enough to read. */
  where: string;
  /** The first words of the text concerned. */
  text: string;
  detail: string;
  /** Where it is drawn, page coordinates, to ring it in the screenshot. */
  box: { x: number; y: number; width: number; height: number };
};

export type LayoutOptions = {
  /** Only look inside this part of the page. Default: the whole page. */
  within?: string;
  /** Leave these out (CSS selectors), with a reason in the test. */
  ignore?: string[];
  /**
   * Content stress: inside these parts, make every piece of text longer
   * (doubled, plus a long unbroken address) before checking, so a layout
   * that only holds for today's wording fails now rather than when someone
   * edits the text in Buildbase.
   */
  stress?: string[];
};

/** Settle the page so two runs see the same layout: fonts loaded, no motion. */
export async function settle(page: Page) {
  await page.evaluate(async () => {
    const style = document.createElement('style');
    style.setAttribute('data-layout-check', '');
    // A clock's numbers keep their animation: it is what tells the time.
    style.textContent =
      '*:not([data-css-clock] *),*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}';
    document.head.append(style);
    await document.fonts.ready;
    // Pictures change heights as they load; wait for those in the page.
    await Promise.all(
      [...document.images]
        .filter((img) => !img.complete && img.loading !== 'lazy')
        .map(
          (img) =>
            new Promise((done) => {
              img.addEventListener('load', done, { once: true });
              img.addEventListener('error', done, { once: true });
            })
        )
    );
    await new Promise((done) =>
      requestAnimationFrame(() => requestAnimationFrame(done))
    );
  });
}

/** Run the checks and answer every problem found (empty when clean). */
export async function findLayoutProblems(
  page: Page,
  options: LayoutOptions = {}
): Promise<LayoutProblem[]> {
  await settle(page);
  if (options.stress?.length) await page.evaluate(stretchText, options.stress);
  // Check twice, a moment apart, and keep what both saw: a screen still
  // swapping a loading state for its content is not a broken layout, and a
  // real break is there both times.
  const first = await page.evaluate(checkInPage, options);
  if (!first.length) return first;
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(400);
  const again = await page.evaluate(checkInPage, options);
  const key = (p: LayoutProblem) => `${p.kind} ${p.where} ${p.text}`;
  const seen = new Set(first.map(key));
  return again.filter((p) => seen.has(key(p)));
}

/**
 * Content stress, inside the page: inside these parts, every piece of text
 * gets longer, the way an owner might write it (doubled, plus a long
 * unbroken address; a single word gets longer).
 */
function stretchText(selectors: string[]) {
  const parts = selectors.flatMap((s) => [...document.querySelectorAll(s)]);
  // A set, so text inside two of the parts grows once.
  const texts = new Set<Text>();
  for (const part of parts) {
    const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode())
      texts.add(n as Text);
  }
  for (const t of texts) {
    const words = t.data.trim();
    if (words.length < 2) continue;
    t.data = /\s/.test(words)
      ? `${t.data} ${words} www.a-long-address.example.com`
      : `${t.data}${t.data.length > 3 ? t.data.slice(0, 6) : ''}`;
  }
}

/**
 * Fails the test when the page has layout problems, naming each one, and
 * attaches a screenshot with every problem ringed in red.
 */
export async function expectCleanLayout(
  page: Page,
  testInfo: TestInfo,
  name: string,
  options: LayoutOptions = {}
) {
  const problems = await findLayoutProblems(page, options);
  if (problems.length > 0) {
    await page.evaluate(
      (boxes) => {
        for (const b of boxes) {
          const ring = document.createElement('div');
          ring.setAttribute('data-layout-ring', '');
          Object.assign(ring.style, {
            position: 'absolute',
            left: `${b.x - 3}px`,
            top: `${b.y - 3}px`,
            width: `${b.width + 6}px`,
            height: `${b.height + 6}px`,
            outline: '3px solid #e00',
            zIndex: '2147483647',
            pointerEvents: 'none',
          });
          document.body.append(ring);
        }
      },
      problems.map((p) => p.box)
    );
    // Kept in the test's results folder and in the report.
    const path = testInfo.outputPath(`${name}.png`);
    await page.screenshot({ path, fullPage: true });
    await testInfo.attach(`${name}.png`, { path, contentType: 'image/png' });
    await page.evaluate(() =>
      document.querySelectorAll('[data-layout-ring]').forEach((n) => n.remove())
    );
  }
  const report = problems.map(
    (p) => `${p.kind} at ${p.where}: "${p.text}" (${p.detail})`
  );
  expect(report, `Layout problems on ${name}:\n${report.join('\n')}`).toEqual(
    []
  );
}

/**
 * Runs inside the page. Kept free of outside names: Playwright sends the
 * function's source to the browser.
 */
function checkInPage(options: LayoutOptions): LayoutProblem[] {
  const SLACK = 1.5; // px: sub-pixel rounding is not a problem
  const problems: LayoutProblem[] = [];
  const root: Element =
    (options.within && document.querySelector(options.within)) || document.body;
  const ignored = [
    '[data-layout-ignore]',
    '[data-layout-ring]',
    // A small picture of a page (example cards, previews) is drawn inert.
    '[inert]',
    'script',
    'style',
    'noscript',
    'template',
    'svg',
    'canvas',
    'video',
    'iframe',
    'code',
    'pre',
    ...(options.ignore ?? []),
  ].join(',');

  const describe = (el: Element) => {
    const parts: string[] = [];
    let node: Element | null = el;
    while (node && node !== document.body && parts.length < 4) {
      let part = node.tagName.toLowerCase();
      if (node.id) {
        parts.unshift(`${part}#${node.id}`);
        break;
      }
      const cls = [...node.classList]
        .filter((c) => !/[:[\]/]/.test(c))
        .slice(0, 2);
      if (cls.length) part += `.${cls.join('.')}`;
      parts.unshift(part);
      node = node.parentElement;
    }
    return parts.join(' > ');
  };
  const short = (text: string) => {
    const t = text.replace(/\s+/g, ' ').trim();
    return t.length > 60 ? `${t.slice(0, 57)}…` : t;
  };
  const pageBox = (r: DOMRect) => ({
    x: Math.round(r.left + scrollX),
    y: Math.round(r.top + scrollY),
    width: Math.round(r.width),
    height: Math.round(r.height),
  });

  const hidden = (el: Element) => {
    // Closed <details>, content-visibility, display and visibility.
    if (
      !el.checkVisibility({
        contentVisibilityAuto: true,
        opacityProperty: true,
        visibilityProperty: true,
      })
    )
      return true;
    for (let n: Element | null = el; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.display === 'none' || s.visibility === 'hidden') return true;
      if (Number(s.opacity) === 0) return true;
      // Screen-reader-only text (sr-only) is clipped on purpose.
      if (s.clip && s.clip !== 'auto') return true;
      if (
        s.clipPath &&
        s.clipPath !== 'none' &&
        n.getBoundingClientRect().width <= 2
      )
        return true;
    }
    return false;
  };

  // 1. The page scrolls sideways.
  const extra = document.documentElement.scrollWidth - innerWidth;
  if (extra > SLACK) {
    let widest: Element = document.body;
    let right = 0;
    for (const el of document.body.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.right > right && r.right > innerWidth + SLACK && !hidden(el)) {
        right = r.right;
        widest = el;
      }
    }
    problems.push({
      kind: 'page-scroll',
      where: describe(widest),
      text: short(widest.textContent ?? ''),
      detail: `page is ${extra}px wider than the ${innerWidth}px screen`,
      box: pageBox(widest.getBoundingClientRect()),
    });
  }

  // 2. A box you can see (card, button, field) past the side of the screen.
  const visibleEdge = (s: CSSStyleDeclaration) =>
    parseFloat(s.borderLeftWidth) + parseFloat(s.borderRightWidth) > 0 ||
    (s.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
      s.backgroundColor !== 'transparent') ||
    s.backgroundImage !== 'none' ||
    s.boxShadow !== 'none';
  const scrolls = (v: string) => v === 'auto' || v === 'scroll';
  const clips = (v: string) => v === 'hidden' || v === 'clip';
  const inScroller = (el: Element) => {
    for (
      let n = el.parentElement;
      n && n !== document.body;
      n = n.parentElement
    ) {
      const s = getComputedStyle(n);
      if (scrolls(s.overflowX)) return true;
      if (s.position === 'fixed') return false;
    }
    return false;
  };
  const offScreen: Element[] = [];
  for (const el of root.querySelectorAll('*')) {
    if (el.closest(ignored)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    const past = Math.max(-r.left, r.right - innerWidth);
    if (past <= SLACK) continue;
    // Report the outermost one only: its children go with it.
    if (offScreen.some((o) => o.contains(el))) continue;
    if (!visibleEdge(getComputedStyle(el)) || hidden(el) || inScroller(el))
      continue;
    // A panel parked off-screen until opened (a menu, a sheet) is fine.
    if (r.right <= 0 || r.left >= innerWidth) continue;
    offScreen.push(el);
    problems.push({
      kind: 'off-screen',
      where: describe(el),
      text: short(el.textContent ?? ''),
      detail: `${Math.round(past)}px past the side of the ${innerWidth}px screen`,
      box: pageBox(r),
    });
  }

  // The elements that hold text of their own, with that text's lines.
  type Leaf = {
    el: Element;
    rects: DOMRect[];
    /** The parts of `rects` not hidden by a box that clips. */
    drawn: DOMRect[];
    text: string;
    box: DOMRect;
  };
  const leaves: Leaf[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const byElement = new Map<Element, Text[]>();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n as Text;
    if (!text.data.trim()) continue;
    const el = text.parentElement;
    if (!el || el.closest(ignored)) continue;
    const list = byElement.get(el) ?? [];
    list.push(text);
    byElement.set(el, list);
  }

  for (const [el, texts] of byElement) {
    if (hidden(el)) continue;
    const rects: DOMRect[] = [];
    for (const t of texts) {
      const range = document.createRange();
      range.selectNodeContents(t);
      for (const r of range.getClientRects())
        if (r.width > 0.5 && r.height > 0.5) rects.push(r);
    }
    // Keep only what is drawn: a box that hides its overflow trims the rest.
    let clip = new DOMRect(-1e6, -1e6, 2e6, 2e6);
    for (let n: Element | null = el; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.overflowX !== 'visible' || s.overflowY !== 'visible') {
        const b = n.getBoundingClientRect();
        const l = Math.max(clip.left, b.left);
        const t = Math.max(clip.top, b.top);
        clip = new DOMRect(
          l,
          t,
          Math.max(0, Math.min(clip.right, b.right) - l),
          Math.max(0, Math.min(clip.bottom, b.bottom) - t)
        );
      }
    }
    const drawn = rects.filter(
      (r) =>
        Math.min(r.right, clip.right) - Math.max(r.left, clip.left) > 1 &&
        Math.min(r.bottom, clip.bottom) - Math.max(r.top, clip.top) > 1
    );
    if (!rects.length) continue;
    const text = texts.map((t) => t.data).join(' ');
    leaves.push({ el, rects, drawn, text, box: el.getBoundingClientRect() });
  }

  // 3. Text outside a box that has edges you can see, or cut by one.

  for (const leaf of leaves) {
    const own = getComputedStyle(leaf.el);
    const meantToCut =
      own.textOverflow === 'ellipsis' ||
      (own.webkitLineClamp && own.webkitLineClamp !== 'none');
    const left = Math.min(...leaf.rects.map((r) => r.left));
    const right = Math.max(...leaf.rects.map((r) => r.right));
    const top = Math.min(...leaf.rects.map((r) => r.top));
    const bottom = Math.max(...leaf.rects.map((r) => r.bottom));
    for (
      let box: Element | null = leaf.el;
      box && box !== document.documentElement;
      box = box.parentElement
    ) {
      const s = getComputedStyle(box);
      // Inside something that scrolls, text past the edge is reachable.
      if (scrolls(s.overflowX) || scrolls(s.overflowY)) break;
      // Past a fixed layer (a header, a sheet) is another part of the page.
      if (box !== leaf.el && s.position === 'fixed') break;
      const b = box.getBoundingClientRect();
      const out = Math.max(
        b.left - left,
        right - b.right,
        clips(s.overflowY) ? b.top - top : 0,
        clips(s.overflowY) ? bottom - b.bottom : 0
      );
      if (out <= SLACK) {
        if (box !== leaf.el && visibleEdge(s)) break; // fits its card
        continue;
      }
      if (clips(s.overflowX) || clips(s.overflowY)) {
        const cut =
          getComputedStyle(box).textOverflow === 'ellipsis' ||
          (s.webkitLineClamp && s.webkitLineClamp !== 'none');
        if (!meantToCut && !cut)
          problems.push({
            kind: 'text-cut',
            where: describe(leaf.el),
            text: short(leaf.text),
            detail: `${Math.round(out)}px cut off by ${describe(box)}`,
            box: pageBox(leaf.el.getBoundingClientRect()),
          });
        break;
      }
      if (visibleEdge(s)) {
        problems.push({
          kind: 'text-escapes',
          where: describe(leaf.el),
          text: short(leaf.text),
          detail: `${Math.round(out)}px outside ${describe(box)}`,
          box: pageBox(new DOMRect(left, top, right - left, bottom - top)),
        });
        break;
      }
    }
  }

  // 4. Squeezed: many lines for few words.
  for (const leaf of leaves) {
    const words = leaf.text.trim().split(/\s+/).length;
    if (words < 4) continue;
    const lines = new Set(leaf.rects.map((r) => Math.round(r.top / 4))).size;
    // Narrow for its type size too: long unbroken words (addresses) in a
    // wide column take lines of their own without anything being squeezed.
    const em = parseFloat(getComputedStyle(leaf.el).fontSize) || 16;
    if (lines >= 4 && words / lines < 1.6 && leaf.box.width < em * 10) {
      problems.push({
        kind: 'squeezed',
        where: describe(leaf.el),
        text: short(leaf.text),
        detail: `${words} words on ${lines} lines, ${Math.round(leaf.box.width)}px wide`,
        box: pageBox(leaf.box),
      });
    }
  }

  // 5. Text drawn over other text.
  const steady = leaves.filter((l) => {
    for (let n: Element | null = l.el; n; n = n.parentElement) {
      const p = getComputedStyle(n).position;
      if (p === 'fixed' || p === 'sticky') return false;
    }
    return true;
  });
  const overlap = (a: DOMRect, b: DOMRect) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 3 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3;
  for (let i = 0; i < steady.length; i++) {
    for (let j = i + 1; j < steady.length; j++) {
      const a = steady[i];
      const b = steady[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      if (!overlap(a.box, b.box)) continue;
      const hit = a.drawn.some((ra) => b.drawn.some((rb) => overlap(ra, rb)));
      if (hit) {
        problems.push({
          kind: 'text-overlap',
          where: describe(a.el),
          text: short(a.text),
          detail: `drawn over "${short(b.text)}" at ${describe(b.el)}`,
          box: pageBox(a.box),
        });
      }
    }
  }

  return problems;
}
