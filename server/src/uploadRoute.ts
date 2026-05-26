import type { FastifyInstance } from 'fastify';

import { env } from './config.js';

const DG_URL = 'https://api.deepgram.com/v1/listen';

export async function registerUploadRoute(app: FastifyInstance): Promise<void> {
  app.post('/v1/transcribe', async (req, reply) => {
    // The whole-file fallback always uses Deepgram's batch API, regardless of
    // STT_PROVIDER for the streaming route. If no Deepgram key is configured,
    // the endpoint reports itself unavailable rather than 500'ing.
    const dgKey = env.DEEPGRAM_API_KEY;
    if (!dgKey) {
      return reply
        .code(503)
        .send({ error: 'whole-file transcription disabled (no DEEPGRAM_API_KEY)' });
    }

    const file = await req.file();
    if (!file) {
      return reply.code(400).send({ error: 'multipart audio file required' });
    }

    const buf = await file.toBuffer();
    if (buf.length === 0) {
      return reply.code(400).send({ error: 'empty audio' });
    }

    const qs = new URLSearchParams({
      model: env.DEEPGRAM_MODEL,
      language: env.DEEPGRAM_LANGUAGE,
      punctuate: 'true',
      smart_format: 'true',
    });

    const upstream = await fetch(`${DG_URL}?${qs.toString()}`, {
      method: 'POST',
      headers: {
        Authorization: `Token ${dgKey}`,
        'Content-Type': file.mimetype || 'application/octet-stream',
      },
      body: buf,
    });

    if (!upstream.ok) {
      const text = await upstream.text().catch(() => '');
      req.log.warn({ status: upstream.status, text }, 'deepgram upload failed');
      return reply
        .code(502)
        .send({ error: 'upstream', status: upstream.status });
    }

    const json: unknown = await upstream.json();
    const transcript = extractTranscript(json);
    return reply.send({ text: transcript });
  });
}

function extractTranscript(json: unknown): string {
  if (!isObject(json)) return '';
  const results = (json as { results?: unknown }).results;
  if (!isObject(results)) return '';
  const channels = (results as { channels?: unknown }).channels;
  if (!Array.isArray(channels) || channels.length === 0) return '';
  const first = channels[0];
  if (!isObject(first)) return '';
  const alts = (first as { alternatives?: unknown }).alternatives;
  if (!Array.isArray(alts) || alts.length === 0) return '';
  const top = alts[0];
  if (!isObject(top)) return '';
  const t = (top as { transcript?: unknown }).transcript;
  return typeof t === 'string' ? t : '';
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}
