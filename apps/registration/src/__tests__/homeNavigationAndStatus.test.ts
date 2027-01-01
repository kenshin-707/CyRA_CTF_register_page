import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EVENT_CONFIG as base,
  DEFAULT_TIMELINE_EVENTS,
  formatTimelineEventTimeLabel,
  sortAndNormalizeTimelineEvents,
  STATIC_RULES_AND_FAQ,
} from '../lib/constants';
import { HOME_SECTIONS, isHomeSectionId } from '../lib/navigation';
import type { PublicRegistrationStats } from '../lib/types';
import { isValidCyraFlag } from '../registration/validation';
import {
  getHeroRegistrationSummary,
  LIVE_STATS_THRESHOLD,
} from '../sections/HeroSection';

const DEFAULT_EVENT_CONFIG={...base,registration_open:true,closure_reason:'open' as const,registration_opens_at:'2000-01-01',registration_closes_at:'2099-01-01'};
function makeStats(overrides: Partial<PublicRegistrationStats>): PublicRegistrationStats {
  return {
    registration_status: 'open',
    status_label: 'OPEN',
    closure_reason: 'open',
    closed_at: null,
    show_counts: true,
    total_teams: 0,
    total_participants: 0,
    max_participants: 2000,
    remaining_participants: 2000,
    min_remaining_teams: 500,
    max_remaining_teams: 2000,
    final_team_grace_active: false,
    capacity_reached: false,
    registration_open: true,
    registration_closes_at: '2027-01-05T23:59:59+05:30',
    ...overrides,
  };
}

