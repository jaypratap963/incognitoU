import { z } from 'zod';
import { parseMessageKey } from '@/lib/crypto/messageCipher';

const csv = (s: string) =>
  s.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);

const serverSchema = z
  .object({
    APP_ENV: z.enum(['development', 'production']).default('development'),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(20, 'SUPABASE_SERVICE_ROLE_KEY missing'),
    ALLOWED_EMAIL_DOMAIN: z
      .string()
      .default('example.edu')
      .transform(csv)
      .refine(
        (a) => a.length > 0 && a.every((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)),
        'ALLOWED_EMAIL_DOMAIN must be a comma-separated list of domains',
      ),
    EMAIL_PEPPER: z.string().min(32, 'EMAIL_PEPPER must be at least 32 characters'),
    MESSAGE_ENC_KEY: z.string().optional(),
    ADMIN_EMAIL_HASHES: z.string().default('').transform(csv),
    AUTH_SYNTHETIC_DOMAIN: z.string().default('users.incognitou.invalid'),
    EMAIL_DRIVER: z.enum(['console', 'resend', 'brevo']).default('console'),
    EMAIL_FROM_ADDRESS: z.string().email().optional(),
    EMAIL_FROM_NAME: z.string().default('incognitoU'),
    RESEND_API_KEY: z.string().optional(),
    BREVO_API_KEY: z.string().optional(),
    ROUND_SECONDS: z.coerce.number().int().min(5).max(300).default(60),
    REVEAL_WINDOW_SECONDS: z.coerce.number().int().min(10).max(900).default(120),
    CRON_SECRET: z.string().min(16).optional(),
    PII_ENC_KEY: z.string().optional(),
    VAPID_PRIVATE_KEY: z.string().optional(),
    VAPID_SUBJECT: z.string().optional(),
    APP_URL: z.string().url().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.APP_ENV === 'production' && v.EMAIL_DRIVER === 'console') {
      ctx.addIssue({ code: 'custom', path: ['EMAIL_DRIVER'], message: 'console email driver is not allowed in production' });
    }
    if (v.EMAIL_DRIVER !== 'console' && !v.EMAIL_FROM_ADDRESS) {
      ctx.addIssue({ code: 'custom', path: ['EMAIL_FROM_ADDRESS'], message: 'EMAIL_FROM_ADDRESS required' });
    }
    if (v.EMAIL_DRIVER === 'resend' && !v.RESEND_API_KEY) {
      ctx.addIssue({ code: 'custom', path: ['RESEND_API_KEY'], message: 'RESEND_API_KEY required' });
    }
    if (v.EMAIL_DRIVER === 'brevo' && !v.BREVO_API_KEY) {
      ctx.addIssue({ code: 'custom', path: ['BREVO_API_KEY'], message: 'BREVO_API_KEY required' });
    }
  });

export type ServerEnv = z.infer<typeof serverSchema>;

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
});

let cached: ServerEnv | undefined;
let cachedKey: Buffer | undefined;
let cachedPii: Buffer | undefined;

/** Parses server-only env lazily so `next build` works without secrets. */
export function serverEnv(): ServerEnv {
  if (typeof window !== 'undefined') throw new Error('serverEnv() called in the browser');
  if (cached) return cached;
  const cleaned = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== '' && v !== undefined));
  const parsed = serverSchema.safeParse(cleaned);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid server environment: ${msg}`);
  }
  cached = parsed.data;
  return cached;
}

/** NEXT_PUBLIC_* must be referenced literally so Next can inline them. */
export function publicEnv() {
  return publicSchema.parse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
}

/** 32-byte AES key for chat messages. Throws a clear error if missing or malformed. */
export function messageKey(): Buffer {
  if (cachedKey) return cachedKey;
  cachedKey = parseMessageKey(serverEnv().MESSAGE_ENC_KEY);
  return cachedKey;
}

/** 32-byte AES key for emails, UPI IDs and report snapshots (separate from the message key). */
export function piiKey(): Buffer {
  if (cachedPii) return cachedPii;
  const raw = serverEnv().PII_ENC_KEY;
  if (!raw) throw new Error('PII_ENC_KEY is not set (run: npm run gen:secrets)');
  cachedPii = parseMessageKey(raw);
  return cachedPii;
}
