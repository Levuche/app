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
      className="font-app bg-lv-surface border-lv-line rounded-app-lg flex flex-col gap-3 border p-4"
    >
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <h2 id="first-steps" className="text-app-heading m-0 flex-1">
            Get your page out
          </h2>
          <p className="text-lv-text-2 text-app-small m-0 tabular-nums">
            {done} of {steps.length} done
          </p>
        </div>
        <div
          aria-hidden
          className="bg-lv-surface-2 h-1 overflow-hidden rounded-full"
        >
          <span
            className="bg-lv-primary block h-full rounded-full"
            style={{ width: `${(done / Math.max(1, steps.length)) * 100}%` }}
          />
        </div>
      </div>
      <ol className="m-0 flex list-none flex-col gap-0.5 p-0">
        {steps.map((step, index) => (
          <li
            key={step.id}
            data-step={step.id}
            data-done={step.done}
            data-next={step === next || undefined}
            className={
              step === next
                ? 'bg-lv-brand-soft rounded-app-md flex flex-wrap items-center gap-x-3 gap-y-2 px-2 py-1.5'
                : 'px-2'
            }
          >
            {step.done ? (
              <span className="min-h-app-control text-lv-text-3 inline-flex items-center gap-3">
                <span className="bg-lv-success text-lv-surface inline-flex size-6 shrink-0 items-center justify-center rounded-full">
                  <CheckIcon size={14} />
                </span>
                <span className="line-through">
                  {step.label}
                  <span className="sr-only">, done</span>
                </span>
              </span>
            ) : step === next ? (
              <>
                <span className="min-h-app-control inline-flex min-w-0 flex-1 items-center gap-3 font-medium">
                  <span
                    aria-hidden
                    className={`${number} border-lv-primary text-lv-primary`}
                  >
                    {index + 1}
                  </span>
                  {step.label}
                  <span className="sr-only">, next</span>
                </span>
                <Link
                  href={`/sites/${workspaceId}${next.path}`}
                  data-next-step={next.id}
                  className={buttonClasses('primary', 'h-8 px-3')}
                >
                  {next.action}
                  <LinkPending />
                </Link>
              </>
            ) : (
              <Link
                href={`/sites/${workspaceId}${step.path}`}
                className="min-h-app-control text-lv-text inline-flex items-center gap-3 underline-offset-4 hover:underline"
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
    </section>
  );
}
