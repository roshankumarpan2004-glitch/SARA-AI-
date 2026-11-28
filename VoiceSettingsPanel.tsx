import { useState } from "react";
import { Mic, MicOff, Pause, Play, Sparkles, Square, Volume2 } from "lucide-react";
import type {
  LanguageMode,
  SpeakingStyle,
  VoicePersona,
  VoiceSettings,
  WakeWordStatus,
} from "../types";

interface VoiceSettingsPanelProps {
  settings: VoiceSettings;
  onChange: (next: VoiceSettings) => void;
  onPreviewVoice: (sampleText: string) => Promise<void>;
  isPreviewLoading: boolean;
  isSpeakingTts: boolean;
  onStopAudio: () => void;
  wakeWordStatus: WakeWordStatus;
  wakeWordPaused: boolean;
  wakeWordError: string | null;
  speechRecognitionSupported: boolean;
  isLiveActive: boolean;
  onToggleWakeWordEnabled: (enabled: boolean) => void;
  onToggleWakeWordPaused: () => void;
  onRetryWakeWord: () => void;
  onManualActivate: () => void;
}

const VOICE_PERSONAS: Array<{
  id: VoicePersona;
  title: string;
  subtitle: string;
  description: string;
}> = [
  {
    id: "Kore",
    title: "Kore — Calm & Warm",
    subtitle: "Default Female Voice",
    description:
      "Gentle, grounded, and clear female voice suited for thoughtful Hindi and English conversation.",
  },
  {
    id: "Zephyr",
    title: "Zephyr — Bright & Friendly",
    subtitle: "Expressive Female Voice",
    description:
      "Lively, approachable, and articulate female voice with warm conversational energy.",
  },
];

const SAMPLE_LINES: Array<{ label: string; text: string }> = [
  {
    label: "Bilingual Greeting",
    text: "नमस्ते! मैं SARA हूँ। आप हिंदी या English में मुझसे आराम से बात कर सकते हैं। बताइए, आज मैं आपकी क्या मदद कर सकती हूँ?",
  },
  {
    label: "Conversational Hindi",
    text: "बिल्कुल, चिंता मत कीजिए। हम आज का पूरा schedule शांति से plan कर लेंगे, ताकि आपका काम आसानी से पूरा हो जाए।",
  },
  {
    label: "Warm English",
    text: "Hi there, I'm SARA. Take your time—whether you want to brainstorm an idea, draft a message, or organize your day, I'm right here to help.",
  },
];

