# Send sign-ups to your email tool

When someone signs up to your newsletter, Levuche can add them to your list in
the email tool you already use: Mailchimp, Kit, MailerLite, Klaviyo or
beehiiv. Only the page's owner and admins can set this up.

## What is sent, and who isn't

Levuche sends one thing: the email address of each new newsletter sign-up.

- **People who write to you** with a contact form, answer a form or buy
  something are never added. They didn't ask for your newsletter.
- **People who left your emails** stay out. If someone unsubscribed in your
  email tool and signs up on your page again, Levuche doesn't add them. They
  can join again through a sign-up form from the tool itself.
- **People who stopped your page's emails** from Levuche aren't added after
  that, unless they sign up again.
- **People already on your list** are never added twice.
- **People asked to confirm by an email from Levuche** are sent once they have.

Sign-ups from before you connected aren't sent, unless the person signs up
again. You can download those on the
**Answers** screen and add them to your tool there.

It works on every page, with or without your own domain, and you don't need to
publish again. Your visitor sees your thank-you at once, whatever your email
tool is doing.

## Connect your email tool

1. Open your page's **Settings**. Under **Other apps**, open **Email tools**
   and choose **Connect an email tool**.
2. Choose **Connect** beside your tool. Levuche shows where to find your key.
   A key is a long line of letters and numbers that lets Levuche add people
   to your list, without your password.
3. Paste the key and choose **Check the key**. Levuche asks your tool if it's
   right.
4. Choose where new sign-ups go, then **Start sending**.

Give Levuche a key of its own, so you can delete it in your tool without
stopping anything else. Levuche keeps it locked away and never shows it again,
only its last 4 characters.

You can connect several tools at the same time, with one list in each.

## Where to find your key

### Mailchimp

1. Choose your profile picture, then **Profile**.
2. Open **Extras** and choose **API keys**.
3. Choose **Create A Key**, name it Levuche, and copy it.

You pick an audience. Tick **Ask people to confirm in Mailchimp** if you want
Mailchimp to email each new person a link first.

Mailchimp's keys stop after a year. Levuche emails you when that happens, and
you paste a new one.

### Kit

1. Open **Developer Settings**.
2. Under **V4 Keys**, choose **Add a new key** and name it Levuche.
3. Copy it before you leave that screen.

You pick a form. People join as confirmed, and Kit doesn't ask them again.

### MailerLite

1. Open **Integrations**, then choose **Use** beside **MailerLite API**.
2. Choose **Generate new token**, name it Levuche, and allow any IP address.
3. Copy it.

You pick a group. MailerLite asks people to confirm if you switched that on in
your account there.

### Klaviyo

1. Choose your company's name at the bottom left, then **Settings**, then
   **API keys**.
2. Choose **Create Private API Key**, name it Levuche, and pick **Custom Key**.
3. Give it **Read/Write Access** to Lists, Profiles and Subscriptions, and
   **Read Access** to Accounts.
4. Choose **Create**, then **Copy Key**. It starts with pk_.

You pick a list. Klaviyo asks people to confirm if that list is set to.

### beehiiv

1. Open **Settings**, then **API** under **Workspace Settings**.
2. Choose **Create New API Key** and name it Levuche. beehiiv asks you to prove
   who you are before your first key.
3. If it asks what the key may do, let it read publications and write
   subscriptions.
4. Copy it.

You pick a publication. Tick **Ask people to confirm in beehiiv** if you want
beehiiv to email each new person a link first. Unticked, your own setting in
beehiiv counts.

## Tell your visitors

Your privacy policy should say which company gets the email addresses. If you
wrote it in Levuche, that's done for you: the words are added at its end when
you connect a tool, and taken out when you disconnect it.

If [your policy](policies.md) is on another site, copy the words from the
**Email tools** screen into it.

## See how it's going

Each tool has a card that says how it's doing:

- **Not tried yet**: it's connected, and nobody has signed up since.
- **Working**: the last sign-up arrived.
- **Last one failed**: the card says why. Levuche tries again by itself.
- **Choose a list**: pick where new sign-ups go.
- **Needs connecting again**: your tool no longer accepts the key.

**Check the connection** asks your tool if the key and the list are still good.
It adds nobody.

**Add my email** puts your own address in the list, so you see one arrive. It
works before your page is live, so you can try your tool before you buy
anything.

**Lately sent** lists the last 20 and how each one went. It never shows who
they were. That's under [Answers](answers.md).

## Change or stop it

- **Change** picks another list. It counts for new sign-ups from then on.
- **Use a new key** swaps the key and keeps your list.
- **Disconnect** deletes the key at once and stops sending. People already in
  your tool stay there, and your sign-ups stay in Levuche.

A change counts at once, also for sign-ups that are still waiting to go.

Deleting your page deletes its keys too. If you bring the page back, connect
your tool again.

## If something goes wrong

- **You don't see your email tool's card buttons**: only the owner and admins
  can change this. Ask the owner to make you an admin ([Your team](team.md)).
- **"doesn't know this key"**: copy it again, all of it. If you closed the
  window where it was shown, make a new one.
- **"doesn't let it do what's needed"**: the key was made with too little
  access. Make a new one with the steps above.
- **It says Needs connecting again**: the key was deleted or has ended. Choose
  **Connect again** and paste a new one. Sign-ups of the last 30 days that
  waited are sent then.
- **Your tool was down**: Levuche tries again after 5 minutes, then half an
  hour, 2 hours, 8 hours and 16 hours. After that it stops, and emails you
  once. When your tool works again, choose **Send all again** on its card, or
  **Send again** beside one sign-up.
- **It says Not added after Send again**: that person had left your emails in
  your tool, so they stay out.
- **A sign-up went but you can't find the person**: they may still have to
  press the link in the email your tool sent them. Look among the people who
  haven't confirmed yet.
