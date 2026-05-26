import Fastify from 'fastify';
import websocketPlugin from '@fastify/websocket';
import multipartPlugin from '@fastify/multipart';

import { env } from './config.js';
import { registerWsRoute } from './wsRoute.js';
import { registerUploadRoute } from './uploadRoute.js';

async function main(): Promise<void> {
  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'text',
          'transcript',
          'audio',
        ],
        remove: true,
      },
      transport:
        env.LOG_LEVEL === 'debug'
          ? { target: 'pino-pretty', options: { colorize: true } }
          : undefined,
    },
    disableRequestLogging: false,
    bodyLimit: env.MAX_STREAM_BYTES,
  });

  await app.register(websocketPlugin, {
    options: {
      maxPayload: 64 * 1024,
      perMessageDeflate: false,
    },
  });
  await app.register(multipartPlugin, {
    limits: { fileSize: env.MAX_STREAM_BYTES },
  });

  app.get('/healthz', async () => ({
    ok: true,
    service: 'wispr-server',
    sttProvider: env.STT_PROVIDER,
    deepgramKeyConfigured: Boolean(env.DEEPGRAM_API_KEY),
    geminiKeyConfigured: Boolean(env.GEMINI_API_KEY),
    deepgramModel: env.DEEPGRAM_MODEL,
    geminiModel: env.GEMINI_MODEL,
    language: env.DEEPGRAM_LANGUAGE,
  }));

  await registerWsRoute(app);
  await registerUploadRoute(app);

  app.setErrorHandler((err, req, reply) => {
    const message = err instanceof Error ? err.message : String(err);
    req.log.error({ err: message }, 'unhandled error');
    reply.code(500).send({ error: 'internal' });
  });

  await app.listen({ port: env.PORT, host: env.HOST });
  app.log.info(
    { port: env.PORT, host: env.HOST },
    `wispr-server listening on ${env.HOST}:${env.PORT}`,
  );
}

main().catch((err) => {
  console.error('fatal startup error', err);
  process.exit(1);
});
