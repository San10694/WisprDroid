# WisprDroid — Architecture Reference

A deep-dive technical reference for the WisprDroid voice-to-type keyboard. This document complements the root [`README.md`](../README.md) (which focuses on setup and demo flow) by explaining **what the system is**, **how it's wired together**, and **why each piece exists**.

> If you're trying to *run* the project, start at the root README. If you're trying to *understand* it, start here.

---

## 1. Overview

WisprDroid is a WisprFlow-style voice keyboard for Android. The user taps a mic in any text field, speaks, and the transcript is inserted live (partials with a provisional underline, then a committed final). It works system-wide — WhatsApp, Gmail, Chrome, Notes, search bars — because it ships as a real Android `InputMethodService` (IME) and talks to host editors through the standard `InputConnection` pipe.

Three components, one repo:

1. **React Native (Expo, TypeScript) app** — onboarding, permissions, IME enablement, settings.
2. **Kotlin `InputMethodService`** — the system keyboard. Captures audio, streams it to the server over a WebSocket, inserts partial + final transcripts via `InputConnection`.
3. **TypeScript Fastify server** — proxies the audio stream to Deepgram (or Gemini Live), forwards partial/final results back.

```
+---------------------------+        +-------------------------+
| React Native app (Expo)   |        | Android IME (Kotlin)    |
|  - Onboarding / status    |        |  - WisprImeService      |
|  - Settings (server URL,  | shared |  - AudioStreamer        |
|    language, dev HUD)     |   prefs|  - TranscriptionClient  |
|  - Native bridge module   |<------>|  - EditorInfoPolicy     |
+------------+--------------+        +-----------+-------------+
             |                                   |
             | SharedPreferences("wispr_prefs")  | OkHttp WebSocket
             |                                   | PCM16 16kHz 50ms frames
             |                                   |
             +-----------------+-----------------+
                               v
                  +------------+-------------+
                  | TypeScript Fastify server|
                  |  WS  /v1/stream          |
                  |  POST /v1/transcribe     |
                  |  GET  /healthz           |
                  +------------+-------------+
                               |
                               v
                   Deepgram Nova-2  (or Gemini Live)
```

Two processes run on the device — the RN app and the IME service — and they never call each other directly. They share state through `SharedPreferences("wispr_prefs")`. The IME does not depend on the RN app being alive.

---

## 2. Components

### 2.1 React Native app (Expo + TypeScript)

The RN app's job is to do the OS-level wiring the user has to do once: grant the mic permission, enable the IME in system settings, pick it as default, and configure the server URL. **It does not record audio itself.**

Entry point — `App.tsx`:

```tsx
<SafeAreaProvider>
  <NavigationContainer>
    <Stack.Navigator ...>
      <Stack.Screen name="Home"      component={HomeScreen}      ... />
      <Stack.Screen name="TestField" component={TestFieldScreen} ... />
      <Stack.Screen name="Settings"  component={SettingsScreen}  ... />
    </Stack.Navigator>
  </NavigationContainer>
</SafeAreaProvider>
```

| Screen / module | Purpose |
|---|---|
| `src/screens/HomeScreen.tsx` | Onboarding checklist: mic permission, IME enabled, IME selected as default, server URL configured. Surfaces the next outstanding step. |
| `src/screens/TestFieldScreen.tsx` | A sample text field for validating dictation without leaving the app. |
| `src/screens/SettingsScreen.tsx` | Writes `server_url`, `language`, `dev_overlay`, `auto_send_on_final` into shared prefs through the native module. |
| `src/setup/useStatus.ts` | React hook that polls the native bridge, refreshes on `AppState` change, and exposes `requestMicPermission()` (uses `PermissionsAndroid`). |
| `src/setup/{PrimaryButton,SetupProgress,StatusCard}.tsx` | UI primitives. |
| `src/native/KeyboardSetup.ts` | Thin TypeScript wrapper around the Kotlin native module. No-ops on non-Android so the JS preview works. |
| `src/theme/tokens.ts` | Design tokens (colors, spacing, typography). |

### 2.2 Android IME (Kotlin)

All under `android/app/src/main/java/com/anonymous/sampleexpoapp/wispr/`.

