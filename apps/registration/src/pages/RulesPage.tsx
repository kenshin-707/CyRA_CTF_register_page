import { labels } from "../lib/schedule";
import { pdfMode, pdfRules } from "../registration/pdfMode";
import { useState } from "react";
import {
  ChevronDown,
  Cpu,
  Flag,
  HelpCircle,
  Scale,
  ShieldCheck,
  Trophy,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";
import { DEFAULT_EVENT_CONFIG, STATIC_RULES_AND_FAQ } from "../lib/constants";
import type { EventConfig } from "../lib/types";

function RuleSectionCard({
  code,
  title,
  icon: Icon,
  items,
}: {
  code: string;
  title: string;
  icon: typeof ShieldCheck;
  items: string[];
}) {
  return (
    <section className="glass-panel rounded-2xl p-6">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-brand/15 text-indigo-brand dark:bg-dark-primary/20 dark:text-dark-primary">
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-raspberry dark:text-raspberry-rose">
            {code}
          </p>
          <h2 className="font-orbitron text-xl font-bold text-deep-violet dark:text-dark-text">
            {title}
          </h2>
        </div>
      </div>

      <ul className="mt-5 space-y-2.5 text-sm leading-relaxed text-deep-violet/85 dark:text-dark-lavender">
        {items.map((rule, idx) => (
          <li key={`${code}-${idx}`} className="flex items-start gap-2.5">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-raspberry dark:bg-raspberry-rose" />
            <span>{rule}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RulesPage({ config }: { config: EventConfig }) {
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const maxTeamSize =
    config.max_team_size || DEFAULT_EVENT_CONFIG.max_team_size;
  const flagFormat = STATIC_RULES_AND_FAQ.flag_format;

  const generalRules = STATIC_RULES_AND_FAQ.general_rules;
  const teamRules = [
    "Registration window · " + labels(config).registration,
    ...STATIC_RULES_AND_FAQ.registration_team_rules,
  ].map((rule) =>
    pdfMode && rule.includes("college ID images") ? pdfRules : rule,
  );
  const schedule = labels(config);
  const round1Rules = [
    schedule.qualifiers + " · " + schedule.duration,
    ...STATIC_RULES_AND_FAQ.round1_rules,
  ];
  const round2Rules = [
    schedule.finals,
    "Awards · " + schedule.awards,
    ...STATIC_RULES_AND_FAQ.round2_rules,
  ];
  const scoringRules = STATIC_RULES_AND_FAQ.scoring_tiebreaking_rules;
  const faqItems = [
    ...(pdfMode
      ? [
          {
            category: "Registration",
            question: "How do I prepare our college IDs?",
            answer:
              pdfRules +
              " Check the local preview. Upload is available only after payment confirmation.",
          },
        ]
      : []),
    ...STATIC_RULES_AND_FAQ.faq_items.map((item) =>
      item.category === "Payments"
        ? { ...item, answer: `The registration fee is ₹${config.fee_per_participant_inr} per participant. A team of ${config.max_team_size} pays ₹${config.fee_per_participant_inr * config.max_team_size} in total.` }
        : item.category === "Rounds"
        ? {
            ...item,
            answer:
              item.answer +
              " Qualifiers · " +
              schedule.qualifiers +
              " (" +
              schedule.duration +
              "). Finals · " +
              schedule.finals +
              ". Awards · " +
              schedule.awards,
          }
        : item,
    ),
  ];

  return (
    <div className="relative z-20 mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="max-w-3xl">
        <p className="font-orbitron text-xs font-bold uppercase tracking-[0.26em] text-raspberry dark:text-raspberry-rose">
          Competition Guidelines
        </p>
        <h1 className="mt-2 font-orbitron text-3xl font-extrabold text-deep-violet dark:text-dark-text sm:text-4xl">
          Rules &amp; Frequently Asked Questions
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-deep-violet/80 dark:text-dark-lavender sm:text-base">
          Official participation standards, round mechanics, scoring integrity
          policies, and common participant questions for {config.event_name}.
        </p>
      </div>

      {/* Live Key Parameters from Supabase event_config */}
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        <div className="glass-panel rounded-xl px-5 py-4">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-deep-violet/70 dark:text-dark-lavender">
            Maximum Team Size
          </div>
          <div className="mt-1 font-orbitron text-lg font-extrabold text-deep-violet dark:text-dark-text">
            {config.min_team_size}–{maxTeamSize} Members
          </div>
        </div>
        <div className="glass-panel rounded-xl px-5 py-4">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-deep-violet/70 dark:text-dark-lavender">
            Standard Flag Format
          </div>
          <div className="mt-1 font-mono text-base font-bold text-raspberry dark:text-raspberry-rose sm:text-lg">
            {flagFormat}
          </div>
          <p className="mt-1 text-[11px] text-deep-violet/70 dark:text-dark-lavender/80">
            Printable ASCII <code className="font-mono">!</code>–
            <code className="font-mono">~</code> only, case-sensitive, no spaces
          </p>
        </div>
        <div className="glass-panel rounded-xl px-5 py-4">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-deep-violet/70 dark:text-dark-lavender">
            Registration Fee
          </div>
          <div className="mt-1 font-orbitron text-lg font-extrabold text-deep-violet dark:text-dark-text">
            ₹{config.fee_per_participant_inr} / Participant
          </div>
        </div>
      </div>

      {/* Rule Categories */}
      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <RuleSectionCard
          code="01 // Conduct & Integrity"
          title="General CTF Rules"
          icon={ShieldCheck}
          items={generalRules}
        />
        <RuleSectionCard
          code={`02 // Max ${maxTeamSize} Members · Flag ${flagFormat}`}
          title="Team & Registration Rules"
          icon={Users}
          items={teamRules}
        />
        <RuleSectionCard
          code="03 // Online Qualifiers"
          title="Round 1 – Jeopardy CTF Rules"
          icon={Flag}
          items={round1Rules}
        />
        <RuleSectionCard
          code="04 // Offline Finals"
          title="Round 2 – King of the Hill Rules"
          icon={Cpu}
          items={round2Rules}
        />
      </div>

      <div className="mt-6">
        <RuleSectionCard
          code="05 // Ranking & Adjudication"
          title="Scoring & Tie-Breaking"
          icon={Trophy}
          items={scoringRules}
        />
      </div>

      {/* Interactive FAQ Section */}
      <section className="mt-14">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-raspberry/15 text-raspberry dark:bg-raspberry/25 dark:text-raspberry-rose">
            <HelpCircle className="h-5 w-5" />
          </div>
          <div>
            <p className="font-orbitron text-xs font-bold uppercase tracking-[0.22em] text-raspberry dark:text-raspberry-rose">
              06 // Participant Support
            </p>
            <h2 className="font-orbitron text-2xl font-extrabold text-deep-violet dark:text-dark-text">
              Frequently Asked Questions
            </h2>
          </div>
        </div>

        <div className="mt-6 space-y-3">
          {faqItems.map((item, idx) => {
            const isOpen = openFaqIndex === idx;
            return (
              <div
                key={`${item.question}-${idx}`}
                className="glass-panel overflow-hidden rounded-2xl"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left transition hover:bg-raspberry/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40"
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="rounded-full border border-indigo-brand/25 bg-white/65 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-indigo-brand backdrop-blur-sm dark:border-white/15 dark:bg-white/5 dark:text-dark-lavender">
                      {item.category}
                    </span>
                    <span className="font-orbitron text-sm font-bold text-deep-violet dark:text-dark-text sm:text-base">
                      {item.question}
                    </span>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-raspberry transition-transform duration-200 dark:text-raspberry-rose ${
                      isOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="border-t border-indigo-brand/10 px-6 py-4 text-sm leading-relaxed text-deep-violet/85 dark:border-dark-primary/20 dark:text-dark-lavender">
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <div className="glass-panel mt-10 flex flex-wrap items-center gap-6 rounded-2xl px-6 py-4 text-sm">
        <span className="inline-flex items-center gap-2 text-deep-violet/85 dark:text-dark-lavender">
          <Scale className="h-4 w-4 text-raspberry dark:text-raspberry-rose" />
          Need policy details or organizer help?
        </span>
        <div className="flex flex-wrap gap-4 font-semibold">
          <Link
            to="/terms"
            className="text-raspberry hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:text-raspberry-rose"
          >
            Terms &amp; Conditions
          </Link>
          <Link
            to="/privacy"
            className="text-raspberry hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-raspberry/40 dark:text-raspberry-rose"
          >
            Privacy Policy
          </Link>
          <Link
            to="/contact"
            className="text-indigo-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-brand/40 dark:text-dark-primary"
          >
            Contact Page
          </Link>
        </div>
      </div>
    </div>
  );
}
