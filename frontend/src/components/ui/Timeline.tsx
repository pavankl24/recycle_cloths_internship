import type { ReactNode } from 'react';
import { cx } from './cx';

export type TimelineTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

export interface TimelineItem {
  id: string | number;
  title: ReactNode;
  /** ISO timestamp, shown in a <time> element. */
  time: string;
  timeLabel: ReactNode;
  /** Who did it, e.g. "You" or the organization's name. */
  meta?: ReactNode;
  /** Quoted reason or note. */
  body?: ReactNode;
  tone?: TimelineTone;
}

const dots: Record<TimelineTone, string> = {
  neutral: 'bg-cream-50 ring-ink-500/40',
  success: 'bg-forest-600 ring-forest-200',
  warning: 'bg-saffron-400 ring-saffron-100',
  danger: 'bg-danger-600 ring-danger-50',
  info: 'bg-sky-600 ring-sky-100',
};

/**
 * Vertical timeline (oldest first). The newest entry is emphasised; a plain
 * ordered list underneath, so screen readers read it as steps in order.
 */
export function Timeline({ items, label = 'Timeline' }: { items: TimelineItem[]; label?: string }) {
  return (
    <ol aria-label={label} className="relative">
      {items.map((item, i) => {
        const last = i === items.length - 1;
        return (
          <li key={item.id} className="relative flex gap-4 pb-6 last:pb-0">
            {!last && <span className="absolute left-[0.6875rem] top-7 h-[calc(100%-1.25rem)] w-0.5 rounded-full bg-cream-300" aria-hidden />}
            <span
              className={cx('relative mt-1 size-6 shrink-0 rounded-full ring-4', dots[item.tone ?? 'neutral'])}
              aria-hidden
            />
            <div className="min-w-0 flex-1">
              <p className={cx('text-base font-semibold', last ? 'text-ink-900' : 'text-ink-700')}>{item.title}</p>
              <p className="text-sm text-ink-500">
                <time dateTime={item.time}>{item.timeLabel}</time>
                {item.meta && <> · {item.meta}</>}
              </p>
              {item.body && (
                <blockquote className="mt-2 rounded-xl bg-cream-200/70 px-3 py-2 text-base text-ink-700 ring-1 ring-inset ring-cream-300/70">
                  {item.body}
                </blockquote>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
