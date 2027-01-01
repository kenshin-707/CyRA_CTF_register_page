import { expect, it } from "vitest";
import {
  labels,
  projectedEvents,
  schedulePatch,
  windowState,
} from "../lib/schedule.js";
import { timelineUpdatePayloadSchema } from "../lib/timelineConfig.js";
import { paidConfirmation } from "../email/templates.js";

const config = {
  registration_opens_at: "2030-01-01T18:30Z",
  registration_closes_at: "2030-01-03T00:00:59Z",
  qualifiers_start_at: "2030-02-01T18:30Z",
  qualifiers_end_at: "2030-02-02T20:00Z",
  finals_start_at: "2030-03-01T00:00Z",
  finals_end_at: "2030-03-01T02:00Z",
  award_ceremony_start_at: "2030-03-01T02:00Z",
  award_ceremony_end_at: "2030-03-01T03:00Z",
};
it("round trips IST through the editor without duplicate date storage", () => {
  const events = projectedEvents(config);
  expect(events[0]).toMatchObject({ date: "2030-01-02", start_time: "00:00" });
  const saved = schedulePatch(
    timelineUpdatePayloadSchema.parse({ events }).events,
  );
  expect(saved.timeline_events[0]).not.toHaveProperty("date");
  expect(projectedEvents(saved)).toEqual(events);
  events[3].date = events[2].date;
  events[3].start_time = events[2].start_time;
  expect(timelineUpdatePayloadSchema.safeParse({ events }).success).toBe(false);
});
it("opens and closes on the configured instants and fails closed without them", () => {
  const a = Date.parse(config.registration_opens_at),
    b = Date.parse(config.registration_closes_at);
  expect([a - 1, a, b, b + 1].map((t) => windowState(config, t))).toEqual([
    "manual_closed",
    "open",
    "open",
    "deadline_reached",
  ]);
  expect(windowState({})).toBe("manual_closed");
});
it("renders rescheduled qualifiers, finals and awards in both confirmation formats", () => {
  const event = {
    ...config,
    event_name: "Fixture",
    discord_invite_url: "https://discord.gg/example",
  };
  const message = paidConfirmation(
    { team_name: "Fixture", registration_reference: "example" },
    [],
    event,
  );
  const s = labels(event);
  expect(s.duration).toBe("25h 30m");
  for (const part of [s.duration, s.qualifiers, s.finals, s.awards, "IST"]) {
    expect(message.html).toContain(part);
    expect(message.text).toContain(part);
  }
});

import {registrationStatusFor} from '../services/registrationService.js';
it('combines the schedule with closure and capacity in the dashboard',()=>{
  const row={...config,registration_open:true,closure_reason:'open' as const,
    registration_opens_at:new Date(Date.now()-60000).toISOString(),
    registration_closes_at:new Date(Date.now()+60000).toISOString()};
  expect(registrationStatusFor(row,1,1).registration_status).toBe('open');
  expect(registrationStatusFor(row,500,2000).registration_status).toBe('capacity_reached');
  expect(registrationStatusFor({...row,registration_open:false,closure_reason:'manual_closed'},1,1).registration_status).toBe('manual_closed');
});