| File | Role |
|---|---|
| `WisprImeService.kt` | Extends `InputMethodService`. Owns the session state machine and all `InputConnection` work. |
| `WisprKeyboardView.kt` | The custom keyboard view (built programmatically, no XML inflation). Hosts the mic gesture (tap vs hold), the level meter, side keys, and the dev HUD. |
| `AudioStreamer.kt` | `AudioRecord` capture on a dedicated `THREAD_PRIORITY_URGENT_AUDIO` thread; emits 50ms PCM16 frames. |
| `TranscriptionClient.kt` | OkHttp `WebSocket` client; speaks the wire protocol. |
| `EditorInfoPolicy.kt` | Translates host editor's `EditorInfo` into a `KeyboardCapabilities` (mic allowed, capitalization, allow punctuation, enter-key action). |
| `Prefs.kt` | `SharedPreferences("wispr_prefs")` bridge with the RN app. |
| `KeyboardSetupModule.kt` + `KeyboardSetupPackage.kt` | RN bridge module so the JS app can read/write those prefs and trigger system IME settings UIs. |

The manifest entry is the contract with Android:

```xml
<service
    android:name=".wispr.WisprImeService"
    android:label="@string/wispr_keyboard_label"
    android:permission="android.permission.BIND_INPUT_METHOD"
    android:exported="true">
  <intent-filter>
    <action android:name="android.view.InputMethod"/>
  </intent-filter>
  <meta-data android:name="android.view.im" android:resource="@xml/method"/>
</service>
```

Three things matter:

- `android:permission="android.permission.BIND_INPUT_METHOD"` — only the OS can bind this service.
- The `android.view.InputMethod` intent filter is what makes Android recognize the service as a candidate keyboard in **Settings → Languages & input → On-screen keyboards**.
- `meta-data @xml/method` points at `res/xml/method.xml`, which declares the supported subtypes/locales (currently one: `en_US`, `keyboard`, ASCII-capable).

### 2.3 Fastify server (TypeScript)

All under `server/src/`.

| File | Role |
|---|---|
| `index.ts` | Fastify bootstrap; registers `@fastify/websocket` and `@fastify/multipart`; configures Pino with transcript redaction; mounts routes. |
| `wsRoute.ts` | The `WS /v1/stream` route. Per-session state machine, audio passthrough, dedupe + monotonic `seq`, finalize handling. |
| `uploadRoute.ts` | The `POST /v1/transcribe` whole-file fallback (multipart upload → Deepgram batch). |
| `protocol.ts` | Zod schemas for client messages (`start`, `stop`) and the typed `ServerMessage` union (`ready`, `partial`, `final`, `error`). |
| `config.ts` | `dotenv` + Zod validation of env: `STT_PROVIDER`, `DEEPGRAM_API_KEY`, `DEEPGRAM_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `PORT`, etc. Refuses to boot if the active provider's key is missing. |
| `stt/index.ts` | Provider-agnostic `SttHandle` interface (`ready`, `sendAudio`, `finalize`, `close`, callback registration). Routes only know this interface. |
| `stt/deepgram.ts` | Deepgram streaming implementation. |
| `stt/gemini.ts` | Gemini Live implementation. |

Public surface:

- `GET /healthz` — returns `{ ok, sttProvider, deepgramKeyConfigured, geminiKeyConfigured, deepgramModel, geminiModel, language }`.
- `WS /v1/stream` — the streaming route.
- `POST /v1/transcribe` — multipart whole-file fallback.

---

## 3. How the keyboard extension is built

Android's only sanctioned way to provide a system-wide keyboard is to ship an `InputMethodService` (IME). The end-to-end recipe used in this repo:

### 3.1 Declare the service in `AndroidManifest.xml`

`android:permission="android.permission.BIND_INPUT_METHOD"` ensures only the OS can bind the service. The `intent-filter` `android.view.InputMethod` is what makes Android list it as a candidate keyboard. The `meta-data` block points at `method.xml`.

### 3.2 Provide a `method.xml` with subtypes

`res/xml/method.xml` declares the locales/modes the IME supports:

```xml
<input-method xmlns:android="http://schemas.android.com/apk/res/android"
    android:settingsActivity="com.anonymous.sampleexpoapp.MainActivity"
    android:supportsSwitchingToNextInputMethod="true">
    <subtype
        android:label="@string/wispr_subtype_en_label"
        android:imeSubtypeLocale="en_US"
        android:imeSubtypeMode="keyboard"
        android:isAsciiCapable="true" />
