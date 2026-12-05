import type { ComponentProps, ReactNode } from 'react';
import { cx } from './cx';

type Tone = 'default' | 'muted' | 'forest' | 'accent';

/*
 * Minimal surfaces: no boxes. Content sits on the page; "forest" and "accent"
 * callouts are a slim coloured line with a tint that fades out to the right.
 */
const tones: Record<Tone, string> = {
  default: '',
  muted: 'bg-mist-100/70',
  forest: 'rounded-l-none border-l-4 border-brand-500 bg-gradient-to-r from-brand-50 via-brand-50/40 to-transparent',
  accent: 'rounded-l-none border-l-4 border-aqua-500 bg-gradient-to-r from-aqua-50 via-aqua-50/40 to-transparent',
};

interface CardProps extends ComponentProps<'div'> {
  tone?: Tone;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  /** Adds a soft highlight and lift on hover (for clickable cards). */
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
        interactive && 'transition-[background-color,box-shadow,transform] duration-300 hover:-translate-y-0.5 hover:bg-white hover:shadow-lift',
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
