import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';

type Tone = 'default' | 'muted' | 'forest' | 'accent';

const tones: Record<Tone, string> = {
  default: 'bg-cream-50 ring-1 ring-cream-300/70 shadow-soft',
  muted: 'bg-cream-200/60 ring-1 ring-cream-300/60',
  forest: 'bg-forest-50 ring-1 ring-forest-200/70',
  accent: 'bg-terracotta-50 ring-1 ring-terracotta-100',
};

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  tone?: Tone;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  /** Adds a gentle lift on hover (for clickable cards). */
  interactive?: boolean;
}

const pads = { none: '', sm: 'p-4', md: 'p-5 sm:p-6', lg: 'p-6 sm:p-8' };

export function Card({ tone = 'default', padding = 'md', interactive, className, ...props }: CardProps) {
  return (
    <div
      {...props}
      className={cx(
        'rounded-2xl',
        tones[tone],
        pads[padding],
        interactive && 'transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-lift',
        className,
      )}
    />
  );
}

export function CardHeader({ title, description, action }: { title: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="font-display text-xl font-semibold">{title}</h2>
        {description && <p className="mt-1 text-base text-ink-500">{description}</p>}
      </div>
      {action}
    </div>
  );
}
