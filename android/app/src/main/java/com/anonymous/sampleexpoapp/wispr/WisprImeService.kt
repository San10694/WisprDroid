package com.anonymous.sampleexpoapp.wispr

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.inputmethodservice.InputMethodService
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import android.view.KeyEvent
import android.view.View
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import androidx.core.content.ContextCompat

/**
 * WisprDroid InputMethodService.
 *
 * Responsibilities:
 *   - Render the keyboard view.
 *   - Manage the session state machine (Idle -> Connecting -> Listening -> Streaming -> Finalizing).
 *   - Pre-warm the WS connection on onStartInputView so the user's first tap is fast.
 *   - Insert partials via setComposingText and finals via commitText.
 *   - Honor EditorInfo for capitalization, punctuation, send action, and password fields.
 */
class WisprImeService : InputMethodService(), WisprKeyboardView.Callbacks {

    companion object {
        private const val TAG = "wispr.ime"
        private const val METRICS_TAG = "wispr.metrics"
        private const val MAX_SESSION_MS = 60_000L
    }

    private enum class State { IDLE, CONNECTING, LISTENING, STREAMING, FINALIZING, ERROR, DISABLED }

    private var view: WisprKeyboardView? = null
    private var capabilities: KeyboardCapabilities =
        KeyboardCapabilities(true, null, Capitalization.SENTENCES, true, EditorInfo.IME_ACTION_UNSPECIFIED, null)
    private var state: State = State.IDLE
        set(value) {
            field = value
            renderForCurrentState()
        }

    private val mainHandler = Handler(Looper.getMainLooper())
    private val audio =
        AudioStreamer(
            onFrame = ::onAudioFrame,
            onLevel = { level -> mainHandler.post { view?.setLevel(level) } },
            onError = { code -> mainHandler.post { onAudioError(code) } },
        )

    private val transcription =
        TranscriptionClient(
            object : TranscriptionClient.Listener {
                override fun onReady() {
                    mainHandler.post { onWsReady() }
                }

                override fun onPartial(seq: Int, text: String) {
                    mainHandler.post { onPartial(text) }
                }

                override fun onFinal(seq: Int, text: String) {
                    mainHandler.post { onFinal(text) }
                }

                override fun onError(code: String, message: String) {
                    mainHandler.post { onWsError(code, message) }
                }

                override fun onClosed(code: Int, reason: String) {
                    mainHandler.post { onWsClosed(code, reason) }
                }
            },
        )

    // Latency instrumentation
    private var micOpenAt: Long = 0L
    private var firstFrameAt: Long = 0L
    private var firstPartialAt: Long = 0L
    private var lastAudioAt: Long = 0L
    private var bytesUploaded: Long = 0L

    // Composing region state — the partial currently shown in the editor.
    private var composing: String = ""
    private var sessionCapKickoff: Runnable? = null

    override fun onCreateInputView(): View {
        val v = WisprKeyboardView(this)
        v.callbacks = this
        v.setDevHudVisible(Prefs.devOverlay(this))
        view = v
        return v
    }

    override fun onStartInput(info: EditorInfo?, restarting: Boolean) {
        super.onStartInput(info, restarting)
        capabilities = EditorInfoPolicy.compute(info)

        view?.setEnterLabel(capabilities.sendActionLabel ?: "↵")

        if (!capabilities.micAllowed) {
            state = State.DISABLED
            view?.render(WisprKeyboardView.State.DISABLED, capabilities.micDisabledReason)
            return
        }

        if (!restarting) {
            // Reset session state.
            cleanupSession(commitInFlight = false)
            state = State.IDLE
        }
    }

    override fun onStartInputView(info: EditorInfo?, restarting: Boolean) {
        super.onStartInputView(info, restarting)
        renderForCurrentState()
    }

    override fun onFinishInput() {
        cleanupSession(commitInFlight = true)
        super.onFinishInput()
    }

    override fun onDestroy() {
        cleanupSession(commitInFlight = false)
        super.onDestroy()
    }

    // ------------ Keyboard callbacks ------------

    override fun onMicTapped() {
        when (state) {
            State.IDLE, State.ERROR -> {
                if (!hasMicPermission()) {
                    state = State.ERROR
                    view?.render(WisprKeyboardView.State.NO_PERMISSION)
                    return
                }
                if (!capabilities.micAllowed) return
                startSession()
            }
            State.LISTENING, State.STREAMING, State.CONNECTING -> {
                state = State.FINALIZING
                stopSession(cancel = false)
            }
            State.FINALIZING, State.DISABLED -> {
                // ignore
            }
        }
    }

