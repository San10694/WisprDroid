import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';

import { env, allowedOrigins } from './config.js';
import { openDeepgram, type DeepgramHandle } from './deepgramClient.js';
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
      let dg: DeepgramHandle | null = null;
      let bytesIn = 0;
      let outboundSeq = 0;
      let lastPartial = '';
      const startedAt = Date.now();
      let firstFrameAt: number | null = null;
      let firstPartialAt: number | null = null;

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
        if (dg) {
          try {
            dg.close();
          } catch {
            // ignore
          }
          dg = null;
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

        log.info(
          {
            sampleRate: cfg.sampleRate,
            encoding: cfg.encoding,
            language: cfg.language,
            model: cfg.model ?? env.DEEPGRAM_MODEL,
          },
          'opening deepgram upstream',
        );

        dg = openDeepgram({
          sampleRate: 16000,
          encoding: 'linear16',
          language: cfg.language,
          punctuate: cfg.punctuate,
          model: cfg.model ?? env.DEEPGRAM_MODEL,
          interimResults: true,
          endpointingMs: 300,
        });

        dg.socket.once('open', () => {
          if (state === 'closed') return;
          state = 'streaming';
          send(socket, { type: 'ready', reqId });
          log.info({ ms: Date.now() - startedAt }, 'deepgram ready');
        });

        dg.onTranscript((t) => {
          if (state === 'closed') return;
          if (t.text === lastPartial && !t.isFinal) return; // dedupe identical partials
          if (t.isFinal) {
            lastPartial = '';
            send(socket, {
              type: 'final',
              seq: ++outboundSeq,
              text: t.text,
              ts: Date.now(),
            });
          } else {
            if (firstPartialAt === null) firstPartialAt = Date.now();
            lastPartial = t.text;
            send(socket, {
              type: 'partial',
              seq: ++outboundSeq,
              text: t.text,
              ts: Date.now(),
            });
          }
        });

        dg.onError((err) => {
          log.error({ err }, 'deepgram error');
          send(socket, {
            type: 'error',
            code: 'upstream',
            message: err.message ?? 'upstream error',
          });
          closeSession(false, 'upstream_error');
        });

        dg.onClose((code, reason) => {
          log.info({ code, reason }, 'deepgram closed');
          if (state === 'streaming' || state === 'finalizing') {
            closeSession(true, `upstream_close:${code}`);
          }
        });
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
          if (firstFrameAt === null) firstFrameAt = Date.now();
          dg?.sendAudio(raw);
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
          if (state === 'streaming' || state === 'connecting_upstream') {
            state = 'finalizing';
            dg?.finalize();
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
