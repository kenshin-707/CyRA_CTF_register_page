import { Resend } from 'resend';
import { getEnv } from '../config/env.js';
import {
  isEmailAppsScriptConfigured,
  sendEmailViaAppsScript,
} from '../services/googleAppsScriptService.js';
import type { EmailContent } from './templates.js';

let resendInstance: Resend | null = null;
let resendApiKeyUsed: string | null = null;

function getResend(apiKey: string): Resend {
  if (!resendInstance || resendApiKeyUsed !== apiKey) {
    resendInstance = new Resend(apiKey);
    resendApiKeyUsed = apiKey;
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

  if (isEmailAppsScriptConfigured()) {
    try {
      const result = await sendEmailViaAppsScript({
        to: params.to,
        subject: params.content.subject,
        text: params.content.text,
        html: params.content.html,
        replyTo: env.emailReplyTo || 'contact.cyra.ctf@gmail.com',
        senderName: 'CyRA CTF 1.0',
        idempotencyKey: params.idempotencyKey,
      });

      if (!result.sent) {
        return {
          success: false,
          error: 'Email Apps Script relay reported sent=false',
        };
      }

      return {
        success: true,
        messageId: result.messageId,
      };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Unknown Email Apps Script error',
      };
    }
  }

  if (!env.resendApiKey || !env.emailFrom) {
    return {
      success: false,
      error: 'Resend API key or EMAIL_FROM is not configured',
    };
  }

  const resend = getResend(env.resendApiKey);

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
