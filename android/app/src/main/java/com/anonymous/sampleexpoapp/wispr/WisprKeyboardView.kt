package com.anonymous.sampleexpoapp.wispr

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.util.AttributeSet
import android.util.TypedValue
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding

/**
 * Programmatic keyboard view — purposely avoids XML so the IME view has zero
 * inflation cost at process cold start.
 */
@SuppressLint("ViewConstructor")
class WisprKeyboardView(
    context: Context,
    attrs: AttributeSet? = null,
) : LinearLayout(context, attrs) {

    interface Callbacks {
        fun onMicTapped()
        fun onMicLongPressStart()
        fun onMicLongPressEnd()
        fun onCancelTapped()
        fun onBackspace()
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
    private val micGlyph: TextView
    private val levelMeter: View
    private val sideRow: LinearLayout
    private val backspaceBtn: TextView
    private val spaceBtn: TextView
    private val enterBtn: TextView
    private val globeBtn: TextView
    private val cancelBtn: TextView
    private val devHud: TextView

    private val basePadLeft = dp(12)
    private val basePadRight = dp(12)
    private val basePadTop = dp(10)
    private val basePadBottom = dp(14)

    init {
        orientation = VERTICAL
        setBackgroundColor(0xFF111418.toInt())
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

        // Mic
        micGlyph =
            TextView(context).apply {
                text = "MIC"
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
                gravity = Gravity.CENTER
            }
        levelMeter =
            View(context).apply {
                background =
                    GradientDrawable().apply {
                        shape = GradientDrawable.OVAL
                        setColor(0x335B6BFF)
                    }
                alpha = 0f
            }

        micButton =
            FrameLayout(context).apply {
                background =
                    GradientDrawable().apply {
                        shape = GradientDrawable.OVAL
                        setColor(0xFF5B6BFF.toInt())
                    }
                addView(
                    levelMeter,
                    FrameLayout.LayoutParams(dp(72), dp(72), Gravity.CENTER),
                )
                addView(
                    micGlyph,
                    FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT,
                    ).apply { gravity = Gravity.CENTER },
                )
                setOnClickListener {
                    performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
                    callbacks?.onMicTapped()
                }
                setOnLongClickListener {
                    callbacks?.onMicLongPressStart()
                    true
                }
            }

        // Cancel button (only visible while listening/streaming)
        cancelBtn =
            buildPillButton("Cancel", 0xFF1F2937.toInt(), 0xFFE5E7EB.toInt()) {
                callbacks?.onCancelTapped()
            }
                .apply { visibility = GONE }

        // Side row: globe / backspace / space / enter
        globeBtn =
            buildPillButton("ABC", 0xFF1F2937.toInt(), 0xFFE5E7EB.toInt()) {
                callbacks?.onGlobe()
            }
        backspaceBtn =
            buildPillButton("⌫", 0xFF1F2937.toInt(), 0xFFE5E7EB.toInt()) {
                callbacks?.onBackspace()
            }
        spaceBtn =
            buildPillButton("space", 0xFF1F2937.toInt(), 0xFFE5E7EB.toInt()) {
                callbacks?.onSpace()
            }
        enterBtn =
            buildPillButton("↵", 0xFF374151.toInt(), 0xFFFFFFFF.toInt()) {
                callbacks?.onEnter()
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
            micButton,
            LayoutParams(dp(88), dp(88)).apply {
                gravity = Gravity.CENTER_HORIZONTAL
                topMargin = dp(2)
                bottomMargin = dp(6)
            },
        )
        addView(cancelBtn, LayoutParams(LayoutParams.WRAP_CONTENT, dp(36)).apply { gravity = Gravity.CENTER_HORIZONTAL; bottomMargin = dp(8) })
        addView(sideRow, LayoutParams(LayoutParams.MATCH_PARENT, dp(48)))
        addView(devHud, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT))

        render(State.IDLE)
    }

    fun setEnterLabel(label: String) {
        enterBtn.text = label
    }

    fun setDevHudVisible(visible: Boolean) {
        devHud.visibility = if (visible) VISIBLE else GONE
    }

    fun updateDevHud(text: String) {
        devHud.text = text
    }

    fun setLevel(rms: Float) {
        // Map RMS to a 0..1 scale, then expand alpha and very gently scale the halo.
        val a = (rms * 1.6f).coerceIn(0f, 0.7f)
        levelMeter.alpha = a
        val scale = 1f + rms * 0.4f
        levelMeter.scaleX = scale
        levelMeter.scaleY = scale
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
        val color =
            when {
                !enabled -> 0xFF3F4451.toInt()
                alt -> 0xFFD97706.toInt()
                active -> 0xFF22C55E.toInt()
                else -> 0xFF5B6BFF.toInt()
            }
        (micButton.background as? GradientDrawable)?.setColor(color)
        micGlyph.text = if (enabled) "MIC" else "—"
    }

    private fun buildPillButton(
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

    private fun lpRow(weight: Float): LayoutParams =
        LayoutParams(0, LayoutParams.MATCH_PARENT, weight).apply {
            marginStart = dp(4)
            marginEnd = dp(4)
        }

    private fun dp(value: Int): Int =
        (value * resources.displayMetrics.density).toInt()
}
