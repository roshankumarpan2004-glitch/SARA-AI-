import { ArrowRight } from "lucide-react";

interface CapabilitiesViewProps {
  onTryPrompt: (prompt: string) => void;
}

const CAPABILITY_CARDS = [
  {
    title: "01. Bilingual Hindi & English Conversation",
    description:
      "Speak or type in natural English, conversational Hindi, or smooth Hinglish. SARA understands context and replies like an attentive, thoughtful human companion.",
    prompt: "नमस्ते SARA! मुझे आज के काम के लिए एक calm morning plan बनाने में मदद करो।",
    cta: "Try in Hindi & English",
  },
  {
    title: "02. Real-Time Live Female Voice",
    description:
      "Start a low-latency voice conversation anytime. SARA speaks in a clear, warm female voice and lets you interrupt naturally mid-sentence just like a real call.",
    prompt: "Hi SARA, let's practice a confident 1-minute self-introduction for an interview.",
    cta: "Start Practice Prompt",
  },
  {
    title: "03. Reminders, Notes & Focus Timers",
    description:
      "Simply tell SARA what you need to remember or focus on. She saves reminders, captures quick notes, and starts countdown timers right inside your workspace.",
    prompt: "Remind me to review the project slides at 5 PM, and start a 20 minute focus timer.",
    cta: "Try Workspace Action",
  },
  {
    title: "04. Calm Writing, Summaries & Translation",
    description:
      "Draft polite emails, translate Hindi messages into crisp English or vice versa, and break down complex topics into simple, calm explanations.",
    prompt: "Please draft a warm, polite follow-up message in English and also give me a Hindi version.",
    cta: "Try Writing Prompt",
  },
  {
    title: "05. Smart Vision & Camera Intelligence",
    description:
      "Upload a photo or capture one with your camera (after granting permission). SARA identifies objects, machines, tools, and everyday items, explains them in clear Hindi or English, and answers follow-up questions.",
    prompt: "मैं तुम्हें कैमरे से या फोटो अपलोड करके कोई मशीन या चीज़ कैसे दिखाऊँ?",
    cta: "Ask About Smart Vision",
  },
];

export function CapabilitiesView({ onTryPrompt }: CapabilitiesViewProps) {
  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          What SARA Can Help You With
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          Designed to feel natural, calm, and genuinely useful—whether you
          prefer speaking aloud in real time or chatting across Hindi and
          English.
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {CAPABILITY_CARDS.map((card) => (
          <article
            key={card.title}
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#131822]"
          >
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                {card.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {card.description}
              </p>
              <p className="mt-4 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700 dark:bg-slate-900/70 dark:text-slate-300">
                &ldquo;{card.prompt}&rdquo;
              </p>
            </div>

            <div className="mt-5">
              <button
                type="button"
                onClick={() => onTryPrompt(card.prompt)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 transition-colors hover:text-teal-800 whitespace-nowrap shrink-0 dark:text-teal-400 dark:hover:text-teal-300"
              >
                <span>{card.cta}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
