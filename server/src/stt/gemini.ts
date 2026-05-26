import { GoogleGenAI, Modality, type Session } from '@google/genai';

import { env } from '../config.js';
import type { SttHandle, SttOpenOptions, SttTranscript } from './index.js';

/**
 * Gemini Live STT implementation.
 *
 * Gemini Live is a conversational multimodal model, not a dedicated STT. The
 * current public Live models on the Gemini Developer API are all "native
 * audio" variants (gemini-3.1-flash-live-preview,
 * gemini-2.5-flash-native-audio-*), which reject `responseModalities: [TEXT]`
 * with a 1011 close. Per Google's own guidance we must use AUDIO modality and
 * mine the transcript out of `inputAudioTranscription`:
 *
 *   - `responseModalities: [AUDIO]`            — required by native-audio models
 *   - `inputAudioTranscription: {}`            — the user's transcript arrives here
 *   - `systemInstruction`                       — keep the model quiet
 *   - We deliberately ignore the model's audio output (modelTurn) and any
 *     outputTranscription. Cost-wise this means the model will burn some
 *     output audio tokens we throw away; that's the unavoidable price of the
 *     transcription side-channel on these models today.
 *
 * Mapping to our generic SttTranscript:
 *   - Every `serverContent.inputTranscription.text` chunk is a delta — we
 *     accumulate it and emit the *cumulative* text as a `partial`, matching
 *     what Deepgram/our wire protocol expect.
 *   - `inputTranscription.finished` OR `turnComplete` flips the accumulator
 *     to `isFinal: true` and resets it.
 */
