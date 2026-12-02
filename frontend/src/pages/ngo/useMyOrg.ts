import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import type { PrivateOrg } from '../../types';

/** Loads GET /organizations/me. `org === null` with no error means "not created yet". */
export function useMyOrg() {
  const [org, setOrg] = useState<PrivateOrg | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setOrg((await api<{ organization: PrivateOrg }>('/organizations/me')).organization);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setOrg(null);
      else setError(e instanceof ApiError ? e : new ApiError(0, 'UNKNOWN_ERROR', 'Could not load your organization.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { org, loading, error, reload, setOrg };
}
