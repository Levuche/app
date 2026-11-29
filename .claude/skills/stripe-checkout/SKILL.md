---
name: stripe-checkout
description: Stripe behind Buildbase for the $9 Levuche add-on - how checkout is started, the Managed Payments trap that broke live checkout, reading Stripe's request logs, the seller name buyers see, tax, test purchases and refunds. Use when a checkout fails, before touching billing settings, or before a test purchase.
---

# Stripe checkout

> Shared skill. Canonical copy: `Levuche/design`
> `.claude/skills/stripe-checkout/`. Change it there too (see `levuche-skills`).

Levuche never calls Stripe directly. Buildbase holds the Stripe keys
(Billing > Credentials) and starts Stripe Checkout when the app or website
calls the SDK (`bb.addOns.purchase` in the app's Publish page, the Buy
button on levuche.com). The flow and files are in `levuche-sign-in-billing`.

Official docs: `https://docs.stripe.com/payments/checkout`,
`https://docs.stripe.com/payments/managed-payments`, and Buildbase's
`/billing/add-ons` and `/reference/error-codes` (via `buildbase`).

## Environments

- Buildbase development uses a Stripe **sandbox** (test cards like
  `4242 4242 4242 4242`). Production uses **live** keys: real money.
- Only a person changes the live catalog, prices, tax and Stripe settings.

## The Managed Payments trap (cause of the first failed live checkout)

Symptom: Buy on the Publish page said "The checkout didn't open"; the app
log said "Buildbase did not start the checkout"; nothing pointed at the
browser or CSP. Stripe's request log (Developers > Logs, failed requests)
showed:
`adaptive_pricing[enabled] must be true when Managed Payments is enabled`.

Cause: the live Stripe account had **Managed Payments on by default**, and
Buildbase sends `adaptive_pricing[enabled]=false`, which Managed Payments
refuses. Fix: the owner turned Managed Payments **off by default** in Stripe
(live mode) Settings > Managed Payments. Turning it off makes Levuche the
seller of record (tax, fraud, disputes, refunds are ours); Buildbase's
Stripe Tax option can handle tax later.

Lessons:

- When checkout fails, get the **reason** first: log `err.status`,
  `err.code`, `err.message` from the SDK (app#65 shows the code on the
  page), then read Stripe's request log for the failing minute.
- Don't tell the owner a setting is the cause until a log proves it.

## Other things buyers see

- The seller name on Checkout is the Stripe account's **public business
  name** (Settings > Business > Public details), not Buildbase's.
- The add-on's description is shown on Checkout; it's the Buildbase offer's
  description, one point per line.
- Stripe Tax was turned off in Buildbase until tax registrations exist.

## Testing a purchase

- Dev first, with a sandbox card, on app-dev.
- In production a real purchase needs the owner's yes. A 100% coupon proves
  checkout, the grant (`site` feature on the workspace) and going live, but
  not a card charge. A real $9 charge then a refund in Stripe > Payments
  proves both.
- After paying, check: Buildbase production shows the workspace with feature
  `site`, the Publish page shows live, and `<handle>.levuche.page` serves
  the page.
- A refund does **not** take a site down by itself yet (needs billing
  webhooks; see the app's `docs/SITES.md`).

## Pitfalls

- Never type a card number for the owner; never ask for one.
- `STRIPE_NOT_CONNECTED` (409): the environment has no Stripe keys.
- `RETURN_URL_DEFAULTED` / `RETURN_URL_REQUIRED`: send `successUrl` and
  `cancelUrl`, or the buyer lands on the old default.
- The Billing and receipts screen's plan-group 404s are expected while we
  sell only the add-on.

## When you learn something

Add it here in the same PR, under Pitfalls if it is a trap (see
`levuche-skills`).
