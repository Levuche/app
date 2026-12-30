import type { Metadata } from 'next';
import Link from 'next/link';
import { GuideLink } from '@/components/guide-link';
import { LocalTime } from '@/components/local-time';
import { Allowed, WhoCan } from '@/components/role-notice';
import { sendWords } from '@/lib/email-tool-help';
import { sealSecret } from '@/lib/email-tool-keys';
import { EMAIL_TOOLS, emailTool } from '@/lib/email-tool-words';
import { emailTools } from '@/lib/email-tools';
import { KEEP_SENDS_DAYS } from '@/lib/event-sends';
import { database, getSite } from '@/lib/sites';
import { PolicySentence, SendAgain, ToolCard } from './tool-card';

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `Email tools for ${site.name}` };
}

/**
 * The email tools a page's newsletter sign-ups go to (src/lib/email-tools.ts),
 * on their own screen under Settings: connect one with its key, pick a list,
 * and see what went. Seen by those who see the page's audience, changed by
 * the owner and admins (`connectEmailTools`). No email and no whole key is
 * ever on it.
 */
export default async function EmailToolsPage({ params }: Props) {
  const { workspaceId } = await params;
  const access = await getSite(workspaceId);
  const { site, allows } = access;
  const may = allows('connectEmailTools');
  const store = emailTools(await database(), site.id, {
    secret: sealSecret(process.env),
  });
  const [connections, sends] = allows('seeAudience')
    ? await Promise.all([store.list(), store.sends()])
    : [[], []];
  const byTool = new Map(connections.map((one) => [one.tool, one]));
  const inUse = EMAIL_TOOLS.filter(({ id }) => byTool.get(id)?.listId);

  return (
    <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
      <div className="flex max-w-180 flex-col gap-2">
        <Link
          href={`/sites/${workspaceId}/settings`}
          className="text-app-small self-start font-semibold underline"
        >
          Back to Settings
        </Link>
        <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
          Email tools
        </h1>
        <p className="m-0">
          When someone signs up to your newsletter, Levuche can add them to your
          list in the email tool you already use. Only sign-ups go there: never
          people who write to you, answer a form or buy something.
        </p>
        <GuideLink guide="email-tools" className="-ml-3 self-start" />
      </div>
      <Allowed
        access={access}
        action="seeAudience"
        fallback={<WhoCan action="connectEmailTools" />}
      >
        <section
          data-email-tools
          aria-labelledby="tools-heading"
          className="flex max-w-180 flex-col gap-4"
        >
          <h2
            id="tools-heading"
            className="text-app-title text-lv-text m-0 font-semibold"
          >
            Where sign-ups go
          </h2>
          {may ? null : <WhoCan action="connectEmailTools" />}
          {EMAIL_TOOLS.map(({ id }) => (
            <ToolCard
              key={id}
              workspaceId={workspaceId}
              tool={id}
              connection={byTool.get(id) ?? null}
              may={may}
            />
          ))}
        </section>

        {inUse.length ? (
          <section
            data-policy-sentences
            aria-labelledby="policy-heading"
            className="flex max-w-180 flex-col gap-3"
          >
            <h2
              id="policy-heading"
              className="text-app-title text-lv-text m-0 font-semibold"
            >
              Tell your visitors
            </h2>
            <p className="m-0">
              Your privacy policy should say where sign-ups go. Copy this into{' '}
              <Link
                href={`/sites/${workspaceId}/settings?open=policies`}
                className="text-lv-link underline underline-offset-4"
              >
                your policies
              </Link>
              .
            </p>
            {inUse.map((tool) => (
              <PolicySentence key={tool.id} tool={tool.id} />
            ))}
          </section>
        ) : null}

        {sends.length ? (
          <section
            aria-labelledby="sends-heading"
            className="flex max-w-180 flex-col gap-3"
          >
            <h2
              id="sends-heading"
              className="text-app-title text-lv-text m-0 font-semibold"
            >
              Lately sent
            </h2>
            <ul
              data-sends
              className="bg-lv-surface border-lv-line rounded-app-lg m-0 flex list-none flex-col border p-0"
            >
              {sends.map((send) => (
                <li
                  key={send.id}
                  data-send={send.state}
                  className="border-lv-line flex flex-col gap-1 border-t p-4 first:border-t-0"
                >
                  <span
                    id={`send-${send.id}`}
                    tabIndex={-1}
                    className="font-semibold outline-none"
                  >
                    A newsletter sign-up
                  </span>
                  <span className="text-lv-text-2 text-app-small">
                    <LocalTime iso={send.madeAt} />, to{' '}
                    {emailTool(send.tool).name}
                  </span>
                  <span>{sendWords(send.tool, send.state, send.outcome)}</span>
                  {may ? (
                    <SendAgain
                      workspaceId={workspaceId}
                      id={send.id}
                      tool={send.tool}
                      show={send.state === 'failed'}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
            <p className="text-lv-text-2 text-app-small m-0">
              The last 20, kept for {KEEP_SENDS_DAYS} days. Who signed up is
              under{' '}
              <Link
                href={`/sites/${workspaceId}/answers`}
                className="text-lv-link underline underline-offset-4"
              >
                Answers
              </Link>
              .
            </p>
          </section>
        ) : null}
      </Allowed>
    </main>
  );
}
