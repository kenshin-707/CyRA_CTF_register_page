import { z } from 'zod';

const envSchema = z
  .object({
    PORT: z.coerce.number().int().positive().default(4000),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    CORS_ORIGIN: z.string().default('http://localhost:5173,http://localhost:5174'),

    SUPABASE_URL: z.string().url('SUPABASE_URL must be a valid URL'),
    SUPABASE_ANON_KEY: z.string().min(20, 'SUPABASE_ANON_KEY is required'),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(20, 'SUPABASE_SERVICE_ROLE_KEY is required'),

    // Google Apps Script Web App Storage Bridge (backend-only secrets)
    APPS_SCRIPT_WEB_APP_URL: z.string().url().optional().or(z.literal('')),
    APPS_SCRIPT_SHARED_SECRET: z.string().min(24).optional().or(z.literal('')),
    GOOGLE_DRIVE_ROOT_FOLDER_ID: z.string().optional(),
    APPS_SCRIPT_TIMEOUT_MS: z.coerce.number().int().min(5000).max(120000).default(35000),
    APPS_SCRIPT_MAX_FILE_BYTES: z.coerce
      .number()
      .int()
      .min(65536)
      .max(5 * 1024 * 1024)
      .default(3670016), // 3.5 MB raw binary (~4.7 MB base64 JSON)

    // Optional Dedicated Email Apps Script Web App (e.g. deployed on contact.cyra.ctf@gmail.com)
    EMAIL_APPS_SCRIPT_WEB_APP_URL: z.string().url().optional().or(z.literal('')),
    EMAIL_APPS_SCRIPT_SHARED_SECRET: z.string().min(24).optional().or(z.literal('')),

    RESEND_API_KEY: z.string().min(6).optional().or(z.literal('')),
    EMAIL_FROM: z.string().min(3).optional().or(z.literal('')),
    EMAIL_REPLY_TO: z.string().email().optional().or(z.literal('')),
    EMAIL_DAILY_LIMIT: z.coerce.number().int().min(1).max(1000).default(90),
    QUEUE_WORKER_SECRET: z.string().min(16).optional().or(z.literal('')),

    CREDENTIAL_ENCRYPTION_KEY: z
      .string()
      .regex(
        /^[0-9a-fA-F]{64}$/,
        'CREDENTIAL_ENCRYPTION_KEY must be a 64-char hex string (32 bytes)'
      ),
    CREDENTIAL_ENCRYPTION_KEY_VERSION: z.string().min(1).default('v1'),
    CREDENTIAL_ENCRYPTION_LEGACY_KEYS: z.string().optional(),

    ALLOWED_ADMIN_ROLES: z.string().default('super_admin,admin,reviewer'),
  })
  .superRefine((data, ctx) => {
    const hasEmailAppsScript = Boolean(data.EMAIL_APPS_SCRIPT_WEB_APP_URL?.trim());
    if (hasEmailAppsScript) {
      const secret =
        data.EMAIL_APPS_SCRIPT_SHARED_SECRET?.trim() || data.APPS_SCRIPT_SHARED_SECRET?.trim();
      if (!secret) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['EMAIL_APPS_SCRIPT_SHARED_SECRET'],
          message:
            'EMAIL_APPS_SCRIPT_SHARED_SECRET or APPS_SCRIPT_SHARED_SECRET is required when EMAIL_APPS_SCRIPT_WEB_APP_URL is set',
        });
      }
      return;
    }

    if (!data.RESEND_API_KEY?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['RESEND_API_KEY'],
        message: 'RESEND_API_KEY is required (or configure EMAIL_APPS_SCRIPT_WEB_APP_URL)',
      });
    }
    if (!data.EMAIL_FROM?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['EMAIL_FROM'],
        message: 'EMAIL_FROM is required (or configure EMAIL_APPS_SCRIPT_WEB_APP_URL)',
      });
    }
  });

export interface ParsedEnv {
  port: number;
  nodeEnv: 'development' | 'test' | 'production';
  corsOrigins: string[];
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  appsScriptWebAppUrl?: string;
  appsScriptSharedSecret?: string;
  googleDriveRootFolderId?: string;
  appsScriptTimeoutMs: number;
  appsScriptMaxFileBytes: number;
  emailAppsScriptWebAppUrl?: string;
  emailAppsScriptSharedSecret?: string;
  resendApiKey?: string;
  emailFrom?: string;
  emailReplyTo?: string;
  emailDailyLimit: number;
  queueWorkerSecret?: string;
  activeKeyVersion: string;
  encryptionKeys: Record<string, Buffer>;
  allowedAdminRoles: string[];
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): ParsedEnv {
  const parsed = envSchema.parse(source);

  const encryptionKeys: Record<string, Buffer> = {
    [parsed.CREDENTIAL_ENCRYPTION_KEY_VERSION]: Buffer.from(parsed.CREDENTIAL_ENCRYPTION_KEY, 'hex'),
  };

  if (parsed.CREDENTIAL_ENCRYPTION_LEGACY_KEYS) {
    const rawMap = JSON.parse(parsed.CREDENTIAL_ENCRYPTION_LEGACY_KEYS) as Record<string, string>;
    for (const [ver, hexKey] of Object.entries(rawMap)) {
      if (!/^[0-9a-fA-F]{64}$/.test(hexKey)) {
        throw new Error(`Invalid legacy encryption key format for version "${ver}"`);
      }
      encryptionKeys[ver] = Buffer.from(hexKey, 'hex');
    }
  }

  return {
    port: parsed.PORT,
    nodeEnv: parsed.NODE_ENV,
    corsOrigins: parsed.CORS_ORIGIN.split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    supabaseUrl: parsed.SUPABASE_URL,
    supabaseAnonKey: parsed.SUPABASE_ANON_KEY,
    supabaseServiceRoleKey: parsed.SUPABASE_SERVICE_ROLE_KEY,
    appsScriptWebAppUrl: parsed.APPS_SCRIPT_WEB_APP_URL?.trim() || undefined,
    appsScriptSharedSecret: parsed.APPS_SCRIPT_SHARED_SECRET?.trim() || undefined,
    googleDriveRootFolderId: parsed.GOOGLE_DRIVE_ROOT_FOLDER_ID?.trim() || undefined,
    appsScriptTimeoutMs: parsed.APPS_SCRIPT_TIMEOUT_MS,
    appsScriptMaxFileBytes: parsed.APPS_SCRIPT_MAX_FILE_BYTES,
    emailAppsScriptWebAppUrl: parsed.EMAIL_APPS_SCRIPT_WEB_APP_URL?.trim() || undefined,
    emailAppsScriptSharedSecret:
      parsed.EMAIL_APPS_SCRIPT_SHARED_SECRET?.trim() ||
      parsed.APPS_SCRIPT_SHARED_SECRET?.trim() ||
      undefined,
    resendApiKey: parsed.RESEND_API_KEY?.trim() || undefined,
    emailFrom: parsed.EMAIL_FROM?.trim() || undefined,
    emailReplyTo: parsed.EMAIL_REPLY_TO?.trim() || undefined,
    emailDailyLimit: parsed.EMAIL_DAILY_LIMIT,
    queueWorkerSecret: parsed.QUEUE_WORKER_SECRET?.trim() || undefined,
    activeKeyVersion: parsed.CREDENTIAL_ENCRYPTION_KEY_VERSION,
    encryptionKeys,
    allowedAdminRoles: parsed.ALLOWED_ADMIN_ROLES.split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  };
}

let cachedEnv: ParsedEnv | null = null;

export function getEnv(): ParsedEnv {
  if (!cachedEnv) {
    cachedEnv = loadEnv();
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
