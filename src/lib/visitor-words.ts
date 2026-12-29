/*
 * The words the app itself writes for visitors on a creator's page (#1335),
 * in the languages @levuche/ui has ready words for. ui's own words (buttons,
 * units, a form's messages, the footer) come from loadPageWords; these are
 * the few lines ui has no word for: the line under a form, "Back to top",
 * the badge and the bar inside a social app's own browser. A page in any
 * other language gets the English ones, as ui's words do.
 *
 * Not here yet, and English on every page: the buy and order pages
 * (selling-copy.ts), and Levuche's own pages for an address with nothing to
 * show (sites/src/render.tsx, MISSING), which are drawn without the page's
 * design.
 *
 * Plain data, so the sites Worker, the app and Node's tests all read it.
 */
import { pageWordsLanguage, type PageLanguage } from '@levuche/ui';

export interface VisitorWords {
  /** Under a form, before a link to the creator's own Privacy policy. */
  formPrivacy: string;
  /** Under a form on a page with no such policy, before Levuche's. */
  formPrivacyLevuche: string;
  /** The button that takes the visitor to the top of the page. */
  backToTop: string;
  /** The floating badge (PageBadge). */
  badge: string;
  /** The badge on a permanent showcase. */
  badgeExample: string;
  /** The jump past that menu, for the Tab key and screen readers. */
  skipToContent: string;
  /** The menu between a site's pages, and its sheet of all of them. */
  menuPages: string;
  /** Opens that sheet, where there are more pages than places. */
  menuMore: string;
  /** After a number, how many things a page offers: "1 item", "4 items". */
  menuItem: string;
  menuItems: string;
  /** Read out after a link that opens a new tab. */
  newTab: string;
  /** In a social app's browser on Android: a link to the phone's own. */
  openInBrowser: string;
  /**
   * The same on an iPhone, where no link can: "{before} ••• {after}", with
   * `menu` read out for the dots.
   */
  openHow: { before: string; menu: string; after: string };
}

const WORDS: Record<PageLanguage, VisitorWords> = {
  en: {
    formPrivacy: 'How your details are used:',
    formPrivacyLevuche:
      'Your answers go to the person who runs this page. How Levuche handles them:',
    backToTop: 'Back to top',
    badge: 'Get your own page',
    badgeExample: 'Example page · Make one like it',
    skipToContent: 'Skip to content',
    menuPages: 'Pages',
    menuMore: 'More',
    menuItem: 'item',
    menuItems: 'items',
    newTab: '(opens in a new tab)',
    openInBrowser: 'Open in your browser',
    openHow: {
      before: 'For the full page, tap',
      menu: 'the menu button',
      after: 'and choose Open in browser.',
    },
  },
  hi: {
    formPrivacy: 'आपकी जानकारी का इस्तेमाल कैसे होता है:',
    formPrivacyLevuche:
      'आपके जवाब इस पेज को चलाने वाले व्यक्ति को मिलते हैं। Levuche उन्हें कैसे संभालता है:',
    backToTop: 'ऊपर जाएँ',
    badge: 'अपना पेज बनाएँ',
    badgeExample: 'उदाहरण पेज · ऐसा ही पेज बनाएँ',
    skipToContent: 'सीधे पेज पर जाएँ',
    menuPages: 'पेज',
    menuMore: 'और',
    menuItem: 'आइटम',
    menuItems: 'आइटम',
    newTab: '(नए टैब में खुलता है)',
    openInBrowser: 'अपने ब्राउज़र में खोलें',
    openHow: {
      before: 'पूरा पेज देखने के लिए',
      menu: 'मेन्यू बटन',
      after: 'दबाएँ और ब्राउज़र में खोलने का विकल्प चुनें।',
    },
  },
  es: {
    formPrivacy: 'Cómo se usan tus datos:',
    formPrivacyLevuche:
      'Tus respuestas llegan a quien lleva esta página. Cómo las trata Levuche:',
    backToTop: 'Volver arriba',
    badge: 'Crea tu propia página',
    badgeExample: 'Página de ejemplo · Crea una igual',
    skipToContent: 'Ir al contenido',
    menuPages: 'Páginas',
    menuMore: 'Más',
    menuItem: 'artículo',
    menuItems: 'artículos',
    newTab: '(se abre en una pestaña nueva)',
    openInBrowser: 'Abrir en tu navegador',
    openHow: {
      before: 'Para ver la página completa, toca',
      menu: 'el botón de menú',
      after: 'y elige abrir en el navegador.',
    },
  },
  de: {
    formPrivacy: 'So werden deine Angaben verwendet:',
    formPrivacyLevuche:
      'Deine Antworten gehen an die Person, die diese Seite betreibt. So geht Levuche damit um:',
    backToTop: 'Nach oben',
    badge: 'Erstell deine eigene Seite',
    badgeExample: 'Beispielseite · Erstell eine wie diese',
    skipToContent: 'Zum Inhalt springen',
    menuPages: 'Seiten',
    menuMore: 'Mehr',
    menuItem: 'Artikel',
    menuItems: 'Artikel',
    newTab: '(öffnet in einem neuen Tab)',
    openInBrowser: 'In deinem Browser öffnen',
    openHow: {
      before: 'Für die ganze Seite tippe auf',
      menu: 'die Menütaste',
      after: 'und wähle „Im Browser öffnen“.',
    },
  },
  fr: {
    formPrivacy: 'Comment vos données sont utilisées :',
    formPrivacyLevuche:
      'Vos réponses sont envoyées à la personne qui gère cette page. Comment Levuche les traite :',
    backToTop: 'Retour en haut',
    badge: 'Créez votre propre page',
    badgeExample: 'Page d’exemple · Créez la même',
    skipToContent: 'Aller au contenu',
    menuPages: 'Pages du site',
    menuMore: 'Plus',
    menuItem: 'article',
    menuItems: 'articles',
    newTab: '(s’ouvre dans un nouvel onglet)',
    openInBrowser: 'Ouvrir dans votre navigateur',
    openHow: {
      before: 'Pour voir la page entière, touchez',
      menu: 'le bouton de menu',
      after: 'et choisissez d’ouvrir dans le navigateur.',
    },
  },
  pt: {
    formPrivacy: 'Como seus dados são usados:',
    formPrivacyLevuche:
      'Suas respostas vão para quem cuida desta página. Como a Levuche as trata:',
    backToTop: 'Voltar ao topo',
    badge: 'Crie sua própria página',
    badgeExample: 'Página de exemplo · Crie uma igual',
    skipToContent: 'Ir para o conteúdo',
    menuPages: 'Páginas',
    menuMore: 'Mais',
    menuItem: 'oferta',
    menuItems: 'ofertas',
    newTab: '(abre em uma nova aba)',
    openInBrowser: 'Abrir no seu navegador',
    openHow: {
      before: 'Para ver a página completa, toque em',
      menu: 'o botão de menu',
      after: 'e escolha abrir no navegador.',
    },
  },
};

/** The app's words for a page in this language; English for one with none. */
export const visitorWords = (language: unknown): VisitorWords =>
  WORDS[pageWordsLanguage(language)];
