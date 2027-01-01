import { useMemo } from 'react';
import { DEFAULT_EVENT_CONFIG } from '../lib/constants';
import { projectedEvents } from '../lib/schedule';
import type { PublicSnapshot } from '../services/publicEvent';

// Keep the last confirmed dates for display. Stale data cannot open registration.
export function useEventConfig(snapshot: PublicSnapshot | null, available: boolean) {
  return useMemo(() => {
    const merged = {
      ...DEFAULT_EVENT_CONFIG,
      ...snapshot?.event,
      ...snapshot?.schedule,
      registration_open: available && snapshot?.registration_open === true,
      closure_reason: available ? snapshot?.registration_status : ('manual_closed' as const),
    };
    return { ...merged, timeline_events: projectedEvents(merged) };
  }, [snapshot, available]);
}
