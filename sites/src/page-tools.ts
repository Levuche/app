/*
 * Tools on a live page (docs/SITES.md, "Tools on a page"): what the sites
 * Worker adds to a page on its own domain when its owner turned a tool on.
 * The page itself is drawn and kept as always, with no script in it, and
 * this is put into the answer on its way out, so a page with no tool is byte
 * for byte what it was.
 */
import {
  GROUPS,
  type ToolGroup,
  type ToolOn,
  TOOLS,
  TEST_QUERY,
  TOOLS_PAGE,
  TOOLS_SCRIPT,
  toolsTag,
} from '../../src/lib/page-tools.ts';
import { TOOLS_JS } from './tools-script.ts';

/** What a visitor reads, in the languages the app has words for visitors in. */
interface AskWords {
  title: string;
  /** `{tools}` is their names. */
  text: string;
  more: string;
  yes: string;
  no: string;
  choose: string;
  save: string;
  groups: Record<ToolGroup, string>;
  all: string;
  some: string;
  none: string;
  quiet: string;
  /** The footer's link to the page about them, and that page's title. */
  page: string;
  chat: string;
  newTab: string;
}

const WORDS: Record<string, AskWords> = {
  en: {
    title: 'Can this page use cookies?',
    text: 'It would like to use {tools}. Nothing loads unless you say yes.',
    more: 'What each one does',
    yes: 'Yes, that’s fine',
    no: 'No, thanks',
    choose: 'Choose which',
    save: 'Save my choice',
    groups: {
      visits: 'Counting visits',
      recordings: 'Recording how the page is used',
      ads: 'Seeing which ads work',
    },
    all: 'You said yes. You can change it here at any time.',
    some: 'Only what you chose is on. You can change it here at any time.',
    none: 'You said no. None of them is on.',
    quiet:
      'Your browser asks sites not to track you, so this page keeps its tools off.',
    page: 'Cookies and tools',
    chat: 'Chat with us',
    newTab: '(opens in a new tab)',
  },
  hi: {
    title: 'क्या यह पेज कुकी इस्तेमाल कर सकता है?',
    text: 'यह {tools} इस्तेमाल करना चाहता है। आपकी हाँ के बिना कुछ भी लोड नहीं होता।',
    more: 'हर एक क्या करता है',
    yes: 'हाँ, ठीक है',
    no: 'नहीं, धन्यवाद',
    choose: 'खुद चुनें',
    save: 'मेरी पसंद सेव करें',
    groups: {
      visits: 'विज़िट गिनना',
      recordings: 'पेज कैसे इस्तेमाल होता है, यह रिकॉर्ड करना',
      ads: 'कौन से विज्ञापन काम करते हैं, यह देखना',
    },
    all: 'आपने हाँ कहा है। इसे यहाँ कभी भी बदल सकते हैं।',
    some: 'सिर्फ़ आपका चुना हुआ चालू है। इसे यहाँ कभी भी बदल सकते हैं।',
    none: 'आपने नहीं कहा है। इनमें से कोई भी चालू नहीं है।',
    quiet:
      'आपका ब्राउज़र साइटों से ट्रैक न करने को कहता है, इसलिए यह पेज अपने टूल बंद रखता है।',
    page: 'कुकी और टूल',
    chat: 'हमसे चैट करें',
    newTab: '(नए टैब में खुलता है)',
  },
  es: {
    title: '¿Puede esta página usar cookies?',
    text: 'Le gustaría usar {tools}. No se carga nada si no dices que sí.',
    more: 'Qué hace cada una',
    yes: 'Sí, de acuerdo',
    no: 'No, gracias',
    choose: 'Elegir cuáles',
    save: 'Guardar mi elección',
    groups: {
      visits: 'Contar visitas',
      recordings: 'Grabar cómo se usa la página',
      ads: 'Ver qué anuncios funcionan',
    },
    all: 'Has dicho que sí. Puedes cambiarlo aquí cuando quieras.',
    some: 'Solo está activo lo que elegiste. Puedes cambiarlo aquí cuando quieras.',
    none: 'Has dicho que no. No hay ninguna activa.',
    quiet:
      'Tu navegador pide a los sitios que no te rastreen, así que esta página no activa sus herramientas.',
    page: 'Cookies y herramientas',
    chat: 'Chatea con nosotros',
    newTab: '(se abre en una pestaña nueva)',
  },
  de: {
    title: 'Darf diese Seite Cookies verwenden?',
    text: 'Sie möchte {tools} verwenden. Ohne dein Ja wird nichts geladen.',
    more: 'Was jedes davon macht',
    yes: 'Ja, in Ordnung',
    no: 'Nein, danke',
    choose: 'Selbst auswählen',
    save: 'Auswahl speichern',
    groups: {
      visits: 'Besuche zählen',
      recordings: 'Aufzeichnen, wie die Seite genutzt wird',
      ads: 'Sehen, welche Anzeigen wirken',
    },
    all: 'Du hast Ja gesagt. Du kannst es hier jederzeit ändern.',
    some: 'Nur deine Auswahl ist an. Du kannst sie hier jederzeit ändern.',
    none: 'Du hast Nein gesagt. Nichts davon ist an.',
    quiet:
      'Dein Browser bittet Websites, dich nicht zu verfolgen. Deshalb bleiben die Tools dieser Seite aus.',
    page: 'Cookies und Tools',
    chat: 'Chatte mit uns',
    newTab: '(öffnet in einem neuen Tab)',
  },
  fr: {
    title: 'Cette page peut-elle utiliser des cookies ?',
    text: 'Elle aimerait utiliser {tools}. Rien ne se charge sans votre accord.',
    more: 'Ce que fait chacun',
    yes: 'Oui, d’accord',
    no: 'Non, merci',
    choose: 'Choisir lesquels',
    save: 'Enregistrer mon choix',
    groups: {
      visits: 'Compter les visites',
      recordings: 'Enregistrer l’usage de la page',
      ads: 'Voir quelles publicités marchent',
    },
    all: 'Vous avez dit oui. Vous pouvez changer d’avis ici à tout moment.',
    some: 'Seul ce que vous avez choisi est actif. Vous pouvez changer d’avis ici à tout moment.',
    none: 'Vous avez dit non. Rien n’est actif.',
    quiet:
      'Votre navigateur demande aux sites de ne pas vous suivre, donc cette page garde ses outils éteints.',
    page: 'Cookies et outils',
    chat: 'Discuter avec nous',
    newTab: '(s’ouvre dans un nouvel onglet)',
  },
  pt: {
    title: 'Esta página pode usar cookies?',
    text: 'Ela gostaria de usar {tools}. Nada carrega sem o seu sim.',
    more: 'O que cada um faz',
    yes: 'Sim, tudo bem',
    no: 'Não, obrigado',
    choose: 'Escolher quais',
    save: 'Salvar minha escolha',
    groups: {
      visits: 'Contar visitas',
      recordings: 'Gravar como a página é usada',
      ads: 'Ver quais anúncios funcionam',
    },
    all: 'Você disse sim. Pode mudar aqui quando quiser.',
    some: 'Só o que você escolheu está ligado. Pode mudar aqui quando quiser.',
    none: 'Você disse não. Nenhum está ligado.',
    quiet:
      'Seu navegador pede aos sites que não rastreiem você, então esta página mantém as ferramentas desligadas.',
    page: 'Cookies e ferramentas',
    chat: 'Fale com a gente',
    newTab: '(abre em uma nova aba)',
  },
};

