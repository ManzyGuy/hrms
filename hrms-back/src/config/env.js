import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  APP_TIMEZONE: z.string().min(1).default('Africa/Blantyre'),
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'debug']).default('info'),

  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),

  DB_HOST: z.string().min(1).default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_USER: z.string().min(1).default('root'),
  DB_PASSWORD: z.string().default(''),
  DB_NAME: z.string().min(1).default('kfc_hrms'),
  DB_TEST_NAME: z.string().optional(),
  DB_POOL_MIN: z.coerce.number().int().min(0).default(2),
  DB_POOL_MAX: z.coerce.number().int().min(1).default(10),

  SESSION_COOKIE_NAME: z.string().min(1).default('kfc_hrms_sid'),
  CSRF_COOKIE_NAME: z.string().min(1).default('kfc_hrms_csrf'),
  SESSION_INACTIVITY_MINUTES: z.coerce.number().int().min(1).default(30),
  ADMIN_SESSION_INACTIVITY_MINUTES: z.coerce.number().int().min(1).default(15),
  SESSION_ABSOLUTE_HOURS: z.coerce.number().int().min(1).default(12),

  AUTH_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().min(1).default(15),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(60),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),

  STORAGE_ROOT: z.string().min(1).default('./storage'),
  DOCUMENT_MAX_BYTES: z.coerce.number().int().min(1024).max(104857600).default(10485760),

  // Field-level encryption for national ID and bank account numbers (SDS 15.2).
  // In production these must be set. In development they fall back to keys
  // derived from MFA_ENCRYPTION_KEY.
  FIELD_ENCRYPTION_KEY: z.string().optional(),
  FIELD_INDEX_KEY: z.string().optional(),
  FIELD_ENCRYPTION_KEY_ID: z.string().min(1).default('v1'),

  MFA_ENCRYPTION_KEY: z.string().optional(),
  MFA_ENCRYPTION_KEY_ID: z.string().min(1).default('v1'),
  MFA_ISSUER: z.string().min(1).default('KFC HRMS'),
  PASSWORD_RESET_TOKEN_IN_RESPONSE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('; ');
  throw new Error(`Invalid environment configuration: ${details}`);
}

const env = parsed.data;

if (env.NODE_ENV === 'production' && !env.DB_PASSWORD) {
  throw new Error('DB_PASSWORD is required in production');
}

if (env.NODE_ENV === 'production' && !env.MFA_ENCRYPTION_KEY) {
  throw new Error('MFA_ENCRYPTION_KEY is required in production');
}

if (env.NODE_ENV === 'production' && env.PASSWORD_RESET_TOKEN_IN_RESPONSE) {
  throw new Error('PASSWORD_RESET_TOKEN_IN_RESPONSE must be false in production');
}

if (env.NODE_ENV === 'production' && (!env.FIELD_ENCRYPTION_KEY || !env.FIELD_INDEX_KEY)) {
  throw new Error('FIELD_ENCRYPTION_KEY and FIELD_INDEX_KEY are required in production');
}

export default Object.freeze(env);
