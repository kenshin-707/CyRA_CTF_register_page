import { describe, expect, it } from 'vitest';
import { buildAcknowledgementEmail, buildCredentialEmail } from '../email/templates.js';

describe('email templates', () => {
  it('builds the confirmation & credential email template with captain, schedule, contact, and HTML escaping', () => {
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
    expect(res.text).toContain('Greetings from CyRA Community!');
    expect(res.text).toContain('REGISTRATION CONFIRMATION');
    expect(res.text).toContain('Team Name: NeonRonin');
    expect(res.text).toContain('Team Captain: Renji Sato');
    expect(res.text).toContain('Registration Status: CONFIRMED');
    expect(res.text).toContain('Registration ID: CYRA-2027-AB12CD');
    expect(res.text).toContain('Username: sakura_0x1');
    expect(res.text).toContain('Password: Xy9!kL2@mN4#pQ8$');
    expect(res.text).toContain('Qualifier Round: January 9, 2027 – 6:00 PM to January 10, 2027 – 6:00 PM');
    expect(res.text).toContain('ph.no : +91 98765 43210');
    expect(res.text).toContain('contact.cyra.ctf@gmail.com');
    expect(res.text).toContain('Think. Hack. Conquer.');
    expect(res.html).not.toContain('<script>');
    expect(res.html).toContain('&lt;script&gt;');
  });

  it('builds acknowledgement email with ₹250-per-participant server total, status, and contact email', () => {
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
    expect(ack.text).toContain('contact.cyra.ctf@gmail.com');
  });
});
