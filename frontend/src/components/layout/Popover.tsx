import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useEnter } from '../../lib/motion';
import { cx } from '../ui';

/**
 * Disclosure-style popover (button + panel) used by the bell and the user
 * menu. Closes on outside click, Escape (returning focus to the button) and
 * route changes (via the `close` render arg).
 */
export function Popover({
  button,
  label,
  children,
  panelClassName,
}: {
  button: (props: { open: boolean }) => ReactNode;
  label: string;
  children: (close: () => void) => ReactNode;
  panelClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const panelRef = useEnter<HTMLDivElement>({ y: -6, scale: 0.97, duration: 0.2 }, [open]);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={wrap} className="relative">
      <button
        ref={btn}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="grid min-h-11 min-w-11 place-items-center rounded-xl text-ink-700 transition-colors hover:bg-cream-200 hover:text-ink-900"
      >
        {/* Named by hidden text, not aria-label: the visible badge/initials are
            decoration, and an aria-label that omits them fails "label in name". */}
        <span className="sr-only">{label}</span>
        <span aria-hidden className="grid place-items-center">
          {button({ open })}
        </span>
      </button>
      {open && (
        <div
          ref={panelRef}
          id={id}
          className={cx(
            'absolute right-0 top-[calc(100%+0.5rem)] z-50 w-[min(22rem,calc(100vw-1.5rem))] origin-top-right',
            'overflow-hidden rounded-2xl bg-cream-50 shadow-lift ring-1 ring-cream-300/80',
            panelClassName,
          )}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
