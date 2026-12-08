# Your own domain

Show your page at a domain you own, such as www.yourname.com, instead of
yourname.levuche.page. Your levuche.page link keeps working and sends
visitors to your domain, so links and QR codes you already shared don't
break. Your page, its sections, stats and short links stay the same.

An own domain is a yearly extra for one page. You pay once a year, and we
set up HTTPS for you. You need a page that has been bought, and a domain
from any registrar, such as Namecheap, GoDaddy or Cloudflare. Only the
owner and admins of the page can add or connect a domain.

## Add your own domain

1. In your page's **Settings**, open **Your own domain**, then **Set up
   your domain**. You see your address now and how it looks with your own
   domain.
2. Choose **Add your own domain**. You pay for a year on a secure checkout
   page, then come back here.

The price is shown before you pay.

## Connect your domain

1. Under **Domain**, type the domain to use, such as www.yourname.com or
   links.yourname.com, and choose **Add domain**.
2. Two records appear. Add both where your domain's DNS is managed, which
   is often your registrar:
   - a **TXT** record, which proves the domain is yours;
   - a **CNAME** record pointing to domains.levuche.page, which sends
     visitors to your page.

   Copy each value with its copy button. If your DNS host adds your domain
   to the name by itself, type only the first part: `_levuche.www` and
   `www` for www.yourname.com. Leave TTL on Auto.

3. Choose **Check again**. Each check turns to **Done** once it's seen.

The TXT record usually shows within minutes. HTTPS can take a few
minutes, and up to a day at some registrars. We keep checking for you for
the first three days, so you can close the page and come back.

Once all three checks are done, your domain is your page's main address:
Copy link, your QR codes and search engines use it.

## A bare domain (yourname.com)

Most registrars can't put a CNAME on a bare domain such as yourname.com.
Use www.yourname.com instead, and set your registrar to forward
yourname.com to it. If your DNS host supports CNAME flattening, ALIAS or
ANAME records (Cloudflare does), a bare domain works too.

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

## Remove your domain

In **Your own domain**, open **Remove domain** and confirm. Visitors to it
no longer reach your page, and your levuche.page address is the main one
again. The paid year isn't refunded. You can remove the DNS records at
your registrar afterwards.

## If something goes wrong

- **The TXT check stays on Waiting.** Check the record's name is exactly
  the one shown. Some registrars add your domain on their own, so type only
  the part before it (for www.yourname.com, `_levuche.www`). DNS can take
  up to an hour to show.
- **HTTPS stays on Waiting.** The CNAME must point to domains.levuche.page
  and must not be proxied by another service. If the page shows what
  Cloudflare says, it names the problem.
- **"Already connected to another Levuche page".** Remove it from the
  other page first, then add it here.
- **Own domains aren't open.** They aren't switched on for this address
  yet. Write to us and we'll tell you when.

## Who can do what

| Action                               | Owner | Admin | Editor | Viewer |
| ------------------------------------ | :---: | :---: | :----: | :----: |
| Add or renew your own domain         |  Yes  |  Yes  |   No   |   No   |
| Connect, check or remove the domain  |  Yes  |  Yes  |   No   |   No   |
| See the domain, its records and year |  Yes  |  Yes  |  Yes   |  Yes   |
