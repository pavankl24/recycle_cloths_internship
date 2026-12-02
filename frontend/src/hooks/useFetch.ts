import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { api, ApiError } from '../lib/api';

export interface FetchState<T> {
  data: T | null;
  error: ApiError | null;
  loading: boolean;
  /** Re-runs the request (keeps current data visible while loading). */
  reload: () => Promise<void>;
  /** Local update, e.g. for optimistic UI. */
  setData: Dispatch<SetStateAction<T | null>>;
}

/**
 * Minimal GET hook (no extra dependency). Pass null to skip. Out-of-order
 * responses are ignored, so fast filter changes never show stale results.
 */
export function useFetch<T>(path: string | null): FetchState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(path !== null);
  const seq = useRef(0);

  const run = useCallback(async () => {
    if (path === null) return;
    const mine = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const result = await api<T>(path);
      if (mine === seq.current) setData(result);
    } catch (e) {
      if (mine === seq.current) setError(e instanceof ApiError ? e : new ApiError(0, 'UNKNOWN_ERROR', 'Something went wrong.'));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void run();
  }, [run]);

  return { data, error, loading, reload: run, setData };
}

/** Builds "?a=1&b=x" from an object, skipping empty values. */
export function qs(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : '';
}
