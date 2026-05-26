import { env } from '../config.js';
import { openDeepgram } from './deepgram.js';
import { openGemini } from './gemini.js';

/**
 * Provider-agnostic streaming STT abstraction.
 *
 * The WebSocket route in `wsRoute.ts` only knows about this interface. Each
 * provider implementation (Deepgram, Gemini Live, ...) hides its own quirks:
 * frame encoding, ready signal, "partial vs final" semantics, etc.
 */

export interface SttTranscript {
  /** Best current guess for the in-flight utterance. Cumulative, not a delta. */
  text: string;
  /** True for end-of-utterance results; false for interim partials. */
  isFinal: boolean;
}

export interface SttHandle {
  /** Resolves once the upstream is ready to accept audio frames. */
  ready: Promise<void>;
  /** Send one PCM16 LE 16kHz mono audio frame. Returns false if not connected. */
  sendAudio(frame: Buffer): boolean;
  /**
   * Tell the upstream we're done sending audio and want a final transcript.
   * Idempotent. The provider should still keep the connection open long enough
   * to deliver the final, then close itself.
   */
  finalize(): void;
  /** Hard close. Safe to call repeatedly. */
  close(): void;

  onTranscript(cb: (t: SttTranscript) => void): void;
  onError(cb: (err: Error) => void): void;
  onClose(cb: (code: number, reason: string) => void): void;
}

/**
 * Minimal logger surface providers can use. Matches pino's child-logger shape,
 * so the route can pass `app.log.child({ reqId })` straight through.
 */
export interface SttLogger {
  info(obj: object, msg?: string): void;
  warn(obj: object, msg?: string): void;
  error(obj: object, msg?: string): void;
}

export interface SttOpenOptions {
  sampleRate: 16000;
  encoding: 'linear16';
  language: string;
  punctuate: boolean;
  /** Optional model override; provider picks a sensible default if omitted. */
  model?: string;
  /** Optional logger for provider-specific observability. */
  logger?: SttLogger;
}

export type SttProviderName = 'deepgram' | 'gemini';

export function openSttProvider(opts: SttOpenOptions): SttHandle {
  switch (env.STT_PROVIDER) {
    case 'gemini':
      return openGemini(opts);
    case 'deepgram':
    default:
      return openDeepgram(opts);
  }
}

export function activeProviderName(): SttProviderName {
  return env.STT_PROVIDER;
}