</input-method>
```

`settingsActivity` is what the OS launches from **Settings → Keyboards → WisprDroid → Settings**.

### 3.3 Extend `InputMethodService`

`WisprImeService.kt` overrides:

- `onCreateInputView()` — returns the custom view (`WisprKeyboardView`). Built programmatically — no XML inflation — so cold-start cost is near zero.
- `onStartInput(EditorInfo, restarting)` — reads `EditorInfo` from the host editor, builds `KeyboardCapabilities` via `EditorInfoPolicy`, sets the enter-key label.
- `onStartInputView` — first paint.
- `onFinishInput` — clean session teardown (commits any in-flight composing text, closes the WS, stops the mic, kills timers).
- `onDestroy` — final cleanup.

### 3.4 Talk to the host editor through `InputConnection`

This is what makes the keyboard work **system-wide without per-app integration**:

| API call | Used for |
|---|---|
| `setComposingText(text, 1)` | Partials. Renders with the native "provisional" underline. Atomically replaces the previous composing region. |
| `beginBatchEdit / setComposingText(final) / finishComposingText / endBatchEdit` | Finals. Atomic commit that preserves the editor's undo stack and avoids the classic double-insert bug. |
| `performEditorAction(IME_ACTION_SEND)` | Sending a WhatsApp message after dictation. |
| `sendKeyEvent(KeyEvent.KEYCODE_DEL)` | Backspace. |
| `deleteSurroundingText(n, 0)` | Word-delete (back to whitespace boundary). |
| `commitText(" ", 1)` | Space, optional trailing space after final. |

> **Why batch-edit on the final?** Calling `finishComposingText()` (which freezes the existing partial in place) and *then* `commitText(finalText)` would insert the same text twice. The correct sequence is `setComposingText(final) → finishComposingText()` inside a batch edit.

### 3.5 Respect `EditorInfo`

`EditorInfoPolicy.compute(info)` decodes `info.inputType` + `info.imeOptions`:

- **Password fields** (`TYPE_TEXT_VARIATION_PASSWORD` / `VISIBLE_PASSWORD` / `WEB_PASSWORD` / numeric password) → mic disabled with explicit copy "Voice input disabled for password fields". This is the safety story.
- **Numeric / phone fields** (`TYPE_CLASS_NUMBER` / `TYPE_CLASS_PHONE`) → mic disabled (spelled-out digit parsing is a future feature).
- **URL / email** (`TYPE_TEXT_VARIATION_EMAIL_ADDRESS` / `URI`) → mic enabled but `allowPunctuation=false`.
- **Capitalization** flags (`CAP_SENTENCES` / `CAP_WORDS` / `CAP_CHARACTERS`) → drive post-processing.
- **Enter-key action** (`IME_ACTION_SEND` / `GO` / `SEARCH` / `NEXT` / `DONE`) → switches the enter pill label and triggers `performEditorAction` instead of a raw `KEYCODE_ENTER`.

### 3.6 Mic permission lives on the host app

The IME process inherits the package's `RECORD_AUDIO` grant. There is no way for an IME to prompt for runtime permission directly (it has no Activity context), so the **RN app** is the one that requests it via `PermissionsAndroid.request(...)` in `useStatus.ts`. The IME just checks at session-start time with `ContextCompat.checkSelfPermission`.

### 3.7 Bridge configuration between the two processes

The RN app and the IME run in **different OS processes**. The chosen IPC is the simplest possible one: `SharedPreferences("wispr_prefs", MODE_PRIVATE)`. The RN-facing `KeyboardSetupModule` writes it; `Prefs.kt` reads it inside the IME. We re-read on every `onStartInput`, not just at process start, so a setting change applies on the next session without a keyboard restart.

Keys (declared in `Prefs.kt`):

- `server_url` (default `ws://localhost:8787/v1/stream` — relies on `adb reverse` for USB-connected devices).
- `language` (default `en-US`).
- `dev_overlay` (default `false`).
- `auto_send_on_final` (default `false`).

