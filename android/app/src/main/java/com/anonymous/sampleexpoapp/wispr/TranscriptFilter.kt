package com.anonymous.sampleexpoapp.wispr

/**
 * Strips filler words, disfluencies, greetings, and soft openers from
 * transcripts before they're inserted into the host editor.
 *
 * Stripping scope is "anywhere in the utterance" per spec — not just at
 * sentence start. Punctuation on the surviving portion is preserved.
 *
 * Categories:
 *   - Disfluencies — non-lexical sounds (um, uh, oh, hmm, mhm, huh, …).
 *   - Phatic phrases — discourse fillers (you know, i mean, kind of, …).
 *   - Greetings — vocatives (hello, hi, hey, howdy, hiya, yo, …).
 *   - Soft openers — leading "well,"/"so,"/"actually,"/… These are stripped
 *     ONLY at the very start of the utterance to avoid clobbering meaningful
 *     uses elsewhere ("well done", "so what", "right answer").
 *
 * The filter is safe to run on every partial — patterns are compiled once
 * and substitutions are O(n) over the transcript length.
 *
 * Examples:
 *   "Oh, Hello, what is the weather today?" -> "what is the weather today?"
 *   "I went, um, to the store"              -> "I went to the store"
 *   "Hello."                                -> ""
 *   "Well, what time is it?"                -> "what time is it?"
 */
object TranscriptFilter {

    // Multi-word entries MUST appear before their single-word constituents in
    // the alternation so the engine prefers the longest match (regex
    // alternation in Java/Kotlin is left-most, not longest).
    private val EVERYWHERE_TOKENS: List<String> =
        listOf(
            // Phatic phrases (multi-word).
            "like i said",
            "you know",
            "i mean",
            "kind of",
            "sort of",
            "you see",
            "i guess",
            // Greeting compounds.
            "hello there",
            "hi there",
            "hey there",
            // Greetings (single word).
            "hello",
            "howdy",
            "hiya",
            "yo",
            "hi",
            "hey",
            // Disfluencies — longest variant first within each family so the
            // alternation matches greedily (e.g. "umm" before "um").
            "umm",
            "um",
            "uhm",
            "uhh",
            "uh-huh",
            "uh-uh",
            "uh",
            "ahh",
            "ah",
            "ohh",
            "oh",
            "err",
            "er",
            "ehh",
            "eh",
            "hmmm",
            "hmm",
            "mhmm",
            "mhm",
            "huh",
        )

    // Soft openers — only stripped at the very start of the utterance and
    // require a trailing comma. The comma requirement is what keeps mid-
    // sentence uses safe ("I went well done" stays untouched).
    private val LEADING_OPENERS: List<String> =
        listOf(
            "well",
            "so",
            "actually",
            "basically",
            "literally",
            "honestly",
            "okay",
            "ok",
            "right",
            "alright",
            "anyway",
        )

    // Capture groups frame the optional surrounding comma so the replacer can
    // decide how to splice the result (drop one or both commas). Word
    // boundaries (\b) keep us from matching inside larger words like
    // "hum"/"oar"/"huge".
    private val EVERYWHERE_PATTERN: Regex = run {
        val alt = EVERYWHERE_TOKENS.joinToString(separator = "|") { Regex.escape(it) }
        Regex("(,\\s*)?\\b(?:$alt)\\b(\\s*,)?", RegexOption.IGNORE_CASE)
    }

    private val LEADING_PATTERN: Regex = run {
        val alt = LEADING_OPENERS.joinToString(separator = "|") { Regex.escape(it) }
        Regex("^\\s*(?:$alt)\\s*,\\s*", RegexOption.IGNORE_CASE)
    }

    private val DOUBLED_COMMA: Regex = Regex(",(?:\\s*,)+")
    private val SPACE_BEFORE_PUNCT: Regex = Regex("\\s+([,.!?;:])")
    private val LEADING_PUNCT: Regex = Regex("^[\\s,;:!?.]+")
    private val WHITESPACE: Regex = Regex("\\s+")

    fun clean(text: String): String {
        if (text.isEmpty()) return text

        // 1) Strip a leading soft opener ("Well, …" / "So, …").
        var s = LEADING_PATTERN.replace(text, "")

        // 2) Strip fillers / greetings ANYWHERE, being smart about commas:
        //    - filler between commas    -> collapse to single space (parenthetical erased).
        //    - filler with one comma    -> drop comma + filler.
        //    - bare filler              -> replace with space (collapsed later).
        s =
            EVERYWHERE_PATTERN.replace(s) { match ->
                val pre = match.groupValues[1]
                val post = match.groupValues[2]
                when {
                    pre.isNotEmpty() && post.isNotEmpty() -> " "
                    pre.isNotEmpty() || post.isNotEmpty() -> ""
                    else -> " "
                }
            }

        // 3) Stripping a leading greeting may have exposed a soft opener
        //    underneath ("Oh, well, what is …" -> "well, what is …"). Run
        //    the leading pass once more.
        s = LEADING_PATTERN.replace(s, "")

        // 4) Punctuation / whitespace tidy-up.
        s = DOUBLED_COMMA.replace(s, ",")
        s = SPACE_BEFORE_PUNCT.replace(s, "$1")
        s = LEADING_PUNCT.replace(s, "")
        s = WHITESPACE.replace(s, " ")
        return s.trim()
    }
}
