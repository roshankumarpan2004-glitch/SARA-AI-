import { useState } from "react";
import { Loader2, Mic, MicOff, Pause, PhoneOff, Play, Square, Volume2, Waves } from "lucide-react";
import type { LiveStatus, VoiceSettings, WakeWordStatus } from "../types";

interface VoiceOrbProps {
  liveStatus: LiveStatus;
  isSpeakingTts: boolean;
  audioLevel: number;
  isMicMuted: boolean;
  liveInputTranscript: string;
  liveOutputTranscript: string;
  liveError: string | null;
  settings: VoiceSettings;
  wakeWordStatus: WakeWordStatus;
  wakeWordPaused: boolean;
  wakeWordError: string | null;
  wakeAckText: string | null;
  onToggleLive: () => void;
  onToggleMute: () => void;
  onStopTts: () => void;
  onToggleWakeWordPaused: () => void;
  onStopWakeWord: () => void;
  onRetryWakeWord: () => void;
}

const BAR_WEIGHTS = [0.35, 0.58, 0.82, 1.0, 0.88, 0.65, 0.42];

export function VoiceOrb({
  liveStatus,
  isSpeakingTts,
  audioLevel,
  isMicMuted,
  liveInputTranscript,
  liveOutputTranscript,
  liveError,
  settings,
  wakeWordStatus,
  wakeWordPaused,
  wakeWordError,
  wakeAckText,
  onToggleLive,
  onToggleMute,
  onStopTts,
  onToggleWakeWordPaused,
  onStopWakeWord,
  onRetryWakeWord,
}: VoiceOrbProps) {
  const [imgError, setImgError] = useState(false);

  const isLiveActive =
    liveStatus === "connecting" ||
    liveStatus === "listening" ||
    liveStatus === "speaking";

  const statusLabel =
    liveStatus === "connecting"
      ? "Connecting voice session..."
      : liveStatus === "listening"
        ? isMicMuted
          ? "Microphone muted"
          : "Listening to you"
        : liveStatus === "speaking" || isSpeakingTts
          ? "SARA is speaking"
          : liveStatus === "error"
            ? "Voice connection paused"
            : wakeWordStatus === "listening"
              ? 'Listening for "SARA" / "Hey SARA"'
              : wakeWordStatus === "starting"
                ? "Starting wake-word mic..."
                : wakeWordStatus === "paused"
                  ? "Wake word paused"
                  : wakeWordStatus === "error"
                    ? "Wake-word mic inactive"
                    : "Ready when you are";

  const activeLevel =
    liveStatus === "speaking" || isSpeakingTts || liveStatus === "listening"
      ? Math.max(0.14, audioLevel)
      : 0.06;

  const languageLabel =
    settings.languageMode === "hindi"
      ? "Conversational Hindi"
      : settings.languageMode === "english"
        ? "English"
        : "Hindi & English";

  return (
    <section
      aria-label="SARA Voice Presence"
      className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#131822]"
    >
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Voice Presence
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {settings.voiceName} · {languageLabel}
          </p>
        </div>
        <span className="text-xs font-medium text-teal-700 dark:text-teal-400">
          {statusLabel}
        </span>
      </div>

      {/* Calm acoustic emblem & resonance bars */}
      <div className="my-6 flex flex-col items-center">
        <div className="relative flex h-40 w-40 items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-full border border-teal-600/20 transition-transform duration-150 dark:border-teal-400/20"
            style={{
              transform: `scale(${1 + activeLevel * 0.14})`,
              opacity: isLiveActive || isSpeakingTts ? 0.9 : 0.45,
            }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-3 rounded-full border border-teal-600/30 transition-transform duration-150 dark:border-teal-400/30"
            style={{
              transform: `scale(${1 + activeLevel * 0.08})`,
              opacity: isLiveActive || isSpeakingTts ? 0.95 : 0.5,
            }}
          />

          <div className="relative h-28 w-28 overflow-hidden rounded-full border border-slate-200 bg-slate-100 shadow-sm dark:border-slate-700 dark:bg-slate-800">
            {!imgError ? (
              <img
                src="/src/assets/images/sara_emblem_1795459629848.jpg"
                alt="SARA acoustic resonance sculpture"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-teal-50 to-slate-100 text-teal-700 dark:from-teal-950 dark:to-slate-900 dark:text-teal-300">
                <Waves className="h-8 w-8" />
                <span className="mt-1 font-display text-xs font-semibold">
                  SARA
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Live audio amplitude bars */}
        <div
          aria-hidden="true"
          className="mt-4 flex h-7 items-center justify-center gap-1.5"
        >
          {BAR_WEIGHTS.map((weight, idx) => {
            const heightPx = Math.round(6 + activeLevel * weight * 22);
            return (
              <span
                key={idx}
                className={`w-1 rounded-full transition-transform duration-100 ${
                  isLiveActive || isSpeakingTts
                    ? "bg-teal-600 dark:bg-teal-400"
                    : "bg-slate-300 dark:bg-slate-700"
                }`}
                style={{
                  height: "24px",
                  transform: `scaleY(${Math.max(0.22, heightPx / 24)})`,
                }}
              />
            );
          })}
        </div>
      </div>

      {/* Live conversation controls */}
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={onToggleLive}
          className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
            isLiveActive
              ? "bg-rose-600 text-white hover:bg-rose-700"
              : "bg-teal-700 text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
          }`}
        >
          {isLiveActive ? (
            <>
              <PhoneOff className="h-4 w-4" />
              <span>End Voice Call</span>
            </>
          ) : (
            <>
              <Mic className="h-4 w-4" />
              <span>Start Live Voice</span>
            </>
          )}
        </button>

        {isLiveActive && (
          <button
            type="button"
            onClick={onToggleMute}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {isMicMuted ? (
              <>
                <MicOff className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                <span>Unmute</span>
              </>
            ) : (
              <>
                <Mic className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                <span>Mute</span>
              </>
            )}
          </button>
        )}

        {isSpeakingTts && !isLiveActive && (
          <button
            type="button"
            onClick={onStopTts}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Volume2 className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            <span>Stop Audio</span>
          </button>
        )}
      </div>

      {/* Wake acknowledgment or Live transcription or helpful hint */}
      {wakeAckText && (
        <p
          role="status"
          className="mt-4 rounded-xl border border-teal-200 bg-teal-50/80 px-3.5 py-2 text-center text-xs font-medium text-teal-900 dark:border-teal-800/70 dark:bg-teal-950/40 dark:text-teal-200"
        >
          {wakeAckText}
        </p>
      )}

      {liveError ? (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs leading-relaxed text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300"
        >
          {liveError}
        </p>
      ) : isLiveActive && (liveInputTranscript || liveOutputTranscript) ? (
        <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-xs dark:border-slate-800">
          {liveInputTranscript && (
            <p className="text-slate-600 dark:text-slate-300">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                You:{" "}
              </span>
              {liveInputTranscript}
            </p>
          )}
          {liveOutputTranscript && (
            <p className="text-teal-800 dark:text-teal-300">
              <span className="font-semibold">SARA: </span>
              {liveOutputTranscript}
            </p>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-2.5">
          {settings.wakeWordEnabled && !isLiveActive && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900/50">
              <span className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                {wakeWordStatus === "listening" ? (
                  <>
                    <Mic className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                    <span>Listening: &ldquo;SARA&rdquo; / &ldquo;Hey SARA&rdquo;</span>
                  </>
                ) : wakeWordStatus === "starting" ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-500" />
                    <span>
                      {wakeWordError || "Starting wake-word microphone..."}
                    </span>
                  </>
                ) : wakeWordStatus === "error" ? (
                  <>
                    <MicOff className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                    <span className="text-rose-700 dark:text-rose-300">
                      {wakeWordError || "Wake-word microphone is inactive"}
                    </span>
                  </>
                ) : wakeWordStatus === "unsupported" ? (
                  <>
                    <MicOff className="h-3.5 w-3.5 text-slate-400" />
                    <span>Wake word unavailable in this browser</span>
                  </>
                ) : (
                  <>
                    <Pause className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                    <span>
                      {wakeWordPaused
                        ? "Wake word paused"
                        : "Wake word paused while SARA is active"}
                    </span>
                  </>
                )}
              </span>

              <div className="flex items-center gap-1.5">
                {wakeWordStatus === "error" ? (
                  <button
                    type="button"
                    onClick={onRetryWakeWord}
                    className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-2 py-1 text-[11px] font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 dark:bg-teal-600"
                  >
                    <Play className="h-3 w-3" />
                    <span>Retry</span>
                  </button>
                ) : wakeWordStatus !== "unsupported" ? (
                  <button
                    type="button"
                    onClick={onToggleWakeWordPaused}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    {wakeWordPaused ? (
                      <>
                        <Play className="h-3 w-3" />
                        <span>Resume</span>
                      </>
                    ) : (
                      <>
                        <Pause className="h-3 w-3" />
                        <span>Pause</span>
                      </>
                    )}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={onStopWakeWord}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Square className="h-3 w-3" />
                  <span>Stop</span>
                </button>
              </div>
            </div>
          )}

          <p className="text-center text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Speak naturally in Hindi, English, or Hinglish. SARA listens and
            responds calmly in real time.
          </p>
        </div>
      )}
    </section>
  );
}
