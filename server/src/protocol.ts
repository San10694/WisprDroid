import { z } from 'zod';

/**
 * Wire protocol between the Android IME client and our server.
 *
 * Client -> Server (over a single WebSocket):
 *   1. First text frame: StartMessage
 *   2. N binary frames: raw PCM16 little-endian audio
 *   3. Final text frame: StopMessage
 *
 * Server -> Client:
 *   - ReadyMessage     once Deepgram upstream is connected
 *   - PartialMessage   for interim transcripts
 *   - FinalMessage     for utterance-final transcripts
 *   - ErrorMessage     on any unrecoverable problem
 */

export const startMessageSchema = z.object({
  type: z.literal('start'),
  sampleRate: z.literal(16000),
  encoding: z.literal('linear16'),
  language: z.string().default('en-US'),
  punctuate: z.boolean().default(true),
  model: z.string().optional(),
});
export type StartMessage = z.infer<typeof startMessageSchema>;

export const stopMessageSchema = z.object({
  type: z.literal('stop'),
});
export type StopMessage = z.infer<typeof stopMessageSchema>;

export const clientMessageSchema = z.discriminatedUnion('type', [
  startMessageSchema,
  stopMessageSchema,
]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;

export type ServerMessage =
  | { type: 'ready'; reqId: string }
  | { type: 'partial'; seq: number; text: string; ts: number }
  | { type: 'final'; seq: number; text: string; ts: number }
  | {
      type: 'error';
      code:
        | 'bad_request'
        | 'unauthorized'
        | 'upstream'
        | 'rate_limited'
        | 'timeout'
        | 'internal';
      message: string;
    };
