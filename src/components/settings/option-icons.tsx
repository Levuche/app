import type { ReactNode } from 'react';
import { Svg } from '@/components/app-icons';

/*
 * Small drawings of a choice's options (#176), for the choices that
 * choice-control.ts draws as pictures: how text lines up, a corner at each
 * roundness, each shadow, a shape, a picture's ratio, a button's style.
 * Drawn like the app's icons (24 px box, 2 px stroke); the button around
 * each one carries the option's name.
 */

const CORNERS: Record<string, number> = {
  none: 0,
  sm: 3,
  md: 6,
  lg: 10,
  full: 14,
};

/** A corner from the bottom left up and round to the right. */
const corner = (r: number) =>
  r ? `M5 19V${5 + r}A${r} ${r} 0 0 1 ${5 + r} 5H19` : 'M5 19V5H19';

const SHADOWS: Record<string, number> = { none: 0, sm: 1.5, md: 3, lg: 4.5 };

/** Width and height of each picture ratio, inside the 24 px box. */
const RATIOS: Record<string, [number, number]> = {
  square: [14, 14],
  video: [20, 11.25],
  portrait: [12.8, 16],
  reel: [10.3, 16],
  wide: [21, 9],
};

function drawing(name: string, option: string): ReactNode {
  switch (name) {
    case 'align': {
      const x =
        option === 'center' ? [7, 5.5] : option === 'end' ? [10, 7] : [4, 4];
      return <path d={`M4 6h16M${x[0]} 12h10M${x[1]} 18h13`} />;
    }
    case 'radius':
      return option === 'theme' ? (
        <path d={corner(6)} strokeDasharray="2 3" />
      ) : option in CORNERS ? (
        <path d={corner(CORNERS[option])} />
      ) : null;
    case 'shadow': {
      const d = SHADOWS[option];
      if (d === undefined) return null;
      return (
        <>
          {d ? (
            <rect
              x={5 + d}
              y={5 + d}
              width={13}
              height={13}
              rx={2}
              fill="currentColor"
              stroke="none"
              opacity={0.35}
            />
          ) : null}
          <rect
            x={5}
            y={5}
            width={13}
            height={13}
            rx={2}
            fill="var(--lv-surface)"
          />
        </>
      );
    }
    case 'avatarShape':
      return option === 'circle' ? (
        <circle cx={12} cy={12} r={8} />
      ) : (
        <rect
          x={4}
          y={4}
          width={16}
          height={16}
          rx={option === 'rounded' ? 5 : 0}
        />
      );
    case 'ratio':
    case 'postRatio': {
      if (option === 'auto')
        return (
          <rect
            x={4}
            y={5}
            width={16}
            height={14}
            rx={1}
            strokeDasharray="2 3"
          />
        );
      const size = RATIOS[option];
      if (!size) return null;
      const [w, h] = size;
      return <rect x={12 - w / 2} y={12 - h / 2} width={w} height={h} rx={1} />;
    }
    case 'buttonVariant':
      return option === 'text' ? (
        <path d="M6 12h12" />
      ) : (
        <rect
          x={2}
          y={7}
          width={20}
          height={10}
          rx={5}
          fill={option === 'outline' ? 'none' : 'currentColor'}
          fillOpacity={option === 'soft' ? 0.3 : 1}
          stroke={option === 'soft' ? 'none' : 'currentColor'}
        />
      );
    // How a list section's items sit (#642).
    case 'itemLayout':
      return option === 'stack' ? (
        <path d="M4 4h16v4H4zM4 10h16v4H4zM4 16h16v4H4z" />
      ) : option === 'grid' ? (
        <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />
      ) : option === 'carousel' ? (
        // A whole card, part of the next one, and the dots under them.
        <>
          <path d="M3 5h11v10H3zM17 5h4M17 15h4M17 5v10" />
          <path d="M8 19h.01M12 19h.01M16 19h.01" />
        </>
      ) : option === 'masonry' ? (
        <path d="M4 4h7v10H4zM13 4h7v5h-7zM4 16h7v4H4zM13 11h7v9h-7z" />
      ) : null;
    default:
      return null;
  }
}

/** Whether the choice `name` has a drawing of `option`. */
export const hasOptionIcon = (name: string, option: string) =>
  drawing(name, option) !== null;

/** The drawing of `option` of the choice `name`, or null if it has none. */
export function OptionIcon({ name, option }: { name: string; option: string }) {
  const drawn = drawing(name, option);
  return drawn ? <Svg size={20}>{drawn}</Svg> : null;
}
