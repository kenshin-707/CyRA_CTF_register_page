import { Resend } from 'resend';
import { getEnv } from '../config/env.js';
import type { EmailContent } from './templates.js';

let resendInstance: Resend | null = null;

function getResend(): Resend {
  if (!resendInstance) {
    resendInstance = new Resend(getEnv().resendApiKey);
  }
  return resendInstance;
}

export interface SendEmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

export async function sendResendEmail(params: {
  to: string;
  content: EmailContent;
  idempotencyKey: string;
}): Promise<SendEmailResult> {
  const env = getEnv();
  const resend = getResend();

  try {
    const response = await resend.emails.send(
      {
        from: env.emailFrom,
        to: params.to,
        replyTo: env.emailReplyTo,
        subject: params.content.subject,
        text: params.content.text,
        html: params.content.html,
      },
      {
        idempotencyKey: params.idempotencyKey,
      }
    );

    if (response.error) {
      return {
        success: false,
        error: response.error.message || 'Resend API returned an error',
      };
    }

    return {
      success: true,
      messageId: response.data?.id,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected email transport failure';
    return {
      success: false,
      error: message,
    };
  }
}
