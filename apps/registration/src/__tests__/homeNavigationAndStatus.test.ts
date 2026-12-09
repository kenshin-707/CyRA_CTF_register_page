import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EVENT_CONFIG,
  STATIC_RULES_AND_FAQ,
  TIMELINE_EVENTS,
} from '../lib/constants';
import { HOME_SECTIONS, isHomeSectionId } from '../lib/navigation';
import type { PublicRegistrationStats } from '../lib/types';
import {
  getHeroRegistrationSummary,
  LIVE_STATS_THRESHOLD,
} from '../sections/HeroSection';

function makeStats(overrides: Partial<PublicRegistrationStats>): PublicRegistrationStats {
  return {
    registration_status: 'open',
    status_label: 'Registration Open',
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
    expect(unloaded.statusBadge).toBe('STATUS: ENLISTING');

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
  });

  it('handles manual closure (no counts), deadline closure (with counts), and capacity closure (with counts)', () => {
    const manualClosed = getHeroRegistrationSummary(
      DEFAULT_EVENT_CONFIG,
      makeStats({
        registration_status: 'manual_closed',
        status_label: 'Registration Closed',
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
    expect(manualClosed.statusLabel).toBe('Registration Closed');

    const deadlineClosed = getHeroRegistrationSummary(
      DEFAULT_EVENT_CONFIG,
      makeStats({
        registration_status: 'deadline_reached',
        status_label: 'Registration Closed – Deadline Reached',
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
    expect(deadlineClosed.statusLabel).toBe('Registration Closed – Deadline Reached');

    const atCapacity = getHeroRegistrationSummary(
      DEFAULT_EVENT_CONFIG,
      makeStats({
        registration_status: 'capacity_reached',
        status_label: 'Registration Closed – Capacity Reached',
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
    expect(atCapacity.statusBadge).toBe('STATUS: FULL (2,000+ CAP)');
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

  it('configures Seminar Hall venue, updated timeline domains/dates, and static rules/FAQ defaults', () => {
    expect(DEFAULT_EVENT_CONFIG.award_venue).toBe('Seminar Hall');
    expect(STATIC_RULES_AND_FAQ.flag_format).toBe('CyRA{...}');
    expect(STATIC_RULES_AND_FAQ.general_rules.length).toBeGreaterThan(0);
    expect(STATIC_RULES_AND_FAQ.registration_team_rules.length).toBeGreaterThan(0);
    expect(STATIC_RULES_AND_FAQ.round1_rules.length).toBeGreaterThan(0);
    expect(STATIC_RULES_AND_FAQ.round2_rules.length).toBeGreaterThan(0);
    expect(STATIC_RULES_AND_FAQ.scoring_tiebreaking_rules.length).toBeGreaterThan(0);
    expect(STATIC_RULES_AND_FAQ.faq_items.length).toBeGreaterThan(0);

    const [regCloses, qualifiers, finals, ceremony] = TIMELINE_EVENTS;
    expect(regCloses.timeLabel).toContain('January 5, 2027');
    expect(qualifiers.description).toContain('Threat Intel');
    expect(finals.timeLabel).toContain('January 23, 2027');
    expect(finals.description).not.toContain('Sree Sakthi');
    expect(ceremony.badge).toBe('Venue: Seminar Hall');
    expect(ceremony.description).toContain('Prize Pool');
    expect(ceremony.description).not.toMatch(/₹/);
  });
});