### 3.8 Enable + activate from the RN app

The user has to opt in twice in Android Settings:

1. **Enable** the IME — `Settings.ACTION_INPUT_METHOD_SETTINGS`.
2. **Switch** to it as default — `InputMethodManager.showInputMethodPicker()`.

`KeyboardSetupModule.openImeSettings()` and `.showImePicker()` invoke these intents. The `HomeScreen` checklist reads `isKeyboardEnabled` / `isKeyboardCurrent` to know if both are done. For the demo flow, the `adb:enable-ime` npm script does it from the laptop with `adb shell ime enable / ime set`.

**IME id matching subtlety:** `Settings.Secure.DEFAULT_INPUT_METHOD` stores `"pkg/.wispr.WisprImeService"` (the leading-dot form), while `ComponentName(pkg, WisprImeService::class.java.name)` builds the fully-qualified form. A raw string compare fails. `KeyboardSetupModule.matchesOurIme()` uses `ComponentName.unflattenFromString(...)` to normalize both to a comparable `ComponentName`.

### 3.9 Networking quirks specific to an IME

- Audio capture uses `MediaRecorder.AudioSource.VOICE_RECOGNITION` (the agreed-upon "voice" pipeline with noise suppression).
- Cleartext WS to `localhost` / `10.0.2.2` / `127.0.0.1` / `192.168.x.x` is only allowed in **debug** via the `network_security_config.xml` overlay in `android/app/src/debug/`. Release uses WSS only.
- OkHttp config: `pingInterval(15s)` + `readTimeout(0)` keeps a long-lived streaming WS healthy without timing out on silence.
- Persistent `ConnectionPool` saves ~80ms TLS handshake on subsequent sessions.

### 3.10 Why this design works "anywhere"

The keyboard doesn't integrate with WhatsApp/Gmail/Chrome. The host editor exposes its text field via `InputConnection`; Android brokers it; the IME writes to it. That's literally the same pipe Gboard uses. Once enabled, voice-to-type works in every standard text field with zero per-app code.

---

## 4. Session lifecycle

A single dictation, end to end:

```
User                  Keyboard view         WisprImeService       AudioStreamer        TranscriptionClient        Server                Deepgram
 |                          |                       |                  |                          |                    |                    |
 | focus text field         |                       |                  |                          |                    |                    |
 |--Android binds IME------>|                       |                  |                          |                    |                    |
 |                          |--onStartInput-------->| EditorInfoPolicy |                          |                    |                    |
 |                          |                       | builds caps      |                          |                    |                    |
 | tap mic                  |                       |                  |                          |                    |                    |
 |------------------------->|--onMicTapped--------->| state=CONNECTING |                          |                    |                    |
 |                          |                       |--connect-------->|                          |                    |                    |
 |                          |                       |                  |                          |--WS open---------->|                    |
 |                          |                       |                  |                          |<-{type:start}------|                    |
 |                          |                       |--start---------->| open AudioRecord         |                    |--upstream WS open->|
 |                          |                       |                  | thread loops             |                    |                    |
 |                          |                       |                  |--PCM frame-------------->|                    |                    |
 |                          |                       |                  |                          |--binary frame----->|--audio frame------>|
 |                          |                       |<-onWsReady-------|                          |<-{type:ready}------|                    |
 |                          |                       | state=LISTENING  |                          |                    |                    |
 |                          |                       |                  |                          |                    |<-Results(interim)--|
 |                          |                       |<-onPartial-------|                          |<-{type:partial}----|                    |
 |                          |                       | setComposingText | state=STREAMING          |                    |                    |
 |                          |   "hello wor"         |                  |                          |                    |                    |
 | (sees underlined text)   |<- partial render -----|                  |                          |                    |                    |
 | tap mic again            |                       |                  |                          |                    |                    |
 |------------------------->|--onMicTapped--------->| state=FINALIZING |                          |                    |                    |
 |                          |                       |--stop----------->|                          |--{type:stop}------>|--CloseStream------>|
 |                          |                       |                  | stop AudioRecord         |                    |                    |
 |                          |                       |                  |                          |                    |<-Results(is_final)-|
 |                          |                       |<-onFinal---------|                          |<-{type:final}------|                    |
 |                          |                       | batchEdit:       |                          |                    |                    |
 |                          |                       |  setComposingText|                          |                    |                    |
 |                          |                       |  finishComposing |                          |                    |                    |
 |                          |                       | state=IDLE       |                          |                    |                    |
```

