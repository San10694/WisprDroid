# WisprDroid — Android voice-to-type keyboard

A WisprFlow-style voice keyboard for Android. Tap the mic in any app's text field, speak, watch the transcript appear. Built as three components in one repository:

1. **React Native (Expo, TypeScript) app** for onboarding, permissions, IME enablement, and configuration.
2. **Kotlin `InputMethodService`** — a real system keyboard that captures audio, streams it to the server over a WebSocket, and inserts partial + final transcripts via `InputConnection`.
3. **TypeScript Fastify server** that proxies the audio stream to Deepgram and forwards partial/final results back.

Once the keyboard is enabled in Android settings, it works **system-wide** — WhatsApp, Gmail, Chrome, Notes, Slack, search bars, anywhere a standard text field exists. No per-app integration is required because the keyboard talks to the host editor through Android's standard `InputConnection` pipe.

---

## Architecture

```
+---------------------------+        +-------------------------+
| React Native app (TS)     |        | Android IME (Kotlin)    |
|  - Onboarding             |        |  - WisprImeService      |
|  - Permission flow        |        |  - AudioStreamer        |
|  - Settings               |        |  - TranscriptionClient  |
|  - Status badges          |        |  - EditorInfoPolicy     |
+------------+--------------+        +-----------+-------------+
             |                                   |
             | SharedPreferences("wispr_prefs")  | OkHttp WebSocket
             |  (server URL, language, flags)    |  PCM16 16kHz 50ms frames
             |                                   |
             +-----------------+-----------------+
                               |
                               v
                  +------------+-------------+
                  | TypeScript server (TS)   |
                  |  - fastify + ws + zod    |
                  |  - WS /v1/stream         |
                  |  - POST /v1/transcribe   |
                  |  - GET /healthz          |
                  +------------+-------------+
                               |
                               v
                       Deepgram Nova-2 streaming
```

The IME process is separate from the RN app process. They share configuration through `SharedPreferences` (`wispr_prefs`). The IME never depends on the RN app being alive.

---

## Repo layout

| Path                                                                            | What it is                                          |
| ------------------------------------------------------------------------------- | --------------------------------------------------- |
| `App.tsx`, `src/screens/`, `src/setup/`, `src/native/`                          | React Native app (TypeScript)                       |
| `src/_legacy/explore/`                                                          | Original demo screens, preserved for reference      |
| `android/app/src/main/java/com/anonymous/sampleexpoapp/wispr/`                  | Kotlin IME module                                   |
| `android/app/src/main/AndroidManifest.xml`                                      | IME service + permissions                           |
| `android/app/src/main/res/xml/method.xml`                                       | IME subtype declaration                             |
| `android/app/src/main/res/xml/network_security_config.xml`                      | Release: WSS only                                   |
| `android/app/src/debug/res/xml/network_security_config.xml`                     | Debug overlay: cleartext for localhost/LAN          |
| `server/`                                                                       | TypeScript Fastify server                           |

---

## Prerequisites

