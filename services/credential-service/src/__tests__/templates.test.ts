import { describe, expect, it } from 'vitest';
import { buildAcknowledgementEmail, buildCredentialEmail } from '../email/templates.js';

describe('email templates', () => {
  it('builds the exact required credential email subject and copy with HTML escaping', () => {
    const res = buildCredentialEmail({
      username: 'sakura_0x1',
      password: 'Xy9!kL2@mN4#pQ8$',
      participantName: 'Aoi <script>alert(1)</script>',
      teamName: 'NeonRonin',
      registrationReference: 'CYRA-2027-AB12CD',
    });

    expect(res.subject).toBe('Your CyRA CTF 1.0 Credentials');
    expect(res.text).toContain('Welcome to CyRA CTF 1.0!');
    expect(res.text).toContain('Your registration has been approved.');
    expect(res.text).toContain('Username: sakura_0x1');
    expect(res.text).toContain('Password: Xy9!kL2@mN4#pQ8$');
    expect(res.text).toContain('Your credentials will be usable once your CTF platform account has been provisioned.');
    expect(res.text).toContain('Sree Sakthi Engineering College');
    expect(res.html).not.toContain('<script>');
    expect(res.html).toContain('&lt;script&gt;');
  });

  it('builds acknowledgement email with ₹250-per-participant server total and Pending Verification notice', () => {
    const ack = buildAcknowledgementEmail({
      registrationReference: 'CYRA-2027-99FF01',
      teamName: 'KitsuneOps',
      teamCategory: 'external',
      teamSize: 3,
      expectedAmountInr: 750,
      leaderName: 'Renji',
      transactionId: 'UTR123456789',
    });

    expect(ack.subject).toContain('CYRA-2027-99FF01');
    expect(ack.text).toContain('₹750');
    expect(ack.text).toContain('Pending Verification');
  });
});
