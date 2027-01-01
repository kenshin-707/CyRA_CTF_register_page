import { ist } from "../../lib/schedule";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Eye,
  EyeOff,
  Loader2,
  RotateCcw,
  Save,
  ShieldAlert,
} from "lucide-react";
import {
  DEFAULT_TIMELINE_EVENTS,
  formatTimelineEventTimeLabel,
  sortAndNormalizeTimelineEvents,
} from "../../lib/constants";
import type { TimelineEventItem, TimelineEventKey } from "../../lib/types";
import {
  fetchAdminTimeline,
  updateAdminTimeline,
} from "../services/adminService";

export function TimelineConfigModule({
  onNotice,
}: {
  onNotice: (type: "ok" | "err", text: string) => void;
}) {
  const [events, setEvents] = useState<TimelineEventItem[]>(() =>
    sortAndNormalizeTimelineEvents(DEFAULT_TIMELINE_EVENTS),
  );
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState<TimelineEventItem[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetchAdminTimeline();
        if (!cancelled) {
          setSaved(res.events);
          setEvents(sortAndNormalizeTimelineEvents(res.events));
          setUpdatedAt(res.updated_at);
        }
      } catch (err) {
        if (!cancelled) {
          onNotice(
            "err",
            err instanceof Error
              ? err.message
              : "Unable to load timeline configuration",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [onNotice]);

  const scheduleChannel = useRef<BroadcastChannel | null>(null);
  // Refresh other editor tabs without overwriting an unsaved change.
  useEffect(() => {
    if (typeof BroadcastChannel !== "function") return;
    const channel = new BroadcastChannel("cyra-schedule");
    scheduleChannel.current = channel;
    let disposed = false;
    channel.onmessage = async ({data}) => {
      if(data?.kind==='settings')return;
      if (
        JSON.stringify(events) !==
        JSON.stringify(sortAndNormalizeTimelineEvents(saved))
      ) {
        onNotice(
          "err",
          "The schedule changed in another tab. Review your edits and reload before saving.",
        );
        setConflict(true);
        return;
      }
      try {
        const result = await fetchAdminTimeline();
        if (disposed) return;
        setSaved(result.events);
        setEvents(sortAndNormalizeTimelineEvents(result.events));
        setUpdatedAt(result.updated_at);
      } catch {
        if (!disposed)
          onNotice(
            "err",
            "Unable to refresh the schedule. Reload before editing.",
          );
      }
    };
    return () => {
      disposed = true;
      scheduleChannel.current = null;
      channel.close();
    };
  }, [events, saved, onNotice]);
  const [conflict, setConflict] = useState(false);

  const updateField = <K extends keyof TimelineEventItem>(
    key: TimelineEventKey,
    field: K,
    value: TimelineEventItem[K],
  ) => {
    setEvents((prev) =>
      prev.map((ev) => (ev.key === key ? { ...ev, [field]: value } : ev)),
    );
  };

  const moveOrder = (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= events.length) return;
    setEvents((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIdx, 0, moved);
      return next.map((item, idx) => ({ ...item, display_order: idx + 1 }));
    });
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (conflict) return;
    setSaving(true);
    try {
      const sorted = [...events].sort(
        (a, b) => a.display_order - b.display_order,
      );
      const res = await updateAdminTimeline(sorted);
      setSaved(res.events);
      setEvents(sortAndNormalizeTimelineEvents(res.events));
      setUpdatedAt(res.updated_at);
      window.dispatchEvent(new Event("cyra-schedule"));
      scheduleChannel.current?.postMessage(res.revision ?? "refresh");
      onNotice("ok", "Public timeline events updated in Supabase.");
    } catch (err) {
      onNotice(
        "err",
        err instanceof Error ? err.message : "Failed to save timeline changes",
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-xs text-[#BCAEFF]">
        Loading timeline schedule configuration...
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-orbitron text-xl font-bold text-white">
            Timeline Management
          </h2>
          <p className="text-xs text-[#BCAEFF]">
            Edit the public CyRA CTF 1.0 milestone dates, times, descriptions,
            ordering, and visibility without redeploying.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setEvents(sortAndNormalizeTimelineEvents(saved))}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#8B75FF]/30 bg-white/5 px-3 py-2 text-xs font-semibold text-[#BCAEFF] transition hover:border-[#FF9FCA] hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Undo unsaved edits
        </button>
      </div>

      {/* Operational Separation Reminder */}
      <div className="flex items-start gap-3 rounded-2xl border border-amber-400/35 bg-amber-500/10 p-4 text-xs text-amber-100">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
        <div className="space-y-1">
          <p className="font-semibold text-white">
            Schedule and registration window · IST
          </p>
          <p className="text-amber-100/85">
            Saving updates all dates, countdowns and the registration window.
            The closing minute is inclusive. Hiding a card only changes its
            visibility. Manual closure, capacity and checkout locks still apply.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {events.map((ev, index) => (
          <div key={ev.key} className="admin-panel space-y-4 rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#8B75FF]/20 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#5B3DF5]/25 font-mono text-xs font-bold text-[#BCAEFF]">
                  {String(ev.display_order).padStart(2, "0")}
                </span>
                <div>
                  <div className="font-orbitron text-sm font-bold text-white">
                    {ev.title}
                  </div>
                  <div className="font-mono text-[11px] text-[#FF9FCA]">
                    Public preview: {formatTimelineEventTimeLabel(ev)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => moveOrder(index, -1)}
                  title="Move up"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#8B75FF]/30 text-[#BCAEFF] hover:border-[#FF9FCA] hover:text-white disabled:opacity-30"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={index === events.length - 1}
                  onClick={() => moveOrder(index, 1)}
                  title="Move down"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#8B75FF]/30 text-[#BCAEFF] hover:border-[#FF9FCA] hover:text-white disabled:opacity-30"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => updateField(ev.key, "visible", !ev.visible)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    ev.visible
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                      : "border-rose-500/40 bg-rose-500/15 text-rose-200"
                  }`}
                >
                  {ev.visible ? (
                    <Eye className="h-3.5 w-3.5" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5" />
                  )}
                  {ev.visible ? "Visible" : "Hidden"}
                </button>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold uppercase text-[#BCAEFF]">
                  Event Title
                </label>
                <input
                  type="text"
                  required
                  value={ev.title}
                  onChange={(e) => updateField(ev.key, "title", e.target.value)}
                  className="admin-input mt-1"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase text-[#BCAEFF]">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3 w-3" /> Date
                  </span>
                </label>
                <input
                  type="date"
                  required
                  value={ev.date}
                  onChange={(e) => updateField(ev.key, "date", e.target.value)}
                  className="admin-input mt-1 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase text-[#BCAEFF]">
                  Display Order
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={ev.display_order}
                  onChange={(e) =>
                    updateField(
                      ev.key,
                      "display_order",
                      Math.max(
                        1,
                        Number.parseInt(e.target.value || "1", 10) || 1,
                      ),
                    )
                  }
                  className="admin-input mt-1 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase text-[#BCAEFF]">
                  Milestone time (IST)
                </label>
                <input
                  type="time"
                  value={ev.start_time}
                  onChange={(e) =>
                    updateField(ev.key, "start_time", e.target.value)
                  }
                  className="admin-input mt-1 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase text-[#BCAEFF]">
                  End time (finals and awards)
                </label>
                <input
                  type="time"
                  disabled={
                    !["offline_finals", "award_ceremony"].includes(ev.key)
                  }
                  value={ev.end_time}
                  onChange={(e) =>
                    updateField(ev.key, "end_time", e.target.value)
                  }
                  className="admin-input mt-1 font-mono"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold uppercase text-[#BCAEFF]">
                  Phase / Badge Label
                </label>
                <input
                  type="text"
                  value={ev.badge}
                  onChange={(e) => updateField(ev.key, "badge", e.target.value)}
                  className="admin-input mt-1 font-mono"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-4">
                <label className="block text-[11px] font-semibold uppercase text-[#BCAEFF]">
                  Description
                </label>
                <textarea
                  rows={2}
                  required
                  value={ev.description}
                  onChange={(e) =>
                    updateField(ev.key, "description", e.target.value)
                  }
                  className="admin-input mt-1"
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <span className="font-mono text-xs text-[#BCAEFF]">
          {updatedAt
            ? `Last saved: ${ist(updatedAt)}`
            : "Using initial timeline defaults"}
        </span>

        <button
          type="submit"
          disabled={saving || conflict}
          className="inline-flex items-center gap-2 rounded-xl bg-[#5B3DF5] px-5 py-2.5 font-orbitron text-xs font-bold uppercase text-white hover:bg-[#8B75FF] disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          Save Timeline Changes
        </button>
      </div>
    </form>
  );
}
