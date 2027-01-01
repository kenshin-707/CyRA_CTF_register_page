import { labels, type Schedule } from "../lib/schedule.js";
function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

export function paidConfirmation(
  team: { team_name: string; registration_reference: string },
  names: string[],
  event: Schedule & {
    event_name: string;
    qualifiers_start_at: string;
    discord_invite_url: string;
  },
): EmailContent {
  const schedule = labels(event);
  const link = new URL(event.discord_invite_url);
  if (
    link.protocol !== "https:" ||
    !["discord.gg", "discord.com"].includes(link.hostname)
  )
    throw Error("Configure Discord support");
  const text = [
    event.event_name,
    "Registration confirmed for " + team.team_name,
    "Registration ID " + team.registration_reference,
    "Participants — " + names.join(", "),
    "Payment confirmed",
    "Qualifiers " + schedule.qualifiers + " " + schedule.duration,
    "Finals " + schedule.finals,
    "Awards " + schedule.awards,
    "Discord support " + link.href,
  ].join("\n");
  return {
    subject: "CyRA registration confirmed",
    text,
    html: "<pre>" + escapeHtml(text) + "</pre>",
  };
}
