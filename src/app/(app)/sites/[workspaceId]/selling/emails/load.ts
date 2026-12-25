import { buildbase } from '@/lib/buildbase-config';
import { currentSessionId } from '@/lib/buildbase';
import { siteStore } from '@/lib/db';
import { readSellerContact } from '@/lib/seller-contact';
import { readAllSales } from '@/lib/selling';
import { buyerEmailStore } from '@/lib/selling/buyer-email-store';
import { buyersToEmail, type NewsPerson } from '@/lib/selling/buyer-emails';
import { buyerEmailsOn } from '@/lib/selling/buyer-news';
import { ORDERS_READ_MAX } from '@/lib/selling/orders-view';
import { readKillSwitch, sellingOpen } from '@/lib/selling/switches';
import { sellingDb } from '@/lib/selling/db';
import { database, databases, type SiteAccess } from '@/lib/sites';

/** Who the page's emails can go to now, and as whom. */
export interface NewsAudience {
  people: NewsPerson[];
  /** Each product someone here bought, by its title as sold. */
  products: { id: string; title: string }[];
  seller: string;
  /** The page has more orders than were read. */
  more: boolean;
}

/**
 * The buyers who said yes to news (#279), read from Buildbase with the
 * person's own session, so it checks again that they may see sales. Null
 * when it can't be read. No name or address leaves this function.
 */
export async function newsAudience(
  access: SiteAccess
): Promise<NewsAudience | null> {
  const { site } = access;
  const store = buyerEmailStore(sellingDb(await databases()), site.id);
  try {
    const yeses = await store.yeses();
    const nobody = { people: [], products: [], seller: site.name, more: false };
    if (!yeses.length) return nobody;
    const [{ orders, more }, stops] = await Promise.all([
      readAllSales({
        serverUrl: buildbase.serverUrl,
        sessionId: await currentSessionId(),
        workspaceId: site.workspaceId,
        max: ORDERS_READ_MAX,
      }),
      store.stops(),
    ]);
    const people = await buyersToEmail(site.id, orders, yeses, stops);
    const bought = new Set(people.flatMap((person) => person.itemIds));
    const titles = new Map<string, string>();
    for (const { items } of orders)
      for (const item of items)
        if (bought.has(item.id) && !titles.get(item.id))
          titles.set(item.id, item.title);
    return {
      people,
      products: [...titles]
        .map(([id, title]) => ({ id, title }))
        .sort((a, b) => a.title.localeCompare(b.title)),
      seller: orders.find((order) => order.seller)?.seller || site.name,
      more,
    };
  } catch (error) {
    console.error(
      'selling emails: buyers',
      error instanceof Error ? error.name : 'unknown'
    );
    return null;
  }
}

/** The seller's contact as saved; an email needs its postal address too. */
export async function emailContact(access: SiteAccess) {
  const { id, workspaceId } = access.site;
  const contact = readSellerContact(
    await siteStore(await database(), { workspaceId }).legal(id)
  );
  return contact?.address
    ? { email: contact.email, address: contact.address }
    : null;
}

/** Whether this page may send emails at all now: every switch, and live. */
export async function mayEmail(access: SiteAccess): Promise<boolean> {
  return (
    buyerEmailsOn(process.env) &&
    access.site.status === 'live' &&
    sellingOpen(access.site, {
      env: process.env,
      killSwitchOn: await readKillSwitch(await database()),
    })
  );
}
