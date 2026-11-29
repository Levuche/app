import Link from 'next/link';
import { CheckIcon } from '@/components/app-icons';
import type { FirstStep } from '@/lib/first-steps';

/**
 * The first steps card on a site's overview (#25): done steps ticked, the
 * rest a link to the screen that does them. The overview leaves it out once
 * every step is done, and for viewers.
 */
export function FirstSteps({
  workspaceId,
  steps,
}: {
  workspaceId: string;
  steps: FirstStep[];
}) {
  const done = steps.filter((step) => step.done).length;
  return (
    <section
      aria-labelledby="first-steps"
      data-first-steps
      className="bg-lv-card border-lv-border rounded-card p-card flex flex-col gap-3 border-2"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="first-steps" className="text-lead m-0 font-bold">
          First steps
        </h2>
        <p className="text-lv-text-2 text-small m-0">
          {done} of {steps.length} done
        </p>
      </div>
      <ol className="m-0 grid list-none gap-1 p-0 sm:grid-cols-2">
        {steps.map((step, index) => (
          <li key={step.id} data-step={step.id} data-done={step.done}>
            {step.done ? (
              <span className="min-h-control text-lv-text-2 inline-flex items-center gap-3">
                <span className="bg-lv-success-bg text-lv-success inline-flex size-7 shrink-0 items-center justify-center rounded-full">
                  <CheckIcon size={16} />
                </span>
                <span>
                  {step.label}
                  <span className="sr-only">, done</span>
                </span>
              </span>
            ) : (
              <Link
                href={`/sites/${workspaceId}${step.path}`}
                className="min-h-control text-lv-link inline-flex items-center gap-3 font-semibold underline-offset-4 hover:underline"
              >
                <span
                  aria-hidden
                  className="border-lv-field-border text-lv-text text-small inline-flex size-7 shrink-0 items-center justify-center rounded-full border-2 font-bold"
                >
                  {index + 1}
                </span>
                {step.label}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
