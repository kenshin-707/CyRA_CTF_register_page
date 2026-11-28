import { describe, expect, it } from 'vitest';
import { calculateRegistrationFee } from '../../lib/constants';
import type { ParticipantFormInput } from '../../lib/types';
import { validateParticipantsStep, validatePaymentStep } from '../validation';

function makeFile(name: string, type: string, sizeBytes = 1024): File {
  const blob = new Blob([new Uint8Array(sizeBytes)], { type });
  return new File([blob], name, { type });
}

describe('registration pricing and validation', () => {
  it('calculates ₹250 per participant for sizes 1 to 4 and rejects out-of-bounds sizes', () => {
    expect(calculateRegistrationFee(1)).toBe(250);
    expect(calculateRegistrationFee(2)).toBe(500);
    expect(calculateRegistrationFee(3)).toBe(750);
    expect(calculateRegistrationFee(4)).toBe(1000);
    expect(() => calculateRegistrationFee(0)).toThrow();
    expect(() => calculateRegistrationFee(5)).toThrow();
  });

  it('enforces unique usernames, unique emails, and valid college ID files within a team', () => {
    const validId = makeFile('id.png', 'image/png');
    const participants: ParticipantFormInput[] = [
      {
        full_name: 'Aoi Takahashi',
        ctf_username: 'sakura_01',
        college_name: 'Sree Sakthi Engineering College',
        phone_number: '9876543210',
        email: 'aoi@example.com',
        is_leader: true,
        college_id_file: validId,
      },
      {
        full_name: 'Ren Sato',
        ctf_username: 'SAKURA_01', // duplicate case-insensitive
        college_name: 'Sree Sakthi Engineering College',
        phone_number: '9876543211',
        email: 'aoi@example.com', // duplicate email
        is_leader: false,
        college_id_file: null, // missing file
      },
    ];

    const errs = validateParticipantsStep(participants);
    expect(errs.some((e) => e.includes('Duplicate CTF username'))).toBe(true);
    expect(errs.some((e) => e.includes('Duplicate email'))).toBe(true);
    expect(errs.some((e) => e.includes('College ID is required'))).toBe(true);
  });

  it('validates payment transaction ID, receipt file type, and confirmation checkbox', () => {
    const pdfReceipt = makeFile('receipt.pdf', 'application/pdf');
    expect(validatePaymentStep('UTR99887766', pdfReceipt, true)).toEqual([]);

    const badFile = makeFile('script.exe', 'application/x-msdownload');
    const errs = validatePaymentStep('123', badFile, false);
    expect(errs.length).toBe(3);
  });
});
