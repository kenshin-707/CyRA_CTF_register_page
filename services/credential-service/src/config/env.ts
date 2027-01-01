import { z } from 'zod';

const envSchema = z
  .object({
    CYRA_SCHEMA_MODE: z.literal('fresh'),
    UPLOAD_MAX_CONCURRENT_REQUESTS: z.coerce.number().int().min(1).max(10).default(10),
    STORAGE_BRIDGE_ENABLED: z.enum(['true', 'false']).default('false'),
    REGISTRATION_BATCH_MODE: z.enum(['off', 'canary', 'on']).default('off'),
    PORT: z.coerce.number().int().positive().default(4000),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    CORS_ORIGIN: z.string().default('http://localhost:5173,http://localhost:5174'),

    SUPABASE_URL: z.string().url('SUPABASE_URL must be a valid URL'),
    SUPABASE_ANON_KEY: z.string().min(20, 'SUPABASE_ANON_KEY is required'),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(20, 'SUPABASE_SERVICE_ROLE_KEY is required'),

    EMAIL_PROVIDER: z.enum(['disabled', 'apps_script']).default('disabled'),
    EMAIL_APPS_SCRIPT_URL: z
      .string()
      .regex(/^https:\/\/script\.google\.com\/macros\/s\/[\w-]{10,200}\/exec$/)
      .optional()
      .or(z.literal('')),
    EMAIL_APPS_SCRIPT_SHARED_SECRET: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional()
      .or(z.literal('')),
    EMAIL_DAILY_LIMIT: z.coerce.number().int().min(1).max(95).default(95),
    QUEUE_WORKER_SECRET: z.string().min(16).optional().or(z.literal('')),

    CREDENTIAL_ENCRYPTION_KEY: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/, 'CREDENTIAL_ENCRYPTION_KEY must be a 64-char hex string (32 bytes)'),
    CREDENTIAL_ENCRYPTION_KEY_VERSION: z.string().min(1).default('v1'),
    CREDENTIAL_ENCRYPTION_LEGACY_KEYS: z.string().optional(),

    ALLOWED_ADMIN_ROLES: z.string().default('super_admin,admin,reviewer'),
  })
  .superRefine((data, ctx) => {
    if (data.CYRA_SCHEMA_MODE === 'fresh') {
      if (
        data.REGISTRATION_BATCH_MODE !== 'off' ||
        data.STORAGE_BRIDGE_ENABLED === 'true' ||
        data.UPLOAD_MAX_CONCURRENT_REQUESTS > 10 ||
        (data.EMAIL_PROVIDER === 'apps_script' &&
          (!data.EMAIL_APPS_SCRIPT_URL || !data.EMAIL_APPS_SCRIPT_SHARED_SECRET))
      )
        ctx.addIssue({ code: 'custom', message: 'Invalid fresh registration configuration' });
      return;
    }
  });

export interface StorageConfig {
  url: string;
  upload: string;
  admin: string;
  root: string;
}
export interface ParsedEnv {
  uploads: { limit: number };
  port: number;
  nodeEnv: 'development' | 'test' | 'production';
  corsOrigins: string[];
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  mailRelay?: { url: string; secret: string };
  emailDailyLimit: number;
  queueWorkerSecret?: string;
  activeKeyVersion: string;
  encryptionKeys: Record<string, Buffer>;
  allowedAdminRoles: string[];
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): ParsedEnv {
  // The original project's sensitive service key is retained for rollback only.
  if (source.VERCEL_ENV === 'preview') throw Error('Preview API disabled');
  const parsed = envSchema.parse(
    source.VERCEL_ENV === 'production' || source.VERCEL === '1'
      ? { ...source, SUPABASE_SERVICE_ROLE_KEY: source.CYRA_FRESH_SERVICE_ROLE_KEY }
      : source,
  );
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

  if (
    parsed.CYRA_SCHEMA_MODE === 'fresh' &&
    Object.values(encryptionKeys).some((key) =>
      [source.PDF_STORAGE_UPLOAD_HMAC_SECRET, source.PDF_STORAGE_ADMIN_HMAC_SECRET].includes(
        key.toString('hex'),
      ),
    )
  )
    throw Error('Independent PDF signing keys required');
  const keys = [
    source.PDF_STORAGE_UPLOAD_HMAC_SECRET,
    source.PDF_STORAGE_ADMIN_HMAC_SECRET,
    source.ADMIN_SESSION_ENCRYPTION_KEY,
    ...Object.values(encryptionKeys).map((k) => k.toString('hex')),
  ];
  for (const k of [parsed.EMAIL_APPS_SCRIPT_SHARED_SECRET, parsed.QUEUE_WORKER_SECRET]) {
    if (!k) continue;
    if (keys.some((v) => v?.toLowerCase() === k.toLowerCase()))
      throw Error('Independent mail secrets required');
    keys.push(k);
  }
  if (parsed.EMAIL_APPS_SCRIPT_URL && parsed.EMAIL_APPS_SCRIPT_URL === source.PDF_STORAGE_BRIDGE_URL)
    throw Error('Dedicated email deployment required');
  return {
    uploads: {
      limit: parsed.UPLOAD_MAX_CONCURRENT_REQUESTS,
    },
    port: parsed.PORT,
    nodeEnv: parsed.NODE_ENV,
    corsOrigins: parsed.CORS_ORIGIN.split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    supabaseUrl: parsed.SUPABASE_URL,
    supabaseAnonKey: parsed.SUPABASE_ANON_KEY,
    supabaseServiceRoleKey: parsed.SUPABASE_SERVICE_ROLE_KEY,
    mailRelay:
      parsed.EMAIL_PROVIDER === 'apps_script'
        ? { url: parsed.EMAIL_APPS_SCRIPT_URL!, secret: parsed.EMAIL_APPS_SCRIPT_SHARED_SECRET! }
        : undefined,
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