- **Node 20+** and **npm 10+**.
- **Android Studio** with the SDK + an emulator OR a physical Android device (recommended for the demo because the mic is real).
- **JDK 17** (Android Studio bundles one).
- **`adb`** on your `PATH`.
- A **Deepgram API key** ([deepgram.com](https://deepgram.com/), free tier works for development). _Or_ a **Gemini API key** ([Google AI Studio](https://aistudio.google.com/apikey)) if you want to A/B with Gemini Live — see [Choosing the STT provider](#choosing-the-stt-provider).

---

## Quick start

```bash
# one-time
npm run setup
cp server/.env.example server/.env   # then paste your DEEPGRAM_API_KEY

# every time — three terminals
# T1
npm run server            # http://localhost:8787
# T2
npm start                 # Metro bundler
# T3
npm run android:install   # build + install APK on the connected device
npm run demo:setup        # adb reverse + grant mic + enable + set WisprDroid IME

# optional
npm run adb:logs          # live logcat (wispr.ime, wispr.ws, wispr.audio, wispr.metrics)
```

Open the **WisprDroid** app once installed, head to **Try the keyboard**, tap the mic, and start dictating.

---

## Setup

The repo is set up so that one command runs the server, one command runs the app, and one command wires the phone for the demo. Three terminals, three lines.

### 0. One-time install

```bash
npm run setup
```

This installs root deps with `--legacy-peer-deps` (Expo + React 19 alignment) and then the server deps. After it finishes, copy the env template and paste your Deepgram key:

```bash
cp server/.env.example server/.env
# edit server/.env -> set DEEPGRAM_API_KEY=...
```

### Terminal 1 — server

```bash
npm run server
```

Passthrough to `server/npm run dev` (tsx watch). Server listens on `http://0.0.0.0:8787`. Verify with `curl http://localhost:8787/healthz` — should return `{"ok":true}`.

### Terminal 2 — Metro bundler

```bash
npm start
```

Starts the Expo/Metro JS bundler. The app on the device connects here over `adb reverse` (set up by step 3).

### Terminal 3 — build, install, and wire the phone

Plug in a device with USB debugging on (or start an emulator) and confirm with `adb devices`. Then:

```bash
npm run android:install   # ~30–90 seconds on first build
npm run demo:setup
```

- `android:install` runs `./gradlew :app:installDebug` directly, which is more reliable than `npx expo run:android` when multiple devices/emulators are around (no interactive picker).
- `demo:setup` does three things in sequence: `adb reverse` for `tcp:8787` (server) **and** `tcp:8081` (Metro bundler) so the phone reaches both at `localhost`, grants `RECORD_AUDIO`, and enables + selects WisprDroid as the default IME.

After this, open the WisprDroid app on the device — all status badges should be green.

### Make the phone reach the server

`npm run demo:setup` covers the **USB-connected device** path with `adb reverse`, so the in-app default `Server URL` of `ws://localhost:8787/v1/stream` works out of the box. For other setups, update **Settings → Server URL** in the app:

- **Android emulator**: `ws://10.0.2.2:8787/v1/stream` (emulator's host alias).
- **Wi-Fi (phone + laptop on the same network)**: `ws://<laptop-LAN-IP>:8787/v1/stream` (`ipconfig getifaddr en0` on macOS). Cleartext is allowed in debug builds for `192.168.x.x` via the [debug network security overlay](android/app/src/debug/res/xml/network_security_config.xml).

### Choosing the STT provider

The server can route the audio stream to either **Deepgram Nova-2/3** (default) or **Google Gemini Live**. The keyboard and wire protocol are unchanged — only the server's upstream differs. Switching is two env vars and a server restart; no app rebuild.

```bash
# server/.env
STT_PROVIDER=gemini
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-live-2.5-flash-preview   # default; override if needed
```

Then restart `npm run server`. Confirm with `curl http://localhost:8787/healthz` — `sttProvider` should reflect the new value.

**What to expect when switching to Gemini:**

- **Higher first-partial latency** (~400–700 ms typical) than Deepgram's 200–300 ms. Gemini Live is a conversational multimodal model, not a dedicated STT, so it's heavier.
- **Different formatting**. Even with a verbatim system instruction, Gemini may apply smart punctuation or skip filler words. Transcripts are not byte-identical to Deepgram's.
- **Partial → final semantics**: Gemini emits cumulative transcription deltas; the server accumulates them and maps `inputTranscription.finished` or `turnComplete` to our `final` frame. The IME doesn't notice the difference.
- **Mandatory AUDIO modality on native-audio Live models.** All current public Gemini Live models (`gemini-3.1-flash-live-preview`, `gemini-2.5-flash-native-audio-*`) reject `responseModalities: [TEXT]` with a 1011 close. We work around it by running the session in AUDIO modality and reading the transcript out of `inputAudioTranscription`; the model's audio response is generated but ignored. This means **Gemini burns some output audio tokens you don't use** — expect cost per minute to be higher than the naive token math suggests.
- **Model availability varies by API key.** If your key doesn't have the configured model enabled (a 1008 close on connect), the server logs the bidiGenerateContent-capable models that *are* available — copy one into `GEMINI_MODEL` and restart.
- The whole-file fallback at `POST /v1/transcribe` still uses Deepgram regardless of `STT_PROVIDER`; it 503s with a clear error if `DEEPGRAM_API_KEY` is unset.

### Reset / troubleshooting

- If the device IME silently reverts after a reinstall or `force-stop`, re-run `npm run demo:setup`.
- To wipe IME state entirely: `adb shell ime reset`.
- If `npm run android:install` fails on a fresh clone with "SDK location not found", create `android/local.properties` with `sdk.dir=/path/to/Android/sdk`.
- **"Unable to load script" red-screen on device launch** — the phone can't reach Metro at `localhost:8081`. Re-run `npm run demo:setup` (or just `npm run adb:reverse`) and reload the app. Verify with `adb reverse --list` — you should see both `tcp:8787` and `tcp:8081`.
- **Keyboard stuck on "Finishing…"** — enable **Settings → Show latency overlay** in the WisprDroid app and re-try. The dev HUD at the bottom of the keyboard shows `bytes=` and `state=`. `bytes=0` means audio isn't reaching the WS write path (mic/permission issue); growing `bytes` with no transcripts means upstream (Deepgram) — check the server terminal for `audio_progress` and `deepgram` log lines. The keyboard now auto-recovers after 3s if no final arrives.

You should see partial transcripts in ~400 ms and a final after you stop speaking.

---

## Demo guide (debug build, real apps)

Debug-mode IMEs behave identically to release-mode IMEs from the OS's perspective. Once enabled, the keyboard works in every app with a standard text field.

### Expected OS prompts (mention these once during the demo)

- **"Attention" dialog** when first selecting any third-party keyboard ("This input method may collect all text you type, including passwords"). Mandatory OS warning — Gboard shows the same one. Tap OK.
- **Play Protect** may flag the debug APK as a "harmful app" because it's not signed by a known developer. Tap "Install anyway".
- The **green mic dot** in the status bar (Android 12+) appears whenever we record. Feature, not bug.

### Suggested demo script (~3–4 minutes)

1. **Open the WisprDroid app** — all status badges green.
2. **Test field** screen — tap mic, dictate "this is a quick test of voice to text". Partial appears in ~400ms with the native underline; final lands when you stop.
3. **WhatsApp** — open a chat, tap the text field. Dictate a message. Tap enter — it sends (because chat fields advertise `IME_ACTION_SEND`).
4. **Gmail compose** — show subject (`IME_ACTION_NEXT` advances field) → body dictation.
5. **Chrome address bar** — dictate a URL with "dot com" — periods are suppressed because the field is type `URI`.
6. **Password field anywhere** — keyboard renders with mic disabled and copy "Voice input disabled for password fields". This is the safety story.
7. **Dev HUD** — flip "Show latency overlay" on in Settings. Go back to the test field, mic shows live latency numbers (`first_partial=...ms`, `session=...ms`).
8. **Interruption (optional but strong)** — start dictating, then call the phone from another device. The keyboard auto-pauses with "Paused — call in progress".

### Live debugging

```bash
npm run adb:logs
# tails: wispr.ime, wispr.ws, wispr.audio, wispr.metrics
```

### Avoid demoing on

- Indian banking apps (HDFC, SBI YONO, etc.) — they intentionally block third-party IMEs as a security measure. Not a bug, but muddies the story.
- The lock screen — Android forces the built-in keyboard there.

---

## Wire protocol

WebSocket `/v1/stream`:

```
Client -> Server
  text:   {"type":"start","sampleRate":16000,"encoding":"linear16","language":"en-US","punctuate":true}
  binary: <PCM16 LE, mono, 16kHz, ~50ms frames>
  text:   {"type":"stop"}

Server -> Client
  {"type":"ready","reqId":"req-..."}
  {"type":"partial","seq":1,"text":"hello wor","ts":1716700000123}
  {"type":"final","seq":2,"text":"hello world.","ts":1716700000456}
  {"type":"error","code":"bad_request"|"unauthorized"|"upstream"|"rate_limited"|"timeout"|"internal","message":"..."}
```

`seq` is monotonically increasing per session. Clients discard any message with `seq < lastSeen` to defend against out-of-order partials from Deepgram corrections.

Whole-file fallback: `POST /v1/transcribe` multipart, returns `{ "text": "..." }`.

Health: `GET /healthz`.

---

## Performance and latency

Target: **sub-500 ms to first partial after the user taps the mic.**

| Stage                                       | Budget        |
| ------------------------------------------- | ------------- |
| `AudioRecord` open → first PCM frame        | 20–60 ms      |
| Frame uplink (TLS WS, LTE)                  | 30–80 ms      |
| Server hop → Deepgram                       | ~30 ms        |
| Deepgram first partial (needs ~250ms audio) | 150–300 ms    |
| Server → keyboard partial                   | 30–80 ms      |
| `setComposingText` render in host editor    | <16 ms        |
| **Total**                                   | **300–550 ms** |

Mitigations baked in:

- **Pre-warmed WebSocket** — handshake happens on `onStartInputView`, before the first mic tap.
- **50ms frames** at 16kHz PCM16 = 3.2KB per frame = ~512 kbps uplink. Smallest practical without inflating WS overhead.
- **Linear16 on the wire** — no Opus encode/decode step on the keyboard process.
- **Reused `ByteArray` buffer** across all `AudioRecord.read()` calls — zero allocations in the hot path.
- **Persistent `ConnectionPool`** in OkHttp saves ~80ms TLS handshake on subsequent sessions.
- **60fps-throttled partial UI updates** via main-thread post.

---

## Threading model

- **Main / UI thread** — view updates only. Partials posted via `Handler(Looper.getMainLooper())`.
- **Audio thread** — single thread, `THREAD_PRIORITY_URGENT_AUDIO`, tight `AudioRecord.read()` loop. Pushes frames directly to `OkHttp.WebSocket.send()`.
- **Network thread** — OkHttp's dispatcher; one persistent connection.

Memory rules:

- No allocations per audio frame; one reused 1600-byte `ByteArray`.
- Partials replace each other in the editor via `setComposingText`; only the latest is kept.

---

## Security and privacy

- **API key isolation** — Deepgram key lives on the server only. The keyboard holds no credential.
- **Release: HTTPS / WSS only** via [`network_security_config.xml`](android/app/src/main/res/xml/network_security_config.xml).
- **Debug: cleartext allowed** for `localhost`, `10.0.2.2`, `127.0.0.1`, and `192.168.x.x` ranges via [the debug overlay](android/app/src/debug/res/xml/network_security_config.xml).
- **No persistence** — audio and transcripts are in-flight only. Server logs include byte counts and timings, never transcript text (enforced via Pino redaction list).
- **Password fields disabled** — `EditorInfoPolicy` detects `TYPE_TEXT_VARIATION_PASSWORD` and disables the mic with a visible "Voice input disabled for password fields" message.
- **OS mic indicator** is always visible during recording; we never try to suppress it.

---

## Edge cases handled

| Case                                                   | Behavior                                                                       |
| ------------------------------------------------------ | ------------------------------------------------------------------------------ |
| No `RECORD_AUDIO` permission                           | Keyboard shows "Microphone permission needed" with CTA to open the host app.   |
| Password / numeric / phone field focused               | Mic disabled with explanatory copy. Keyboard still has space/backspace/enter.  |
| URL / email field focused                              | Auto-punctuation suppressed in the transcript.                                 |
| Chat field with `IME_ACTION_SEND`                      | Enter key triggers `performEditorAction(IME_ACTION_SEND)`.                     |
| Form field with `IME_ACTION_NEXT`                      | Enter advances field; session resets.                                          |
| Field with `TYPE_TEXT_FLAG_CAP_SENTENCES` / `_WORDS`   | Transcript is post-processed to match the editor's capitalization expectation. |
| User taps stop before WebSocket is ready               | Stop is queued; sent as soon as the server emits `ready`.                      |
| Partial arrives out of order                           | Discarded via monotonic `seq` check.                                           |
| User taps space / backspace mid-stream                 | Composing partial is committed, session stops cleanly, then the key fires.    |
| User switches IME via the globe key mid-stream         | `onFinishInput` triggers a clean teardown.                                     |
| Editor focus moves (Gmail subject → body)              | `onFinishInput` then `onStartInput`, new session.                              |
| Rotation / dark mode / locale change                   | `onConfigurationChanged` rebuilds the view; session persists.                  |
| Session exceeds 60s                                    | Auto-stop, commit final, return to idle.                                       |
| Mic stalls (another app captured the device mic)       | Detected via consecutive empty reads, surfaced as "Mic unavailable".           |
| Server unreachable                                     | Error chip with retry; one-tap reconnect.                                      |
| Server rate-limited                                    | "Try again in a moment" surfaced from `error` frame.                           |

See `WisprImeService.kt` and `EditorInfoPolicy.kt` for the implementation of each.

---

## Known limitations / what I would do next

- **Push-to-talk modifier** — currently long-press starts a session like a tap; a true OnTouch listener for momentary mode is straightforward.
- **Numeric / spelled-out digit parsing** — disabled in v1 for numeric fields; "one two three" → "123" is a small post-processor.
- **Live waveform** — RMS-driven halo around the mic; we capture levels but render only a subtle glow. A real bar visualizer is a polish pass.
- **Smart formatting commands** — "new line", "comma", "period" verbalized — Deepgram's `smart_format` covers many cases but adding our own pre-processor would help.
- **Sentry / structured crash reporting** — the IME has try/catch around the audio loop; full Sentry integration would catch the long tail.
- **Instrumented UI tests** with `UiAutomator` for the IME activation flow.
- **iOS keyboard extension** — out of scope for this submission (Android-only by requirement).

---

## Tradeoff notes

- **WebSocket vs chunked HTTP**: chose WS for true bidirectional partials and lower per-frame overhead. Cost: more code for reconnection.
- **Server proxy vs direct device → Deepgram**: chose proxy to keep the Deepgram key off the device and to make the keyboard contract vendor-agnostic. Cost: one extra hop (~30ms).
- **PCM16 vs Opus**: chose PCM16 for zero encode latency on the battery-sensitive IME process. Cost: ~5x bandwidth (~512 kbps), acceptable on Wi-Fi/LTE for short sessions.
- **Tap-toggle vs hold-to-talk**: chose tap-toggle as the default (less hand fatigue for dictation), long-press is a fallback start trigger.
- **`setComposingText` for partials**: gives the host editor a single atomic replacement on final, preserves the undo stack, and gives the user the native "provisional" underline.
- **Single Deepgram model (Nova-2 general)**: simplest correct choice for a demo; model select is one Settings line away.
- **No on-device fallback**: the keyboard fails closed and surfaces a clear error rather than degrading to a worse model.

---

## License

This is a take-home submission and is not intended for production deployment.