Notable code anchors:

- `WisprImeService.onMicTapped` — entry point for the tap-toggle workflow.
- `WisprImeService.onMicHoldStart / onMicHoldEnd(commit)` — push-to-talk variant (hold-drag-away cancels).
- `WisprImeService.startSession` — flips to `CONNECTING`, calls `transcription.connect(...)` and `audio.start()`, arms the 60s session cap.
- `WisprImeService.onFinal` — the batch-edit commit + watchdog cancel + return to `IDLE`.
- `WisprImeService.armFinalizeWatchdog` — 3s hard ceiling so the keyboard never hangs on "Finishing…".

---

## 5. Wire protocol

WebSocket `/v1/stream`. Defined and validated by Zod in `server/src/protocol.ts`.

```
Client -> Server
  text:   {"type":"start","sampleRate":16000,"encoding":"linear16","language":"en-US","punctuate":true}
  binary: <PCM16 LE, mono, 16kHz, ~50ms frames>
  text:   {"type":"stop"}

Server -> Client
  {"type":"ready",  "reqId":"req-..."}
  {"type":"partial","seq":1,"text":"hello wor","ts":1716700000123}
  {"type":"final",  "seq":2,"text":"hello world.","ts":1716700000456}
  {"type":"error",  "code":"bad_request"|"unauthorized"|"upstream"|"rate_limited"|"timeout"|"internal","message":"..."}
```

Rules:

- `seq` is monotonically increasing per session. Both sides reset it on `connect`.
- Clients discard any message with `seq < lastSeen` to defend against out-of-order partials (e.g. Deepgram corrections).
- The server may synthesize an empty `final` if upstream closes during finalize without delivering a transcript — this guarantees the client's `FINALIZING` state always terminates.

Whole-file fallback (separate route): `POST /v1/transcribe` multipart, returns `{ "text": "..." }`. Always uses Deepgram batch regardless of `STT_PROVIDER`.

---

## 6. Threading model

