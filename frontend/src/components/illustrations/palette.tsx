import { useId, type ReactNode } from 'react';

/**
 * Shared palette + frame for every illustration, so they read as one set:
 * flat shapes, navy ink outlines, ocean blues with rose and amber highlights.
 * Hand-made inline SVG (no external images), so it never breaks the build
 * and scales crisply at any size.
 */
export const C = {
  ink: '#0b1b3a',
  paper: '#ffffff',
  cream: '#f4f7fd',
  cream2: '#e8eef9',
  cream3: '#d6e0f1',
  forest: '#1d4ed8',
  forest2: '#3b7bf6',
  sage: '#a5c4fd',
  mint: '#dbe6fe',
  clay: '#f43f5e',
  clayLight: '#fda4af',
  saffron: '#f1b443',
  saffronLight: '#f6c96a',
  card: '#e3b77b', // cardboard
  cardDark: '#c9975a',
};

/** Common stroke props for the hand-inked outline. */
export const line = { stroke: C.ink, strokeWidth: 3, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export function Art({
  viewBox,
  alt,
  className,
  children,
}: {
  viewBox: string;
  /** Text alternative: describe what the picture shows. */
  alt: string;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <svg viewBox={viewBox} role="img" aria-labelledby={id} className={className ?? 'h-auto w-full'} xmlns="http://www.w3.org/2000/svg">
      <title id={id}>{alt}</title>
      {children}
    </svg>
  );
}

export function Heart({ x, y, s = 1, fill = C.clay }: { x: number; y: number; s?: number; fill?: string }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      d="M0 6c0-6 8-9 12-3 4-6 12-3 12 3 0 8-12 14-12 14S0 14 0 6Z"
      fill={fill}
      {...line}
      strokeWidth={3 / s}
    />
  );
}

export function Sparkle({ x, y, s = 1, fill = C.saffron }: { x: number; y: number; s?: number; fill?: string }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      d="M0-12C1-4 4-1 12 0 4 1 1 4 0 12-1 4-4 1-12 0-4-1-1-4 0-12Z"
      fill={fill}
      stroke={C.ink}
      strokeWidth={2 / s}
      strokeLinejoin="round"
    />
  );
}

export function Leaf({ x, y, r = 0, s = 1, fill = C.forest2 }: { x: number; y: number; r?: number; s?: number; fill?: string }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
      <path d="M0 0C-4-22 10-38 26-40 28-20 16-4 0 0Z" fill={fill} {...line} strokeWidth={3 / s} />
      <path d="M2-3C8-14 14-24 22-34" fill="none" stroke={C.ink} strokeWidth={2 / s} strokeLinecap="round" opacity={0.55} />
    </g>
  );
}

/** Folded garment seen from the front (t-shirt silhouette). */
export function Shirt({ x, y, s = 1, fill = C.forest2 }: { x: number; y: number; s?: number; fill?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-14-20 0-14 14-20 30-8 22 4 14 0V26H-14V0L-22 4-30-8Z" fill={fill} {...line} strokeWidth={3 / s} />
      <path d="M-6-17C-4-11 4-11 6-17" fill="none" stroke={C.ink} strokeWidth={2.4 / s} strokeLinecap="round" />
    </g>
  );
}
