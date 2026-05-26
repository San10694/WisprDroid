import WebSocket from 'ws';

import { env } from './config.js';

export interface DeepgramOpenOptions {
  sampleRate: 16000;
  encoding: 'linear16';
  language: string;
  punctuate: boolean;
  model: string;
  interimResults: boolean;
  endpointingMs: number;
}

export interface DeepgramTranscript {
  text: string;
  isFinal: boolean;
  speechFinal: boolean;
}

export interface DeepgramHandle {
  socket: WebSocket;
  onTranscript(cb: (t: DeepgramTranscript) => void): void;
  onError(cb: (err: Error) => void): void;
  onClose(cb: (code: number, reason: string) => void): void;
  sendAudio(frame: Buffer): boolean;
  finalize(): void;
  close(): void;
}

const DG_BASE = 'wss://api.deepgram.com/v1/listen';

export function openDeepgram(opts: DeepgramOpenOptions): DeepgramHandle {
  const qs = new URLSearchParams({
    encoding: opts.encoding,
    sample_rate: String(opts.sampleRate),
    interim_results: String(opts.interimResults),
    punctuate: String(opts.punctuate),
    endpointing: String(opts.endpointingMs),
    model: opts.model,
    language: opts.language,
    smart_format: 'true',
    channels: '1',
  });

  const url = `${DG_BASE}?${qs.toString()}`;

  const socket = new WebSocket(url, {
    headers: { Authorization: `Token ${env.DEEPGRAM_API_KEY}` },
    perMessageDeflate: false,
  });

  const transcriptCbs: Array<(t: DeepgramTranscript) => void> = [];
  const errorCbs: Array<(err: Error) => void> = [];
  const closeCbs: Array<(code: number, reason: string) => void> = [];

  socket.on('message', (raw: WebSocket.RawData) => {
    try {
      const payload = JSON.parse(raw.toString());
      if (payload?.type === 'Results') {
        const alt = payload?.channel?.alternatives?.[0];
        if (typeof alt?.transcript === 'string' && alt.transcript.length > 0) {
          const t: DeepgramTranscript = {
            text: alt.transcript,
            isFinal: Boolean(payload.is_final),
            speechFinal: Boolean(payload.speech_final),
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
    socket,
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
        // Deepgram's "CloseStream" command tells the server to flush + emit final transcripts.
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