export function openGemini(opts: SttOpenOptions): SttHandle {
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    // Should be caught by config.ts startup validation, but guard defensively.
    throw new Error('GEMINI_API_KEY is required when STT_PROVIDER=gemini');
  }

  const ai = new GoogleGenAI({ apiKey });
  const model = opts.model ?? env.GEMINI_MODEL;

  const transcriptCbs: Array<(t: SttTranscript) => void> = [];
  const errorCbs: Array<(err: Error) => void> = [];
  const closeCbs: Array<(code: number, reason: string) => void> = [];

  let session: Session | null = null;
  let closed = false;
  // Accumulator: Gemini sends transcription text in deltas; our protocol
  // requires the cumulative current utterance per partial.
  let accumulated = '';

  // Earlier we used an aggressive "stay silent / don't reply" system
  // instruction. There's evidence (see upstream issue threads on the
  // googleapis trackers) that an over-suppressive instruction can cause the
  // input-transcription pipeline on native-audio Live models to no-op
  // alongside the response pipeline. We now use a neutral instruction and
  // simply ignore the model's audio response on our side.
  const systemInstruction =
    'You are an audio transcription assistant. The user is dictating text. ' +
    'Reply only with a single short acknowledgement; your reply will be discarded.';

  const ready = ai.live
    .connect({
      model,
      config: {
        // MUST be AUDIO for native-audio Live models (3.1-flash-live-preview,
        // 2.5-flash-native-audio-*). TEXT modality causes an immediate 1011.
        responseModalities: [Modality.AUDIO],
        // Surfaces the user's audio as `serverContent.inputTranscription`.
        // The `languageCodes` sub-field is Vertex-only (rejected on the
        // Developer API), so we omit it — the system instruction pins
        // language implicitly via the model's own detection.
        inputAudioTranscription: {},
        systemInstruction,
      },
      callbacks: {
        onopen: () => {
          // No-op; the `connect` promise resolves on open.
        },
        onmessage: (msg) => {
          if (closed) return;
          const content = msg.serverContent;
          if (!content) return;

          const delta = content.inputTranscription?.text;
          if (typeof delta === 'string' && delta.length > 0) {
            accumulated += delta;
            for (const cb of transcriptCbs) {
              cb({ text: accumulated, isFinal: false });
            }
          }

          const turnFinal =
            content.inputTranscription?.finished === true ||
            content.turnComplete === true;

          if (turnFinal && accumulated.length > 0) {
            const finalText = accumulated;
            accumulated = '';
            for (const cb of transcriptCbs) {
              cb({ text: finalText, isFinal: true });
            }
          }
        },
        onerror: (e) => {
          const err =
            e instanceof Error
              ? e
              : new Error(
                  typeof (e as { message?: unknown })?.message === 'string'
                    ? String((e as { message?: unknown }).message)
                    : 'gemini live error',
                );
          for (const cb of errorCbs) cb(err);
        },
        onclose: (e) => {
          closed = true;
          const code = typeof (e as { code?: unknown })?.code === 'number'
            ? Number((e as { code?: unknown }).code)
            : 1000;
          const reason =
            typeof (e as { reason?: unknown })?.reason === 'string'
              ? String((e as { reason?: unknown }).reason)
              : 'closed';
          // If the upstream closed because the chosen model isn't enabled for
          // this API key, raise an actionable error before propagating the
          // close — so the operator immediately sees which models *are*
          // available without having to call the API by hand.
          if (looksLikeModelNotEnabled(reason)) {
            void listLiveCapableModels(ai)
              .then((models) => {
                const hint =
                  models.length > 0
                    ? `Set GEMINI_MODEL to one of: ${models.join(', ')}`
                    : 'No bidiGenerateContent-capable models are enabled on this API key.';
                const err = new Error(
                  `Gemini model "${model}" is not enabled for this API key. ${hint}`,
                );
                for (const cb of errorCbs) cb(err);
              })
              .catch(() => {
                // Even if model listing fails, still surface the original close.
              })
              .finally(() => {
                for (const cb of closeCbs) cb(code, reason);
              });
            return;
          }
          for (const cb of closeCbs) cb(code, reason);
        },
      },
    })
    .then((s) => {
      session = s;
    });

  // Avoid unhandled-rejection if connect fails; the route observes via onError.
  ready.catch((err) => {
    const wrapped = err instanceof Error ? err : new Error(String(err));
    for (const cb of errorCbs) cb(wrapped);
  });

  return {
    ready,
    onTranscript: (cb) => transcriptCbs.push(cb),
    onError: (cb) => errorCbs.push(cb),
    onClose: (cb) => closeCbs.push(cb),
    sendAudio: (frame: Buffer): boolean => {
      if (closed || !session) return false;
      try {
        session.sendRealtimeInput({
          audio: {
            data: frame.toString('base64'),
            mimeType: `audio/pcm;rate=${opts.sampleRate}`,
          },
        });
        return true;
      } catch {
        return false;
      }
    },
    finalize: () => {
      if (closed || !session) return;
      try {
        // Tells Gemini we're done streaming; it will emit a final
        // inputTranscription + turnComplete shortly after.
        session.sendRealtimeInput({ audioStreamEnd: true });
      } catch {
        // ignore
      }
    },
    close: () => {
      if (closed) return;
      closed = true;
      try {
        session?.close();
      } catch {
        // ignore
      }
    },
  };
}

function looksLikeModelNotEnabled(reason: string): boolean {
  const r = reason.toLowerCase();
  return (
    r.includes('not found for api version') ||
    r.includes('not supported for bidigeneratecontent') ||
    r.includes('publisher model') // Vertex-style variant
  );
}

async function listLiveCapableModels(ai: GoogleGenAI): Promise<string[]> {
  const out: string[] = [];
  try {
    const pager = await ai.models.list();
    for await (const m of pager) {
      const name = m.name ?? '';
      const methods = m.supportedActions ?? [];
      if (name && methods.includes('bidiGenerateContent')) {
        // The SDK reports either "models/foo" or "foo"; normalize.
        out.push(name.startsWith('models/') ? name.slice('models/'.length) : name);
      }
    }
  } catch {
    // Best-effort; an empty list communicates "couldn't enumerate".
  }
  return out;
}
