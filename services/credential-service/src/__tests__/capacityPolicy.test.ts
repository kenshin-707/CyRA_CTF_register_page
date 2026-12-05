import { describe, expect, it } from 'vitest';
import {
  evaluateParticipantCapacity,
  MAX_PARTICIPANT_CAPACITY,
} from '../services/registrationService.js';

describe('2,000-participant capacity limit and final-team grace policy', () => {
  it('allows normal teams under 2,000 participants', () => {
    const decision = evaluateParticipantCapacity({
      currentParticipants: 1500,
      incomingTeamSize: 4,
    });
    expect(decision.allowed).toBe(true);
    expect(decision.exceedsViaFinalTeamGrace).toBe(false);
    expect(decision.remainingBefore).toBe(500);
    expect(decision.maxParticipants).toBe(MAX_PARTICIPANT_CAPACITY);
  });

  it('allows the last team to exceed 2,000 when registered count is 1997–1999', () => {
    for (const current of [1997, 1998, 1999]) {
      const decision = evaluateParticipantCapacity({
        currentParticipants: current,
        incomingTeamSize: 4,
      });
      expect(decision.allowed).toBe(true);
      expect(decision.exceedsViaFinalTeamGrace).toBe(true);
      expect(decision.projectedParticipants).toBe(current + 4);
    }
  });

  it('rejects any new team once active participant count is >= 2000', () => {
    for (const current of [2000, 2001, 2002, 2003]) {
      const decision = evaluateParticipantCapacity({
        currentParticipants: current,
        incomingTeamSize: 1,
      });
      expect(decision.allowed).toBe(false);
      expect(decision.remainingBefore).toBe(0);
      expect(decision.reason).toMatch(/2,000/);
    }
  });
});
