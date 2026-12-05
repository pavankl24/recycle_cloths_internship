import { useEffect, useId, useRef, type ReactNode } from 'react';
import { animateDialogOpen } from '../../lib/motion';
import { cx } from './cx';

/**
 * Accessible modal built on the native <dialog> element:
 * focus is trapped and restored by the browser, the page behind is inert,
 * Escape and backdrop clicks call onClose. Children unmount when closed, so
 * forms inside always start fresh.
 */
export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** Block closing (e.g. while a request is in flight). */
  dismissible?: boolean;
}

const widths = { sm: 'sm:max-w-md', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl' };

/** Opens/closes the native dialog; `enter` says where the open animation starts from. */
export function useDialog(open: boolean, enter: () => gsap.TweenVars = () => ({ y: 16, scale: 0.98 })) {
  const ref = useRef<HTMLDialogElement>(null);
  const enterRef = useRef(enter);
  enterRef.current = enter;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      animateDialogOpen(d, enterRef.current());
    }
    if (!open && d.open) d.close();
  }, [open]);
  return ref;
}

export function Modal({ open, onClose, title, description, children, footer, size = 'md', dismissible = true }: ModalProps) {
  const ref = useDialog(open);
  const titleId = useId();
  const descId = useId();

  return (
    // Backdrop click closes; the keyboard equivalent is the native Escape key (onCancel).
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        if (dismissible) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && dismissible) onClose();
      }}
      className={cx(
        // m-auto restores the native <dialog> centring that Tailwind's reset removes.
        'm-auto w-[calc(100%-1.5rem)] max-w-none rounded-2xl bg-cream-50 p-0 text-ink-900 shadow-lift',
        widths[size],
      )}
    >
      {open && (
        <div className="flex max-h-[85dvh] flex-col">
          <header className="flex items-start justify-between gap-4 border-b border-cream-300/70 px-5 pb-4 pt-5 sm:px-6">
            <div>
              <h2 id={titleId} className="font-display text-xl font-semibold sm:text-2xl">
                {title}
              </h2>
              {description && (
                <p id={descId} className="mt-1 text-base text-ink-500">
                  {description}
                </p>
              )}
            </div>
            {dismissible && <CloseButton onClick={onClose} />}
          </header>
          {children && <div className="overflow-y-auto px-5 py-5 sm:px-6">{children}</div>}
          {footer && (
            <footer className="flex flex-col-reverse gap-2 border-t border-cream-300/70 bg-cream-100/60 px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
              {footer}
            </footer>
          )}
        </div>
      )}
    </dialog>
  );
}

export function CloseButton({ onClick, label = 'Close' }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="-mr-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-xl text-ink-500 transition-colors hover:bg-cream-200 hover:text-ink-900"
    >
      <svg viewBox="0 0 20 20" className="size-5" fill="currentColor" aria-hidden>
        <path d="M5.3 5.3a1 1 0 0 1 1.4 0L10 8.6l3.3-3.3a1 1 0 1 1 1.4 1.4L11.4 10l3.3 3.3a1 1 0 0 1-1.4 1.4L10 11.4l-3.3 3.3a1 1 0 0 1-1.4-1.4L8.6 10 5.3 6.7a1 1 0 0 1 0-1.4Z" />
      </svg>
    </button>
  );
}
