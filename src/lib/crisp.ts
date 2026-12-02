/**
 * Crisp live chat (#203), the way Buildbase's console uses it: a support
 * channel for people already in the product. It loads only when someone
 * presses "Chat with us", so nobody who never chats gets Crisp's cookies,
 * and only when NEXT_PUBLIC_CRISP_WEBSITE_ID is set (a public id).
 *
 * Crisp is told the Buildbase user id after the chat opens (#168), never an
 * email or a name.
 */

/** Where Crisp's widget loads from, and where it talks to. */
export const CRISP_SCRIPT_ORIGIN = 'https://client.crisp.chat';
export const CRISP_CONNECT_ORIGINS = [
  'https://*.crisp.chat',
  'wss://*.crisp.chat',
];

/** The website id from the environment, or null when unset or malformed. */
export function crispWebsiteId(value: string | undefined): string | null {
  const id = value?.trim();
  return id && /^[0-9a-f-]{36}$/i.test(id) ? id.toLowerCase() : null;
}

/**
 * `window.$crisp` before and after the widget loads: a plain array holding
 * commands, then the live client. Both take `push`.
 */
type CrispQueue = { push: (command: unknown[]) => void };
type Scope = {
  $crisp?: CrispQueue;
  CRISP_WEBSITE_ID?: string;
  document: Pick<Document, 'createElement' | 'head'>;
};

const browserScope = (): Scope | undefined =>
  typeof window === 'undefined' ? undefined : (window as unknown as Scope);

/**
 * Queues a command whether or not the widget has loaded. Never replaces an
 * existing `$crisp`: after loading, that would throw the client away.
 */
function push(scope: Scope, command: unknown[]) {
  if (!scope.$crisp) scope.$crisp = [] as unknown as CrispQueue;
  scope.$crisp.push(command);
}

/**
 * Opens the chat, loading the widget the first time. Crisp's own bubble
 * hides again when the chat is closed, so it never covers the editor.
 */
export function openChat(
  websiteId: string,
  userId: string | null,
  scope: Scope | undefined = browserScope()
): void {
  if (!scope) return;
  const firstTime = !scope.CRISP_WEBSITE_ID;
  if (firstTime) {
    scope.CRISP_WEBSITE_ID = websiteId;
    push(scope, ['safe', true]);
    push(scope, ['on', 'chat:closed', () => push(scope, ['do', 'chat:hide'])]);
  }
  if (userId) push(scope, ['set', 'session:data', [[['account', userId]]]]);
  push(scope, ['do', 'chat:show']);
  push(scope, ['do', 'chat:open']);
  if (firstTime) {
    const script = scope.document.createElement('script');
    script.src = `${CRISP_SCRIPT_ORIGIN}/l.js`;
    script.async = true;
    scope.document.head.appendChild(script);
  }
}

/**
 * Ends the chat session on sign-out, so the next person on the same browser
 * doesn't open someone else's conversation. Nothing when it never loaded.
 */
export function endChat(scope: Scope | undefined = browserScope()): void {
  if (!scope?.CRISP_WEBSITE_ID) return;
  push(scope, ['do', 'session:reset']);
  push(scope, ['do', 'chat:hide']);
}
