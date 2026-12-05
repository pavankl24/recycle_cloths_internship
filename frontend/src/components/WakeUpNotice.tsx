import { useSyncExternalStore } from 'react';
import { slowRequests } from '../lib/api';
import { useEnter } from '../lib/motion';

/**
 * Shown while any API request has taken longer than a couple of seconds,
 * which on the free hosting plan almost always means the database is waking
 * up after a quiet period (docs/PERFORMANCE.md "Cold starts").
 */
export function WakeUpNotice() {
  const slow = useSyncExternalStore(slowRequests.subscribe, slowRequests.count, () => 0) > 0;
  const noticeRef = useEnter<HTMLParagraphElement>({ y: 20 }, [slow]);
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex justify-center px-4 lg:bottom-6">
      {slow && (
        <p ref={noticeRef} className="pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl bg-forest-900 px-4 py-3 text-base text-white shadow-lift">
          <span aria-hidden className="size-4 shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-white motion-reduce:animate-none" />
          Waking up the server. The first visit after a quiet spell can take a few seconds.
        </p>
      )}
    </div>
  );
}