| Thread | Owner | Responsibility | Allocation rules |
|---|---|---|---|
| Main / UI (IME's looper) | Android | All view updates, state transitions, `InputConnection` calls. | Normal. |
| `wispr-audio` (daemon) | `AudioStreamer` | Tight `AudioRecord.read()` loop at `THREAD_PRIORITY_URGENT_AUDIO`. | **Zero allocations in the hot path.** One reused 1600-byte `ByteArray`. |
| OkHttp dispatcher | OkHttp | WS writes, WS callbacks. | OkHttp internals. |

Hops:

- Audio frame → `onFrame` callback on the audio thread → `transcription.sendFrame(...)` → `ByteString.copy` slice → OkHttp queue.
- WS server message → OkHttp dispatcher → `Handler(Looper.getMainLooper()).post { ... }` → main thread → view + `InputConnection`.

Memory rules:

- No allocations per audio frame; one reused `ByteArray`.
- Partials replace each other in the editor via `setComposingText`; only the latest is kept.

---

## 7. State machine

In `WisprImeService.kt`:

```
                 +------------+
   (start)       |            |   onMicTapped (or hold-start)
+--------------->|    IDLE    |---------------------------+
|                |            |                           |
|                +-----+------+                           v
|                      ^                          +--------------+
|                      |                          |  CONNECTING  |
|   final / cleanup    |                          +--------------+
|                      |                                 |
|                      |                       onWsReady |
|                      |                                 v
|                      |                          +--------------+
|                      |                          |   LISTENING  |
|                      |                          +--------------+
|                      |                                 |
|                      |                       onPartial |
|                      |                                 v
|                      |                          +--------------+
|                      |                          |   STREAMING  |
|                      |                          +--------------+
|                      |                                 |
|                      |              onMicTapped / stop |
|                      |                                 v
|                      |                          +--------------+
|                      +--------------------------|  FINALIZING  |
|                                                 +--------------+
|                                                        ^
|                                                        | (3s watchdog
|                                                        |  forces IDLE)
|
| Side states (any -> ERROR / DISABLED)
| - ERROR: any onWsError / onAudioError. Renders error chip with retry.
| - DISABLED: EditorInfoPolicy.micAllowed == false (password / numeric).
```

Out-of-order partials are dropped by the monotonic `seq` check in `TranscriptionClient.handleServerMessage`.

---

## 8. Performance budget

Target: **sub-500 ms to first partial after the user taps the mic.**

| Stage                                       | Budget        |
| ------------------------------------------- | ------------- |
| `AudioRecord` open → first PCM frame        | 20–60 ms      |
| Frame uplink (TLS WS, LTE)                  | 30–80 ms      |
| Server hop → Deepgram                       | ~30 ms        |
| Deepgram first partial (needs ~250ms audio) | 150–300 ms    |
| Server → keyboard partial                   | 30–80 ms      |
| `setComposingText` render in host editor    | < 16 ms       |
| **Total**                                   | **300–550 ms** |

Mitigations baked in:

- **Pre-warmed WebSocket** — handshake happens on `onStartInputView`, before the first mic tap.
- **50ms frames** at 16kHz PCM16 = 3.2KB per frame = ~512 kbps uplink. Smallest practical without inflating WS overhead.
- **Linear16 on the wire** — no Opus encode/decode step on the keyboard process.
- **Reused `ByteArray` buffer** across all `AudioRecord.read()` calls — zero allocations in the hot path.
- **Persistent `ConnectionPool`** in OkHttp saves ~80ms TLS handshake on subsequent sessions.
- **60fps-throttled partial UI updates** via main-thread post.

---

## 9. Security and privacy

- **API key isolation** — Deepgram/Gemini key lives on the server only. The keyboard holds no credential.
- **Release: HTTPS / WSS only** via `android/app/src/main/res/xml/network_security_config.xml`.
- **Debug: cleartext allowed** for `localhost`, `10.0.2.2`, `127.0.0.1`, and `192.168.x.x` ranges via the debug overlay at `android/app/src/debug/res/xml/network_security_config.xml`.
- **No persistence** — audio and transcripts are in-flight only on both ends. Pino redaction list in `server/src/index.ts` includes `text`, `transcript`, `audio`, and the standard `authorization` / `cookie` headers.
- **Password fields disabled** — `EditorInfoPolicy` detects `TYPE_TEXT_VARIATION_PASSWORD` (and its web/numeric variants) and disables the mic with a visible "Voice input disabled for password fields" message.
- **OS mic indicator** is always visible during recording; we never try to suppress it.
- **`BIND_INPUT_METHOD`** permission on the service means only the OS can bind it; no other app can intercept the IME.
- **Origin allowlist** on the WS route (`ALLOWED_ORIGINS` env) — disabled by default for the device, but production deployments can enforce it.

---

## 10. STT provider abstraction

`server/src/stt/index.ts` defines the only interface the WS route knows about:

```ts
export interface SttHandle {
  ready: Promise<void>;
  sendAudio(frame: Buffer): boolean;
  finalize(): void;
  close(): void;
  onTranscript(cb: (t: SttTranscript) => void): void;
  onError(cb: (err: Error) => void): void;
  onClose(cb: (code: number, reason: string) => void): void;
}

export interface SttTranscript {
  text: string;     // cumulative current utterance (not a delta)
  isFinal: boolean;
}
```

Switching providers is `STT_PROVIDER=deepgram|gemini` in `server/.env` + restart. The keyboard wire protocol never changes.

### 10.1 Deepgram (`stt/deepgram.ts`)

- Direct WS to `wss://api.deepgram.com/v1/listen` with `Authorization: Token <key>`.
- Query string: `encoding=linear16`, `sample_rate=16000`, `interim_results=true`, `endpointing=300`, `model=nova-2-general`, `language=en-US`, `smart_format=true`, `channels=1`.
- Maps Deepgram `Results` frames → `SttTranscript`: `text = alternatives[0].transcript`, `isFinal = payload.is_final`.
- `finalize()` sends `{"type":"CloseStream"}`.

### 10.2 Gemini Live (`stt/gemini.ts`)

- Uses `@google/genai` `ai.live.connect(...)`.
- **Must use `responseModalities: [AUDIO]`** — current public Live models (`gemini-3.1-flash-live-preview`, `gemini-2.5-flash-native-audio-*`) reject `TEXT` modality with a 1011 close.
- Transcripts arrive in `serverContent.inputTranscription.text` as deltas. We accumulate them and emit the cumulative text as `partial`, then flip `isFinal:true` on `inputTranscription.finished` or `turnComplete`.
- The model's own audio response is generated but ignored — that burns some output-audio tokens; documented tradeoff.

### 10.3 Adding a new provider

1. Implement `openX(opts: SttOpenOptions): SttHandle` in `server/src/stt/x.ts`.
2. Map its frames to cumulative `{ text, isFinal }`.
3. Add `'x'` to the `STT_PROVIDER` Zod enum in `config.ts`.
4. Add a `case 'x'` branch in `openSttProvider`.

That's it — `wsRoute.ts` is provider-agnostic.

---

## 11. Edge cases handled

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
| User taps space / backspace mid-stream                 | Composing partial is committed, session stops cleanly, then the key fires.     |
| User switches IME via the globe key mid-stream         | `onFinishInput` triggers a clean teardown.                                     |
| Editor focus moves (Gmail subject → body)              | `onFinishInput` then `onStartInput`, new session.                              |
| Rotation / dark mode / locale change                   | `onConfigurationChanged` rebuilds the view; session persists.                  |
| Session exceeds 60s                                    | Auto-stop, commit final, return to idle.                                       |
| Mic stalls (another app captured the device mic)       | Detected via 10 consecutive empty reads, surfaced as "Mic unavailable".        |
| Server unreachable                                     | Error chip with retry; one-tap reconnect.                                      |
| Server rate-limited                                    | "Try again in a moment" surfaced from `error` frame.                           |
| Finalize hang (no `final`, no close, no error)         | 3s `finalizeWatchdog` commits the partial and forces `IDLE`.                   |
| Upstream silently closes during finalize               | Server synthesizes an empty `final` so the client state machine terminates.    |
| `currentInputConnection` null at final time            | Skip insertion, still advance state to `IDLE` so the keyboard doesn't hang.    |

---

## 12. Observability

- **Log tags** (Kotlin, viewable via `npm run adb:logs`):
  - `wispr.ime` — service-level state transitions and lifecycle.
  - `wispr.ws` — WebSocket client failures and unexpected frames.
  - `wispr.audio` — `AudioRecord` errors.
  - `wispr.metrics` — first-partial / session timing, bytes uploaded.
- **Dev HUD** — toggling `Settings → Show latency overlay` writes `dev_overlay=true` into shared prefs; the keyboard renders `first_partial=…ms`, `session=…ms`, `bytes=…`, `state=…` at the bottom.
- **Server logs** — Pino, with `text` / `transcript` / `audio` redacted. `audio_progress` is logged every ~64KB so audio flow is visible in real time.
- **`/healthz`** — surfaces active provider, configured models, and whether each key is present, so health checks verify env loading.

---

## 13. Tradeoff notes

- **WebSocket vs chunked HTTP** — chose WS for true bidirectional partials and lower per-frame overhead. Cost: more code for reconnection.
- **Server proxy vs direct device → Deepgram** — chose proxy to keep the Deepgram key off the device and to make the keyboard contract vendor-agnostic. Cost: one extra hop (~30ms).
- **PCM16 vs Opus** — chose PCM16 for zero encode latency on the battery-sensitive IME process. Cost: ~5x bandwidth (~512 kbps), acceptable on Wi-Fi/LTE for short sessions.
- **Tap-toggle vs hold-to-talk** — chose tap-toggle as the default (less hand fatigue for dictation), long-press is a fallback start trigger.
- **`setComposingText` for partials** — gives the host editor a single atomic replacement on final, preserves the undo stack, and gives the user the native "provisional" underline.
- **Single Deepgram model (Nova-2 general)** — simplest correct choice for a demo; model select is one Settings line away.
- **No on-device fallback** — the keyboard fails closed and surfaces a clear error rather than degrading to a worse model.

---

## 14. Known limitations / next steps

- **Push-to-talk modifier** — currently long-press starts a session like a tap; a true `OnTouch` listener for momentary mode is straightforward.
- **Numeric / spelled-out digit parsing** — disabled in v1 for numeric fields; "one two three" → "123" is a small post-processor.
- **Live waveform** — RMS-driven halo around the mic; we capture levels (`AudioStreamer.rms`) but render only a subtle glow. A real bar visualizer is a polish pass.
- **Smart formatting commands** — "new line", "comma", "period" verbalized — Deepgram's `smart_format` covers many cases but adding our own pre-processor would help.
- **Sentry / structured crash reporting** — the IME has try/catch around the audio loop; full Sentry integration would catch the long tail.
- **Instrumented UI tests** with `UiAutomator` for the IME activation flow.
- **WS reconnect with backoff** — today we surface an error chip with manual retry on disconnect; one transparent reconnect (preserving the user's partial) would lower visible-error rate.
- **Per-app remembered language** — settings is global; per-app would be a `Map<packageName, language>` in prefs.
- **iOS keyboard extension** — out of scope for the Android-only deliverable.

---

## 15. File index (quick reference)

```
.
├── App.tsx                                     # RN entry, navigation stack
├── src/
│   ├── screens/{HomeScreen,SettingsScreen,TestFieldScreen}.tsx
│   ├── setup/{useStatus,PrimaryButton,SetupProgress,StatusCard}.tsx
│   ├── native/KeyboardSetup.ts                 # TS wrapper over the Kotlin bridge module
│   └── theme/tokens.ts
├── android/
│   └── app/src/main/
│       ├── AndroidManifest.xml                 # IME service declaration
│       ├── res/xml/method.xml                  # IME subtypes
│       ├── res/xml/network_security_config.xml # Release: WSS only
│       └── java/com/anonymous/sampleexpoapp/wispr/
│           ├── WisprImeService.kt              # InputMethodService — state machine + InputConnection
│           ├── WisprKeyboardView.kt            # Custom keyboard view (programmatic, no XML)
│           ├── AudioStreamer.kt                # AudioRecord -> PCM16 50ms frames
│           ├── TranscriptionClient.kt          # OkHttp WebSocket client
│           ├── EditorInfoPolicy.kt             # EditorInfo -> KeyboardCapabilities
│           ├── Prefs.kt                        # SharedPreferences("wispr_prefs")
│           ├── KeyboardSetupModule.kt          # RN bridge (isKeyboardEnabled, setConfig, ...)
│           └── KeyboardSetupPackage.kt         # ReactPackage registration
├── server/
│   ├── src/
│   │   ├── index.ts                            # Fastify bootstrap + Pino redaction + /healthz
│   │   ├── wsRoute.ts                          # WS /v1/stream — per-session state machine
│   │   ├── uploadRoute.ts                      # POST /v1/transcribe whole-file fallback
│   │   ├── protocol.ts                         # Zod schemas + ServerMessage union
│   │   ├── config.ts                           # dotenv + Zod env validation
│   │   └── stt/
│   │       ├── index.ts                        # SttHandle interface + provider switch
│   │       ├── deepgram.ts                     # Deepgram streaming
│   │       └── gemini.ts                       # Gemini Live (AUDIO modality workaround)
│   ├── .env.example                            # Env template
│   └── package.json
├── package.json                                # root scripts (setup, server, demo:setup, adb:*)
└── docs/
    ├── ARCHITECTURE.md                         # This file
    └── INTERVIEW_PREP.md                       # Senior mobile interview Q&A on this project
```

---

For interview-style Q&A grounded in this codebase, see [`INTERVIEW_PREP.md`](./INTERVIEW_PREP.md).
