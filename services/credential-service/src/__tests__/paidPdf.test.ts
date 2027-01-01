import { pdf } from './pdfFixture.js';
import { it, expect } from 'vitest';
import { inspect } from '../pdf/inspect.js';
import { PDF_LIMIT } from '../pdf/validate.js';
import { paidConfirmation } from '../email/templates.js';
import { registration } from '../pdf/routes.js';

for (const n of [1, 2, 3, 4])
  it('checks every page for size ' + n, async () => {
    await inspect(pdf(n), n);
    await expect(inspect(pdf(n), n === 1 ? 2 : 1)).rejects.toThrow();
  });
it('rejects invalid, active, encrypted and malformed files and exactly 3 MB', async () => {
  for (const b of [
    Buffer.from('hello'),
    pdf(1).subarray(0, -10),
    pdf(1, '/OpenAction 5 0 R'),
    pdf(1, '/J#53 (x)'),
    pdf(1, '/Encrypt 5 0 R'),
    pdf(1, '/EmbeddedFiles <<>>'),
    pdf(5),
  ])
    await expect(inspect(b, 1)).rejects.toThrow();
  const pad = PDF_LIMIT - pdf(1).length - 5;
  const max = pdf(1, '', pad);
  expect(max.length).toBe(PDF_LIMIT - 1);
  await inspect(max, 1);
  await expect(inspect(pdf(1, '', pad + 1), 1)).rejects.toThrow();
});
it('rejects browser payment assertions, missing consent and repeated identities', () => {
  const p = {
    full_name: 'Test A',
    email: 'a@example.invalid',
    college_name: 'Example',
    ctf_username: 'test',
    phone_number: '9876543210',
    is_leader: true,
  };
  const t = {
    participants: [p],
    teamName: 'AB',
    collegeName: 'Example',
    teamCategory: 'external',
    acceptedTermsAndPrivacy: true,
  };
  expect(registration.parse(t).participants[0].phone_number).toBe('+919876543210');
  for (const bad of [
    { paid: true },
    { amount: 1 },
    { acceptedTermsAndPrivacy: false },
    { participants: [p, { ...p, is_leader: false }] },
  ])
    expect(registration.safeParse({ ...t, ...bad }).success).toBe(false);
});
it('uses only public event and registration details in the leader message', () => {
  const team = { team_name: '<Team>', registration_reference: 'TEST', password: 'sensitive' };
  const msg = paidConfirmation(team, ['A', 'B'], {
    event_name: 'CyRA',
    qualifiers_start_at: '2027-01-01',
    discord_invite_url: 'https://discord.gg/example',
  });
  expect(msg.text).toContain('A, B');
  expect(msg.text).toContain('Payment confirmed');
  expect(msg.html).toContain('&lt;Team&gt;');
  expect(JSON.stringify(msg)).not.toMatch(/sensitive|credential|password/i);
});
