import { config } from 'dotenv';
import { z } from 'zod';

config();

const envSchema = z
  .object({
    STT_PROVIDER: z.enum(['deepgram', 'gemini']).default('deepgram'),

    DEEPGRAM_API_KEY: z.string().optional(),
    DEEPGRAM_MODEL: z.string().default('nova-2-general'),
    DEEPGRAM_LANGUAGE: z.string().default('en-US'),

    GEMINI_API_KEY: z.string().optional(),
    // Live API model rollout varies by API key/project — if the default is not
    // enabled for yours, the server will log the list of bidiGenerateContent
    // models your key supports so you can pick one and set GEMINI_MODEL.
    GEMINI_MODEL: z.string().default('gemini-3.1-flash-live-preview'),

    PORT: z.coerce.number().int().positive().default(8787),
    HOST: z.string().default('0.0.0.0'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
      .default('info'),
    MAX_STREAM_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
    ALLOWED_ORIGINS: z.string().default(''),
  })
  .superRefine((data, ctx) => {
    if (data.STT_PROVIDER === 'deepgram' && !data.DEEPGRAM_API_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DEEPGRAM_API_KEY'],
        message: 'DEEPGRAM_API_KEY is required when STT_PROVIDER=deepgram',
      });
    }
    if (data.STT_PROVIDER === 'gemini' && !data.GEMINI_API_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['GEMINI_API_KEY'],
        message: 'GEMINI_API_KEY is required when STT_PROVIDER=gemini',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export const env: Env = envSchema.parse(process.env);

export const allowedOrigins: readonly string[] = env.ALLOWED_ORIGINS.split(',')
  .map((s) => s.trim())
  .filter(Boolean);
