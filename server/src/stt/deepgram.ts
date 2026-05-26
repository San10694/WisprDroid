import WebSocket from 'ws';

import { env } from '../config.js';
import type { SttHandle, SttOpenOptions, SttTranscript } from './index.js';

const DG_BASE = 'wss://api.deepgram.com/v1/listen';

/**
 * Deepgram streaming STT implementation.
 *
 * Opens a WebSocket to Deepgram's `listen` endpoint and translates its
 * `Results` frames into our generic `SttTranscript` shape.
 */
export function openDeepgram(opts: SttOpenOptions): SttHandle {
  const qs = new URLSearchParams({
    encoding: opts.encoding,
    sample_rate: String(opts.sampleRate),
    interim_results: 'true',
    punctuate: String(opts.punctuate),
    endpointing: '300',
    model: opts.model ?? env.DEEPGRAM_MODEL,
    language: opts.language,
    smart_format: 'true',
    channels: '1',
  });

  const url = `${DG_BASE}?${qs.toString()}`;

  const socket = new WebSocket(url, {
    headers: { Authorization: `Token ${env.DEEPGRAM_API_KEY}` },
    perMessageDeflate: false,
  });

  const transcriptCbs: Array<(t: SttTranscript) => void> = [];
  const errorCbs: Array<(err: Error) => void> = [];
  const closeCbs: Array<(code: number, reason: string) => void> = [];

  const ready = new Promise<void>((resolve, reject) => {
    socket.once('open', () => resolve());
    socket.once('error', (err) => reject(err));
  });
  // Avoid unhandled-rejection noise; consumers observe errors via onError().
  ready.catch(() => {});

  socket.on('message', (raw: WebSocket.RawData) => {
    try {
      const payload = JSON.parse(raw.toString());
      if (payload?.type === 'Results') {
        const alt = payload?.channel?.alternatives?.[0];
        if (typeof alt?.transcript === 'string' && alt.transcript.length > 0) {
          const t: SttTranscript = {
            text: alt.transcript,
            isFinal: Boolean(payload.is_final),
          };
          for (const cb of transcriptCbs) cb(t);
        }
      }
    } catch (e) {
      for (const cb of errorCbs) {
        cb(e instanceof Error ? e : new Error(String(e)));
      }
    }
  });

  socket.on('error', (err) => {
    for (const cb of errorCbs) cb(err);
  });

  socket.on('close', (code, reason) => {
    for (const cb of closeCbs) cb(code, reason.toString());
  });

  return {
    ready,
    onTranscript: (cb) => transcriptCbs.push(cb),
    onError: (cb) => errorCbs.push(cb),
    onClose: (cb) => closeCbs.push(cb),
    sendAudio: (frame: Buffer): boolean => {
      if (socket.readyState !== WebSocket.OPEN) return false;
      socket.send(frame, { binary: true });
      return true;
    },
    finalize: () => {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'CloseStream' }));
      }
    },
    close: () => {
      try {
        socket.close(1000, 'client_stop');
      } catch {
        // ignore
      }
    },
  };
}
