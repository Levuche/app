# Your own domain

Show your page at a domain you own, such as www.yourname.com, instead of
yourname.levuche.page. Your levuche.page link keeps working and sends
visitors to your domain, so links and QR codes you already shared don't
break. Your page, its sections, stats and short links stay the same.

An own domain is a yearly extra for one page. You pay once a year, and we
make the address secure for you. You need two things:

- a page you've [bought](publishing.md#buy-your-page), so it can go live;
- a domain of your own. You can buy one from a company such as Namecheap,
  GoDaddy or Cloudflare.

Only the page's owner and admins can add or connect a domain.

## Add your own domain

1. In your page's **Settings**, open **Your own domain**, then **Set up
   your domain**. You see your address now and how it looks with your own
   domain.

![Your own domain in Settings, with your address now and with your own domain, and what stays the same, marked 1, above the Add your own domain button](pictures/domain-offer.png)

2. Choose **Add your own domain**. You pay for a year on a secure checkout
   page, then come back here.

The checkout page shows the year's price before you pay.

## Connect your domain

1. Under **Domain**, type the domain to use, such as www.yourname.com or
   links.yourname.com, and choose **Add domain**.

![The Domain box with www.yourname.com typed in and the Add domain button, marked 2](pictures/domain-type.png)

2. Two settings appear. Add both at the company you bought your domain
   from, on the page it calls **DNS**:
   - the first, which that company calls **TXT**, proves the domain is yours.
     Its value starts with `levuche-verify=`, then a code made for your page;
   - the second, which it calls **CNAME**, sends visitors to your page. Its
     value is domains.levuche.page.

   Copy each value with its copy button. If the company adds your domain to
   the name by itself, type only the first part: `_levuche.www` and `www`
   for www.yourname.com. If it asks for a **TTL**, leave it on Auto.

![The two settings for www.yourname.com, each with a copy button, marked 3, above the three checks and Check again](pictures/domain-records.png)

3. Choose **Check again**. There are three checks, and each turns to
   **Done** once it's seen:
   - **You own the domain**: we found the first setting.
   - **It opens your page**: the second setting sends visitors here.
   - **It's secure, with the padlock**: browsers show the padlock beside your
     address.

The first check usually turns to Done within minutes. The padlock can take a
few minutes, and up to a day with some companies. We keep checking for you for
the first three days, so you can close the page and come back.

Once all three checks are done, your domain is your page's main address:
Copy link, your QR codes and search engines use it. If you sell, your
buyers' order pages stay on yourname.levuche.page, so their links always
work.

![www.yourname.com live with all three checks Done, and the Renewal box, marked 4, with the date the year ends and Keep your domain another year](pictures/domain-live.png)

## Tell Google about your domain

Google finds your new address by itself, but you can help it along, and see
what people search to find you:

1. In [Google Search Console](https://search.google.com/search-console),
   choose **Add property**, then **Domain**, and type yourname.com. This
   covers www and every other address on your domain.
2. Google shows a setting to add, called **TXT**. Add it in the same place as
   the ones for Levuche, then choose **Verify**. Leave it there afterwards.
3. Open **Sitemaps** and add your page's list,
   `https://www.yourname.com/sitemap.xml`, with your own domain in it.

In the first weeks, Google moves what it knows about your levuche.page
address over to your domain, and your place in search results can go up and
down while it does. A domain of your own doesn't put you higher by itself. It
gives your page an address in your name that stays yours.
[Get your page on Google](google.md) covers what helps a page be found.

## Where to add the settings

They go at the company you bought your domain from. These are the usual
places. If a menu has moved, look for **DNS**.

- **Cloudflare**: open your domain, then **DNS**, and choose **Add record**.
  For the second setting, choose **DNS only** under **Proxy status**.
- **GoDaddy**: open your domain in your Domain Portfolio, choose the **DNS**
  tab, then **Add New Record**.
- **Namecheap**: choose **Domain List**, then **Manage** beside your domain.
  Open **Advanced DNS** and choose **Add New Record**.
- **Porkbun**: in **Domain Management**, choose **DNS** under your domain, then
  **Add Record**.
- **Squarespace**: open your domain, then **DNS**, and add them there.

If there's already one named `www`, such as a parking page, remove it
first. Two with the same name get in each other's way.

## An address without www (yourname.com)

Many companies can't connect an address without www, such as yourname.com.
Use www.yourname.com instead, and have yourname.com forward to it. In your
domain's settings, look for **Forwarding** or **Redirect**, send yourname.com
to https://www.yourname.com, and pick **permanent** (301) if it asks. A few
companies, such as Cloudflare, can connect yourname.com itself.

## Renew

**Renewal** shows when your year ends. Choose **Keep your domain another
year** any time: the new year starts when the current one ends, so you
never lose days. We email the page's owner and admins 30 days and 7 days
before the year ends, and again on the day it ends.

## If your year ends

If a year isn't renewed, or its payment is refunded, your domain stays
connected but sends every visitor to your levuche.page address, on the same
page they asked for. Choose **Turn your domain back on** and it shows your page again at once,
with nothing to set up.

![A domain whose year ended: it sends visitors to the levuche.page address, and Turn your domain back on is ringed](pictures/domain-lapsed.png)

## Remove your domain

In **Your own domain**, open **Remove domain** and confirm. Visitors to it
no longer reach your page, and your levuche.page address is the main one
again. Afterwards you can delete what you added for Levuche in your
domain's settings, at the company you bought it from.

Removing it doesn't refund the year. To get that money back,
[cancel it](publishing.md#cancel-and-get-your-money-back) in **Settings**,
under **Payment**, within 14 days of paying, as the
[Refund policy](https://levuche.com/refunds) says.

## If something goes wrong

- **You own the domain stays on Waiting.** Check that the first setting's name
  is exactly the one shown. Some companies add your domain on their own, so
  type only the part before it (for www.yourname.com, `_levuche.www`). It can
  take up to an hour to show.
- **The padlock stays on Waiting.** The second setting's value must be
  domains.levuche.page, with nothing else in between, such as Cloudflare's
  proxy. If the page shows what Cloudflare says, it names the problem.
- **"Already connected to another Levuche page".** Remove it from the
  other page first, then add it here.
- **"Own domains aren't open on this address yet."** You see this in a
  copy of Levuche that isn't set up for own domains, such as a test copy.
  On app.levuche.com, the owner and admins of any page that has been bought
  can add one. If you see this message there,
  [contact us](https://levuche.com/contact).

## Who can do what

| Action                                | Owner | Admin | Editor | Viewer |
| ------------------------------------- | :---: | :---: | :----: | :----: |
| Add or renew your own domain          |  Yes  |  Yes  |   No   |   No   |
| Connect, check or remove the domain   |  Yes  |  Yes  |   No   |   No   |
| See the domain, its settings and year |  Yes  |  Yes  |  Yes   |  Yes   |
