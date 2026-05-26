# wispr-server

Low-latency speech-to-text proxy for the WisprDroid Android keyboard.

- `WS /v1/stream` — streaming audio in, partial + final transcripts out.
- `POST /v1/transcribe` — whole-file fallback (multipart).
- `GET /healthz` — liveness probe.

The server proxies audio to [Deepgram](https://deepgram.com/) so the on-device keyboard never holds a paid API key.

## Setup

```bash
cp .env.example .env
# edit .env and paste your DEEPGRAM_API_KEY
npm install
npm run dev
```

Server listens on `http://0.0.0.0:8787` by default.

> Tip: from the repo root you can run `npm run server` instead of `cd server && npm run dev` — it's a passthrough to the same script.

## Wire protocol (WebSocket)

Client → server:

1. First frame (text): `{ "type": "start", "sampleRate": 16000, "encoding": "linear16", "language": "en-US", "punctuate": true }`
2. N binary frames: raw PCM16 little-endian audio (50ms per frame recommended).
3. Final frame (text): `{ "type": "stop" }`

Server → client (all JSON text frames):

- `{ "type": "ready", "reqId": "req-..." }`
- `{ "type": "partial", "seq": 1, "text": "hello wor", "ts": 1716700000123 }`
- `{ "type": "final", "seq": 2, "text": "hello world.", "ts": 1716700000456 }`
- `{ "type": "error", "code": "bad_request" | "unauthorized" | "upstream" | "rate_limited" | "timeout" | "internal", "message": "..." }`

`seq` is monotonically increasing per session — clients can use it to ignore out-of-order partials.

## Environment

| Name                | Required | Default          | Description                                  |
| ------------------- | -------- | ---------------- | -------------------------------------------- |
| `DEEPGRAM_API_KEY`  | yes      | —                | Deepgram API key.                            |
| `PORT`              | no       | `8787`           | TCP port.                                    |
| `HOST`              | no       | `0.0.0.0`        | Bind host.                                   |
| `LOG_LEVEL`         | no       | `info`           | `fatal`, `error`, `warn`, `info`, `debug`.   |
| `DEEPGRAM_MODEL`    | no       | `nova-2-general` | Deepgram model id.                           |
| `DEEPGRAM_LANGUAGE` | no       | `en-US`          | Default language.                            |
| `MAX_STREAM_BYTES`  | no       | `10485760`       | Per-session cap, drops connection over this. |
| `ALLOWED_ORIGINS`   | no       | (empty)          | CSV; if set, WS origin must match.           |

## Tradeoff notes

- **Streaming WebSocket** over chunked HTTP for low first-token latency and bidirectional partials.
- **PCM16 linear16** on the wire (no Opus encode on the keyboard process, saves CPU and a few ms of latency).
- **Server proxy** in front of Deepgram — keeps the API key off the device, and lets us swap providers without changing the keyboard contract.
- **No persistence** — audio and transcripts are in-flight only. Logs include byte counts, never transcript text.
