import Link from 'next/link';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Tip, type TipSide } from '@/components/app-ui/tooltip';
import { buttonClasses, type ButtonLook } from '@/lib/button';
import { cn } from '@levuche/kit';

type Shared = {
  /** What the control does, read out by screen readers. */
  label: string;
  /** The words in the tooltip, when shorter than `label`. */
  tip?: string;
  icon: ReactNode;
  look?: ButtonLook;
  side?: TipSide;
  className?: string;
};

const square = 'aspect-square px-0';

/** A button that shows only an icon, with its name in a tooltip. */
export function IconButton({
  label,
  tip,
  icon,
  look = 'quiet',
  side,
  className,
  ...button
}: Shared & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>) {
  return (
    <Tip label={tip ?? label} side={side}>
      <button
        type="button"
        aria-label={label}
        {...button}
        className={buttonClasses(look, cn(square, className))}
      >
        {icon}
      </button>
    </Tip>
  );
}

/** A link that shows only an icon, with its name in a tooltip. */
export function IconLink({
  label,
  tip,
  icon,
  look = 'quiet',
  side,
  className,
  href,
  external = false,
}: Shared & { href: string; external?: boolean }) {
  const classes = buttonClasses(look, cn(square, className));
  return (
    <Tip label={tip ?? label} side={side}>
      {external ? (
        <a
          href={href}
          target="_blank"
          rel="noopener"
          aria-label={label}
          className={classes}
        >
          {icon}
        </a>
      ) : (
        <Link href={href} aria-label={label} className={classes}>
          {icon}
        </Link>
      )}
    </Tip>
  );
}