export function VoiceSettingsPanel({
  settings,
  onChange,
  onPreviewVoice,
  isPreviewLoading,
  isSpeakingTts,
  onStopAudio,
  wakeWordStatus,
  wakeWordPaused,
  wakeWordError,
  speechRecognitionSupported,
  isLiveActive,
  onToggleWakeWordEnabled,
  onToggleWakeWordPaused,
  onRetryWakeWord,
  onManualActivate,
}: VoiceSettingsPanelProps) {
  const [customPreviewText, setCustomPreviewText] = useState(
    SAMPLE_LINES[0].text
  );

  const update = <K extends keyof VoiceSettings>(
    key: K,
    value: VoiceSettings[K]
  ) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          SARA Voice Studio
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          Personalize SARA&apos;s female voice persona, conversational Hindi and
          English balance, and speaking rhythm.
        </p>
      </div>

      {/* Female Voice Persona */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#131822]">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          Female Voice Persona
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Both voices use natural studio synthesis tuned for clear Hindi and
          English pronunciation.
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {VOICE_PERSONAS.map((persona) => {
            const active = settings.voiceName === persona.id;
            return (
              <button
                key={persona.id}
                type="button"
                onClick={() => update("voiceName", persona.id)}
                className={`rounded-xl border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
                  active
                    ? "border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/30"
                    : "border-slate-200 bg-slate-50/60 hover:bg-slate-100/80 dark:border-slate-800 dark:bg-slate-900/40 dark:hover:bg-slate-800/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {persona.title}
                  </span>
                  <span
                    className={`text-xs font-medium ${
                      active
                        ? "text-teal-700 dark:text-teal-400"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {active ? "Selected" : persona.subtitle}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {persona.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Language & Speaking Style */}
      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#131822]">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Language Preference
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Choose how SARA responds in voice and text.
          </p>

          <div className="mt-4 flex flex-col gap-2">
            {(
              [
                {
                  id: "bilingual",
                  title: "Bilingual (Hindi & English)",
                  desc: "Mirrors your language naturally and blends Hinglish smoothly.",
                },
                {
                  id: "hindi",
                  title: "Conversational Hindi",
                  desc: "Responds in warm, everyday spoken Hindi.",
                },
                {
                  id: "english",
                  title: "English",
                  desc: "Responds in clear, friendly conversational English.",
                },
              ] as Array<{ id: LanguageMode; title: string; desc: string }>
            ).map((opt) => {
              const active = settings.languageMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update("languageMode", opt.id)}
                  className={`rounded-xl border px-4 py-3 text-left transition-colors ${
                    active
                      ? "border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/30"
                      : "border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {opt.title}
                    </span>
                    {active && (
                      <span className="text-xs font-medium text-teal-700 dark:text-teal-400">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {opt.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#131822]">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Speaking Style & Pacing
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Fine-tune SARA&apos;s tone and playback tempo.
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            {(
              [
                { id: "calm-friendly", label: "Calm & Friendly" },
                { id: "warm-storyteller", label: "Warm & Expressive" },
                { id: "crisp-concise", label: "Crisp & Concise" },
              ] as Array<{ id: SpeakingStyle; label: string }>
            ).map((style) => {
              const active = settings.speakingStyle === style.id;
              return (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => update("speakingStyle", style.id)}
                  className={`min-h-[38px] rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? "bg-teal-700 text-white dark:bg-teal-600"
                      : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {style.label}
                </button>
              );
            })}
          </div>

          <div className="mt-6">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="speech-rate-range"
                className="font-medium text-slate-700 dark:text-slate-300"
              >
                Speech Pace
              </label>
              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                {settings.speechRate.toFixed(2)}x
              </span>
            </div>
            <input
              id="speech-rate-range"
              type="range"
              min={0.85}
              max={1.25}
              step={0.05}
              value={settings.speechRate}
              onChange={(e) => update("speechRate", Number(e.target.value))}
              className="mt-2 w-full accent-teal-700 dark:accent-teal-500"
            />
          </div>

          <div className="mt-5 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <label className="flex cursor-pointer items-center justify-between gap-4">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Auto-speak SARA&apos;s chat replies
              </span>
              <input
                type="checkbox"
                checked={settings.autoSpeak}
                onChange={(e) => update("autoSpeak", e.target.checked)}
                className="h-4 w-4 rounded accent-teal-700"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-4">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Natural human phrasing & warm transitions
              </span>
              <input
                type="checkbox"
                checked={settings.naturalCadence}
                onChange={(e) => update("naturalCadence", e.target.checked)}
                className="h-4 w-4 rounded accent-teal-700"
              />
            </label>
          </div>
        </div>
      </section>

      {/* Wake Word ("SARA" / "Hey SARA") */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#131822]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-xl">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Wake Word (&ldquo;SARA&rdquo; / &ldquo;Hey SARA&rdquo;)
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              When enabled, SARA listens locally using browser speech
              recognition and activates immediately when you say{" "}
              <span className="font-medium text-slate-700 dark:text-slate-300">
                &ldquo;SARA&rdquo;
              </span>
              ,{" "}
              <span className="font-medium text-slate-700 dark:text-slate-300">
                &ldquo;Hey SARA&rdquo;
              </span>
              , or{" "}
              <span className="font-medium text-slate-700 dark:text-slate-300">
                &ldquo;हे सारा&rdquo; / &ldquo;सारा&rdquo;
              </span>
              .
            </p>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-slate-200">
            <input
              type="checkbox"
              disabled={!speechRecognitionSupported}
              checked={settings.wakeWordEnabled}
              onChange={(e) => onToggleWakeWordEnabled(e.target.checked)}
              className="h-4 w-4 rounded accent-teal-700 disabled:opacity-50"
            />
            <span>{settings.wakeWordEnabled ? "Enabled" : "Off"}</span>
          </label>
        </div>

        {!speechRecognitionSupported ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
            <p>
              Browser speech recognition is not supported in this browser, so
              wake-word listening is unavailable. Use manual activation anytime.
            </p>
            <button
              type="button"
              onClick={onManualActivate}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              <Mic className="h-3.5 w-3.5" />
              <span>{isLiveActive ? "End Voice Call" : "Activate SARA Manually"}</span>
            </button>
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="flex items-center gap-2 text-xs">
              {wakeWordStatus === "listening" ? (
                <>
                  <Mic className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span className="font-medium text-teal-800 dark:text-teal-300">
                    Microphone actively listening for &ldquo;SARA&rdquo; or
                    &ldquo;Hey SARA&rdquo;
                  </span>
                </>
              ) : wakeWordStatus === "starting" ? (
                <>
                  <MicOff className="h-4 w-4 text-slate-500" />
                  <span className="text-slate-600 dark:text-slate-400">
                    {wakeWordError || "Starting speech recognition..."}
                  </span>
                </>
              ) : wakeWordStatus === "paused" ? (
                <>
                  <Pause className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  <span className="text-slate-600 dark:text-slate-400">
                    {wakeWordPaused
                      ? "Wake word listening is paused"
                      : "Paused while live voice or audio is active"}
                  </span>
                </>
              ) : wakeWordStatus === "error" ? (
                <>
                  <MicOff className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                  <span className="text-rose-700 dark:text-rose-300">
                    {wakeWordError || "Speech recognition is inactive."}
                  </span>
                </>
              ) : (
                <>
                  <MicOff className="h-4 w-4 text-slate-400" />
                  <span className="text-slate-500 dark:text-slate-400">
                    Wake word microphone is off
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {settings.wakeWordEnabled && (
                <>
                  {wakeWordStatus === "error" ? (
                    <button
                      type="button"
                      onClick={onRetryWakeWord}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 dark:bg-teal-600 dark:hover:bg-teal-500"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Retry</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onToggleWakeWordPaused}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      {wakeWordPaused ? (
                        <>
                          <Play className="h-3.5 w-3.5" />
                          <span>Resume</span>
                        </>
                      ) : (
                        <>
                          <Pause className="h-3.5 w-3.5" />
                          <span>Pause</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleWakeWordEnabled(false)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Square className="h-3.5 w-3.5" />
                    <span>Stop</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={onManualActivate}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-teal-700/30 bg-teal-50/70 px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100/70 whitespace-nowrap shrink-0 dark:border-teal-500/40 dark:bg-teal-950/30 dark:text-teal-300 dark:hover:bg-teal-950/50"
              >
                <Mic className="h-3.5 w-3.5" />
                <span>{isLiveActive ? "End Live Voice" : "Activate Manually"}</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Voice Preview Lab */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#131822]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Preview SARA&apos;s Voice
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Test how SARA sounds in Hindi and English with your current
              settings.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {SAMPLE_LINES.map((sample) => (
              <button
                key={sample.label}
                type="button"
                onClick={() => setCustomPreviewText(sample.text)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>

        <textarea
          rows={3}
          value={customPreviewText}
          onChange={(e) => setCustomPreviewText(e.target.value)}
          placeholder="Type any Hindi or English sentence for SARA to speak..."
          className="mt-4 w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-sm leading-relaxed text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-100"
        />

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Sparkles className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
            Using {settings.voiceName} voice at {settings.speechRate.toFixed(2)}
            x pace
          </span>

          <div className="flex items-center gap-2">
            {isSpeakingTts && (
              <button
                type="button"
                onClick={onStopAudio}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Square className="h-3.5 w-3.5" />
                <span>Stop</span>
              </button>
            )}
            <button
              type="button"
              disabled={isPreviewLoading || !customPreviewText.trim()}
              onClick={() => onPreviewVoice(customPreviewText)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              {isPreviewLoading ? (
                <>
                  <Volume2 className="h-4 w-4" />
                  <span>Generating Voice...</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  <span>Hear SARA Speak</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