/** The words for a page's language, from its `<html lang>`. */
const langOf = (html: string) => {
  const lang = /<html lang="([A-Za-z]+)/.exec(html)?.[1]?.toLowerCase() ?? '';
  return Object.hasOwn(WORDS, lang) ? lang : 'en';
};
export const toolsPageTitle = (html: string) => WORDS[langOf(html)].page;

const escape = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * Its own look, outside the creator's theme, so no custom style reaches it.
 * The chat button stands above the page badge and the button back to the top,
 * which share the row below it, and the page ends with room for all three.
 * On the page about the tools the question is part of the page (`lv-here`).
 */
const STYLE = `
#lv-ask,#lv-ask-quiet,#lv-chat,#lv-test{all:initial;box-sizing:border-box;font:400 15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1e1b4b}
#lv-ask[hidden],#lv-ask-quiet[hidden]{display:none!important}
#lv-ask,#lv-ask-quiet{position:fixed;z-index:2147483000;inset-inline:12px;bottom:max(12px,env(safe-area-inset-bottom));max-width:460px;max-height:calc(100dvh - 24px);overflow:auto;margin-inline:auto 0;padding:18px;border:1px solid #d6d3e8;border-radius:16px;background:#fff;box-shadow:0 8px 32px rgba(15,12,41,.28);display:block}
#lv-test{display:block;padding:14px 16px;border-bottom:2px solid #1e1b4b;background:#fff4cc}
#lv-test *{box-sizing:border-box;font:inherit;color:inherit}
#lv-test p,#lv-test ul,#lv-test li{margin:0 auto;padding:0;max-width:720px;list-style:none}
#lv-test ul{display:grid;gap:4px;margin-top:8px}
#lv-test li{width:100%}
#lv-test a{display:inline-block;min-height:24px;margin-top:6px;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
#lv-test #lv-test-title,#lv-test b{font-weight:700}
#lv-ask *{box-sizing:border-box;font:inherit;color:inherit}
#lv-ask p{margin:0 0 12px}
#lv-ask #lv-ask-title{font-weight:700;font-size:17px;margin-bottom:4px}
#lv-ask a{display:inline-block;min-height:24px;text-decoration:underline;text-underline-offset:3px}
#lv-ask .lv-row{display:flex;flex-wrap:wrap;gap:8px}
#lv-ask button{flex:1 1 140px;min-height:44px;padding:8px 14px;border:2px solid #1e1b4b;border-radius:999px;background:#1e1b4b;color:#fff;font-weight:600;cursor:pointer}
#lv-ask details{margin-top:12px}
#lv-ask summary{min-height:28px;cursor:pointer;font-weight:600}
#lv-ask label{display:flex;gap:10px;align-items:center;min-height:36px;cursor:pointer}
#lv-ask input{width:20px;height:20px;margin:0;accent-color:#1e1b4b}
#lv-ask details button{margin-top:8px;background:transparent;color:#1e1b4b}
#lv-ask-said:empty{display:none}
#lv-chat{position:fixed;z-index:30;inset-inline-end:16px;bottom:72px;display:inline-flex;align-items:center;gap:8px;min-height:48px;padding:8px 18px;border-radius:999px;background:#1e1b4b;color:#fff;font-weight:600;text-decoration:none;cursor:pointer;box-shadow:0 4px 16px rgba(15,12,41,.3)}
#lv-chat:hover{text-decoration:underline;text-underline-offset:3px}
#lv-chat svg{display:block;width:20px;height:20px}
.lv-sr{position:absolute!important;width:1px!important;height:1px!important;overflow:hidden!important;clip-path:inset(50%)!important;white-space:nowrap!important}
#lv-test :focus-visible,#lv-ask :focus-visible,#lv-chat:focus-visible{outline:3px solid #6d5dfc;outline-offset:2px}
@media(prefers-color-scheme:dark){#lv-ask,#lv-ask-quiet{background:#1b1930;color:#f4f3ff;border-color:#46426b}#lv-ask button{background:#f4f3ff;border-color:#f4f3ff;color:#1b1930}#lv-ask details button{color:#f4f3ff}#lv-ask input{accent-color:#a79bff}}
.lv-here{position:static!important;max-width:560px!important;max-height:none!important;margin:16px 0!important;box-shadow:none!important}
body:has(#lv-chat) [data-page-footer]:not(:has(~[data-page-footer])){padding-bottom:136px}
@media(min-width:640px){#lv-chat{inset-inline-end:24px;bottom:80px}}
@media(max-width:639px){body:has(header[data-page-menu=shelf]) #lv-chat{bottom:144px}}
@media print{#lv-test,#lv-ask,#lv-ask-quiet,#lv-chat{display:none!important}}
`.replace(/\n/g, '');

