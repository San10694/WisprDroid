package com.anonymous.sampleexpoapp.wispr

import android.text.InputType
import android.view.inputmethod.EditorInfo

/**
 * Policy that translates the host editor's EditorInfo into our keyboard's behavior.
 *
 * The host editor is always the source of truth: it tells us whether voice input
 * is allowed, how to capitalize, whether to add punctuation, and what the enter
 * key should do. We never assume.
 */
enum class Capitalization { NONE, SENTENCES, WORDS, CHARACTERS }

data class KeyboardCapabilities(
    val micAllowed: Boolean,
    val micDisabledReason: String?,
    val capitalization: Capitalization,
    val allowPunctuation: Boolean,
    val sendActionId: Int,
    val sendActionLabel: String?,
)

object EditorInfoPolicy {
    fun compute(info: EditorInfo?): KeyboardCapabilities {
        if (info == null) {
            return KeyboardCapabilities(
                micAllowed = true,
                micDisabledReason = null,
                capitalization = Capitalization.SENTENCES,
                allowPunctuation = true,
                sendActionId = EditorInfo.IME_ACTION_UNSPECIFIED,
                sendActionLabel = null,
            )
        }

        val cls = info.inputType and InputType.TYPE_MASK_CLASS
        val variation = info.inputType and InputType.TYPE_MASK_VARIATION
        val flags = info.inputType and InputType.TYPE_MASK_FLAGS

        val isPassword =
            (cls == InputType.TYPE_CLASS_TEXT &&
                (variation == InputType.TYPE_TEXT_VARIATION_PASSWORD ||
                    variation == InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD ||
                    variation == InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD)) ||
                (cls == InputType.TYPE_CLASS_NUMBER &&
                    variation == InputType.TYPE_NUMBER_VARIATION_PASSWORD)

        if (isPassword) {
            return KeyboardCapabilities(
                micAllowed = false,
                micDisabledReason = "Voice input disabled for password fields",
                capitalization = Capitalization.NONE,
                allowPunctuation = false,
                sendActionId = info.imeOptions and EditorInfo.IME_MASK_ACTION,
                sendActionLabel = null,
            )
        }

        // Numeric / phone fields — disable voice in v1 (spelled-out digit parsing is a follow-up).
        if (cls == InputType.TYPE_CLASS_NUMBER || cls == InputType.TYPE_CLASS_PHONE) {
            return KeyboardCapabilities(
                micAllowed = false,
                micDisabledReason = "Use number keys for this field",
                capitalization = Capitalization.NONE,
                allowPunctuation = false,
                sendActionId = info.imeOptions and EditorInfo.IME_MASK_ACTION,
                sendActionLabel = null,
            )
        }

        val isUrlOrEmail =
            cls == InputType.TYPE_CLASS_TEXT &&
                (variation == InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS ||
                    variation == InputType.TYPE_TEXT_VARIATION_WEB_EMAIL_ADDRESS ||
                    variation == InputType.TYPE_TEXT_VARIATION_URI)

        val capitalization =
            when {
                flags and InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS != 0 -> Capitalization.CHARACTERS
                flags and InputType.TYPE_TEXT_FLAG_CAP_WORDS != 0 -> Capitalization.WORDS
                flags and InputType.TYPE_TEXT_FLAG_CAP_SENTENCES != 0 -> Capitalization.SENTENCES
                else -> Capitalization.NONE
            }

        val sendActionId = info.imeOptions and EditorInfo.IME_MASK_ACTION
        val sendActionLabel = labelForAction(sendActionId)

        return KeyboardCapabilities(
            micAllowed = true,
            micDisabledReason = null,
            capitalization = capitalization,
            allowPunctuation = !isUrlOrEmail,
            sendActionId = sendActionId,
            sendActionLabel = sendActionLabel,
        )
    }

    private fun labelForAction(actionId: Int): String? =
        when (actionId) {
            EditorInfo.IME_ACTION_SEND -> "Send"
            EditorInfo.IME_ACTION_GO -> "Go"
            EditorInfo.IME_ACTION_SEARCH -> "Search"
            EditorInfo.IME_ACTION_NEXT -> "Next"
            EditorInfo.IME_ACTION_DONE -> "Done"
            else -> null
        }

    fun applyCapitalization(text: String, capitalization: Capitalization): String {
        if (text.isEmpty()) return text
        return when (capitalization) {
            Capitalization.NONE -> text
            Capitalization.CHARACTERS -> text.uppercase()
            Capitalization.WORDS ->
                text.split(' ').joinToString(" ") { w ->
                    if (w.isEmpty()) w else w.replaceFirstChar { it.titlecase() }
                }
            Capitalization.SENTENCES -> capitalizeSentences(text)
        }
    }

    private fun capitalizeSentences(text: String): String {
        val sb = StringBuilder(text.length)
        var capitalizeNext = true
        for (ch in text) {
            if (capitalizeNext && ch.isLetter()) {
                sb.append(ch.uppercaseChar())
                capitalizeNext = false
            } else {
                sb.append(ch)
                if (ch == '.' || ch == '!' || ch == '?') capitalizeNext = true
                else if (!ch.isWhitespace()) capitalizeNext = false
            }
        }
        return sb.toString()
    }

    fun applyPunctuation(text: String, allow: Boolean): String =
        if (allow) text else text.replace(Regex("[.,!?;:]"), "")
}
