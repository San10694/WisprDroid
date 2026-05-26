package com.anonymous.sampleexpoapp.wispr

import android.animation.ArgbEvaluator
import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.util.AttributeSet
import android.util.TypedValue
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.animation.AccelerateDecelerateInterpolator
import android.view.animation.LinearInterpolator
import android.view.ViewConfiguration
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.annotation.DrawableRes
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding
import com.anonymous.sampleexpoapp.R
import kotlin.math.max

/**
 * Programmatic keyboard view — purposely avoids XML so the IME view has zero
 * inflation cost at process cold start.
 *
 * Visual model:
 *   - Outer ring `levelHalo` (faded accent) and inner ring `levelMeter` (more
 *     visible accent) sit behind the 88dp mic oval inside a non-clipping wrap.
 *     Both rings respond to `setLevel(rms)` with slightly different curves so
 *     the meter feels alive without being noisy.
 *   - Side row uses vector icons (globe, backspace, default-enter), with the
 *     enter pill switching to a text label ("Send" / "Go" / "Search" / "Next" /
 *     "Done") whenever the host editor advertises an IME action.
 */
@SuppressLint("ViewConstructor")
class WisprKeyboardView(
    context: Context,
    attrs: AttributeSet? = null,
) : LinearLayout(context, attrs) {

    interface Callbacks {
        /** Quick tap on the mic — toggles a tap-style session. */
        fun onMicTapped()
        /**
         * Finger has been on the mic past the hold threshold. Begin a
         * push-to-talk session that lasts until [onMicHoldEnd].
         */
        fun onMicHoldStart()
        /**
         * Finger released after a hold. [commit] is false if the user dragged
         * outside the mic before lifting — the session should be cancelled
         * without committing any transcript.
         */
        fun onMicHoldEnd(commit: Boolean)
        fun onCancelTapped()
        fun onBackspace()
        /** Repeat-delete back to the previous whitespace boundary. */
        fun onBackspaceWord()
        fun onSpace()
        fun onEnter()
        fun onGlobe()
        fun onOpenAppRequested()
        fun onRetry()
    }

    enum class State { IDLE, NO_PERMISSION, CONNECTING, LISTENING, STREAMING, FINALIZING, ERROR, DISABLED }

    var callbacks: Callbacks? = null

    private val statusLabel: TextView
    private val statusSubtitle: TextView
    private val micButton: View
    private val micGlyph: ImageView
    private val levelMeter: View
    private val levelHalo: View
    // Two phase-offset ripple rings that pulse outward whenever the mic is in
    // LISTENING/STREAMING. They sit at the bottom of the micWrap z-order so the
    // mic oval is always painted on top.
    private val ripple1: View
    private val ripple2: View
    private val sideRow: LinearLayout
    private val backspaceBtn: View
    private val spaceBtn: TextView
    private val enterBtn: FrameLayout
    private val enterIcon: ImageView
    private val enterLabel: TextView
    private val globeBtn: View
    private val cancelBtn: TextView
    private val devHud: TextView

    private val basePadLeft = dp(12)
    private val basePadRight = dp(12)
    private val basePadTop = dp(10)
    private val basePadBottom = dp(14)

    // Tracks the mic oval's current color so we can crossfade smoothly between
    // states (idle/active/disabled/alt) instead of hard-swapping.
    private var currentMicColor: Int = COLOR_MIC_IDLE
    private var micColorAnimator: ValueAnimator? = null

    // Looping "listening" animations. Active only while the mic is in
    // LISTENING/STREAMING so we don't burn the Choreographer when hidden.
    private var breathAnimator: ValueAnimator? = null
    private var rippleAnimator: ValueAnimator? = null
    private var isListeningActive: Boolean = false

    // Push-to-talk gesture state. Distinguishes a quick tap from a hold;
    // tracks drag-away-to-cancel within a hold.
    private var micPointerDown = false
    private var micIsHolding = false
    private var micHoldCancelled = false

    init {
        orientation = VERTICAL
        setBackgroundColor(0xFF111418.toInt())
        // Ripples can scale past the 112dp micWrap; let them paint into the
        // surrounding LinearLayout area instead of being hard-clipped.
        clipChildren = false
        clipToPadding = false
        // Ensure the IME view doesn't slip under the gesture-nav bar or the
        // system IME control overlay on edge-to-edge Android. We listen for
        // window insets and apply the bottom system-bar inset as extra padding.
        fitsSystemWindows = false
        setPadding(basePadLeft, basePadTop, basePadRight, basePadBottom)
        ViewCompat.setOnApplyWindowInsetsListener(this) { v, insets ->
            val bars =
                insets.getInsets(
                    WindowInsetsCompat.Type.systemBars() or
                        WindowInsetsCompat.Type.displayCutout() or
                        WindowInsetsCompat.Type.ime() or
                        WindowInsetsCompat.Type.navigationBars()
                )
            v.updatePadding(
                left = basePadLeft + bars.left,
                right = basePadRight + bars.right,
                bottom = basePadBottom + bars.bottom,
            )
            insets
        }
        // Some devices (Samsung One UI, esp. with gesture nav) don't auto-dispatch
        // window insets to IME views; request explicitly on attach.
        addOnAttachStateChangeListener(
            object : OnAttachStateChangeListener {
                override fun onViewAttachedToWindow(v: View) {
                    ViewCompat.requestApplyInsets(v)
                }
                override fun onViewDetachedFromWindow(v: View) = Unit
            },
        )

        // Status row
        statusLabel =
            TextView(context).apply {
                text = "Tap to dictate"
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                gravity = Gravity.CENTER
                setPadding(0, 0, 0, dp(2))
            }
        statusSubtitle =
            TextView(context).apply {
                text = ""
                setTextColor(0xFF9AA0A6.toInt())
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
                gravity = Gravity.CENTER
                setPadding(0, 0, 0, dp(8))
            }

        // Mic icon — real vector, tinted white.
        micGlyph =
            ImageView(context).apply {
                setImageResource(R.drawable.ic_mic)
                imageTintList = ColorStateList.valueOf(Color.WHITE)
                scaleType = ImageView.ScaleType.FIT_CENTER
            }

        // Inner level ring (existing).
        levelMeter =
            View(context).apply {
                background =
                    GradientDrawable().apply {
                        shape = GradientDrawable.OVAL
                        setColor(0x4D5B6BFF)
                    }
                alpha = 0f
            }

        // Outer halo ring — bigger, much more transparent — extends past the
        // mic oval for a softer aura. Sits behind everything in `micWrap`.
        levelHalo =
            View(context).apply {
                background =
                    GradientDrawable().apply {
                        shape = GradientDrawable.OVAL
                        setColor(0x1A5B6BFF)
                    }
                alpha = 0f
            }

        // Stroked ring drawables for the two emanating ripples. Stroked (not
        // filled) so the rings read as expanding waves rather than blobs;
        // white reads cleanly against the dark keyboard background and over
        // the green active mic color.
        ripple1 =
            View(context).apply {
                background =
                    GradientDrawable().apply {
                        shape = GradientDrawable.OVAL
                        setColor(Color.TRANSPARENT)
                        setStroke(dp(2), 0xFFFFFFFF.toInt())
                    }
                alpha = 0f
            }
        ripple2 =
            View(context).apply {
                background =
                    GradientDrawable().apply {
                        shape = GradientDrawable.OVAL
                        setColor(Color.TRANSPARENT)
                        setStroke(dp(2), 0xFFFFFFFF.toInt())
                    }
                alpha = 0f
            }

        val holdRunnable =
            Runnable {
                if (!micPointerDown) return@Runnable
                micIsHolding = true
                micHoldCancelled = false
                micButton.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
                callbacks?.onMicHoldStart()
            }

        micButton =
            FrameLayout(context).apply {
                background =
                    GradientDrawable().apply {
                        shape = GradientDrawable.OVAL
                        setColor(COLOR_MIC_IDLE)
                    }
                addView(
                    levelMeter,
                    FrameLayout.LayoutParams(dp(76), dp(76), Gravity.CENTER),
                )
                addView(
                    micGlyph,
                    FrameLayout.LayoutParams(dp(36), dp(36), Gravity.CENTER),
                )
                isClickable = true
                contentDescription = "Dictation microphone"
                // Accessibility fallback. Talkback triggers performClick(); our
                // touch listener consumes direct-touch events so this never
                // fires from a finger.
                setOnClickListener {
                    performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
                    callbacks?.onMicTapped()
                }
                setOnTouchListener { v, ev ->
                    when (ev.actionMasked) {
                        MotionEvent.ACTION_DOWN -> {
                            micPointerDown = true
                            micIsHolding = false
                            micHoldCancelled = false
                            v.isPressed = true
                            postDelayed(holdRunnable, MIC_HOLD_THRESHOLD_MS)
                            true
                        }
                        MotionEvent.ACTION_MOVE -> {
                            if (micIsHolding) {
                                val slop =
                                    ViewConfiguration.get(context).scaledTouchSlop
                                val inside =
                                    ev.x >= -slop &&
                                        ev.x <= v.width.toFloat() + slop &&
                                        ev.y >= -slop &&
                                        ev.y <= v.height.toFloat() + slop
                                if (!inside && !micHoldCancelled) {
                                    micHoldCancelled = true
                                    micGlyph.alpha = 0.4f
                                } else if (inside && micHoldCancelled) {
                                    micHoldCancelled = false
                                    micGlyph.alpha = 1f
                                }
                            }
                            true
                        }
                        MotionEvent.ACTION_UP -> {
                            micPointerDown = false
                            v.isPressed = false
                            removeCallbacks(holdRunnable)
                            if (micIsHolding) {
                                micGlyph.alpha = 1f
                                callbacks?.onMicHoldEnd(!micHoldCancelled)
                            } else {
                                v.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
                                callbacks?.onMicTapped()
                            }
                            micIsHolding = false
                            micHoldCancelled = false
                            true
                        }
                        MotionEvent.ACTION_CANCEL -> {
                            micPointerDown = false
                            v.isPressed = false
                            removeCallbacks(holdRunnable)
                            if (micIsHolding) {
                                micGlyph.alpha = 1f
                                callbacks?.onMicHoldEnd(false)
                            }
                            micIsHolding = false
                            micHoldCancelled = false
                            true
                        }
                        else -> false
                    }
                }
            }

        // Wrap mic + halo in a non-clipping FrameLayout so the outer halo can
        // visually exceed the 88dp button bounds.
        val micWrap =
            FrameLayout(context).apply {
                clipChildren = false
                clipToPadding = false
                // Ripples first — bottom of z-order — so the mic oval and
                // halo always paint on top of them as they expand outward.
                addView(
                    ripple1,
                    FrameLayout.LayoutParams(dp(88), dp(88), Gravity.CENTER),
                )
                addView(
                    ripple2,
                    FrameLayout.LayoutParams(dp(88), dp(88), Gravity.CENTER),
                )
                addView(
                    levelHalo,
                    FrameLayout.LayoutParams(dp(112), dp(112), Gravity.CENTER),
                )
                addView(
                    micButton,
                    FrameLayout.LayoutParams(dp(88), dp(88), Gravity.CENTER),
                )
            }

        // Cancel button (only visible while listening/streaming)
        cancelBtn =
            buildPillTextButton("Cancel", 0xFF1F2937.toInt(), 0xFFE5E7EB.toInt()) {
                callbacks?.onCancelTapped()
            }
                .apply { visibility = GONE }

        // Side row: globe / backspace / space / enter
        globeBtn =
            buildPillIconButton(
                iconRes = R.drawable.ic_globe,
                contentDesc = "Switch keyboard",
                bg = 0xFF1F2937.toInt(),
                tint = 0xFFE5E7EB.toInt(),
            ) {
                callbacks?.onGlobe()
            }
        backspaceBtn =
            buildPillIconButton(
                iconRes = R.drawable.ic_backspace,
                contentDesc = "Backspace",
                bg = 0xFF1F2937.toInt(),
                tint = 0xFFE5E7EB.toInt(),
            ) {
                // Accessibility / Talkback path. Direct-touch interactions are
                // routed through the hold-repeat touch listener below.
                callbacks?.onBackspace()
            }
        attachHoldRepeat(
            view = backspaceBtn,
            onTap = { callbacks?.onBackspace() },
            onRepeat = { callbacks?.onBackspace() },
            onWordRepeat = { callbacks?.onBackspaceWord() },
        )
        spaceBtn =
            buildPillTextButton("space", 0xFF1F2937.toInt(), 0xFFE5E7EB.toInt()) {
                callbacks?.onSpace()
            }

        // Enter button is a switcher: icon by default (no IME action advertised),
        // text label ("Send", "Go", ...) when EditorInfoPolicy provides one.
        enterIcon =
            ImageView(context).apply {
                setImageResource(R.drawable.ic_keyboard_return)
                imageTintList = ColorStateList.valueOf(0xFFFFFFFF.toInt())
                scaleType = ImageView.ScaleType.FIT_CENTER
            }
        enterLabel =
            TextView(context).apply {
                text = ""
                setTextColor(0xFFFFFFFF.toInt())
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                gravity = Gravity.CENTER
                visibility = GONE
            }
        enterBtn =
            FrameLayout(context).apply {
                background =
                    GradientDrawable().apply {
                        shape = GradientDrawable.RECTANGLE
                        cornerRadius = dp(10).toFloat()
                        setColor(0xFF374151.toInt())
                    }
                setPadding(dp(8), dp(8), dp(8), dp(8))
                contentDescription = "Enter"
                addView(
                    enterIcon,
                    FrameLayout.LayoutParams(dp(22), dp(22), Gravity.CENTER),
                )
                addView(
                    enterLabel,
                    FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.WRAP_CONTENT,
                        FrameLayout.LayoutParams.WRAP_CONTENT,
                        Gravity.CENTER,
                    ),
                )
                setOnClickListener {
                    performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
                    callbacks?.onEnter()
                }
            }

        sideRow =
            LinearLayout(context).apply {
                orientation = HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                addView(globeBtn, lpRow(weight = 1f))
                addView(backspaceBtn, lpRow(weight = 1f))
                addView(spaceBtn, lpRow(weight = 2f))
                addView(enterBtn, lpRow(weight = 1f))
            }

        devHud =
            TextView(context).apply {
                setTextColor(0xFF9AA0A6.toInt())
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 10f)
                gravity = Gravity.CENTER
                setPadding(0, dp(6), 0, 0)
                visibility = GONE
            }

        addView(statusLabel)
        addView(statusSubtitle)
        addView(
            micWrap,
            LayoutParams(dp(112), dp(112)).apply {
                gravity = Gravity.CENTER_HORIZONTAL
                topMargin = dp(6)
                bottomMargin = dp(10)
            },
        )
        addView(
            cancelBtn,
            LayoutParams(LayoutParams.WRAP_CONTENT, dp(36)).apply {
                gravity = Gravity.CENTER_HORIZONTAL
                bottomMargin = dp(8)
            },
        )
        addView(sideRow, LayoutParams(LayoutParams.MATCH_PARENT, dp(48)))
        addView(devHud, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT))

        render(State.IDLE)
    }

    /**
     * Override the status subtitle after a `render(...)` call. Useful for
     * context-specific hints (e.g. push-to-talk's "Release to send"). The
     * next `render(...)` will reset it back to the state's default.
     */
    fun setStatusSubtitle(text: String) {
        statusSubtitle.text = text
    }

    fun setEnterLabel(label: String) {
        // Default state ("↵" or empty) shows the icon; any real action label
        // ("Send", "Go", "Search", "Next", "Done") switches to text.
        val isDefault = label.isEmpty() || label == "↵"
        enterIcon.visibility = if (isDefault) VISIBLE else GONE
        enterLabel.visibility = if (isDefault) GONE else VISIBLE
        if (!isDefault) {
            enterLabel.text = label
            enterBtn.contentDescription = label
        } else {
            enterBtn.contentDescription = "Enter"
        }
    }

    fun setDevHudVisible(visible: Boolean) {
        devHud.visibility = if (visible) VISIBLE else GONE
    }

    fun updateDevHud(text: String) {
        devHud.text = text
    }

    fun setLevel(rms: Float) {
        // Inner ring: stronger response, brighter alpha. While listening we
        // floor the alpha to a small idle-glow so the meter doesn't snap on
        // hard from invisible on the first audio frame.
        val innerAlphaFromRms = (rms * 1.6f).coerceIn(0f, 0.7f)
        val innerAlpha =
            if (isListeningActive) max(BASE_LISTEN_GLOW_ALPHA, innerAlphaFromRms)
            else innerAlphaFromRms
        levelMeter.alpha = innerAlpha
        val innerScale = 1f + rms * 0.4f
        levelMeter.scaleX = innerScale
        levelMeter.scaleY = innerScale

        // Outer halo: slower, softer — gives the meter a sense of depth without
        // doubling the visual noise.
        val outerAlpha = (rms * 1.1f).coerceIn(0f, 0.45f)
        levelHalo.alpha = outerAlpha
        val outerScale = 1f + rms * 0.18f
        levelHalo.scaleX = outerScale
        levelHalo.scaleY = outerScale
    }

    fun render(state: State, errorText: String? = null) {
        when (state) {
            State.IDLE -> {
                statusLabel.text = "Tap to dictate"
                statusSubtitle.text = "Long-press for push-to-talk"
                setMicVisualEnabled(true)
                cancelBtn.visibility = GONE
                setLevel(0f)
            }
            State.NO_PERMISSION -> {
                statusLabel.text = "Microphone permission needed"
                statusSubtitle.text = "Tap to open the WisprDroid app"
                setMicVisualEnabled(false, alt = true)
                cancelBtn.visibility = GONE
                setLevel(0f)
            }
            State.CONNECTING -> {
                statusLabel.text = "Connecting…"
                statusSubtitle.text = ""
                setMicVisualEnabled(true)
                cancelBtn.visibility = VISIBLE
                setLevel(0f)
            }
            State.LISTENING -> {
                statusLabel.text = "Listening"
                statusSubtitle.text = "Tap mic to stop"
                setMicVisualEnabled(true, active = true)
                cancelBtn.visibility = VISIBLE
            }
            State.STREAMING -> {
                statusLabel.text = "Transcribing"
                statusSubtitle.text = ""
                setMicVisualEnabled(true, active = true)
                cancelBtn.visibility = VISIBLE
            }
            State.FINALIZING -> {
                statusLabel.text = "Finishing…"
                statusSubtitle.text = ""
                setMicVisualEnabled(true)
                cancelBtn.visibility = GONE
                setLevel(0f)
            }
            State.ERROR -> {
                statusLabel.text = errorText ?: "Something went wrong"
                statusSubtitle.text = "Tap mic to retry"
                setMicVisualEnabled(true)
                cancelBtn.visibility = GONE
                setLevel(0f)
            }
            State.DISABLED -> {
                statusLabel.text = errorText ?: "Voice unavailable here"
                statusSubtitle.text = ""
                setMicVisualEnabled(false)
                cancelBtn.visibility = GONE
                setLevel(0f)
            }
        }
    }

    private fun setMicVisualEnabled(enabled: Boolean, active: Boolean = false, alt: Boolean = false) {
        micButton.isEnabled = enabled
        val targetColor =
            when {
                !enabled && alt -> COLOR_MIC_ALT
                !enabled -> COLOR_MIC_DISABLED
                active -> COLOR_MIC_ACTIVE
                else -> COLOR_MIC_IDLE
            }
        animateMicColor(targetColor)
        micGlyph.setImageResource(
            if (enabled) R.drawable.ic_mic else R.drawable.ic_mic_off,
        )
        // Looping "alive" animations only run while we're actively listening.
        if (active) startListeningAnimations() else stopListeningAnimations()
    }

    private fun startListeningAnimations() {
        if (isListeningActive) return
        isListeningActive = true

        // Breathing pulse: the mic oval scales 1.00 → 1.05 with a synced
        // alpha breath on the glyph. REVERSE keeps the cycle symmetric.
        breathAnimator?.cancel()
        breathAnimator =
            ValueAnimator.ofFloat(0f, 1f).apply {
                duration = BREATH_DURATION_MS
                repeatCount = ValueAnimator.INFINITE
                repeatMode = ValueAnimator.REVERSE
                interpolator = AccelerateDecelerateInterpolator()
                addUpdateListener { va ->
                    val t = va.animatedValue as Float
                    val scale = 1f + 0.05f * t
                    micButton.scaleX = scale
                    micButton.scaleY = scale
                    micGlyph.alpha = 0.85f + 0.15f * t
                }
                start()
            }

        // Ripples: a single linear 0..1 animator drives BOTH rings — ripple2
        // is phase-offset by 0.5 so there's always one ring in flight while
        // the other resets. The reset is invisible because the ring is fully
        // faded at t=1.
        rippleAnimator?.cancel()
        rippleAnimator =
            ValueAnimator.ofFloat(0f, 1f).apply {
                duration = RIPPLE_DURATION_MS
                repeatCount = ValueAnimator.INFINITE
                interpolator = LinearInterpolator()
                addUpdateListener { va ->
                    val t = va.animatedValue as Float
                    applyRipple(ripple1, t)
                    applyRipple(ripple2, (t + 0.5f) % 1f)
                }
                start()
            }
    }

    private fun stopListeningAnimations() {
        if (!isListeningActive && breathAnimator == null && rippleAnimator == null) return
        isListeningActive = false
        breathAnimator?.cancel()
        breathAnimator = null
        rippleAnimator?.cancel()
        rippleAnimator = null
        micButton.scaleX = 1f
        micButton.scaleY = 1f
        micGlyph.alpha = 1f
        ripple1.alpha = 0f
        ripple1.scaleX = 1f
        ripple1.scaleY = 1f
        ripple2.alpha = 0f
        ripple2.scaleX = 1f
        ripple2.scaleY = 1f
    }

    private fun applyRipple(view: View, t: Float) {
        // Scale 1.0 → 1.7 while fading alpha 0.55 → 0 linearly. Looks like
        // a wave emanating outward from the mic edge.
        val scale = 1f + 0.7f * t
        view.scaleX = scale
        view.scaleY = scale
        view.alpha = (0.55f * (1f - t)).coerceIn(0f, 0.55f)
    }

    override fun onDetachedFromWindow() {
        // Don't leak the Choreographer loop when the IME hides; ValueAnimator
        // keeps ticking until explicitly cancelled.
        stopListeningAnimations()
        micColorAnimator?.cancel()
        micColorAnimator = null
        super.onDetachedFromWindow()
    }

    private fun animateMicColor(targetColor: Int) {
        if (targetColor == currentMicColor) return
        micColorAnimator?.cancel()
        val drawable = micButton.background as? GradientDrawable ?: return
        val animator =
            ValueAnimator.ofObject(ArgbEvaluator(), currentMicColor, targetColor).apply {
                duration = 150L
                interpolator = AccelerateDecelerateInterpolator()
                addUpdateListener { va ->
                    val c = va.animatedValue as Int
                    drawable.setColor(c)
                }
            }
        currentMicColor = targetColor
        micColorAnimator = animator
        animator.start()
    }

    private fun buildPillTextButton(
        label: String,
        bg: Int,
        fg: Int,
        onClick: () -> Unit,
    ): TextView {
        val tv =
            TextView(context).apply {
                text = label
                setTextColor(fg)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                gravity = Gravity.CENTER
                background =
                    GradientDrawable().apply {
                        shape = GradientDrawable.RECTANGLE
                        cornerRadius = dp(10).toFloat()
                        setColor(bg)
                    }
                setPadding(dp(8), dp(8), dp(8), dp(8))
                setOnClickListener {
                    performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
                    onClick()
                }
            }
        return tv
    }

    private fun buildPillIconButton(
        @DrawableRes iconRes: Int,
        contentDesc: String,
        bg: Int,
        tint: Int,
        onClick: () -> Unit,
    ): View {
        val container =
            FrameLayout(context).apply {
                background =
                    GradientDrawable().apply {
                        shape = GradientDrawable.RECTANGLE
                        cornerRadius = dp(10).toFloat()
                        setColor(bg)
                    }
                setPadding(dp(8), dp(8), dp(8), dp(8))
                contentDescription = contentDesc
                setOnClickListener {
                    performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
                    onClick()
                }
            }
        val icon =
            ImageView(context).apply {
                setImageResource(iconRes)
                imageTintList = ColorStateList.valueOf(tint)
                scaleType = ImageView.ScaleType.FIT_CENTER
            }
        container.addView(
            icon,
            FrameLayout.LayoutParams(dp(22), dp(22), Gravity.CENTER),
        )
        return container
    }

    /**
     * Wire a view so it behaves like the system default backspace: a quick
     * tap fires `onTap` once; holding the finger repeats `onRepeat` every
     * 50ms after a 400ms initial delay; after ~1.5s of repeats it accelerates
     * to `onWordRepeat` every 120ms (word-delete). Cleanly cancels on
     * release / pointer cancel.
     */
    @SuppressLint("ClickableViewAccessibility")
    private fun attachHoldRepeat(
        view: View,
        onTap: () -> Unit,
        onRepeat: () -> Unit,
        onWordRepeat: () -> Unit,
    ) {
        val state = HoldRepeatState()
        val tick =
            object : Runnable {
                override fun run() {
                    if (!state.down) return
                    if (state.charsDeleted < BACKSPACE_CHAR_REPEATS_BEFORE_WORD) {
                        onRepeat()
                        state.charsDeleted++
                        view.postDelayed(this, BACKSPACE_CHAR_INTERVAL_MS)
                    } else {
                        if (!state.hapticOnWord) {
                            view.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
                            state.hapticOnWord = true
                        }
                        onWordRepeat()
                        view.postDelayed(this, BACKSPACE_WORD_INTERVAL_MS)
                    }
                }
            }
        view.setOnTouchListener { v, ev ->
            when (ev.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    state.down = true
                    state.charsDeleted = 0
                    state.hapticOnWord = false
                    v.isPressed = true
                    v.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
                    onTap()
                    view.postDelayed(tick, BACKSPACE_INITIAL_DELAY_MS)
                    true
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    state.down = false
                    v.isPressed = false
                    view.removeCallbacks(tick)
                    true
                }
                else -> false
            }
        }
    }

    private class HoldRepeatState {
        var down = false
        var charsDeleted = 0
        var hapticOnWord = false
    }

    private fun lpRow(weight: Float): LayoutParams =
        LayoutParams(0, LayoutParams.MATCH_PARENT, weight).apply {
            marginStart = dp(4)
            marginEnd = dp(4)
        }

    private fun dp(value: Int): Int =
        (value * resources.displayMetrics.density).toInt()

    companion object {
        private const val COLOR_MIC_IDLE = 0xFF5B6BFF.toInt()
        private const val COLOR_MIC_ACTIVE = 0xFF22C55E.toInt()
        private const val COLOR_MIC_ALT = 0xFFD97706.toInt()
        private const val COLOR_MIC_DISABLED = 0xFF3F4451.toInt()
        // Hold longer than this in ms to enter push-to-talk; shorter is a tap.
        private const val MIC_HOLD_THRESHOLD_MS = 300L
        // Listening-state animation tuning. Slow and gentle so the keyboard
        // feels alive without being distracting.
        private const val BREATH_DURATION_MS = 1300L
        private const val RIPPLE_DURATION_MS = 1400L
        private const val BASE_LISTEN_GLOW_ALPHA = 0.12f
        // Backspace hold-repeat tuning. Matches the system default's feel:
        // a brief pause after the initial tap, then char-delete at 20 cps,
        // then accelerate to word-delete after ~1.5s of continuous hold.
        private const val BACKSPACE_INITIAL_DELAY_MS = 400L
        private const val BACKSPACE_CHAR_INTERVAL_MS = 50L
        private const val BACKSPACE_CHAR_REPEATS_BEFORE_WORD = 30
        private const val BACKSPACE_WORD_INTERVAL_MS = 120L
    }
}