    override fun onMicLongPressStart() {
        // For v1 we keep tap-toggle semantics. Long-press still triggers start;
        // a future push-to-talk mode would stop on release.
        if (state == State.IDLE) onMicTapped()
    }

    override fun onMicLongPressEnd() {
        // no-op in tap-toggle mode
    }

    override fun onCancelTapped() {
        if (state == State.LISTENING || state == State.STREAMING || state == State.CONNECTING) {
            val ic = currentInputConnection
            ic?.finishComposingText()
            composing = ""
            cleanupSession(commitInFlight = false)
            state = State.IDLE
        }
    }

    override fun onBackspace() {
        // If we have a pending partial, treat backspace as "commit partial then delete one char".
        if (composing.isNotEmpty()) {
            currentInputConnection?.finishComposingText()
            composing = ""
            stopSession(cancel = false)
        }
        sendDownUp(KeyEvent.KEYCODE_DEL)
    }

    override fun onSpace() {
        if (composing.isNotEmpty()) {
            currentInputConnection?.finishComposingText()
            composing = ""
            stopSession(cancel = false)
        }
        currentInputConnection?.commitText(" ", 1)
    }

    override fun onEnter() {
        if (composing.isNotEmpty()) {
            currentInputConnection?.finishComposingText()
            composing = ""
            stopSession(cancel = false)
        }
        val actionId = capabilities.sendActionId
        when (actionId) {
            EditorInfo.IME_ACTION_SEND,
            EditorInfo.IME_ACTION_GO,
            EditorInfo.IME_ACTION_SEARCH,
            EditorInfo.IME_ACTION_NEXT,
            EditorInfo.IME_ACTION_DONE -> {
                currentInputConnection?.performEditorAction(actionId)
            }
            else -> {
                sendDownUp(KeyEvent.KEYCODE_ENTER)
            }
        }
    }

    override fun onGlobe() {
        val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
        imm?.showInputMethodPicker()
    }

