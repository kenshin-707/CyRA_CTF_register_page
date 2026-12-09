const DEFAULT_ORGANIZER_CONTACT_EMAIL = 'contact.cyra.ctf@gmail.com';
const DEFAULT_ORGANIZER_CONTACT_PHONE = '';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export interface CredentialEmailInput {
  username: string;
  password: string;
  participantName: string;
  teamName: string;
  captainName: string;
  registrationReference: string;
  contactEmail?: string;
  contactPhone?: string;
}

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

export function buildCredentialEmail(input: CredentialEmailInput): EmailContent {
  const subject = 'Your CyRA CTF 1.0 Credentials';
  const contactEmail = input.contactEmail?.trim() || DEFAULT_ORGANIZER_CONTACT_EMAIL;
  const contactPhone = input.contactPhone?.trim() || DEFAULT_ORGANIZER_CONTACT_PHONE;

  const stayConnectedTextLines = [
    '**STAY CONNECTED**',
    'For registration-related queries or technical assistance, contact us at:',
    ...(contactPhone ? [`ph.no : ${contactPhone}`] : []),
    contactEmail,
  ];

  const text = [
    `Hello ${input.participantName},`,
    '',
    'Greetings from CyRA Community!',
    '',
    'Your registration for CyRA CTF 1.0 has been successfully confirmed! 🎉',
    '',
    'Get ready to test your cybersecurity skills, solve challenging puzzles, and compete with security enthusiasts in the battlefield of Sakura.',
    '',
    '━━━━━━━━━━━━━━━━━━━━━━',
    '',
    'REGISTRATION CONFIRMATION',
    '',
    'Your participation has been successfully registered.',
    '',
    '- Event: CyRA CTF 1.0',
    `- Team Name: ${input.teamName}`,
    `- Team Captain: ${input.captainName}`,
    '- Registration Status: CONFIRMED',
    `- Registration ID: ${input.registrationReference}`,
    '',
    '━━━━━━━━━━━━━━━━━━━━━━',
    '',
    'YOUR CTF PLATFORM CREDENTIALS',
    '',
    'Your CTFd account has been created successfully. Use the credentials below to access the competition platform.',
    '',
    `- Username: ${input.username}`,
    `- Password: ${input.password}`,
    '',
    'Important Security Notice:',
    '- Keep your login credentials confidential.',
    '- Do not share your password with anyone.',
    '- Change your password after your first login, if the platform allows it.',
    '- Your CTFd account is intended for your individual participation.',
    '',
    '━━━━━━━━━━━━━━━━━━━━━━',
    '',
    'COMPETITION SCHEDULE',
    '',
    '- Qualifier Round: January 9, 2027 – 6:00 PM to January 10, 2027 – 6:00 PM',
    '- Competition Duration: 24 Hours',
    '- Format: Jeopardy-style CTF',
    '',
    'Further instructions regarding the competition and the final round will be communicated through our official channels.',
    '',
    '━━━━━━━━━━━━━━━━━━━━━━',
    '',
    ...stayConnectedTextLines.map((line) => line.replaceAll('**', '')),
    '',
    'We wish you the very best!',
    '',
    'Think. Hack. Conquer.',
    '',
    'Regards,',
    'CyRA Organizing Team',
    'CyRA Community',
    '',
    'The Sakura battlefield awaits. 🌸',
  ].join('\n');

  const phoneHtml = contactPhone
    ? `<div style="margin:6px 0 4px;font-size:14px;color:#F5F1FF;">ph.no : <strong>${escapeHtml(contactPhone)}</strong></div>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#090814;font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#F5F1FF;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#090814;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:linear-gradient(160deg,#151126 0%,#0d0a1a 100%);border:1px solid #3c2c70;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:28px 32px 20px;border-bottom:1px solid #2b2050;background:radial-gradient(circle at top right,rgba(255,159,202,0.16),transparent 60%);">
              <div style="font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#FF9FCA;font-weight:700;">
                THE CYRA COMMUNITY
              </div>
              <h1 style="margin:8px 0 4px;font-size:26px;letter-spacing:0.06em;color:#F5F1FF;">
                CyRA CTF 1.0
              </h1>
              <div style="font-size:13px;color:#BCAEFF;">
                Registration Confirmation &amp; Platform Credentials
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;">
              <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#F5F1FF;">
                Hello <strong>${escapeHtml(input.participantName)}</strong>,
              </p>
              <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#F5F1FF;">
                Greetings from <strong>CyRA Community!</strong>
              </p>
              <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#F5F1FF;">
                Your registration for <strong>CyRA CTF 1.0</strong> has been successfully confirmed! 🎉
              </p>
              <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#BCAEFF;">
                Get ready to test your cybersecurity skills, solve challenging puzzles, and compete with security enthusiasts in the battlefield of Sakura.
              </p>

              <!-- REGISTRATION CONFIRMATION -->
              <div style="border-top:1px solid #2b2050;padding-top:18px;margin-bottom:20px;">
                <div style="font-size:12px;letter-spacing:0.16em;text-transform:uppercase;color:#FF9FCA;font-weight:700;margin-bottom:6px;">
                  REGISTRATION CONFIRMATION
                </div>
                <p style="margin:0 0 12px;font-size:14px;color:#BCAEFF;">
                  Your participation has been successfully registered.
                </p>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="background:#090814;border:1px solid #2b2050;border-radius:10px;font-size:13px;">
                  <tr><td style="color:#BCAEFF;">Event</td><td style="color:#F5F1FF;font-weight:600;" align="right">CyRA CTF 1.0</td></tr>
                  <tr><td style="color:#BCAEFF;">Team Name</td><td style="color:#F5F1FF;font-weight:600;" align="right">${escapeHtml(input.teamName)}</td></tr>
                  <tr><td style="color:#BCAEFF;">Team Captain</td><td style="color:#F5F1FF;font-weight:600;" align="right">${escapeHtml(input.captainName)}</td></tr>
                  <tr><td style="color:#BCAEFF;">Registration Status</td><td style="color:#6EE7B7;font-weight:700;" align="right">CONFIRMED</td></tr>
                  <tr><td style="color:#BCAEFF;">Registration ID</td><td style="color:#FF9FCA;font-weight:700;" align="right">${escapeHtml(input.registrationReference)}</td></tr>
                </table>
              </div>

              <!-- YOUR CTF PLATFORM CREDENTIALS -->
              <div style="border-top:1px solid #2b2050;padding-top:18px;margin-bottom:20px;">
                <div style="font-size:12px;letter-spacing:0.16em;text-transform:uppercase;color:#FF9FCA;font-weight:700;margin-bottom:6px;">
                  YOUR CTF PLATFORM CREDENTIALS
                </div>
                <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#BCAEFF;">
                  Your CTFd account has been created successfully. Use the credentials below to access the competition platform.
                </p>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#090814;border:1px solid #8B75FF;border-radius:12px;margin:0 0 16px;">
                  <tr>
                    <td style="padding:18px 20px;">
                      <div style="margin-bottom:12px;">
                        <span style="display:block;font-size:11px;text-transform:uppercase;letter-spacing:0.14em;color:#FF9FCA;margin-bottom:4px;">Username</span>
                        <code style="font-family:'JetBrains Mono','Fira Code',monospace;font-size:16px;color:#F5F1FF;background:#151126;padding:6px 10px;border-radius:6px;display:inline-block;">${escapeHtml(input.username)}</code>
                      </div>
                      <div>
                        <span style="display:block;font-size:11px;text-transform:uppercase;letter-spacing:0.14em;color:#FF9FCA;margin-bottom:4px;">Password</span>
                        <code style="font-family:'JetBrains Mono','Fira Code',monospace;font-size:16px;color:#F5F1FF;background:#151126;padding:6px 10px;border-radius:6px;display:inline-block;">${escapeHtml(input.password)}</code>
                      </div>
                    </td>
                  </tr>
                </table>
                <div style="padding:14px 16px;border-left:3px solid #FF9FCA;background-color:rgba(255,159,202,0.08);border-radius:0 8px 8px 0;font-size:13px;line-height:1.6;color:#F5F1FF;">
                  <strong style="display:block;margin-bottom:6px;color:#FF9FCA;">Important Security Notice:</strong>
                  <ul style="margin:0;padding-left:18px;">
                    <li>Keep your login credentials confidential.</li>
                    <li>Do not share your password with anyone.</li>
                    <li>Change your password after your first login, if the platform allows it.</li>
                    <li>Your CTFd account is intended for your individual participation.</li>
                  </ul>
                </div>
              </div>

              <!-- COMPETITION SCHEDULE -->
              <div style="border-top:1px solid #2b2050;padding-top:18px;margin-bottom:20px;">
                <div style="font-size:12px;letter-spacing:0.16em;text-transform:uppercase;color:#FF9FCA;font-weight:700;margin-bottom:8px;">
                  COMPETITION SCHEDULE
                </div>
                <ul style="margin:0 0 10px;padding-left:18px;font-size:14px;line-height:1.7;color:#F5F1FF;">
                  <li><strong>Qualifier Round:</strong> January 9, 2027 – 6:00 PM to January 10, 2027 – 6:00 PM</li>
                  <li><strong>Competition Duration:</strong> 24 Hours</li>
                  <li><strong>Format:</strong> Jeopardy-style CTF</li>
                </ul>
                <p style="margin:0;font-size:13px;line-height:1.6;color:#BCAEFF;">
                  Further instructions regarding the competition and the final round will be communicated through our official channels.
                </p>
              </div>

              <!-- STAY CONNECTED -->
              <div style="border-top:1px solid #2b2050;padding-top:18px;margin-bottom:22px;">
                <div style="font-size:12px;letter-spacing:0.16em;text-transform:uppercase;color:#FF9FCA;font-weight:700;margin-bottom:6px;">
                  STAY CONNECTED
                </div>
                <p style="margin:0 0 6px;font-size:14px;line-height:1.6;color:#BCAEFF;">
                  For registration-related queries or technical assistance, contact us at:
                </p>
                ${phoneHtml}
                <div style="font-size:14px;">
                  <a href="mailto:${escapeHtml(contactEmail)}" style="color:#FF9FCA;font-weight:700;text-decoration:none;">${escapeHtml(contactEmail)}</a>
                </div>
              </div>

              <p style="margin:0 0 8px;font-size:14px;line-height:1.6;color:#F5F1FF;">
                We wish you the very best!
              </p>
              <p style="margin:0 0 16px;font-size:14px;font-weight:700;letter-spacing:0.06em;color:#FF9FCA;">
                Think. Hack. Conquer.
              </p>
              <p style="margin:0;font-size:13px;line-height:1.65;color:#BCAEFF;border-top:1px solid #2b2050;padding-top:16px;">
                Regards,<br />
                <strong style="color:#F5F1FF;">CyRA Organizing Team</strong><br />
                CyRA Community<br /><br />
                <em style="color:#FF9FCA;">The Sakura battlefield awaits. 🌸</em>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

export interface AcknowledgementEmailInput {
  registrationReference: string;
  teamName: string;
  teamCategory: 'internal' | 'external';
  teamSize: number;
  expectedAmountInr: number;
  leaderName: string;
  transactionId: string;
  contactEmail?: string;
  contactPhone?: string;
}

export function buildAcknowledgementEmail(input: AcknowledgementEmailInput): EmailContent {
  const subject = `CyRA CTF 1.0 – Registration Received (${input.registrationReference})`;
  const categoryLabel =
    input.teamCategory === 'internal'
      ? 'Internal Team (Sree Sakthi Engineering College)'
      : 'External Team';
  const contactEmail = input.contactEmail?.trim() || DEFAULT_ORGANIZER_CONTACT_EMAIL;
  const contactPhone = input.contactPhone?.trim() || DEFAULT_ORGANIZER_CONTACT_PHONE;

  const text = [
    `Hello ${input.leaderName},`,
    '',
    'Thank you for registering your team for CyRA CTF 1.0!',
    '',
    'Your registration details and payment proof have been received. Your payment is currently Pending Verification by our finance and organizing team.',
    '',
    `Registration Reference: ${input.registrationReference}`,
    `Team Name: ${input.teamName}`,
    `Category: ${categoryLabel}`,
    `Team Size: ${input.teamSize} participant(s)`,
    `Total Fee: ₹${input.expectedAmountInr}`,
    `Transaction ID: ${input.transactionId}`,
    'Registration Status: Pending Review',
    'Payment Status: Pending Verification',
    'Credentials Status: Not released yet',
    '',
    'What happens next:',
    'Once payment verification is confirmed by an administrator, individual CTF platform credentials for every member of your team will be generated and emailed to you (the team leader).',
    '',
    'Key January 2027 Dates:',
    '- Registration closes: January 5, 2027',
    '- Online Qualifiers (Jeopardy): January 9, 6 PM – January 10, 6 PM',
    '- Offline Finals (King of the Hill): January 23, 2027 (10 AM – 6 PM Tentative)',
    '- Award Ceremony: January 23, 2027 (6 PM – 7 PM) at Seminar Hall',
    '',
    'Organizer Contact Details:',
    ...(contactPhone ? [`ph.no : ${contactPhone}`] : []),
    `Email: ${contactEmail}`,
    '',
    '— CyRA Community',
    'Department of Cyber Security and AI & ML',
    'Sree Sakthi Engineering College',
  ].join('\n');

  const phoneHtml = contactPhone
    ? `ph.no : <strong style="color:#F5F1FF;">${escapeHtml(contactPhone)}</strong><br />`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#090814;font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#F5F1FF;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#090814;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#151126;border:1px solid #3c2c70;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:28px 32px 20px;border-bottom:1px solid #2b2050;">
              <div style="font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#FF9FCA;font-weight:700;">STAGE 1 · REGISTRATION RECEIVED</div>
              <h1 style="margin:8px 0 4px;font-size:24px;color:#F5F1FF;">CyRA CTF 1.0</h1>
              <div style="font-size:13px;color:#BCAEFF;">Reference: <strong style="color:#FF9FCA;">${escapeHtml(input.registrationReference)}</strong></div>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 32px;">
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hello <strong>${escapeHtml(input.leaderName)}</strong>,</p>
              <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#BCAEFF;">
                Your registration for <strong style="color:#F5F1FF;">CyRA CTF 1.0</strong> has been received. Your payment submission is currently marked as <strong style="color:#FF9FCA;">Pending Verification</strong>.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="background:#090814;border:1px solid #2b2050;border-radius:10px;font-size:13px;margin-bottom:20px;">
                <tr><td style="color:#BCAEFF;">Team Name</td><td style="color:#F5F1FF;font-weight:600;" align="right">${escapeHtml(input.teamName)}</td></tr>
                <tr><td style="color:#BCAEFF;">Category</td><td style="color:#F5F1FF;" align="right">${escapeHtml(categoryLabel)}</td></tr>
                <tr><td style="color:#BCAEFF;">Participants</td><td style="color:#F5F1FF;" align="right">${input.teamSize}</td></tr>
                <tr><td style="color:#BCAEFF;">Calculated Fee</td><td style="color:#FF9FCA;font-weight:700;" align="right">₹${input.expectedAmountInr}</td></tr>
                <tr><td style="color:#BCAEFF;">Transaction ID</td><td style="color:#F5F1FF;" align="right">${escapeHtml(input.transactionId)}</td></tr>
                <tr><td style="color:#BCAEFF;">Payment Status</td><td style="color:#FBBF24;font-weight:600;" align="right">Pending Verification</td></tr>
              </table>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#BCAEFF;">
                No credentials have been issued yet. Once our finance and organizing team verifies your payment, your team&apos;s CTF platform credentials will be generated and emailed directly to you (the team leader).
              </p>
              <p style="margin:0 0 20px;font-size:13px;line-height:1.6;color:#BCAEFF;">
                <strong style="color:#F5F1FF;">Organizer Contact:</strong><br />
                ${phoneHtml}
                <a href="mailto:${escapeHtml(contactEmail)}" style="color:#FF9FCA;font-weight:600;text-decoration:none;">${escapeHtml(contactEmail)}</a>
              </p>
              <p style="margin:0;font-size:13px;line-height:1.6;color:#BCAEFF;border-top:1px solid #2b2050;padding-top:16px;">
                <strong style="color:#FF9FCA;">— CyRA Community</strong><br />
                Department of Cyber Security and AI &amp; ML · Sree Sakthi Engineering College
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

export interface TeamCredentialMemberRow {
  fullName: string;
  ctfUsername: string;
  password: string;
  isLeader: boolean;
}

export interface TeamCredentialsEmailInput {
  registrationReference: string;
  teamName: string;
  teamCategory: 'internal' | 'external';
  leaderName: string;
  ctfPlatformUrl?: string | null;
  members: TeamCredentialMemberRow[];
  contactEmail?: string;
  contactPhone?: string;
}

/**
 * Stage 2 consolidated email delivered exclusively to the Team Leader after finance/admin payment confirmation.
 */
export function buildTeamCredentialsEmail(input: TeamCredentialsEmailInput): EmailContent {
  const subject = 'CyRA CTF 1.0 – Payment Confirmed | Team Credentials';
  const contactEmail = input.contactEmail?.trim() || DEFAULT_ORGANIZER_CONTACT_EMAIL;
  const contactPhone = input.contactPhone?.trim() || DEFAULT_ORGANIZER_CONTACT_PHONE;
  const platformUrl = input.ctfPlatformUrl?.trim() || '';

  const memberTextLines = input.members.flatMap((m, i) => [
    `${i + 1}. ${m.fullName}${m.isLeader ? ' (Team Leader)' : ''}`,
    `   - CTF Username: ${m.ctfUsername}`,
    `   - Password: ${m.password}`,
  ]);

  const text = [
    `Hello ${input.leaderName},`,
    '',
    'Your payment for CyRA CTF 1.0 has been verified and confirmed!',
    '',
    `Team Name: ${input.teamName}`,
    `Registration Reference: ${input.registrationReference}`,
    `Category: ${input.teamCategory === 'internal' ? 'Internal Team (Sree Sakthi Engineering College)' : 'External Team'}`,
    'Payment Status: Verified & Confirmed',
    'Registration Status: Approved',
    ...(platformUrl ? [`CTF Platform URL: ${platformUrl}`] : []),
    '',
    '━━━━━━━━━━━━━━━━━━━━━━',
    'TEAM CTF CREDENTIALS',
    '━━━━━━━━━━━━━━━━━━━━━━',
    'Please distribute each member’s individual login credentials securely to your squad:',
    '',
    ...memberTextLines,
    '',
    'Login & Security Instructions:',
    '- Each team member must sign in using their own assigned CTF username and password.',
    '- Keep credentials strictly confidential and do not share them outside your team.',
    '- Online Qualifiers (Jeopardy): January 9, 2027 (6:00 PM IST) – January 10, 2027 (6:00 PM IST).',
    '- Offline Finals (King of the Hill): January 23, 2027 (10:00 AM – 6:00 PM Tentative).',
    '- Award Ceremony: January 23, 2027 (6:00 PM – 7:00 PM) at Seminar Hall.',
    '',
    'Organizer Contact:',
    ...(contactPhone ? [`ph.no : ${contactPhone}`] : []),
    `Email: ${contactEmail}`,
    '',
    '— CyRA Community',
    'Department of Cyber Security and AI & ML',
    'Sree Sakthi Engineering College',
  ].join('\n');

  const memberRowsHtml = input.members
    .map(
      (m) => `
      <tr>
        <td style="padding:10px;border-bottom:1px solid #2b2050;color:#F5F1FF;font-size:13px;">
          <strong>${escapeHtml(m.fullName)}</strong>${m.isLeader ? ' <span style="color:#FF9FCA;font-size:11px;">(Leader)</span>' : ''}
        </td>
        <td style="padding:10px;border-bottom:1px solid #2b2050;font-family:monospace;color:#BCAEFF;font-size:13px;">${escapeHtml(m.ctfUsername)}</td>
        <td style="padding:10px;border-bottom:1px solid #2b2050;font-family:monospace;color:#FF9FCA;font-weight:700;font-size:13px;">${escapeHtml(m.password)}</td>
      </tr>`
    )
    .join('');

  const phoneHtml = contactPhone
    ? `ph.no : <strong style="color:#F5F1FF;">${escapeHtml(contactPhone)}</strong><br />`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#090814;font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#F5F1FF;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#090814;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="640" cellspacing="0" cellpadding="0" style="max-width:640px;width:100%;background:linear-gradient(160deg,#151126 0%,#0d0a1a 100%);border:1px solid #3c2c70;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:28px 32px 20px;border-bottom:1px solid #2b2050;">
              <div style="font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#34D399;font-weight:700;">STAGE 2 · PAYMENT CONFIRMED</div>
              <h1 style="margin:8px 0 4px;font-size:24px;color:#F5F1FF;">CyRA CTF 1.0</h1>
              <div style="font-size:13px;color:#BCAEFF;">Team: <strong style="color:#FF9FCA;">${escapeHtml(input.teamName)}</strong> · Ref: <strong style="color:#F5F1FF;">${escapeHtml(input.registrationReference)}</strong></div>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 32px;">
              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;">Hello <strong>${escapeHtml(input.leaderName)}</strong>,</p>
              <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#BCAEFF;">
                Your team&apos;s payment has been <strong style="color:#34D399;">Verified &amp; Confirmed</strong>. Below are the individual CTF platform credentials for your team members. Please distribute each credential securely to the corresponding participant.
              </p>
              ${platformUrl ? `<p style="margin:0 0 18px;font-size:13px;color:#BCAEFF;">CTF Platform URL: <a href="${escapeHtml(platformUrl)}" style="color:#FF9FCA;font-weight:700;">${escapeHtml(platformUrl)}</a></p>` : ''}
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#090814;border:1px solid #2b2050;border-radius:10px;overflow:hidden;margin-bottom:20px;">
                <thead>
                  <tr style="background:#151126;text-align:left;font-size:11px;text-transform:uppercase;color:#BCAEFF;">
                    <th style="padding:10px;border-bottom:1px solid #2b2050;">Participant</th>
                    <th style="padding:10px;border-bottom:1px solid #2b2050;">Username</th>
                    <th style="padding:10px;border-bottom:1px solid #2b2050;">Password</th>
                  </tr>
                </thead>
                <tbody>
                  ${memberRowsHtml}
                </tbody>
              </table>
              <p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#BCAEFF;">
                <strong style="color:#F5F1FF;">Login Instructions &amp; Schedule:</strong><br />
                • Sign in individually using your assigned username and password.<br />
                • Keep credentials private within your team.<br />
                • Online Qualifiers: January 9, 2027 (6:00 PM) – January 10, 2027 (6:00 PM)<br />
                • Offline Finals &amp; Award Ceremony: January 23, 2027 · Seminar Hall
              </p>
              <p style="margin:0 0 20px;font-size:13px;line-height:1.6;color:#BCAEFF;">
                <strong style="color:#F5F1FF;">Organizer Contact:</strong><br />
                ${phoneHtml}
                <a href="mailto:${escapeHtml(contactEmail)}" style="color:#FF9FCA;font-weight:600;text-decoration:none;">${escapeHtml(contactEmail)}</a>
              </p>
              <p style="margin:0;font-size:13px;line-height:1.6;color:#BCAEFF;border-top:1px solid #2b2050;padding-top:16px;">
                <strong style="color:#FF9FCA;">— CyRA Community</strong><br />
                Department of Cyber Security and AI &amp; ML · Sree Sakthi Engineering College
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}
