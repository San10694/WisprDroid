import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';

import { env, allowedOrigins } from './config.js';
import {
  activeProviderName,
  openSttProvider,
  type SttHandle,
  type SttOpenOptions,
} from './stt/index.js';
import {
  clientMessageSchema,
  startMessageSchema,
  type ServerMessage,
} from './protocol.js';

type SessionState = 'awaiting_start' | 'connecting_upstream' | 'streaming' | 'finalizing' | 'closed';

export async function registerWsRoute(app: FastifyInstance): Promise<void> {
  app.get(
    '/v1/stream',
    { websocket: true },
    (socket /* WebSocket */, req) => {
      const reqId = `req-${randomUUID()}`;
      const log = app.log.child({ reqId });

      if (allowedOrigins.length > 0) {
        const origin = req.headers.origin ?? '';
        if (!allowedOrigins.includes(origin)) {
          log.warn({ origin }, 'origin rejected');
          send(socket, {
            type: 'error',
            code: 'bad_request',
            message: 'origin not allowed',
          });
          socket.close(1008, 'origin_not_allowed');
          return;
        }
      }

      let state: SessionState = 'awaiting_start';
      let provider: SttHandle | null = null;
      let bytesIn = 0;
      let lastProgressLog = 0;
      let outboundSeq = 0;
      let lastPartial = '';
      // Whether we have already emitted a `final` to the client this session.
      // Used to synthesize an empty `final` if upstream closes during finalize
      // without ever giving us a transcript — keeps the client state machine
      // from getting stuck in FINALIZING.
      let finalSent = false;
      const startedAt = Date.now();
      let firstFrameAt: number | null = null;
      let firstPartialAt: number | null = null;
      let startCfg: ReturnType<typeof startMessageSchema.parse> | null = null;

      const heartbeat = setInterval(() => {
        try {
          if (socket.readyState === socket.OPEN) socket.ping();
        } catch {
          // ignore
        }
      }, 15_000);

      const closeSession = (graceful: boolean, reason: string): void => {
        if (state === 'closed') return;
        state = 'closed';
        clearInterval(heartbeat);
        if (provider) {
          try {
            provider.close();
          } catch {
            // ignore
          }
          provider = null;
        }
        if (socket.readyState === socket.OPEN) {
          socket.close(graceful ? 1000 : 1011, reason.slice(0, 120));
        }
        log.info(
          {
            durationMs: Date.now() - startedAt,
            bytesIn,
            firstPartialMs:
              firstPartialAt && firstFrameAt ? firstPartialAt - firstFrameAt : null,
            reason,
          },
          'session closed',
        );
      };

      const buildProviderOpts = (
        cfg: NonNullable<typeof startCfg>,
      ): SttOpenOptions => ({
        sampleRate: 16000,
        encoding: 'linear16',
        language: cfg.language,
        punctuate: cfg.punctuate,
        model: cfg.model,
        logger: log,
      });

      const wireProvider = (p: SttHandle): void => {
        const providerName = activeProviderName();
        p.ready
          .then(() => {
            if (state === 'closed' || p !== provider) return;
            if (state === 'finalizing') {
              log.info(
                { ms: Date.now() - startedAt },
                'stt upstream opened during finalize; flushing',
              );
              p.finalize();
              return;
            }
            state = 'streaming';
            send(socket, { type: 'ready', reqId });
            log.info(
              { provider: providerName, ms: Date.now() - startedAt },
              'stt upstream ready',
            );
          })
          .catch(() => {
            // Connect failure surfaces through onError; nothing to do here.
          });

        p.onTranscript((t) => {
          if (state === 'closed' || p !== provider) return;
          if (t.text === lastPartial && !t.isFinal) return;
          if (t.isFinal) {
            lastPartial = '';
            finalSent = true;
            send(socket, {
              type: 'final',
              seq: ++outboundSeq,
              text: t.text,
              ts: Date.now(),
            });
          } else {
            if (firstPartialAt === null) {
              firstPartialAt = Date.now();
            }
            lastPartial = t.text;
            send(socket, {
              type: 'partial',
              seq: ++outboundSeq,
              text: t.text,
              ts: Date.now(),
            });
          }
        });

        p.onError((err) => {
          if (p !== provider) return;
          log.error({ err, provider: providerName }, 'stt upstream error');
          send(socket, {
            type: 'error',
            code: 'upstream',
            message: err.message ?? 'upstream error',
          });
          closeSession(false, 'upstream_error');
        });

        p.onClose((code, reason) => {
          if (p !== provider) return;
          log.info(
            { code, reason, provider: providerName },
            'stt upstream closed',
          );
          if (state === 'finalizing' && !finalSent) {
            send(socket, {
              type: 'final',
              seq: ++outboundSeq,
              text: '',
              ts: Date.now(),
            });
            finalSent = true;
          }
          if (state === 'streaming' || state === 'finalizing') {
            closeSession(true, `upstream_close:${code}`);
          }
        });
      };

      const startUpstream = (input: unknown): void => {
        const parsed = startMessageSchema.safeParse(input);
        if (!parsed.success) {
          send(socket, {
            type: 'error',
            code: 'bad_request',
            message: 'invalid start message',
          });
          closeSession(false, 'bad_start');
          return;
        }

        state = 'connecting_upstream';
        const cfg = parsed.data;
        startCfg = cfg;
        const providerName = activeProviderName();

        log.info(
          {
            provider: providerName,
            sampleRate: cfg.sampleRate,
            encoding: cfg.encoding,
            language: cfg.language,
            model:
              cfg.model ??
              (providerName === 'gemini' ? env.GEMINI_MODEL : env.DEEPGRAM_MODEL),
          },
          'opening stt upstream',
        );

        provider = openSttProvider(buildProviderOpts(cfg));
        wireProvider(provider);
      };

      socket.on('message', (raw: Buffer, isBinary: boolean) => {
        if (state === 'closed') return;

        if (isBinary) {
          if (state !== 'streaming') {
            // either still connecting upstream — buffer is risky, so drop quietly
            return;
          }
          bytesIn += raw.byteLength;
          if (bytesIn > env.MAX_STREAM_BYTES) {
            log.warn({ bytesIn }, 'max stream bytes exceeded');
            send(socket, {
              type: 'error',
              code: 'bad_request',
              message: 'audio too long',
            });
            closeSession(false, 'too_large');
            return;
          }
          if (firstFrameAt === null) {
            firstFrameAt = Date.now();
          }
          provider?.sendAudio(raw);
          // Log a heartbeat every ~64KB (~1s of 16kHz PCM16) so audio flow is
          // visible in real time. Without this, "no transcripts" is impossible
          // to distinguish from "no audio reaching server".
          if (bytesIn - lastProgressLog >= 64 * 1024) {
            lastProgressLog = bytesIn;
            log.info({ bytesIn, sinceStartMs: Date.now() - startedAt }, 'audio_progress');
          }
          return;
        }

        // Text frame — JSON control message.
        let payload: unknown;
        try {
          payload = JSON.parse(raw.toString());
        } catch {
          send(socket, {
            type: 'error',
            code: 'bad_request',
            message: 'invalid json',
          });
          closeSession(false, 'bad_json');
          return;
        }

        const msg = clientMessageSchema.safeParse(payload);
        if (!msg.success) {
          send(socket, {
            type: 'error',
            code: 'bad_request',
            message: 'unknown control message',
          });
          closeSession(false, 'bad_control');
          return;
        }

        if (msg.data.type === 'start') {
          if (state !== 'awaiting_start') {
            send(socket, {
              type: 'error',
              code: 'bad_request',
              message: 'start already received',
            });
            closeSession(false, 'duplicate_start');
            return;
          }
          startUpstream(payload);
        } else if (msg.data.type === 'stop') {
          if (state === 'streaming') {
            state = 'finalizing';
            provider?.finalize();
          } else if (state === 'connecting_upstream') {
            // Upstream not open yet — flag finalize; the ready handler will
            // flush as soon as the upstream is open.
            state = 'finalizing';
          }
        }
      });

      socket.on('close', (code, reason) => {
        closeSession(true, `client_close:${code}:${reason.toString()}`);
      });

      socket.on('error', (err) => {
        log.warn({ err: err.message }, 'client socket error');
        closeSession(false, 'client_error');
      });

      log.info('ws connection opened');
    },
  );
}

function send(socket: WebSocket, msg: ServerMessage): void {
  if (socket.readyState !== socket.OPEN) return;
  socket.send(JSON.stringify(msg));
}
