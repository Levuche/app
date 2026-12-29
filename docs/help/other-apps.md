# Send events to other apps

Levuche can tell another app the moment something happens on your page. A new
sign-up can go into a spreadsheet, or a sale can send a message to your phone.
Only the page's owner and admins can set this up.

## What you can send

- **From your visitors**: someone answers a form or writes to you, or signs up
  to your newsletter.
- **From your store**: something is sold, an order is refunded or marked sent,
  or a buyer disputes a payment.
- **About your money**: money reaches your bank, or can't.
- **About your page**: it's published, goes offline or is back online.
- **Your numbers**: your page's week, on Mondays, and its month, on the 1st.

Form answers and sign-ups carry what people typed, so only add an app you
trust. A sale never says who bought it or for how much: it carries the order's
number and a link to the order in Levuche.

## Before you start

You need an account with the other app. Zapier, Make and n8n are made for
this: they take what Levuche sends and pass it on to other apps, such as
Google Sheets, Slack or your newsletter tool. Zapier asks for a paid
plan to take events this way. You pay the other app yourself, if it costs
anything. Levuche doesn't charge for sending.

## Add an app

1. In the other app, start something new and choose **Webhooks** as what starts
   it. In Zapier it's **Webhooks by Zapier**, in Make **Custom webhook**. It
   gives you a web address. Copy it.
2. In Levuche, open your page's **Settings**. Under **Other apps**, open
   **Send events to other apps** and choose **Choose apps and events**.
3. Paste the address into **Address from the other app**.

![Send events to other apps, with the box for the address marked 3](pictures/other-apps-add.png)

4. Under **What to send**, tick the events you want.
5. Under **How it knows an event is really from Levuche**, keep **A secret sent
   with each event**, then choose **Add address**.
6. Levuche shows a secret, one time only. Copy it, and paste it where the
   window says. It lets the other app refuse anything that isn't from Levuche.
7. Choose **Send a test**. Levuche says if the other app took it.

A page can send to one address for now. To use a different one, remove the one
you have first. One address can carry as many kinds of events as you like, and
Zapier, Make and n8n can each pass them on to several apps.

## Finish it in the other app

The test shows the other app what an event looks like. Send yourself a real
one too: answer your own form on your live page, with made-up words. Then, in
the other app, add the step that does something with it:

- **A row in a spreadsheet for each sign-up**: add Google Sheets, choose to
  make a new row, and put the email and name in their columns.
- **A message for each sale**: add Slack, Telegram or email, and put the link
  to the order in the message.
- **A new contact in your newsletter tool**: add the tool, and match its email
  box with the email from Levuche. Do this only for people who signed up for
  your newsletter.

What people wrote in a form is under **fields**, by question, so you can pick
each answer by its name.

Zapier has two ways to start. **Catch Hook** gives you the email and the name
ready to pick, but it doesn't look at the secret, so keep its address to
yourself. **Catch Raw Hook** shows the secret, and you add a filter that checks
it, but the event comes as one piece of text.

## Change or stop it

On **Send events to other apps**, your address has a card. It says if the last
event went through.

- **Change what it gets** opens the list of events again.
- **Make a new secret** gives you a new one. The old one stops working at once,
  so paste the new one into the other app straight away.
- **Remove** stops sending there. Adding it again makes a new secret.

**Lately sent** lists the last 20 events and how each one went.

## If the other app doesn't answer

Levuche tries again by itself: after 5 minutes, then half an hour, 2 hours, 8
hours and 16 hours. After that, choose **Send again** beside the event.

If an address only fails for 3 days, or says it's gone, Levuche stops sending
there and emails the owner and admins. Check that the other app is switched
on, then choose **Start again**.

## If you write your own code

Pick **A signature on each event**. Levuche then signs each event and never
sends the secret itself. Your code checks the signature the way
[Standard Webhooks](https://www.standardwebhooks.com) describes, which has
ready-made code for most languages. The event's own number stays the same when
it's sent again, so you can leave out one you already have.

## If something goes wrong

- **You don't see Send events to other apps**: only the owner and admins can
  open it. Ask the owner to make you an admin ([Your team](team.md)).
- **"That address can’t be used"**: it has to start with https:// and be an
  address anyone on the internet can reach. Copy it again from the other app.
- **The other app refused it**: the secret there isn't the one Levuche has.
  Compare its last 4 characters with the ones on the card. If they differ, make
  a new secret and paste that one.
- **The test went through but nothing happened**: the other app has it, so
  look there. Most need to be switched on or published before they do their
  steps.
- **An event came twice**: Levuche sends again when it doesn't hear back in 5
  seconds. If the other app was slow, it can get the same one twice, with the
  same number.
