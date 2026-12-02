import { useEffect, type RefObject } from 'react';

/**
 * After a failed submit, move keyboard/screen-reader focus to the first
 * invalid field (or the error banner) so users on small screens see what
 * needs fixing without scrolling around.
 */
export function useFocusFirstError(formRef: RefObject<HTMLFormElement | null>, error: string | null) {
  useEffect(() => {
    if (!error || !formRef.current) return;
    const target =
      formRef.current.querySelector<HTMLElement>('[aria-invalid="true"]') ??
      formRef.current.querySelector<HTMLElement>('[role="alert"]');
    if (!target) return;
    if (target.getAttribute('role') === 'alert') target.setAttribute('tabindex', '-1');
    target.focus();
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [error, formRef]);
}
