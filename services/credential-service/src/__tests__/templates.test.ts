import { describe, expect, it } from 'vitest';
import {
  buildAcknowledgementEmail,
  buildCredentialEmail,
  buildTeamCredentialsEmail,
} from '../email/templates.js';

describe('email templates', () => {
  it('builds Stage 1 Registration Received leader-only email with pending payment and zero credentials', () => {
    const ack = buildAcknowledgementEmail({
      registrationReference: 'CYRA-2027-99FF01',
      teamName: 'KitsuneOps',
      teamCategory: 'external',
      teamSize: 3,
      expectedAmountInr: 750,
      leaderName: 'Renji',
      transactionId: '123456789012',
    });

    expect(ack.subject).toBe('CyRA CTF 1.0 – Registration Received (CYRA-2027-99FF01)');
    expect(ack.text).toContain('₹750');
    expect(ack.text).toContain('Pending Verification');
    expect(ack.text).toContain('Pending Review');
    expect(ack.text).toContain('Credentials Status: Not released yet');
    expect(ack.html).not.toContain('Password:');
    expect(ack.text).toContain('contact.cyra.ctf@gmail.com');
  });

  it('builds Stage 2 Payment Confirmed consolidated team credentials email for Team Leader only', () => {
    const teamEmail = buildTeamCredentialsEmail({
      registrationReference: 'CYRA-2027-AB12CD',
      teamName: 'NeonRonin',
      teamCategory: 'external',
      leaderName: 'Renji Sato',
      ctfPlatformUrl: 'https://ctf.cyracommunity.org',
      contactPhone: '+91 98765 43210',
      members: [
        {
          fullName: 'Renji Sato',
          ctfUsername: 'renji_0x1',
          password: 'Xy9!kL2@mN4#pQ8$',
          isLeader: true,
        },
        {
          fullName: 'Aoi <script>alert(1)</script>',
          ctfUsername: 'aoi_0x2',
          password: 'Ab3#cD4!eF5$gH6%',
          isLeader: false,
        },
      ],
    });

    expect(teamEmail.subject).toBe('CyRA CTF 1.0 – Payment Confirmed | Team Credentials');
    expect(teamEmail.text).toContain('Hello Renji Sato');
    expect(teamEmail.text).toContain('Team Name: NeonRonin');
    expect(teamEmail.text).toContain('Registration Reference: CYRA-2027-AB12CD');
    expect(teamEmail.text).toContain('Payment Status: Verified & Confirmed');
    expect(teamEmail.text).toContain('renji_0x1');
    expect(teamEmail.text).toContain('Xy9!kL2@mN4#pQ8$');
    expect(teamEmail.text).toContain('aoi_0x2');
    expect(teamEmail.text).toContain('Ab3#cD4!eF5$gH6%');
    expect(teamEmail.text).toContain('https://ctf.cyracommunity.org');
    expect(teamEmail.html).not.toContain('<script>');
    expect(teamEmail.html).toContain('&lt;script&gt;');
  });

  it('preserves legacy single-credential formatter safely with HTML escaping', () => {
    const res = buildCredentialEmail({
      username: 'sakura_0x1',
      password: 'Xy9!kL2@mN4#pQ8$',
      participantName: 'Aoi <script>alert(1)</script>',
      teamName: 'NeonRonin',
      captainName: 'Renji Sato',
      registrationReference: 'CYRA-2027-AB12CD',
      contactPhone: '+91 98765 43210',
    });

    expect(res.subject).toBe('Your CyRA CTF 1.0 Credentials');
    expect(res.html).not.toContain('<script>');
    expect(res.html).toContain('&lt;script&gt;');
  });
});
