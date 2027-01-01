import { useEffect, useRef, useState } from 'react';
import { readSnapshot, type PublicSnapshot } from '../services/publicEvent';

export function usePublicStats() {
  const [snapshot, setSnapshot] = useState<PublicSnapshot | null>(null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const retry = useRef(() => {});
  useEffect(() => {
    let pending = false,
      queued = false,
      revision = 0;
    const controller = new AbortController();
    const { signal } = controller;
    async function refresh(invalidated = false) {
      if (signal.aborted) return;
      if (pending) {
        queued ||= invalidated;
        return;
      }
      pending = true;
      try {
        const data = await readSnapshot(signal, revision, () => {
          if (!signal.aborted) setPhase('loading');
        });
        if (!signal.aborted && !queued) {
          revision = data.revision;
          setSnapshot(data);
          setPhase('ready');
        }
      } catch {
        if (!signal.aborted) setPhase('error');
      } finally {
        pending = false;
        if (queued) {
          queued = false;
          void refresh();
        }
      }
    }
    const poll = () => {
      if (!document.hidden) void refresh();
    };
    const channel =
      typeof BroadcastChannel === 'function' ? new BroadcastChannel('cyra-schedule') : null;
    if (channel)
      channel.onmessage = ({ data }) => {
        if (data?.kind === 'settings') data = data.revision;
        if (Number.isSafeInteger(data) && data > revision && data <= Date.now() + 60000)
          revision = data;
        setPhase('loading');
        void refresh(true);
      };
    retry.current = () => {
      setPhase('loading');
      void refresh();
    };
    const first = setTimeout(poll, 0);
    const timer = setInterval(poll, 30000);
    document.addEventListener('visibilitychange', poll);
    return () => {
      controller.abort();
      clearTimeout(first);
      clearInterval(timer);
      channel?.close();
      document.removeEventListener('visibilitychange', poll);
    };
  }, []);
  return {
    snapshot,
    stats: phase === 'ready' ? snapshot : null,
    loading: phase === 'loading',
    error:
      phase === 'error'
        ? 'Unable to verify registration availability. Check your connection and retry.'
        : null,
    retry: () => retry.current(),
  };
}