const CHAT_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"/></svg>';

const chatUrl = (id: string) =>
  `https://go.crisp.chat/chat/embed/?website_id=${encodeURIComponent(id)}`;

/** "A", "A and B", "A, B and C", in the page's language. */
function listed(names: string[], lang: string) {
  try {
    return new Intl.ListFormat(lang, { type: 'conjunction' }).format(names);
  } catch {
    return names.join(', ');
  }
}

/** What a test page says about each tool: its owner reads it, in English. */
const TEST_WORDS = {
  wait: 'Waiting for your yes to cookies.',
  no: 'Off, because you said no. Choose “Cookies and tools” to change it.',
  loading: 'Loading…',
  loaded: 'Loaded. Now look for this visit in your account there.',
  failed:
    'It didn’t load. Check its ID, or turn off your ad blocker for this page.',
  quiet:
    'Off, because your browser asks sites not to track you. Try another browser.',
};

/** The strip at the top of a test page (`TEST_QUERY`). */
function testStrip(on: readonly ToolOn[], left: string, base: string) {
  const how = (tool: ToolOn['tool']) =>
    TOOLS[tool].group === null
      ? 'Press the chat button to try it.'
      : TOOLS[tool].asks
        ? TEST_WORDS.wait
        : TEST_WORDS.loading;
  return (
    `<section id="lv-test" lang="en" dir="ltr" aria-labelledby="lv-test-title">` +
    `<p id="lv-test-title">Test page for your tools</p>` +
    `<p>Only people with your link see this. It works for ${escape(left)}. Forms and buying are off here.</p>` +
    (on.length
      ? `<ul>${on
          .map(
            ({ tool }) =>
              `<li data-test-tool="${tool}"><b>${escape(TOOLS[tool].name)}</b> <span role="status" data-how="wait">${escape(how(tool))}</span></li>`
          )
          .join('')}</ul>`
      : `<p>No tool is on. Turn one on in Levuche, then open this page again.</p>`) +
    `<p><a href="${escape(`${base}/?${TEST_QUERY}=end`)}">Leave the test page</a></p>` +
    `</section>`
  );
}

