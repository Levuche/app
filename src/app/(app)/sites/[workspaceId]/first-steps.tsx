import Link from 'next/link';
import { CheckIcon } from '@/components/app-icons';
import { LinkPending } from '@/components/link-pending';
import { buttonClasses } from '@/lib/button';
import type { FirstStep } from '@/lib/first-steps';

const number =
  'text-app-small inline-flex size-6 shrink-0 items-center justify-center rounded-full border font-semibold tabular-nums';

/**
 * The first steps on a site's Home (#25), while the page is being set up:
 * done steps ticked, the next one with the screen's one main button, the
 * ones after it a link each, so a creator can skip ahead. Home leaves it out
 * once every step is done, and for viewers.
 */
export function FirstSteps({
  workspaceId,
  steps,
}: {
  workspaceId: string;
  steps: FirstStep[];
}) {
  const done = steps.filter((step) => step.done).length;
  const next = steps.find((step) => !step.done);
  return (
    <section
      aria-labelledby="first-steps"
      data-first-steps
      className="font-app bg-lv-surface border-lv-line rounded-app-lg flex flex-col gap-4 border p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id="first-steps" className="text-app-heading m-0">
          Get your page out
        </h2>
        <p className="text-lv-text-2 text-app-small m-0">
          {done} of {steps.length} done
        </p>
      </div>
      <ol className="m-0 flex list-none flex-col gap-1 p-0">
        {steps.map((step, index) => (
          <li
            key={step.id}
            data-step={step.id}
            data-done={step.done}
            data-next={step === next || undefined}
          >
            {step.done ? (
              <span className="min-h-app-control text-lv-text-2 inline-flex items-center gap-3">
                <span className="bg-lv-success-soft text-lv-on-success-soft inline-flex size-6 shrink-0 items-center justify-center rounded-full">
                  <CheckIcon size={16} />
                </span>
                <span>
                  {step.label}
                  <span className="sr-only">, done</span>
                </span>
              </span>
            ) : step === next ? (
              <span className="min-h-app-control inline-flex items-center gap-3 font-semibold">
                <span
                  aria-hidden
                  className={`${number} border-lv-primary bg-lv-primary text-lv-on-primary`}
                >
                  {index + 1}
                </span>
                {step.label}
                <span className="sr-only">, next</span>
              </span>
            ) : (
              <Link
                href={`/sites/${workspaceId}${step.path}`}
                className="min-h-app-control text-lv-text inline-flex items-center gap-3 font-medium underline-offset-4 hover:underline"
              >
                <span
                  aria-hidden
                  className={`${number} border-lv-line-strong text-lv-text-2`}
                >
                  {index + 1}
                </span>
                {step.label}
                <LinkPending />
              </Link>
            )}
          </li>
        ))}
      </ol>
      {next ? (
        <Link
          href={`/sites/${workspaceId}${next.path}`}
          data-next-step={next.id}
          className={buttonClasses('primary', 'self-start')}
        >
          {next.action}
          <LinkPending />
        </Link>
      ) : null}
    </section>
  );
}
