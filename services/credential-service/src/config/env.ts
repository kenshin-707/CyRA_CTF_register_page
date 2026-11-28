import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  SUPABASE_URL: z.string().url('SUPABASE_URL must be a valid URL'),
  SUPABASE_ANON_KEY: z.string().min(10, 'SUPABASE_ANON_KEY is required'),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(10, 'SUPABASE_SERVICE_ROLE_KEY is required'),
  RESEND_API_KEY: z.string().min(1, 'RESEND_API_KEY is required'),
  EMAIL_FROM: z.string().min(3).default('CyRA CTF 1.0 <ctf@cyracommunity.org>'),
  EMAIL_REPLY_TO: z.string().email().optional().or(z.literal('')),
  CREDENTIAL_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, 'CREDENTIAL_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)'),
  CREDENTIAL_ENCRYPTION_KEY_VERSION: z.string().min(1).default('v1'),
  CREDENTIAL_ENCRYPTION_KEYS_JSON: z.string().optional(),
  ALLOWED_ADMIN_ROLES: z.string().default('super_admin,admin'),
  CTF_PLATFORM_URL: z.string().optional(),
});

export interface ParsedEnv {
  port: number;
  nodeEnv: 'development' | 'production' | 'test';
  corsOrigins: string[];
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  resendApiKey: string;
  emailFrom: string;
  emailReplyTo?: string;
  activeKeyVersion: string;
  encryptionKeys: Record<string, Buffer>;
  allowedAdminRoles: string[];
  ctfPlatformUrl?: string;
}

export function loadEnv(raw: NodeJS.ProcessEnv = process.env): ParsedEnv {
  const parsed = envSchema.parse(raw);

  const keyMap: Record<string, Buffer> = {};
  if (parsed.CREDENTIAL_ENCRYPTION_KEYS_JSON) {
    const extra = JSON.parse(parsed.CREDENTIAL_ENCRYPTION_KEYS_JSON) as Record<string, string>;
    for (const [ver, hexKey] of Object.entries(extra)) {
      if (!/^[0-9a-fA-F]{64}$/.test(hexKey)) {
        throw new Error(`Encryption key for version "${ver}" must be a 64-char hex string`);
      }
      keyMap[ver] = Buffer.from(hexKey, 'hex');
    }
  }
  keyMap[parsed.CREDENTIAL_ENCRYPTION_KEY_VERSION] = Buffer.from(parsed.CREDENTIAL_ENCRYPTION_KEY, 'hex');

  return {
    port: parsed.PORT,
    nodeEnv: parsed.NODE_ENV,
    corsOrigins: parsed.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean),
    supabaseUrl: parsed.SUPABASE_URL,
    supabaseAnonKey: parsed.SUPABASE_ANON_KEY,
    supabaseServiceRoleKey: parsed.SUPABASE_SERVICE_ROLE_KEY,
    resendApiKey: parsed.RESEND_API_KEY,
    emailFrom: parsed.EMAIL_FROM,
    emailReplyTo: parsed.EMAIL_REPLY_TO || undefined,
    activeKeyVersion: parsed.CREDENTIAL_ENCRYPTION_KEY_VERSION,
    encryptionKeys: keyMap,
    allowedAdminRoles: parsed.ALLOWED_ADMIN_ROLES.split(',').map((s) => s.trim()).filter(Boolean),
    ctfPlatformUrl: parsed.CTF_PLATFORM_URL || undefined,
  };
}

let cachedEnv: ParsedEnv | null = null;
export function getEnv(): ParsedEnv {
  if (!cachedEnv) {
    cachedEnv = loadEnv();
  }
  return cachedEnv;
}