describe('hero registration visibility, centralized closure, and static rules', () => {
  it('hides live statistics before 100 registered participants and reveals them at 100+', () => {
    expect(LIVE_STATS_THRESHOLD).toBe(100);

    const unloaded = getHeroRegistrationSummary(DEFAULT_EVENT_CONFIG, null);
    expect(unloaded.showLiveStats).toBe(false);
    expect(unloaded.statusBadge).toBe('STATUS: CLOSED');
    expect(unloaded.statusLabel).toBe('CLOSED');

    const belowThreshold = getHeroRegistrationSummary(
      DEFAULT_EVENT_CONFIG,
      makeStats({
        total_teams: 35,
        total_participants: 99,
        remaining_participants: 1901,
      })
    );
    expect(belowThreshold.showLiveStats).toBe(false);
    expect(belowThreshold.showCounts).toBe(true);
    expect(belowThreshold.statusBadge).toBe('STATUS: OPEN');

    const atThreshold = getHeroRegistrationSummary(
      DEFAULT_EVENT_CONFIG,
      makeStats({
        total_teams: 40,
        total_participants: 100,
        remaining_participants: 1900,
      })
    );
    expect(atThreshold.showLiveStats).toBe(true);
    expect(atThreshold.totalTeams).toBe(40);
    expect(atThreshold.totalParticipants).toBe(100);
    expect(atThreshold.remainingParticipants).toBe(1900);
    expect(atThreshold.capacityPercent).toBe(5);
    expect(atThreshold.isClosed).toBe(false);
    expect(atThreshold.statusBadge).toBe('STATUS: OPEN');
  });

  it('standardizes public closure status to CLOSED across manual, deadline, and capacity closures', () => {
    const manualClosed = getHeroRegistrationSummary(
      DEFAULT_EVENT_CONFIG,
      makeStats({
        registration_status: 'manual_closed',
        status_label: 'CLOSED',
        closure_reason: 'manual_closed',
        show_counts: false,
        total_teams: null,
        total_participants: null,
        remaining_participants: null,
        registration_open: false,
      })
    );
    expect(manualClosed.isClosed).toBe(true);
    expect(manualClosed.showCounts).toBe(false);
    expect(manualClosed.showLiveStats).toBe(false);
    expect(manualClosed.statusLabel).toBe('CLOSED');
    expect(manualClosed.statusBadge).toBe('STATUS: CLOSED');

    const deadlineClosed = getHeroRegistrationSummary(
      DEFAULT_EVENT_CONFIG,
      makeStats({
        registration_status: 'deadline_reached',
        status_label: 'CLOSED',
        closure_reason: 'deadline_reached',
        show_counts: true,
        total_teams: 50,
        total_participants: 140,
        remaining_participants: 1860,
        registration_open: false,
      })
    );
    expect(deadlineClosed.isClosed).toBe(true);
    expect(deadlineClosed.showCounts).toBe(true);
    expect(deadlineClosed.showLiveStats).toBe(true);
    expect(deadlineClosed.statusLabel).toBe('CLOSED');
    expect(deadlineClosed.statusBadge).toBe('STATUS: CLOSED');

    const atCapacity = getHeroRegistrationSummary(
      DEFAULT_EVENT_CONFIG,
      makeStats({
        registration_status: 'capacity_reached',
        status_label: 'CLOSED',
        closure_reason: 'capacity_reached',
        show_counts: true,
        total_teams: 650,
        total_participants: 2000,
        remaining_participants: 0,
        capacity_reached: true,
        registration_open: false,
      })
    );
    expect(atCapacity.showLiveStats).toBe(true);
    expect(atCapacity.showCounts).toBe(true);
    expect(atCapacity.remainingParticipants).toBe(0);
    expect(atCapacity.capacityPercent).toBe(100);
    expect(atCapacity.isClosed).toBe(true);
    expect(atCapacity.statusLabel).toBe('CLOSED');
    expect(atCapacity.statusBadge).toBe('STATUS: CLOSED');
  });

  it('uses Home rather than Hero as the top homepage section identifier', () => {
    expect(HOME_SECTIONS).toEqual(['Home', 'about', 'timeline', 'prizes']);
    expect(isHomeSectionId('Home')).toBe(true);
    expect(isHomeSectionId('about')).toBe(true);
    expect(isHomeSectionId('timeline')).toBe(true);
    expect(isHomeSectionId('prizes')).toBe(true);
    expect(isHomeSectionId('Hero')).toBe(false);
    expect(isHomeSectionId('hero')).toBe(false);
  });

  it('configures Seminar Hall venue, chronological 6-milestone timeline, updated flag format, and static rules defaults', () => {
    expect(DEFAULT_EVENT_CONFIG.award_venue).toBe('Seminar Hall');
    expect(STATIC_RULES_AND_FAQ.flag_format).toBe('CyRA{^[!-~]+$}');
    expect(isValidCyraFlag('CyRA{sakura_2027!}')).toBe(true);
    expect(isValidCyraFlag('CyRA{has space}')).toBe(false);
    expect(isValidCyraFlag('CyRA{}')).toBe(false);
    expect(isValidCyraFlag('cyra{abc}')).toBe(false);
    expect(STATIC_RULES_AND_FAQ.general_rules.length).toBeGreaterThan(0);
    expect(STATIC_RULES_AND_FAQ.registration_team_rules.length).toBeGreaterThan(0);
    expect(STATIC_RULES_AND_FAQ.round1_rules.length).toBeGreaterThan(0);
    expect(STATIC_RULES_AND_FAQ.round2_rules.length).toBeGreaterThan(0);
    expect(STATIC_RULES_AND_FAQ.scoring_tiebreaking_rules.length).toBeGreaterThan(0);
    expect(STATIC_RULES_AND_FAQ.faq_items.length).toBeGreaterThan(0);

    expect(DEFAULT_TIMELINE_EVENTS).toHaveLength(6);
    const [regOpens, regCloses, qualStart, qualEnd, finals, ceremony] = DEFAULT_TIMELINE_EVENTS;
    expect(formatTimelineEventTimeLabel(regOpens)).toBe('To be announced');
    expect(formatTimelineEventTimeLabel(regCloses)).toBe('To be announced');
    expect(qualStart.description).toContain('Threat Intel');
    expect(qualEnd.date).toBe('');
    expect(formatTimelineEventTimeLabel(finals)).toBe('To be announced');
    expect(finals.description).not.toContain('Sree Sakthi');
    expect(ceremony.badge).toBe('Venue: Seminar Hall');
    expect(ceremony.description).toContain('Prize Pool');
    expect(ceremony.description).not.toMatch(/₹/);
    expect(
      DEFAULT_TIMELINE_EVENTS.filter((ev) => ev.key === 'award_ceremony')
    ).toHaveLength(1);

    // Custom display ordering and visibility filtering work cleanly
    const reordered = sortAndNormalizeTimelineEvents([
      { ...ceremony, display_order: 1, visible: false },
      { ...regOpens, display_order: 2, date: '2026-12-20' },
    ]);
    expect(reordered[0].key).toBe('award_ceremony');
    expect(reordered[0].visible).toBe(false);
    expect(reordered.find(e=>e.key==='registration_opens')?.date).toBe('2026-12-20');
  });
});