/** Whether a page needs the script: a chat button alone doesn't. */
const scripted = (on: readonly ToolOn[]) =>
  on.some(({ tool }) => TOOLS[tool].group !== null);

/**
 * The page with its tools: the chat button, the cookie choice (unseen until
 * the script shows it, so with scripts off there's nothing to answer and
 * nothing loads), the link to what they are in the footer, and the script.
 */
export function withTools(
  html: string,
  on: readonly ToolOn[],
  base: string,
  {
    manage = false,
    test = null,
  }: {
    manage?: boolean;
    /** How long is left of a test page's link, in words. */
    test?: string | null;
  } = {}
): string {
  if (!on.length && test === null) return html;
  const lang = langOf(html);
  const words = WORDS[lang];
  // For a page in a language with no words of its own, which can run the
  // other way.
  const read = `lang="${lang}" dir="ltr"`;
  const page = `${base}/${TOOLS_PAGE}`;
  const asked = on.filter(({ tool }) => TOOLS[tool].asks);
  const groups = GROUPS.filter((group) =>
    asked.some(({ tool }) => TOOLS[tool].group === group)
  );
  const chat = on.find(({ tool }) => tool === 'crisp');
  const ask = groups.length
    ? `<div id="lv-ask" ${read}${manage ? ' class="lv-here"' : ''} role="region" aria-labelledby="lv-ask-title" hidden>` +
      `<p id="lv-ask-title">${escape(words.title)}</p>` +
      `<p>${escape(
        words.text.replace(
          '{tools}',
          listed(
            asked.map(({ tool }) => TOOLS[tool].name),
            lang
          )
        )
      )}${manage ? '' : ` <a href="${escape(page)}">${escape(words.more)}</a>`}</p>` +
      `<p id="lv-ask-said" role="status" data-all="${escape(words.all)}" data-some="${escape(words.some)}" data-none="${escape(words.none)}"></p>` +
      `<div class="lv-row"><button type="button" data-answer="none">${escape(words.no)}</button><button type="button" data-answer="all">${escape(words.yes)}</button></div>` +
      (groups.length > 1
        ? `<details><summary>${escape(words.choose)}</summary>${groups
            .map(
              (group) =>
                `<label><input type="checkbox" data-group="${group}">${escape(words.groups[group])}</label>`
            )
            .join(
              ''
            )}<button type="button" data-answer="picked">${escape(words.save)}</button></details>`
        : '') +
      `</div>`
    : '';
  const quiet =
    manage && scripted(on)
      ? `<p id="lv-ask-quiet" class="lv-here" ${read} role="status" hidden>${escape(words.quiet)}</p>`
      : '';
  const style = `<style>${STYLE}</style>`;
  const last =
    (chat
      ? `<a id="lv-chat" ${read} href="${escape(chatUrl(chat.value))}" target="_blank" rel="noopener noreferrer">${CHAT_ICON}<span>${escape(words.chat)}</span><span class="lv-sr">${escape(words.newTab)}</span></a>`
      : '') +
    (scripted(on)
      ? // A list of names and IDs our own patterns let through; `<` can't be
        // in one, and is written as code all the same.
        `<script type="application/json" id="lv-tools">${JSON.stringify({
          manage,
          ...(test === null ? {} : { test: TEST_WORDS }),
          tools: on
            .filter(({ tool }) => TOOLS[tool].group !== null)
            .map(({ tool, value }) => ({
              tool,
              id: value,
              asks: TOOLS[tool].asks,
              group: TOOLS[tool].group,
              leaves: TOOLS[tool].leaves,
            })),
        }).replace(
          /</g,
          '\\u003c'
        )}</script><script src="${escape(scriptUrl(base))}" defer></script>`
      : '');
  const end = html.lastIndexOf('</body>');
  if (end === -1) return html;
  const opened = /<body\b[^>]*>/.exec(html);
  const from = opened ? opened.index + opened[0].length : 0;
  const body = on.length
    ? withFooterLink(html.slice(from, end), page, words.page)
    : html.slice(from, end);
  // Under the page's title on the page about them; first of all elsewhere,
  // so a keyboard or a screen reader meets the question before the page.
  const under = manage ? body.lastIndexOf('</h1>') : -1;
  const at = under === -1 ? 0 : under + '</h1>'.length;
  return (
    html.slice(0, from) +
    style +
    (test === null ? '' : testStrip(on, test, base)) +
    body.slice(0, at) +
    ask +
    quiet +
    body.slice(at) +
    last +
    html.slice(end)
  );
}

