import { describe, expect, it } from 'vitest';
import { calculateRegistrationFee, MAX_IMAGE_UPLOAD_BYTES } from '../../lib/constants';
import type { ParticipantFormInput } from '../../lib/types';
import {
  formatIndianPhoneForStorage,
  isHostCollegeName,
  isValidIndianPhoneDigits,
  isValidTransactionId12,
  validateParticipantsStep,
  validatePaymentStep,
} from '../validation';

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

    const errs = validateParticipantsStep(participants, 'internal');
    expect(errs.some((e) => e.includes('Duplicate CTF username'))).toBe(true);
    expect(errs.some((e) => e.includes('Duplicate email'))).toBe(true);
    expect(errs.some((e) => e.includes('College ID is required'))).toBe(true);
  });

  it('blocks external teams from registering with Sree Sakthi Engineering College while allowing internal teams', () => {
    expect(isHostCollegeName('Sree Sakthi Engineering College')).toBe(true);
    expect(isHostCollegeName('sree-sakthi.engineering college, Coimbatore')).toBe(true);
    expect(isHostCollegeName('Sree Sakthi College of Engineering')).toBe(true);
    expect(isHostCollegeName('PSG College of Technology')).toBe(false);

    const validId = makeFile('id.png', 'image/png');
    const hostParticipant: ParticipantFormInput[] = [
      {
        full_name: 'Aoi Takahashi',
        ctf_username: 'sakura_01',
        college_name: 'sree  sakthi engineering college ',
        phone_number: '9876543210',
        email: 'aoi@example.com',
        is_leader: true,
        college_id_file: validId,
      },
    ];

    const externalErrs = validateParticipantsStep(hostParticipant, 'external');
    expect(externalErrs.some((e) => e.includes('External teams cannot register'))).toBe(true);

    const internalErrs = validateParticipantsStep(hostParticipant, 'internal');
    expect(internalErrs).toEqual([]);
  });

  it('validates Indian 10-digit phone numbers and formats consistently with +91', () => {
    expect(isValidIndianPhoneDigits('9876543210')).toBe(true);
    expect(isValidIndianPhoneDigits('+919876543210')).toBe(true);
    expect(formatIndianPhoneForStorage('9876543210')).toBe('+919876543210');

    expect(isValidIndianPhoneDigits('12345')).toBe(false);
    expect(isValidIndianPhoneDigits('98765abcde')).toBe(false);
    expect(isValidIndianPhoneDigits('98765 43210')).toBe(false);
  });

  it('validates 12-digit numeric transaction ID, 2 MB max upload limit, and consent checkbox', () => {
    expect(isValidTransactionId12('123456789012')).toBe(true);
    expect(isValidTransactionId12('UTR998877661')).toBe(false);
    expect(isValidTransactionId12('12345678901')).toBe(false);
    expect(isValidTransactionId12('1234567890123')).toBe(false);

    const pdfReceipt = makeFile('receipt.pdf', 'application/pdf', MAX_IMAGE_UPLOAD_BYTES);
    expect(validatePaymentStep('123456789012', pdfReceipt, true)).toEqual([]);

    const oversizedFile = makeFile('big.png', 'image/png', MAX_IMAGE_UPLOAD_BYTES + 1);
    const oversizedErrs = validatePaymentStep('123456789012', oversizedFile, true);
    expect(oversizedErrs.some((e) => e.includes('2 MB'))).toBe(true);

    const badFile = makeFile('script.exe', 'application/x-msdownload');
    const errs = validatePaymentStep('UTR99887766', badFile, false);
    expect(errs.length).toBe(3);
  });

  it('validates official CyRA{^[!-~]+$} flag format semantics accurately', async () => {
    const { isValidCyraFlag } = await import('../validation');
    expect(isValidCyraFlag('CyRA{s4kur4_fl4g_2027!}')).toBe(true);
    expect(isValidCyraFlag('CyRA{!~_AZaz09}')).toBe(true);
    expect(isValidCyraFlag('CyRA{}')).toBe(false);
    expect(isValidCyraFlag('cyra{lowercase_prefix}')).toBe(false);
    expect(isValidCyraFlag('CyRA{with space}')).toBe(false);
    expect(isValidCyraFlag('CyRA{newline\nflag}')).toBe(false);
    expect(isValidCyraFlag('PREFIX_CyRA{ok}')).toBe(false);
  });
});
