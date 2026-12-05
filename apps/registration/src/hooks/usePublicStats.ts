import { useCallback, useEffect, useState } from 'react';
import { apiUrl } from '../lib/supabase';
import type { PublicRegistrationStats } from '../lib/types';

export function usePublicStats() {
  const [stats, setStats] = useState<PublicRegistrationStats | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshStats = useCallback(async () => {
    try {
      const res = await fetch(apiUrl('/api/public/stats'), { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as PublicRegistrationStats;
      setStats(data);
    } catch {
      // Ignore offline/preview network errors gracefully
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshStats();
    const timer = window.setInterval(() => {
      void refreshStats();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [refreshStats]);

  return { stats, loading, refreshStats };
}