/**
 * The link to what runs on the page, beside "Report this page" in its
 * footer's small print, which every live page has.
 */
function withFooterLink(body: string, page: string, words: string) {
  const at = body.lastIndexOf('/report/');
  const start = at === -1 ? -1 : body.lastIndexOf('<a ', at);
  const end = at === -1 ? -1 : body.indexOf('</a>', at);
  if (start === -1 || end === -1) return body;
  const look = /class="([^"]*)"/.exec(body.slice(start, end))?.[1] ?? '';
  return `${body.slice(0, start)}<a data-tools-link="" href="${escape(page)}" class="${look}">${escape(words)}</a>${body.slice(start)}`;
}

const scriptUrl = (base: string) =>
  `${base}/${TOOLS_SCRIPT}?v=${SCRIPT_VERSION}`;

/** Changes with the script, so a browser never runs an old one. */
export const SCRIPT_VERSION = toolsTag([{ tool: 'crisp', value: TOOLS_JS }]);

/** The script's own answer. */
export const toolsScript = () => TOOLS_JS;

/**
 * The page's content policy, opened for the tools it has on and nothing
 * else: its own script at its one address, then only what each tool's entry
 * lists. Still no inline script and nothing made into code from words.
 */
export function toolsPolicyHeader(
  policy: string,
  on: readonly ToolOn[],
  base: string
): string {
  if (!scripted(on)) return policy;
  const all = (part: 'script' | 'connect' | 'image') => [
    ...new Set(on.flatMap(({ tool }) => TOOLS[tool][part])),
  ];
  return policy
    .split('; ')
    .map((rule) => {
      if (rule.startsWith('connect-src '))
        return [rule, ...all('connect')].join(' ');
      // Pictures from any https address are open already, unless the page
      // keeps to its own (PICTURES_FROM_APP_ONLY).
      if (rule.startsWith('img-src ') && !/\shttps:(\s|$)/.test(rule))
        return [rule, ...all('image')].join(' ');
      return rule;
    })
    .concat([
      ['script-src', `${base}/${TOOLS_SCRIPT}`, ...all('script')].join(' '),
    ])
    .join('; ');
}
