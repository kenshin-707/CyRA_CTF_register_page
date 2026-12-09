import { jsPDF } from 'jspdf';
import { HOST_COLLEGE_NAME, ORGANIZER_CONTACT_EMAIL } from './constants';
import type {
  ParticipantFormInput,
  RegistrationConfirmation,
} from './types';

async function loadImageAsDataUrl(src: string): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  try {
    const res = await fetch(src);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/**
 * Generates a clean, readable confirmation PDF for CyRA CTF 1.0.
 * Strictly excludes passwords, transaction IDs, and sensitive payment details.
 */
export async function downloadRegistrationConfirmationPdf(params: {
  confirmation: RegistrationConfirmation;
  fallbackCollegeName: string;
  fallbackParticipants: ParticipantFormInput[];
  contactEmail?: string | null;
}): Promise<void> {
  const { confirmation, fallbackCollegeName, fallbackParticipants } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const [cyraLogoData, collegeLogoData] = await Promise.all([
    loadImageAsDataUrl('/cyra_logo.jpeg'),
    loadImageAsDataUrl('/college_logo.png'),
  ]);

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  // Header Banner
  doc.setFillColor(17, 16, 32);
  doc.rect(0, 0, pageWidth, 40, 'F');

  if (cyraLogoData) {
    doc.addImage(cyraLogoData, 'JPEG', margin, 7, 22, 25);
  }

  const titleX = cyraLogoData ? margin + 27 : margin;
  doc.setTextColor(255, 159, 202);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('CYRA COMMUNITY · OFFICIAL CONFIRMATION', titleX, 14);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text('CyRA CTF 1.0 — 2027', titleX, 23);

  doc.setTextColor(188, 174, 255);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Department of Cyber Security and AI & ML · ${HOST_COLLEGE_NAME}`, titleX, 30);

  // Reference Banner
  let y = 50;
  doc.setFillColor(248, 245, 255);
  doc.setDrawColor(200, 8, 88);
  doc.roundedRect(margin, y, contentWidth, 22, 3, 3, 'FD');

  doc.setTextColor(91, 61, 245);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('REGISTRATION REFERENCE', margin + 5, y + 7);

  doc.setTextColor(17, 16, 32);
  doc.setFontSize(15);
  doc.text(confirmation.registration_reference, margin + 5, y + 16);

  doc.setTextColor(5, 150, 105);
  doc.setFontSize(10);
  doc.text(
    `STATUS: ${confirmation.registration_status.toUpperCase()}`,
    pageWidth - margin - 5,
    y + 13,
    { align: 'right' }
  );

  // Team Summary Grid
  y += 30;
  doc.setTextColor(36, 21, 77);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Team Summary', margin, y);
  y += 4;

  const summaryRows: Array<[string, string]> = [
    ['Team Name', confirmation.team_name],
    [
      'Category Track',
      confirmation.team_category === 'internal'
        ? `Internal (${HOST_COLLEGE_NAME})`
        : 'External (Inter-College Open Track)',
    ],
    ['Primary Institution', fallbackCollegeName],
    ['Participants', `${confirmation.team_size} member(s)`],
    [
      'Registration Status',
      confirmation.registration_status === 'approved'
        ? 'Approved'
        : confirmation.registration_status === 'rejected'
          ? 'Rejected'
          : 'Pending Review',
    ],
    [
      'Payment Status',
      confirmation.payment_status === 'approved'
        ? 'Verified'
        : confirmation.payment_status === 'rejected'
          ? 'Rejected'
          : 'Pending Verification',
    ],
  ];

  doc.setFontSize(9.5);
  for (const [label, val] of summaryRows) {
    y += 7;
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + 2, pageWidth - margin, y + 2);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text(label, margin, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(String(val).slice(0, 75), margin + 52, y);
  }

  // Participants List (non-sensitive fields only)
  y += 14;
  doc.setTextColor(36, 21, 77);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Registered Participants', margin, y);
  y += 5;

  const participantList =
    confirmation.participants && confirmation.participants.length > 0
      ? confirmation.participants
      : fallbackParticipants.map((p, idx) => ({
          full_name: p.full_name,
          ctf_username: p.ctf_username,
          college_name:
            confirmation.team_category === 'internal' ? HOST_COLLEGE_NAME : p.college_name,
          is_leader: idx === 0,
        }));

  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentWidth, 8, 'F');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text('#', margin + 3, y + 5.5);
  doc.text('Participant Name', margin + 12, y + 5.5);
  doc.text('CTF Username', margin + 72, y + 5.5);
  doc.text('Institution', margin + 115, y + 5.5);
  y += 11;

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  participantList.forEach((p, idx) => {
    const roleTag = p.is_leader ? ' (Leader)' : '';
    const displayName = `${p.full_name}${roleTag}`.slice(0, 32);
    const displayUser = `@${p.ctf_username}`.slice(0, 22);
    const displayCollege = p.college_name.slice(0, 34);

    doc.text(String(idx + 1), margin + 3, y);
    doc.text(displayName, margin + 12, y);
    doc.text(displayUser, margin + 72, y);
    doc.text(displayCollege, margin + 115, y);

    doc.setDrawColor(241, 245, 249);
    doc.line(margin, y + 2.5, pageWidth - margin, y + 2.5);
    y += 8;
  });

  // Note & Security Reminder
  y += 6;
  doc.setFillColor(253, 242, 248);
  doc.setDrawColor(244, 114, 182);
  doc.roundedRect(margin, y, contentWidth, 24, 2.5, 2.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(157, 23, 77);
  doc.text('Important Competition Notes', margin + 4, y + 6.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(80, 7, 36);
  doc.text(
    '• Individual CTFd platform credentials are emailed separately to each participant.',
    margin + 4,
    y + 12.5
  );
  doc.text(
    '• Keep this confirmation reference handy for competition check-in and support.',
    margin + 4,
    y + 18
  );

  // Footer Identity
  const footerY = 272;
  if (collegeLogoData) {
    doc.setFillColor(17, 16, 32);
    doc.roundedRect(margin, footerY - 11, 56, 12, 2, 2, 'F');
    doc.addImage(collegeLogoData, 'PNG', margin + 2, footerY - 10, 52, 10);
  }
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Support: ${params.contactEmail?.trim() || ORGANIZER_CONTACT_EMAIL} · © 2027 CyRA Community`,
    pageWidth - margin,
    footerY - 3,
    { align: 'right' }
  );

  doc.save(`${confirmation.registration_reference}-confirmation.pdf`);
}
