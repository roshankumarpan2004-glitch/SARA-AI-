export interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

export interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

interface WindowWithSpeechRecognition extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

export function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as WindowWithSpeechRecognition;
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

const ENGLISH_SARA = "(?:sara|sarah|saara|saraah|sahara)";
const HINDI_SARA = "(?:सारा|सैरा|सेरा|सरा|शारा|सहरा)";
const ANY_SARA = `(?:${ENGLISH_SARA}|${HINDI_SARA})`;

const WAKE_WORD_PATTERNS: RegExp[] = [
  // Prefixed English/Hinglish: "Hey SARA", "Hi SARA", "Ok SARA", "He Sara", "Hello SARA"
  new RegExp(
    `(?:^|[\\s,.;:!?])(?:hey|he|hi|hello|ok|okay|yo)[\\s,]+${ANY_SARA}(?:[\\s,.;:!?।]+(.*))?$`,
    "i"
  ),
  // Prefixed Hindi Devanagari: "हे सारा", "हाय सारा", "ओके सारा", "सुनो सारा", "ए सारा"
  new RegExp(
    `(?:^|[\\s,.;:!?।])(?:हे|हाय|ए|ओके|सुनो|अरे)[\\s,]*${ANY_SARA}(?:[\\s,.;:!?।]+(.*))?$`,
    "i"
  ),
  // Standalone "SARA" or "सारा" at start of utterance or after sentence boundary
  new RegExp(
    `(?:^|[.?!।]\\s*)${ANY_SARA}(?:[\\s,.;:!?।]+(.*))?$`,
    "i"
  ),
];

export interface WakeWordMatchResult {
  matched: boolean;
  remainder: string;
}

export function matchesWakeWord(rawTranscript: string): WakeWordMatchResult {
  const normalized = rawTranscript.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return { matched: false, remainder: "" };
  }

  for (const pattern of WAKE_WORD_PATTERNS) {
    const match = pattern.exec(normalized);
    if (match) {
      const remainder = (match[1] ?? "")
        .replace(/^[\s,.;:!?।-]+/, "")
        .trim();
      return { matched: true, remainder };
    }
  }

  return { matched: false, remainder: "" };
}

export interface RecognitionWakeCandidate {
  matched: boolean;
  isFinal: boolean;
  remainder: string;
  transcript: string;
  resultIndex: number;
}

/**
 * Inspects new/updated SpeechRecognition results and returns the best wake-word match.
 * Prefers matches with a trailing command or final status over bare partial hits.
 */
export function findWakeWordInRecognitionEvent(
  event: SpeechRecognitionEventLike,
  processedFinalUntilIndex = -1
): RecognitionWakeCandidate | null {
  const startIdx = Math.max(0, event.resultIndex ?? 0);
  let bestCandidate: RecognitionWakeCandidate | null = null;

  for (let i = startIdx; i < event.results.length; i++) {
    const result = event.results[i];
    if (!result) continue;
    if (result.isFinal && i <= processedFinalUntilIndex) {
      continue;
    }

    for (let altIdx = 0; altIdx < result.length; altIdx++) {
      const transcript = result[altIdx]?.transcript ?? "";
      const { matched, remainder } = matchesWakeWord(transcript);
      if (!matched) continue;

      const candidate: RecognitionWakeCandidate = {
        matched: true,
        isFinal: Boolean(result.isFinal),
        remainder,
        transcript,
        resultIndex: i,
      };

      if (candidate.isFinal) {
        return candidate;
      }

      if (
        !bestCandidate ||
        candidate.remainder.length > bestCandidate.remainder.length
      ) {
        bestCandidate = candidate;
      }
    }
  }

  return bestCandidate;
}
