import { config } from 'dotenv';
import { z } from 'zod';

config();

const envSchema = z.object({
  DEEPGRAM_API_KEY: z.string().min(1, 'DEEPGRAM_API_KEY is required'),
  PORT: z.coerce.number().int().positive().default(8787),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
    .default('info'),
  DEEPGRAM_MODEL: z.string().default('nova-2-general'),
  DEEPGRAM_LANGUAGE: z.string().default('en-US'),
  MAX_STREAM_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
  ALLOWED_ORIGINS: z.string().default(''),
});

export type Env = z.infer<typeof envSchema>;

export const env: Env = envSchema.parse(process.env);

export const allowedOrigins: readonly string[] = env.ALLOWED_ORIGINS.split(',')
  .map((s) => s.trim())
  .filter(Boolean);
