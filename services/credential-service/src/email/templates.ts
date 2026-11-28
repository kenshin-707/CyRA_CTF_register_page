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
  registrationReference: string;
}

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

export function buildCredentialEmail(input: CredentialEmailInput): EmailContent {
  const subject = 'Your CyRA CTF 1.0 Credentials';

  const text = [
    'Welcome to CyRA CTF 1.0!',
    '',
    'Your registration has been approved.',
    '',
    'Your assigned login credentials are:',
    '',
    `Username: ${input.username}`,
    '',
    `Password: ${input.password}`,
    '',
    'Your credentials will be usable once your CTF platform account has been provisioned.',
    '',
    'We look forward to seeing you on the battlefield.',
    '',
    '— CyRA Community',
    'Department of Cyber Security and AI & ML',
    'Sree Sakthi Engineering College',
  ].join('\n');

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
                THE CYRA COMMUNITY PRESENTS
              </div>
              <h1 style="margin:8px 0 4px;font-size:26px;letter-spacing:0.06em;color:#F5F1FF;">
                CyRA CTF 1.0
              </h1>
              <div style="font-size:13px;color:#BCAEFF;">
                The Battlefield of Sakura Awaits · Team ${escapeHtml(input.teamName)} (${escapeHtml(input.registrationReference)})
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;">
              <p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#F5F1FF;">
                Welcome to CyRA CTF 1.0!
              </p>
              <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#BCAEFF;">
                Hello <strong style="color:#F5F1FF;">${escapeHtml(input.participantName)}</strong>, your registration has been approved.
              </p>
              <p style="margin:0 0 12px;font-size:14px;color:#F5F1FF;font-weight:600;">
                Your assigned login credentials are:
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#090814;border:1px solid #8B75FF;border-radius:12px;margin:0 0 20px;">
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
              <div style="padding:14px 16px;border-left:3px solid #FF9FCA;background-color:rgba(255,159,202,0.08);border-radius:0 8px 8px 0;margin-bottom:20px;font-size:14px;line-height:1.55;color:#F5F1FF;">
                Your credentials will be usable once your CTF platform account has been provisioned.
              </div>
              <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#BCAEFF;">
                We look forward to seeing you on the battlefield.
              </p>
              <p style="margin:0;font-size:13px;line-height:1.6;color:#BCAEFF;border-top:1px solid #2b2050;padding-top:18px;">
                <strong style="color:#FF9FCA;">— CyRA Community</strong><br />
                Department of Cyber Security and AI &amp; ML<br />
                Sree Sakthi Engineering College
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
}

export function buildAcknowledgementEmail(input: AcknowledgementEmailInput): EmailContent {
  const subject = `CyRA CTF 1.0 Registration Received — ${input.registrationReference}`;
  const categoryLabel = input.teamCategory === 'internal' ? 'Internal Team (Sree Sakthi Engineering College)' : 'External Team';

  const text = [
    `Hello ${input.leaderName},`,
    '',
    'Thank you for registering for CyRA CTF 1.0!',
    '',
    'Your registration has been received and is currently Pending Verification.',
    '',
    `Registration Reference: ${input.registrationReference}`,
    `Team Name: ${input.teamName}`,
    `Category: ${categoryLabel}`,
    `Team Size: ${input.teamSize} participant(s)`,
    `Total Fee: ₹${input.expectedAmountInr}`,
    `Transaction ID: ${input.transactionId}`,
    `Payment Status: Pending Verification`,
    '',
    'Once our organizing team verifies your payment and college IDs, your team will be approved and unique CTF credentials will be emailed individually to each participant.',
    '',
    'Key January 2027 Dates:',
    '- Registration closes: January 5, 2027',
    '- Online Qualifiers (Jeopardy): January 9, 6 PM – January 10, 6 PM',
    '- Offline Finals (King of the Hill): January 23, 10 AM – 6 PM (Tentative)',
    '- Award Ceremony: January 23, 6 PM – 7 PM at Convention Center',
    '',
    '— CyRA Community',
    'Department of Cyber Security and AI & ML',
    'Sree Sakthi Engineering College',
  ].join('\n');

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
              <div style="font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#FF9FCA;font-weight:700;">REGISTRATION ACKNOWLEDGEMENT</div>
              <h1 style="margin:8px 0 4px;font-size:24px;color:#F5F1FF;">CyRA CTF 1.0</h1>
              <div style="font-size:13px;color:#BCAEFF;">Reference: <strong style="color:#FF9FCA;">${escapeHtml(input.registrationReference)}</strong></div>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 32px;">
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hello <strong>${escapeHtml(input.leaderName)}</strong>,</p>
              <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#BCAEFF;">
                We have received your registration for <strong style="color:#F5F1FF;">CyRA CTF 1.0</strong>. Your payment and participant documents are currently marked as <strong style="color:#FF9FCA;">Pending Verification</strong>.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="background:#090814;border:1px solid #2b2050;border-radius:10px;font-size:13px;margin-bottom:20px;">
                <tr><td style="color:#BCAEFF;">Team Name</td><td style="color:#F5F1FF;font-weight:600;" align="right">${escapeHtml(input.teamName)}</td></tr>
                <tr><td style="color:#BCAEFF;">Category</td><td style="color:#F5F1FF;" align="right">${escapeHtml(categoryLabel)}</td></tr>
                <tr><td style="color:#BCAEFF;">Participants</td><td style="color:#F5F1FF;" align="right">${input.teamSize}</td></tr>
                <tr><td style="color:#BCAEFF;">Calculated Fee</td><td style="color:#FF9FCA;font-weight:700;" align="right">₹${input.expectedAmountInr}</td></tr>
                <tr><td style="color:#BCAEFF;">Transaction ID</td><td style="color:#F5F1FF;" align="right">${escapeHtml(input.transactionId)}</td></tr>
              </table>
              <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#BCAEFF;">
                Platform credentials will be generated and emailed to each team member after administrator approval.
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