    override fun onOpenAppRequested() {
        val intent =
            packageManager.getLaunchIntentForPackage(packageName)?.apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }
        if (intent != null) startActivity(intent)
    }

    override fun onRetry() {
        if (state == State.ERROR) onMicTapped()
    }

    // ------------ Session orchestration ------------

    private fun startSession() {
        micOpenAt = SystemClock.elapsedRealtime()
        firstFrameAt = 0L
        firstPartialAt = 0L
        bytesUploaded = 0L
        composing = ""

        state = State.CONNECTING
        val serverUrl = Prefs.serverUrl(this)
        val language = Prefs.language(this)
        transcription.connect(serverUrl, language, capabilities.allowPunctuation)

        if (!audio.start()) {
            // onError will arrive via the audio callback; transition handled there.
            return
        }

        // Hard cap session length.
        sessionCapKickoff =
            Runnable {
                if (state == State.LISTENING || state == State.STREAMING || state == State.CONNECTING) {
                    state = State.FINALIZING
                    stopSession(cancel = false)
                    view?.render(WisprKeyboardView.State.FINALIZING)
                }
            }
                .also { mainHandler.postDelayed(it, MAX_SESSION_MS) }
    }

    private fun stopSession(cancel: Boolean) {
        audio.stop()
        if (!cancel) {
            transcription.sendStop()
        } else {
            transcription.close()
        }
        sessionCapKickoff?.let { mainHandler.removeCallbacks(it) }
        sessionCapKickoff = null
    }

    private fun cleanupSession(commitInFlight: Boolean) {
        audio.stop()
        if (commitInFlight && composing.isNotEmpty()) {
            currentInputConnection?.finishComposingText()
            composing = ""
        }
        transcription.close()
        sessionCapKickoff?.let { mainHandler.removeCallbacks(it) }
        sessionCapKickoff = null
    }

    // ------------ Audio + WS callbacks ------------

    private fun onAudioFrame(frame: ByteArray, length: Int) {
        // This is the audio thread. OkHttp dispatches the WS write internally.
        if (firstFrameAt == 0L) firstFrameAt = SystemClock.elapsedRealtime()
        lastAudioAt = firstFrameAt
        bytesUploaded += length
        transcription.sendFrame(frame, length)
    }

    private fun onAudioError(code: String) {
        Log.w(TAG, "audio error: $code")
        when (code) {
            "mic_permission_denied" -> {
                state = State.ERROR
                view?.render(WisprKeyboardView.State.NO_PERMISSION)
            }
            else -> {
                state = State.ERROR
                view?.render(WisprKeyboardView.State.ERROR, "Mic unavailable")
            }
        }
        transcription.close()
    }

    private fun onWsReady() {
        if (state == State.CONNECTING) state = State.LISTENING
    }

    private fun onPartial(rawText: String) {
        if (firstPartialAt == 0L) {
            firstPartialAt = SystemClock.elapsedRealtime()
            Log.d(
                METRICS_TAG,
                "first_partial_ms=${firstPartialAt - micOpenAt} first_frame_ms=${firstFrameAt - micOpenAt}",
            )
        }
        if (state == State.LISTENING) state = State.STREAMING
        val text = postProcess(rawText)
        composing = text
        currentInputConnection?.setComposingText(text, 1)
        updateDevHud()
    }

    private fun onFinal(rawText: String) {
        val text = postProcess(rawText)
        val ic = currentInputConnection ?: return
        ic.finishComposingText()
        if (text.isNotEmpty()) {
            // Append a trailing space if there's likely more dictation; users can backspace if not.
            ic.commitText(if (capabilities.allowPunctuation) "$text " else text, 1)
        }
        composing = ""
        val now = SystemClock.elapsedRealtime()
        Log.d(METRICS_TAG, "final_after_last_audio_ms=${now - lastAudioAt} session_ms=${now - micOpenAt} bytes=$bytesUploaded")

        // Auto-send on final for chat-style fields.
        if (Prefs.autoSendOnFinal(this) && capabilities.sendActionId == EditorInfo.IME_ACTION_SEND) {
            ic.performEditorAction(EditorInfo.IME_ACTION_SEND)
        }

        // Session has ended cleanly.
        state = State.IDLE
        updateDevHud()
    }

    private fun onWsError(code: String, message: String) {
        Log.w(TAG, "ws error: $code $message")
        val display =
            when (code) {
                "network", "bad_url" -> "No connection to server"
                "unauthorized" -> "Server auth error"
                "upstream" -> "Transcription unavailable"
                "rate_limited" -> "Try again in a moment"
                else -> "Something went wrong"
            }
        state = State.ERROR
        view?.render(WisprKeyboardView.State.ERROR, display)
        audio.stop()
    }

    private fun onWsClosed(code: Int, reason: String) {
        if (state == State.STREAMING || state == State.LISTENING || state == State.CONNECTING) {
            state = State.ERROR
            view?.render(WisprKeyboardView.State.ERROR, "Disconnected")
        }
        audio.stop()
    }

    // ------------ Rendering ------------

    private fun renderForCurrentState() {
        val v = view ?: return
        when (state) {
            State.IDLE -> v.render(WisprKeyboardView.State.IDLE)
            State.CONNECTING -> v.render(WisprKeyboardView.State.CONNECTING)
            State.LISTENING -> v.render(WisprKeyboardView.State.LISTENING)
            State.STREAMING -> v.render(WisprKeyboardView.State.STREAMING)
            State.FINALIZING -> v.render(WisprKeyboardView.State.FINALIZING)
            State.ERROR -> v.render(WisprKeyboardView.State.ERROR)
            State.DISABLED -> v.render(WisprKeyboardView.State.DISABLED, capabilities.micDisabledReason)
        }
        updateDevHud()
    }

    private fun updateDevHud() {
        if (!Prefs.devOverlay(this)) return
        val now = SystemClock.elapsedRealtime()
        val firstPartialMs = if (firstPartialAt > 0) firstPartialAt - micOpenAt else null
        val sessionMs = if (micOpenAt > 0) now - micOpenAt else null
        val parts =
            buildList {
                if (firstPartialMs != null) add("first_partial=${firstPartialMs}ms")
                if (sessionMs != null) add("session=${sessionMs}ms")
                add("bytes=${bytesUploaded}")
                add("state=$state")
            }
        view?.updateDevHud(parts.joinToString("  "))
    }

    // ------------ Helpers ------------

    private fun postProcess(text: String): String {
        val withCaps = EditorInfoPolicy.applyCapitalization(text, capabilities.capitalization)
        return EditorInfoPolicy.applyPunctuation(withCaps, capabilities.allowPunctuation)
    }

    private fun hasMicPermission(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED

    private fun sendDownUp(keyCode: Int) {
        val ic = currentInputConnection ?: return
        val now = SystemClock.uptimeMillis()
        ic.sendKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_DOWN, keyCode, 0))
        ic.sendKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_UP, keyCode, 0))
    }

    @Suppress("unused")
    private fun appSettingsIntent(): Intent =
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
            data = Uri.fromParts("package", packageName, null)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK
        }
}
