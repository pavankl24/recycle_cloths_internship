import { useId, type ReactNode } from 'react';
import { cx } from './cx';
import { CloseButton, useDialog } from './Modal';

/**
 * Side panel (right edge on tablet/desktop, bottom sheet on phones), built on
 * the native <dialog> for focus trapping and Escape-to-close.
 */
export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: 'md' | 'lg';
}) {
  // Bottom sheet rises on phones; side panel slides in from the right on tablet+.
  const ref = useDialog(open, () => (window.matchMedia('(min-width: 48rem)').matches ? { x: '100%' } : { y: '100%' }));
  const titleId = useId();

  return (
    // Backdrop click closes; the keyboard equivalent is the native Escape key (onCancel).
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={cx(
        'max-w-none bg-cream-50 p-0 text-ink-900 shadow-lift',
        // Phone: bottom sheet
        'mb-0 mt-auto max-h-[92dvh] w-full rounded-t-3xl',
        // Tablet+: right-hand panel
        'md:my-0 md:ml-auto md:mr-0 md:h-dvh md:max-h-dvh md:rounded-none md:rounded-l-3xl',
        width === 'lg' ? 'md:w-[min(46rem,92vw)]' : 'md:w-[min(34rem,92vw)]',
      )}
    >
      {open && (
        <div className="flex h-full max-h-[92dvh] flex-col md:max-h-dvh">
          <div className="mx-auto mt-2.5 h-1.5 w-12 rounded-full bg-cream-300 md:hidden" aria-hidden />
          <header className="flex items-start justify-between gap-4 border-b border-cream-300/70 px-5 pb-4 pt-4 sm:px-6 md:pt-6">
            <div className="min-w-0">
              <h2 id={titleId} className="font-display text-2xl font-semibold">
                {title}
              </h2>
              {subtitle && <div className="mt-1.5 text-base text-ink-500">{subtitle}</div>}
            </div>
            <CloseButton onClick={onClose} />
          </header>
          <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
          {footer && (
            <footer className="flex flex-col-reverse gap-2 border-t border-cream-300/70 bg-cream-100/80 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:px-6">
              {footer}
            </footer>
          )}
        </div>
      )}
    </dialog>
  );
}
