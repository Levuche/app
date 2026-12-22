import {
  DRAWING_HEIGHT,
  DRAWING_WIDTH,
  sectionDrawing,
  type DrawingMark,
} from '@/lib/section-drawings';

/** How strong each tone is drawn, in the row's own colour. */
const STRENGTH = { ink: 0.9, soft: 0.35 } as const;
const STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeOpacity: STRENGTH.ink,
  strokeWidth: 1.3,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

function Mark({ mark }: { mark: DrawingMark }) {
  switch (mark.is) {
    case 'bar':
      return (
        <rect
          x={mark.x}
          y={mark.y}
          width={mark.w}
          height={mark.h}
          rx={mark.r}
          fill="currentColor"
          fillOpacity={STRENGTH[mark.tone]}
        />
      );
    case 'box':
      return (
        <rect
          x={mark.x}
          y={mark.y}
          width={mark.w}
          height={mark.h}
          rx={mark.r}
          strokeDasharray={mark.dashed ? '2 1.6' : undefined}
          {...STROKE}
        />
      );
    case 'dot':
      return (
        <circle
          cx={mark.x}
          cy={mark.y}
          r={mark.r}
          fill="currentColor"
          fillOpacity={STRENGTH[mark.tone]}
        />
      );
    case 'ring':
      return <circle cx={mark.x} cy={mark.y} r={mark.r} {...STROKE} />;
    case 'line':
      return <path d={mark.d} {...STROKE} />;
    case 'shape':
      return (
        <path
          d={mark.d}
          fill="currentColor"
          fillOpacity={STRENGTH[mark.tone]}
        />
      );
  }
}

/**
 * A section's small drawing for "Add a section" (#705), from
 * `SECTION_DRAWINGS`, in the colour of the words around it so it follows
 * light and dark. It's a picture beside the section's name, so it says
 * nothing to a screen reader. A type with no drawing draws nothing:
 * `section-drawings.test.ts` fails first.
 */
export function SectionDrawing({ type }: { type: string }) {
  const marks = sectionDrawing(type);
  if (!marks) return null;
  return (
    <svg
      data-section-drawing={type}
      viewBox={`0 0 ${DRAWING_WIDTH} ${DRAWING_HEIGHT}`}
      width={DRAWING_WIDTH * 1.5}
      height={DRAWING_HEIGHT * 1.5}
      aria-hidden
      focusable="false"
    >
      {marks.map((mark, at) => (
        <Mark key={at} mark={mark} />
      ))}
    </svg>
  );
}
