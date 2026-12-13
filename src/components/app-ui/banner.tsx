import type { ReactNode } from 'react';
import { cn } from '@levuche/kit';
import { bannerRole, bannerToneClasses, type BannerTone } from '@/lib/app-ui';

const icons: Record<BannerTone, ReactNode> = {
  info: <path d="M9 8.25v4.5M9 5.5h.01" />,
  warn: <path d="M9 5.75v4M9 12.5h.01" />,
  ok: <path d="M5.75 9.25l2.25 2.25 4.25-4.75" />,
  err: <path d="M6.75 6.75l4.5 4.5M11.25 6.75l-4.5 4.5" />,
};

/**
 * A lasting message about the whole screen, at the top of its content
 * (app#840). One per screen, the most urgent; it stays until the cause is
 * fixed. The title says the state, the line under it why or what's next,
 * and one secondary button fixes it. Use a toast for the result of
 * something the person just did.
 */
export function Banner({
  tone = 'info',
  title,
  children,
  action,
  className,
}: {
  tone?: BannerTone;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={bannerRole(tone)}
      data-banner={tone}
      className={cn(
        'font-app text-app-body rounded-app-lg flex flex-wrap items-start gap-3 px-4 py-3',
        bannerToneClasses[tone],
        className
      )}
    >
      <svg
        aria-hidden
        viewBox="0 0 18 18"
        className="mt-px size-[18px] shrink-0 fill-none stroke-current [stroke-width:1.75] [stroke-linecap:round] [stroke-linejoin:round]"
      >
        <circle cx="9" cy="9" r="7.25" />
        {icons[tone]}
      </svg>
      <div className="min-w-0 flex-1 basis-48">
        <p className="m-0 font-semibold">{title}</p>
        {children ? <div className="m-0">{children}</div> : null}
      </div>
      {action ? <div className="flex gap-2 self-center">{action}</div> : null}
    </div>
  );
}
