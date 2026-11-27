import 'dotenv/config';
import { z } from 'zod';

const optional = z.string().trim().default('');
const money = z.coerce.number().nonnegative();

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  APP_URL: z.url().default('http://localhost:4000'),
  FRONTEND_URL: z.url().default('http://localhost:3000'),
  CORS_ORIGINS: optional,
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  DATABASE_URL: z.string().min(1),
  ADMIN_API_KEY: z.string().min(24, 'must be at least 24 characters'),
  PAYSTACK_SECRET_KEY: z.string().regex(/^sk_(test|live)_\w+$/, 'must look like sk_test_... or sk_live_...'),
  PAYSTACK_PUBLIC_KEY: optional,
  PAYSTACK_WEBHOOK_SECRET: optional,
  PAYSTACK_CALLBACK_URL: optional,
  PAYSTACK_BASE_URL: z.url().default('https://api.paystack.co'),
  STORE_NAME: z.string().default('Dara'),
  STORE_LAT: z.coerce.number().min(-90).max(90).default(5.0377),
  STORE_LNG: z.coerce.number().min(-180).max(180).default(7.9128),
  DELIVERY_BASE_FEE: money.default(700),
  DELIVERY_FEE_PER_KM: money.default(150),
  DELIVERY_MAX_KM: money.default(30),
  GOOGLE_MAPS_API_KEY: optional,
  MAPS_COUNTRY: z.string().default('ng'),
  NOMINATIM_BASE_URL: z.url().default('https://nominatim.openstreetmap.org'),
  NOMINATIM_USER_AGENT: z.string().default('dara-backend/1.0'),
  MERCHANT_EMAIL: optional,
  SMTP_HOST: optional,
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_USER: optional,
  SMTP_PASS: optional,
  EMAIL_FROM: optional,
  TELEGRAM_BOT_TOKEN: optional,
  TELEGRAM_CHAT_ID: optional,
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const problems = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
  console.error(`Invalid environment configuration:\n${problems.join('\n')}`);
  process.exit(1);
}

export const config = parsed.data;
