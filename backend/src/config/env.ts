import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

const parseNumber = (value: string | undefined, fallback: number): number => {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parseNumber(process.env.PORT, 5000),
  clientUrl: process.env.CLIENT_URL ?? 'http://localhost:5173',
  mongodbUri: process.env.MONGODB_URI ?? 'mongodb://localhost:27017/aether_commerce',
  useMemoryDb: process.env.USE_MEMORY_DB === 'true',
  redisUrl: process.env.REDIS_URL ?? '',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-only-jwt-secret-change-in-production-32chars',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '1d',
  csrfSecret: process.env.CSRF_SECRET ?? 'dev-only-csrf-secret-change-in-production',
  webhookSecret: process.env.WEBHOOK_SECRET ?? 'whsec_mock_aether_commerce_secret',
  taxRate: parseNumber(process.env.TAX_RATE, 0.08),
  shippingFlatFee: parseNumber(process.env.SHIPPING_FLAT_FEE, 99),
  freeShippingThreshold: parseNumber(process.env.FREE_SHIPPING_THRESHOLD, 1499),
  reservationTtlMinutes: parseNumber(process.env.RESERVATION_TTL_MINUTES, 15),
  abandonedCartMinutes: parseNumber(process.env.ABANDONED_CART_MINUTES, 30),
  keepAliveUrl: process.env.KEEP_ALIVE_URL ?? '',
  whatsapp: {
    provider: (process.env.WHATSAPP_PROVIDER ?? 'baileys') as
      | 'baileys'
      | 'mock'
      | 'meta'
      | 'twilio'
      | 'callmebot',
    adminPhone: process.env.WHATSAPP_ADMIN_PHONE ?? '',
    metaToken: process.env.META_WA_TOKEN ?? '',
    metaPhoneNumberId: process.env.META_WA_PHONE_NUMBER_ID ?? '',
    metaVerifyToken: process.env.META_WA_VERIFY_TOKEN ?? 'aether_wa_verify_token',
    twilioAccountSid: process.env.TWILIO_ACCOUNT_SID ?? '',
    twilioAuthToken: process.env.TWILIO_AUTH_TOKEN ?? '',
    twilioWhatsappFrom: process.env.TWILIO_WHATSAPP_FROM ?? 'whatsapp:+14155238886',
    callmebotApiKey: process.env.CALLMEBOT_API_KEY ?? '',
  },
};
