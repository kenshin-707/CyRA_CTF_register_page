import { useEffect, useState } from 'react';
import { DEFAULT_EVENT_CONFIG, sortAndNormalizeTimelineEvents } from '../lib/constants';
import { apiUrl, isSupabaseConfigured, tryGetSupabaseClient } from '../lib/supabase';
import type { EventConfig, TimelineEventItem } from '../lib/types';

export function useEventConfig() {
  const [config, setConfig] = useState<EventConfig>(DEFAULT_EVENT_CONFIG);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = tryGetSupabaseClient();
    let cancelled = false;

    const loadTimelineFallback = async () => {
      try {
        const res = await fetch(apiUrl('/api/public/timeline'), { cache: 'no-store' });
        if (!res.ok) return;
        const payload = (await res.json()) as {
          events?: TimelineEventItem[];
          award_venue?: string;
        };
        if (!cancelled && Array.isArray(payload.events)) {
          setConfig((prev) => ({
            ...prev,
            award_venue: payload.award_venue?.trim() || prev.award_venue,
            timeline_events: sortAndNormalizeTimelineEvents(payload.events),
          }));
        }
      } catch {
        // Safe fallback to defaults in offline preview
      }
    };

    if (!supabase || !isSupabaseConfigured) {
      void loadTimelineFallback().finally(() => {
        if (!cancelled) setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }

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
            await loadTimelineFallback();
          } else if (data) {
            const row = data as Partial<EventConfig>;
            const hasDbTimeline = Array.isArray(row.timeline_events);
            setConfig({
              ...DEFAULT_EVENT_CONFIG,
              ...row,
              award_venue: row.award_venue?.trim() || DEFAULT_EVENT_CONFIG.award_venue,
              timeline_events: hasDbTimeline
                ? sortAndNormalizeTimelineEvents(row.timeline_events)
                : DEFAULT_EVENT_CONFIG.timeline_events,
            });
            if (!hasDbTimeline) {
              await loadTimelineFallback();
            }
          }
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to fetch event configuration');
          await loadTimelineFallback();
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
