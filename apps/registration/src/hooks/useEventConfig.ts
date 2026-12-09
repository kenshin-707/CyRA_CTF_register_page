import { useEffect, useState } from 'react';
import { DEFAULT_EVENT_CONFIG } from '../lib/constants';
import { isSupabaseConfigured, tryGetSupabaseClient } from '../lib/supabase';
import type { EventConfig } from '../lib/types';

export function useEventConfig() {
  const [config, setConfig] = useState<EventConfig>(DEFAULT_EVENT_CONFIG);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = tryGetSupabaseClient();
    if (!supabase || !isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const { data, error: dbErr } = await supabase
          .from('event_config')
          .select('*')
          .limit(1)
          .maybeSingle();

        if (!cancelled) {
          if (dbErr) {
            setError(dbErr.message);
          } else if (data) {
            const row = data as Partial<EventConfig>;
            setConfig({
              ...DEFAULT_EVENT_CONFIG,
              ...row,
              award_venue: row.award_venue?.trim() || DEFAULT_EVENT_CONFIG.award_venue,
            });
          }
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to fetch event configuration');
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return { config, loading, error, setConfig };
}
