import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  AlertCircle,
  Bell,
  BellOff,
  BellRing,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  ImagePlus,
  Loader2,
  Mic,
  MicOff,
  Moon,
  Pause,
  Play,
  Plus,
  Send,
  SlidersHorizontal,
  Square,
  Sun,
  Volume2,
  Waves,
  X,
} from "lucide-react";
import { AppLauncherPanel } from "./components/AppLauncherPanel";
import { CapabilitiesView } from "./components/CapabilitiesView";
import { TasksNotesPanel } from "./components/TasksNotesPanel";
import { VisionCameraModal } from "./components/VisionCameraModal";
import { VoiceOrb } from "./components/VoiceOrb";
import { VoiceSettingsPanel } from "./components/VoiceSettingsPanel";
import type {
  AssistantAction,
  ChatMessage,
  FocusTimer,
  LanguageMode,
  LiveStatus,
  MemoryCategory,
  MemoryItem,
  NoteItem,
  PhoneControlPayload,
  ReminderItem,
  VisionImagePayload,
  VoiceSettings,
  WakeWordStatus,
  WebSearchData,
  WorkspaceView,
} from "./types";
import {
  attemptAppLaunch,
  executeConfirmedPhoneControl,
  getLaunchableAppById,
  getPhoneControlEnvironment,
  parsePhoneControlCommand,
  sanitizePhoneActionUrl,
  type AppLaunchOutcome,
  type LaunchableApp,
} from "./utils/appLauncher";
import {
  buildDefaultVisionPrompt,
  looksLikeVisionQuestion,
  persistMessagesSafely,
  processImageFileForVision,
  requestsSpokenVisionReply,
  validateVisionImageInput,
} from "./utils/vision";
import {
  SaraAudioPlayer,
  blobToBase64,
  computeRmsLevel,
  float32ToPcm16Base64,
  pcm16Base64ToFloat32,
  playWakeChime,
} from "./utils/audio";
import {
  forgetMatchingMemory,
  isSensitiveMemoryContent,
  upsertMemoryItem,
} from "./utils/memory";
import {
  buildScheduledReminderFields,
  classifyReminderTiming,
  findDueUnnotifiedReminders,
  formatLocalDateIso,
  formatLocalTime24,
  getBrowserNotificationStatus,
  normalizeReminderItem,
  sortRemindersForPlanner,
  type BrowserNotificationCapability,
} from "./utils/reminders";
import {
  isConnectivityFailureMessage,
  mergeWebSearchData,
  normalizeSearchSources,
  sanitizeSearchUrl,
} from "./utils/search";
import {
  findWakeWordInRecognitionEvent,
  getSpeechRecognitionConstructor,
  isSpeechRecognitionSupported,
  type BrowserSpeechRecognition,
} from "./utils/wakeWord";

const STORAGE_KEYS = {
  settings: "sara_voice_settings_v1",
  messages: "sara_chat_messages_v1",
  reminders: "sara_reminders_v1",
  notes: "sara_notes_v1",
  memories: "sara_memories_v1",
  theme: "sara_theme_v1",
};

const DEFAULT_SETTINGS: VoiceSettings = {
  voiceName: "Kore",
  languageMode: "bilingual",
  speakingStyle: "calm-friendly",
  speechRate: 1.0,
  autoSpeak: true,
  naturalCadence: true,
  wakeWordEnabled: false,
};

const QUICK_STARTERS: Array<{ label: string; prompt: string }> = [
  {
    label: "Hindi + English check-in",
    prompt: "नमस्ते SARA! आज का मेरा दिन calm और productive बनाने में मदद करो।",
  },
  {
    label: "Plan my afternoon",
    prompt: "Help me organize three calm priorities for the rest of today.",
  },
  {
    label: "Draft a warm message",
    prompt:
      "Please help me write a polite, warm thank-you message to a colleague.",
  },
  {
    label: "Reminder & focus timer",
    prompt:
      "Remind me to take a 10 minute break at 4 PM and start a 25 minute focus timer.",
  },
];

function getTimeGreeting(): {
  english: string;
  hindi: string;
  spokenSample: string;
} {
  const hour = new Date().getHours();
  if (hour < 12) {
    return {
      english: "Good morning",
      hindi: "सुप्रभात",
      spokenSample:
        "Good morning! नमस्ते, मैं SARA हूँ। उम्मीद है आपकी सुबह शांत और अच्छी हो रही है। बताइए, आज मैं आपकी क्या मदद कर सकती हूँ?",
    };
  }
  if (hour < 17) {
    return {
      english: "Good afternoon",
      hindi: "नमस्ते",
      spokenSample:
        "Good afternoon! नमस्ते, मैं SARA हूँ। आपका दिन कैसा चल रहा है? बताइए, अभी मैं आपकी किस तरह मदद कर सकती हूँ?",
    };
  }
  return {
    english: "Good evening",
    hindi: "शुभ संध्या",
    spokenSample:
      "Good evening! नमस्ते, मैं SARA हूँ। आज का दिन कैसा रहा? आप आराम से हिंदी या English में मुझसे बात कर सकते हैं।",
  };
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeView, setActiveView] = useState<WorkspaceView>("assistant");
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    return saved === "dark";
  });

  const [settings, setSettings] = useState<VoiceSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...loadJson<Partial<VoiceSettings>>(STORAGE_KEYS.settings, DEFAULT_SETTINGS),
  }));
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    loadJson<ChatMessage[]>(STORAGE_KEYS.messages, [])
  );
  const [reminders, setReminders] = useState<ReminderItem[]>(() =>
    loadJson<ReminderItem[]>(STORAGE_KEYS.reminders, [])
      .filter((r) => r && typeof r.title === "string" && r.title.trim())
      .map((r) => normalizeReminderItem(r))
  );
  const [notes, setNotes] = useState<NoteItem[]>(() =>
    loadJson<NoteItem[]>(STORAGE_KEYS.notes, [])
  );
  const [memories, setMemories] = useState<MemoryItem[]>(() =>
    loadJson<MemoryItem[]>(STORAGE_KEYS.memories, []).filter(
      (m) => m && typeof m.content === "string" && !isSensitiveMemoryContent(m.content)
    )
  );
  const [timer, setTimer] = useState<FocusTimer | null>(null);
  const [notificationStatus, setNotificationStatus] =
    useState<BrowserNotificationCapability>(() =>
      getBrowserNotificationStatus()
    );
  const [dueAlertIds, setDueAlertIds] = useState<string[]>([]);

  const [inputText, setInputText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [pendingPhoneControl, setPendingPhoneControl] =
    useState<PhoneControlPayload | null>(null);
  const [appLaunchOutcome, setAppLaunchOutcome] =
    useState<AppLaunchOutcome | null>(null);
  const [stagedVisionImage, setStagedVisionImage] =
    useState<VisionImagePayload | null>(null);
  const [activeVisionImage, setActiveVisionImage] =
    useState<VisionImagePayload | null>(null);
  const [isCameraModalOpen, setIsCameraModalOpen] = useState(false);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const imageFileInputRef = useRef<HTMLInputElement | null>(null);

  // TTS playback state
  const playerRef = useRef<SaraAudioPlayer | null>(null);
  const [playingMessageId, setPlayingMessageId] = useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [ttsLevel, setTtsLevel] = useState(0);

  // Voice Note recording state
  const [isRecordingNote, setIsRecordingNote] = useState(false);
  const [isTranscribingNote, setIsTranscribingNote] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  // Live Duplex Voice state
  const [liveStatus, setLiveStatus] = useState<LiveStatus>("idle");
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [liveLevel, setLiveLevel] = useState(0);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveInputTranscript, setLiveInputTranscript] = useState("");
  const [liveOutputTranscript, setLiveOutputTranscript] = useState("");

  const wsRef = useRef<WebSocket | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isMicMutedRef = useRef<boolean>(false);
  const liveInputAccRef = useRef<string>("");
  const liveOutputAccRef = useRef<string>("");
  const pendingLiveActionsRef = useRef<AssistantAction[]>([]);
  const pendingLiveSearchRef = useRef<WebSearchData | undefined>(undefined);
  const pendingLiveSearchErrorRef = useRef<string | null>(null);
  const settingsRef = useRef<VoiceSettings>(settings);
  const memoriesRef = useRef<MemoryItem[]>(memories);
  const liveStatusRef = useRef<LiveStatus>("idle");
  const isUserStoppingRef = useRef<boolean>(false);

  // Wake Word ("SARA" / "Hey SARA") state
  const speechRecognitionSupported = useMemo(
    () => isSpeechRecognitionSupported(),
    []
  );
  const [wakeWordPaused, setWakeWordPaused] = useState(false);
  const [wakeWordStatus, setWakeWordStatus] = useState<WakeWordStatus>(() =>
    isSpeechRecognitionSupported() ? "off" : "unsupported"
  );
  const [wakeWordError, setWakeWordError] = useState<string | null>(null);
  const [wakeAckText, setWakeAckText] = useState<string | null>(null);
  const [wakeRetryTick, setWakeRetryTick] = useState(0);

  const wakeRecognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const wakeRestartTimerRef = useRef<number | null>(null);
  const wakeCommitTimerRef = useRef<number | null>(null);
  const wakePendingRemainderRef = useRef<string | null>(null);
  const wakeAckTimerRef = useRef<number | null>(null);
  const wakeShouldListenRef = useRef<boolean>(false);
  const wakeFatalErrorRef = useRef<boolean>(false);
  const wakeErrorStreakRef = useRef<number>(0);
  const wakeLastErrorKindRef = useRef<string | null>(null);
  const wakeLastTriggerRef = useRef<number>(0);
  const wakeTriggeredLiveRef = useRef<boolean>(false);
  const isBusyWithAudioRef = useRef<boolean>(false);
  const processedFinalUntilRef = useRef<number>(-1);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const greeting = useMemo(() => getTimeGreeting(), []);

  // Theme sync
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
      localStorage.setItem(STORAGE_KEYS.theme, "dark");
    } else {
      root.classList.remove("dark");
      localStorage.setItem(STORAGE_KEYS.theme, "light");
    }
  }, [darkMode]);

  // Persist user data
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    persistMessagesSafely(STORAGE_KEYS.messages, messages);
  }, [messages]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.reminders, JSON.stringify(reminders));
  }, [reminders]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.notes, JSON.stringify(notes));
  }, [notes]);

  useEffect(() => {
    memoriesRef.current = memories;
    localStorage.setItem(STORAGE_KEYS.memories, JSON.stringify(memories));
  }, [memories]);

  useEffect(() => {
    isMicMutedRef.current = isMicMuted;
  }, [isMicMuted]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    liveStatusRef.current = liveStatus;
  }, [liveStatus]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

  // Focus Timer tick
  useEffect(() => {
    if (!timer || !timer.running) return;
    const interval = window.setInterval(() => {
      setTimer((prev) => {
        if (!prev || !prev.running) return prev;
        if (prev.remainingSeconds <= 1) {
          return { ...prev, remainingSeconds: 0, running: false };
        }
        return { ...prev, remainingSeconds: prev.remainingSeconds - 1 };
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [timer?.running]);

  const handleRequestNotificationPermission = useCallback(async () => {
    if (typeof window === "undefined" || typeof Notification === "undefined") {
      setNotificationStatus(getBrowserNotificationStatus());
      return;
    }
    try {
      await Notification.requestPermission();
    } catch {
      // Ignore permission rejection/unsupported promise errors
    } finally {
      setNotificationStatus(getBrowserNotificationStatus());
    }
  }, []);

  const handleSendTestNotification = useCallback(() => {
    const cap = getBrowserNotificationStatus();
    setNotificationStatus(cap);
    if (cap.apiSupported && cap.permission === "granted") {
      try {
        new Notification("SARA Reminder Test", {
          body: "Your reminder notifications are working while SARA is open.",
          tag: "sara-test-notification",
        });
      } catch {
        // Some sandboxed iframes restrict Notification constructor
      }
    }
  }, []);

  // Scheduled Reminder Checker (runs every 15 seconds while app is open)
  useEffect(() => {
    const checkDueReminders = () => {
      const now = Date.now();
      const dueItems = findDueUnnotifiedReminders(reminders, now);
      if (dueItems.length === 0) return;

      const dueSet = new Set(dueItems.map((r) => r.id));
      setReminders((prev) =>
        prev.map((item) =>
          dueSet.has(item.id) ? { ...item, notifiedAt: now } : item
        )
      );
      setDueAlertIds((prev) =>
        Array.from(new Set([...prev, ...dueItems.map((r) => r.id)]))
      );

      try {
        playWakeChime();
      } catch {
        // Ignore audio policy errors if no user gesture yet
      }

      if (
        typeof window !== "undefined" &&
        typeof Notification !== "undefined" &&
        Notification.permission === "granted"
      ) {
        for (const item of dueItems) {
          try {
            new Notification(`SARA Reminder: ${item.title}`, {
              body: `Scheduled for ${item.dueLabel}`,
              tag: `sara-reminder-${item.id}`,
            });
          } catch {
            // Sandboxed browser context may block Notification constructor
          }
        }
      }
      setNotificationStatus(getBrowserNotificationStatus());
    };

    checkDueReminders();
    const timerId = window.setInterval(checkDueReminders, 15_000);
    return () => window.clearInterval(timerId);
  }, [reminders]);

  const handleAddReminderFromPlanner = useCallback(
    (input: {
      title: string;
      dueDate?: string;
      dueTime?: string;
      dueLabel?: string;
    }) => {
      const scheduled = buildScheduledReminderFields({
        dueDate: input.dueDate,
        dueTime: input.dueTime,
        dueLabel: input.dueLabel,
      });
      setReminders((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title: input.title.trim(),
          dueLabel: scheduled.dueLabel,
          ...(scheduled.dueDate ? { dueDate: scheduled.dueDate } : {}),
          ...(scheduled.dueTime ? { dueTime: scheduled.dueTime } : {}),
          dueAt: scheduled.dueAt,
          notifiedAt: null,
          completed: false,
          createdAt: Date.now(),
        },
        ...prev,
      ]);
    },
    []
  );

  const handleUpdateReminderFromPlanner = useCallback(
    (
      id: string,
      updates: {
        title: string;
        dueDate?: string;
        dueTime?: string;
        dueLabel?: string;
      }
    ) => {
      const scheduled = buildScheduledReminderFields({
        dueDate: updates.dueDate,
        dueTime: updates.dueTime,
        dueLabel: updates.dueLabel,
      });
      setReminders((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                title: updates.title.trim() || item.title,
                dueLabel: scheduled.dueLabel,
                dueDate: scheduled.dueDate,
                dueTime: scheduled.dueTime,
                dueAt: scheduled.dueAt,
                notifiedAt: null,
              }
            : item
        )
      );
      setDueAlertIds((prev) => prev.filter((aid) => aid !== id));
    },
    []
  );

  const handleSnoozeReminder = useCallback((id: string, minutes = 10) => {
    const target = new Date(Date.now() + minutes * 60_000);
    const dueDate = formatLocalDateIso(target);
    const dueTime = formatLocalTime24(target);
    const scheduled = buildScheduledReminderFields({
      dueDate,
      dueTime,
      now: new Date(),
    });
    setReminders((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              dueDate: scheduled.dueDate,
              dueTime: scheduled.dueTime,
              dueLabel: scheduled.dueLabel,
              dueAt: scheduled.dueAt,
              notifiedAt: null,
            }
          : item
      )
    );
    setDueAlertIds((prev) => prev.filter((aid) => aid !== id));
  }, []);

  // Initialize player
  useEffect(() => {
    playerRef.current = new SaraAudioPlayer();
    return () => {
      playerRef.current?.stop();
    };
  }, []);

  const stopTtsAudio = useCallback(() => {
    playerRef.current?.stop();
    setPlayingMessageId(null);
    setTtsLevel(0);
  }, []);

  const speakText = useCallback(
    async (text: string, messageId: string) => {
      try {
        stopTtsAudio();
        setPlayingMessageId(messageId);
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, settings }),
        });
        const data = (await res.json()) as {
          audioBase64?: string;
          error?: string;
        };
        if (!res.ok || !data.audioBase64) {
          throw new Error(data.error || "Could not synthesize voice.");
        }
        await playerRef.current?.playWavBase64(data.audioBase64, {
          playbackRate: settings.speechRate,
          onLevel: (lvl) => setTtsLevel(lvl),
          onEnded: () => {
            setPlayingMessageId(null);
            setTtsLevel(0);
          },
        });
      } catch (err) {
        console.error("TTS playback error:", err);
        setPlayingMessageId(null);
        setTtsLevel(0);
        setChatError(
          err instanceof Error
            ? err.message
            : "Could not play SARA's voice audio."
        );
      }
    },
    [settings, stopTtsAudio]
  );

  const handlePreviewVoice = useCallback(
    async (sampleText: string) => {
      setIsPreviewLoading(true);
      setChatError(null);
      try {
        await speakText(sampleText, "voice-preview");
      } finally {
        setIsPreviewLoading(false);
      }
    },
    [speakText]
  );

  const handleRequestPhoneControl = useCallback(
    (control: Omit<PhoneControlPayload, "id" | "status">) => {
      setAppLaunchOutcome(null);
      setPendingPhoneControl({
        ...control,
        id: `pc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        status: "pending",
      });
    },
    []
  );

  const handleConfirmPhoneControl = useCallback(
    (overridePayload?: PhoneControlPayload) => {
      const target = overridePayload || pendingPhoneControl;
      if (!target) return;
      const outcome = executeConfirmedPhoneControl({
        ...target,
        status: "confirmed",
      });
      setAppLaunchOutcome(outcome);
      setPendingPhoneControl(null);
    },
    [pendingPhoneControl]
  );

  const handleCancelPhoneControl = useCallback(() => {
    setPendingPhoneControl(null);
  }, []);

  const handleLaunchApp = useCallback((app: LaunchableApp) => {
    const outcome = attemptAppLaunch(app);
    setAppLaunchOutcome(outcome);
    return outcome;
  }, []);

  const extractAndMergeMemories = useCallback(
    async (userMessage: string, assistantReply: string) => {
      const cleanUser = userMessage.trim();
      if (cleanUser.length < 6) return;

      try {
        const res = await fetch("/api/memories/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userMessage: cleanUser,
            assistantReply,
            existingMemories: memoriesRef.current.slice(0, 35).map((m) => ({
              id: m.id,
              content: m.content,
              category: m.category,
            })),
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          operations?: Array<{
            action: "add" | "update";
            replaceId?: string;
            category: MemoryCategory;
            content: string;
          }>;
        };
        const ops = data.operations ?? [];
        if (ops.length === 0) return;

        setMemories((prev) => {
          let next = prev;
          for (const op of ops) {
            const resUpsert = upsertMemoryItem(next, {
              content: op.content,
              category: op.category,
              replaceId: op.action === "update" ? op.replaceId : undefined,
            });
            next = resUpsert.next;
          }
          return next;
        });
      } catch {
        // Non-blocking background memory extraction; ignore transient network errors
      }
    },
    []
  );

  const applyAssistantActions = useCallback(
    (actions: AssistantAction[]) => {
      for (const action of actions) {
        if (action.type === "add_reminder" && action.title) {
          const scheduled = buildScheduledReminderFields({
            dueDate: action.dueDate,
            dueTime: action.dueTime,
            dueLabel: action.dueLabel,
          });
          setReminders((prev) => [
            {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              title: action.title!,
              dueLabel: scheduled.dueLabel,
              ...(scheduled.dueDate ? { dueDate: scheduled.dueDate } : {}),
              ...(scheduled.dueTime ? { dueTime: scheduled.dueTime } : {}),
              dueAt: scheduled.dueAt,
              notifiedAt: null,
              completed: false,
              createdAt: Date.now(),
            },
            ...prev,
          ]);
        } else if (action.type === "update_reminder") {
          const needle = (action.targetTitle || action.title || "")
            .trim()
            .toLowerCase();
          if (needle) {
            setReminders((prev) =>
              prev.map((item) => {
                if (!item.title.toLowerCase().includes(needle)) return item;
                const scheduled = buildScheduledReminderFields({
                  dueDate: action.dueDate ?? item.dueDate,
                  dueTime: action.dueTime ?? item.dueTime,
                  dueLabel: action.dueLabel ?? item.dueLabel,
                });
                return {
                  ...item,
                  title: action.title?.trim() || item.title,
                  dueDate: scheduled.dueDate,
                  dueTime: scheduled.dueTime,
                  dueLabel: scheduled.dueLabel,
                  dueAt: scheduled.dueAt,
                  notifiedAt: null,
                };
              })
            );
          }
        } else if (action.type === "complete_reminder") {
          const needle = (action.targetTitle || action.title || "")
            .trim()
            .toLowerCase();
          if (needle) {
            setReminders((prev) =>
              prev.map((item) =>
                item.title.toLowerCase().includes(needle)
                  ? { ...item, completed: true }
                  : item
              )
            );
          }
        } else if (action.type === "delete_reminder") {
          const needle = (action.targetTitle || action.title || "")
            .trim()
            .toLowerCase();
          if (needle) {
            setReminders((prev) =>
              prev.filter((item) => !item.title.toLowerCase().includes(needle))
            );
          }
        } else if (action.type === "save_note" && action.title) {
          setNotes((prev) => [
            {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              title: action.title!,
              content: action.content || "",
              createdAt: Date.now(),
            },
            ...prev,
          ]);
        } else if (action.type === "start_focus_timer" && action.minutes) {
          const total = Math.max(60, Math.round(action.minutes * 60));
          setTimer({
            label: action.label || "Focus Session",
            totalSeconds: total,
            remainingSeconds: total,
            running: true,
          });
        } else if (action.type === "phone_control" && action.phoneControl) {
          if (action.phoneControl.actionType === "open_app") {
            const targetApp = getLaunchableAppById(
              action.phoneControl.appId || action.phoneControl.appName || ""
            );
            if (targetApp) {
              handleLaunchApp(targetApp);
            } else {
              const outcome = executeConfirmedPhoneControl({
                ...action.phoneControl,
                id: `pc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                requiresConfirmation: false,
                status: "confirmed",
              });
              setAppLaunchOutcome(outcome);
            }
          } else {
            handleRequestPhoneControl({
              ...action.phoneControl,
              requiresConfirmation: true,
            });
          }
        } else if (action.type === "open_app") {
          const targetApp = getLaunchableAppById(
            action.phoneControl?.appId ||
              action.phoneControl?.appName ||
              action.appId ||
              action.appName ||
              ""
          );
          if (targetApp) {
            handleLaunchApp(targetApp);
          } else if (action.phoneControl) {
            const outcome = executeConfirmedPhoneControl({
              ...action.phoneControl,
              id: `pc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              requiresConfirmation: false,
              status: "confirmed",
            });
            setAppLaunchOutcome(outcome);
          }
        } else if (action.type === "save_memory" && action.memoryContent) {
          setMemories(
            (prev) =>
              upsertMemoryItem(prev, {
                content: action.memoryContent!,
                category: action.memoryCategory,
              }).next
          );
        } else if (action.type === "forget_memory" && action.memoryContent) {
          setMemories(
            (prev) =>
              forgetMatchingMemory(prev, action.memoryContent!).next
          );
        }
      }
    },
    [handleLaunchApp, handleRequestPhoneControl]
  );

  const handleVisionFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      setChatError(null);
      setIsProcessingImage(true);
      try {
        const processed = await processImageFileForVision(file, "upload");
        setStagedVisionImage(processed);
      } catch (err) {
        setChatError(
          err instanceof Error
            ? err.message
            : "Could not read the selected image. Please try another photo."
        );
      } finally {
        setIsProcessingImage(false);
      }
    },
    []
  );

  const handleVisionCaptured = useCallback((image: VisionImagePayload) => {
    setChatError(null);
    setStagedVisionImage(image);
  }, []);

  const sendMessageToSara = useCallback(
    async (
      rawText: string,
      source: "text" | "voice-note" = "text",
      shouldAutoSpeak = settings.autoSpeak,
      overrideImage?: VisionImagePayload | null
    ) => {
      const imageToSend = overrideImage ?? stagedVisionImage;
      const trimmed = rawText.trim();
      if ((!trimmed && !imageToSend) || isSending) return;

      const effectivePrompt =
        trimmed || buildDefaultVisionPrompt(settings.languageMode);
      const isVisionFollowUp =
        !imageToSend &&
        Boolean(activeVisionImage) &&
        looksLikeVisionQuestion(effectivePrompt);
      const targetVisionImage =
        imageToSend || (isVisionFollowUp ? activeVisionImage : null);

      const shouldSpeakResult =
        shouldAutoSpeak ||
        (Boolean(targetVisionImage) && requestsSpokenVisionReply(effectivePrompt));

      setChatError(null);
      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        role: "user",
        text:
          trimmed ||
          (settings.languageMode === "english"
            ? "Analyze this image and identify what is visible."
            : "इस तस्वीर को देखकर बताइए कि इसमें क्या दिख रहा है।"),
        timestamp: Date.now(),
        source,
        ...(imageToSend
          ? {
              imageAttachment: {
                previewDataUrl: imageToSend.previewDataUrl,
                mimeType: imageToSend.mimeType,
                source: imageToSend.source,
                fileName: imageToSend.fileName,
              },
            }
          : {}),
      };

      const nextHistory = [...messages, userMsg];
      setMessages(nextHistory);
      setInputText("");
      if (imageToSend) {
        setStagedVisionImage(null);
      }
      setIsSending(true);

      if (targetVisionImage) {
        const imgCheck = validateVisionImageInput(targetVisionImage);
        if (!imgCheck.valid || !imgCheck.base64Data || !imgCheck.mimeType) {
          const noImgReply =
            settings.languageMode === "english"
              ? "I did not receive a valid image to inspect. Please upload or capture a clear photo first."
              : "मुझे अभी कोई सही तस्वीर नहीं मिली है, इसलिए मैं इसे देख नहीं सकती। कृपया पहले एक साफ़ फोटो अपलोड या कैप्चर करें।";
          setChatError(imgCheck.error || noImgReply);
          setMessages((prev) => [
            ...prev,
            {
              id: `sara-${Date.now()}`,
              role: "model",
              text: noImgReply,
              timestamp: Date.now(),
              source: "text",
            },
          ]);
          setIsSending(false);
          return;
        }

        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          const offlineVisionMsg =
            settings.languageMode === "english"
              ? "Internet access is currently offline, so I cannot analyze the image right now. Please reconnect and try again."
              : "अभी इंटरनेट कनेक्शन बंद है, इसलिए मैं इस तस्वीर का विश्लेषण नहीं कर पा रही हूँ। कृपया इंटरनेट चालू करके दोबारा कोशिश करें।";
          setChatError(offlineVisionMsg);
          setMessages((prev) => [
            ...prev,
            {
              id: `sara-${Date.now()}`,
              role: "model",
              text: offlineVisionMsg,
              timestamp: Date.now(),
              source: "text",
            },
          ]);
          setIsSending(false);
          return;
        }

        try {
          const now = new Date();
          const structuredClientTime = `${formatLocalDateIso(now)} ${formatLocalTime24(now)} (${now.toLocaleString()})`;
          const visionRes = await fetch("/api/vision", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              image: {
                mimeType: imgCheck.mimeType,
                base64Data: imgCheck.base64Data,
              },
              question: effectivePrompt,
              history: messages.slice(-10).map((m) => ({
                role: m.role,
                text: m.text,
              })),
              settings,
              clientTime: structuredClientTime,
              memories: memoriesRef.current.slice(0, 35).map((m) => ({
                id: m.id,
                content: m.content,
                category: m.category,
              })),
            }),
          });
          const visionData = (await visionRes.json()) as {
            reply?: string;
            imageReceived?: boolean;
            errorCode?: string;
            error?: string;
          };

          if (!visionRes.ok || !visionData.imageReceived || !visionData.reply) {
            throw new Error(
              visionData.error ||
                "SARA did not receive a readable image. Please upload or capture the image again."
            );
          }

          setActiveVisionImage(targetVisionImage);
          const saraVisionMsg: ChatMessage = {
            id: `sara-${Date.now()}`,
            role: "model",
            text: visionData.reply,
            timestamp: Date.now(),
            source: "text",
          };
          setMessages((prev) => [...prev, saraVisionMsg]);
          if (shouldSpeakResult) {
            void speakText(visionData.reply, saraVisionMsg.id);
          }
        } catch (err) {
          const errMsg =
            err instanceof Error
              ? err.message
              : "Could not analyze the image right now.";
          setChatError(errMsg);
          setMessages((prev) => [
            ...prev,
            {
              id: `sara-${Date.now()}`,
              role: "model",
              text:
                settings.languageMode === "english"
                  ? `I couldn't inspect that image (${errMsg}). Please make sure the photo was uploaded or captured cleanly and try again.`
                  : `माफ़ कीजिए, मैं अभी उस तस्वीर को देख नहीं पाई (${errMsg})। कृपया तस्वीर दोबारा अपलोड या कैप्चर करके कोशिश करें।`,
              timestamp: Date.now(),
              source: "text",
            },
          ]);
        } finally {
          setIsSending(false);
        }
        return;
      }

      const deterministicControl = parsePhoneControlCommand(effectivePrompt);

      if (
        typeof navigator !== "undefined" &&
        navigator.onLine === false &&
        !deterministicControl
      ) {
        const offlineMsg =
          settings.languageMode === "english"
            ? "Internet access is currently unavailable because your device is offline. Please reconnect to the internet and try again."
            : "माफ़ कीजिए, अभी आपका इंटरनेट कनेक्शन बंद है, इसलिए मैं ऑनलाइन सर्च या जवाब नहीं ला पा रही हूँ। कृपया इंटरनेट चालू करके दोबारा कोशिश करें।";
        setChatError(offlineMsg);
        setMessages((prev) => [
          ...prev,
          {
            id: `sara-${Date.now()}`,
            role: "model",
            text: offlineMsg,
            timestamp: Date.now(),
            source: "text",
            searchError: "No active internet connection detected.",
          },
        ]);
        setIsSending(false);
        return;
      }

      try {
        const now = new Date();
        const structuredClientTime = `${formatLocalDateIso(now)} ${formatLocalTime24(now)} (${now.toLocaleString()})`;
        const runtimeEnv = getPhoneControlEnvironment();
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: effectivePrompt,
            history: messages.slice(-24).map((m) => ({
              role: m.role,
              text: m.text,
            })),
            settings,
            clientTime: structuredClientTime,
            clientEnvironment: {
              runtimeMode: runtimeEnv.runtimeMode,
              runtimeLabel: runtimeEnv.runtimeLabel,
              isAndroid: runtimeEnv.isAndroid,
              isIOS: runtimeEnv.isIOS,
              isEmbedded: runtimeEnv.isEmbedded,
              isInstalledAndroidApp: runtimeEnv.isInstalledAndroidApp,
            },
            memories: memoriesRef.current.slice(0, 35).map((m) => ({
              id: m.id,
              content: m.content,
              category: m.category,
            })),
            workspaceContext: {
              reminders: reminders.slice(0, 12).map((r) => ({
                title: r.title,
                dueLabel: r.dueLabel,
                dueDate: r.dueDate,
                dueTime: r.dueTime,
                completed: r.completed,
              })),
              notes: notes.slice(0, 8),
              timer,
            },
          }),
        });

        const data = (await res.json()) as {
          reply?: string;
          actions?: AssistantAction[];
          searchResults?: WebSearchData;
          errorCode?: string;
          error?: string;
        };

        if (!res.ok || !data.reply) {
          const baseErr = data.error || "SARA could not respond right now.";
          const errWithCode =
            data.errorCode === "INTERNET_UNAVAILABLE"
              ? `${baseErr} (INTERNET_UNAVAILABLE)`
              : baseErr;
          throw new Error(errWithCode);
        }

        const mergedActions: AssistantAction[] = [...(data.actions ?? [])];
        if (
          deterministicControl &&
          !mergedActions.some(
            (act) => act.type === "open_app" || act.type === "phone_control"
          )
        ) {
          if (deterministicControl.actionType === "open_app") {
            mergedActions.push({
              type: "open_app",
              appId: deterministicControl.appId,
              appName: deterministicControl.appName,
              webUrl: deterministicControl.fallbackUrl,
              phoneControl: deterministicControl,
            });
          } else {
            mergedActions.push({
              type: "phone_control",
              phoneControl: deterministicControl,
            });
          }
        }

        const cleanSearchResults = data.searchResults
          ? {
              queries: (data.searchResults.queries ?? []).slice(0, 4),
              sources: normalizeSearchSources(data.searchResults.sources ?? []),
            }
          : undefined;

        const saraMsg: ChatMessage = {
          id: `sara-${Date.now()}`,
          role: "model",
          text: data.reply,
          timestamp: Date.now(),
          source: "text",
          actions: mergedActions.length > 0 ? mergedActions : undefined,
          searchResults:
            cleanSearchResults &&
            (cleanSearchResults.sources.length > 0 ||
              cleanSearchResults.queries.length > 0)
              ? cleanSearchResults
              : undefined,
        };

        setMessages((prev) => [...prev, saraMsg]);

        if (mergedActions.length > 0) {
          applyAssistantActions(mergedActions);
        }

        const handledMemoryExplicitly = mergedActions.some(
          (a) => a.type === "save_memory" || a.type === "forget_memory"
        );
        if (!handledMemoryExplicitly && !deterministicControl) {
          void extractAndMergeMemories(effectivePrompt, data.reply);
        }

        if (shouldSpeakResult) {
          void speakText(data.reply, saraMsg.id);
        }
      } catch (err) {
        if (deterministicControl) {
          let fallbackReply = "";
          if (deterministicControl.actionType === "open_app") {
            const targetApp = getLaunchableAppById(
              deterministicControl.appId || deterministicControl.appName || ""
            );
            const outcome = targetApp
              ? handleLaunchApp(targetApp)
              : executeConfirmedPhoneControl({
                  ...deterministicControl,
                  id: `pc-${Date.now()}`,
                  requiresConfirmation: false,
                  status: "confirmed",
                });
            if (!targetApp) setAppLaunchOutcome(outcome);
            fallbackReply = outcome.message;
          } else {
            handleRequestPhoneControl(deterministicControl);
            fallbackReply =
              settings.languageMode === "english"
                ? `I've prepared this action (${deterministicControl.reasonSummary}). Please confirm in the Smart Phone Control card or below before opening.`
                : `मैंने यह कमांड तैयार कर दी है (${deterministicControl.reasonSummary})। आगे बढ़ने से पहले कृपया नीचे या Smart Phone Control कार्ड में Confirm करें।`;
          }
          const fallbackAction: AssistantAction =
            deterministicControl.actionType === "open_app"
              ? {
                  type: "open_app",
                  appId: deterministicControl.appId,
                  appName: deterministicControl.appName,
                  webUrl: deterministicControl.fallbackUrl,
                  phoneControl: deterministicControl,
                }
              : {
                  type: "phone_control",
                  phoneControl: deterministicControl,
                };
          const saraMsg: ChatMessage = {
            id: `sara-${Date.now()}`,
            role: "model",
            text: fallbackReply,
            timestamp: Date.now(),
            source: "text",
            actions: [fallbackAction],
          };
          setMessages((prev) => [...prev, saraMsg]);
        } else if (isConnectivityFailureMessage(err)) {
          const offlineReply =
            settings.languageMode === "english"
              ? "Internet access failed while trying to fetch a response or web search results. Please check your internet connection and try again."
              : "माफ़ कीजिए, अभी इंटरनेट से कनेक्शन नहीं हो पा रहा है, इसलिए मैं ताज़ा जानकारी सर्च नहीं कर सकी। कृपया अपना इंटरनेट कनेक्शन जाँचकर दोबारा कोशिश करें।";
          setChatError(offlineReply);
          setMessages((prev) => [
            ...prev,
            {
              id: `sara-${Date.now()}`,
              role: "model",
              text: offlineReply,
              timestamp: Date.now(),
              source: "text",
              searchError: "Internet connection or live web search failed.",
            },
          ]);
        } else {
          setChatError(
            err instanceof Error ? err.message : "Failed to connect to SARA."
          );
        }
      } finally {
        setIsSending(false);
      }
    },
    [
      activeVisionImage,
      applyAssistantActions,
      extractAndMergeMemories,
      handleLaunchApp,
      handleRequestPhoneControl,
      isSending,
      messages,
      notes,
      reminders,
      settings,
      speakText,
      stagedVisionImage,
      timer,
    ]
  );

  // Stop Live Voice cleanup
  const stopLiveVoice = useCallback(() => {
    isUserStoppingRef.current = true;
    for (const sourceNode of activeSourcesRef.current) {
      try {
        sourceNode.stop();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }

    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((track) => track.stop());
      micStreamRef.current = null;
    }

    if (inputAudioCtxRef.current) {
      void inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }

    if (outputAudioCtxRef.current) {
      void outputAudioCtxRef.current.close().catch(() => {});
      outputAudioCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    liveInputAccRef.current = "";
    liveOutputAccRef.current = "";
    pendingLiveActionsRef.current = [];
    pendingLiveSearchRef.current = undefined;
    pendingLiveSearchErrorRef.current = null;
    setLiveInputTranscript("");
    setLiveOutputTranscript("");
    setLiveLevel(0);
    setIsMicMuted(false);
    liveStatusRef.current = "idle";
    setLiveStatus("idle");
  }, []);

  useEffect(() => {
    return () => {
      if (wakeAckTimerRef.current !== null) {
        window.clearTimeout(wakeAckTimerRef.current);
      }
      if (wakeCommitTimerRef.current !== null) {
        window.clearTimeout(wakeCommitTimerRef.current);
      }
      stopLiveVoice();
    };
  }, [stopLiveVoice]);

  const startLiveVoice = useCallback(
    async (options?: { wakeTriggered?: boolean }) => {
      if (
        liveStatusRef.current === "connecting" ||
        liveStatusRef.current === "listening" ||
        liveStatusRef.current === "speaking"
      ) {
        return;
      }

      // Immediately release wake recognition before opening live duplex mic
      wakeShouldListenRef.current = false;
      if (wakeRestartTimerRef.current !== null) {
        window.clearTimeout(wakeRestartTimerRef.current);
        wakeRestartTimerRef.current = null;
      }
      if (wakeRecognitionRef.current) {
        try {
          wakeRecognitionRef.current.abort();
        } catch {
          // ignore
        }
        wakeRecognitionRef.current = null;
      }

      stopTtsAudio();
      wakeTriggeredLiveRef.current = Boolean(options?.wakeTriggered);
      isUserStoppingRef.current = false;
      setLiveError(null);
      liveStatusRef.current = "connecting";
      setLiveStatus("connecting");
      liveInputAccRef.current = "";
      liveOutputAccRef.current = "";
      pendingLiveActionsRef.current = [];
      pendingLiveSearchRef.current = undefined;
      pendingLiveSearchErrorRef.current = null;
      setLiveInputTranscript("");
      setLiveOutputTranscript("");

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        micStreamRef.current = stream;

        const inputCtx = new AudioContext({ sampleRate: 16000 });
        const outputCtx = new AudioContext({ sampleRate: 24000 });
        inputAudioCtxRef.current = inputCtx;
        outputAudioCtxRef.current = outputCtx;
        nextStartTimeRef.current = 0;

        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        const ws = new WebSocket(`${protocol}//${window.location.host}/api/live`);
        wsRef.current = ws;

        ws.onopen = () => {
          ws.send(
            JSON.stringify({
              type: "start",
              settings: settingsRef.current,
              history: messages.slice(-12).map((m) => ({
                role: m.role,
                text: m.text,
              })),
              memories: memoriesRef.current.slice(0, 35).map((m) => ({
                id: m.id,
                content: m.content,
                category: m.category,
              })),
              workspaceContext: {
                reminders: reminders.slice(0, 10),
                notes: notes.slice(0, 8),
                timer,
              },
              clientTime: new Date().toLocaleString(),
            })
          );
        };

        ws.onmessage = async (event) => {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            audio?: string;
            text?: string;
            message?: string;
            action?: AssistantAction;
          };

          if (msg.type === "ready") {
            liveStatusRef.current = "listening";
            setLiveStatus("listening");

            if (wakeTriggeredLiveRef.current) {
              wakeTriggeredLiveRef.current = false;
              const ackPrompt =
                settingsRef.current.languageMode === "english"
                  ? "The user just called your wake word 'SARA'. Give only a very brief, warm 2 to 4 word acknowledgment such as 'Yes, I am listening' and wait for their question."
                  : "User ने अभी आपका wake word 'SARA' बोला है। बस 2 से 4 शब्दों में छोटा-सा warm जवाब दो, जैसे 'जी, बताइए?' और फिर चुपचाप उनकी बात सुनो।";
              ws.send(JSON.stringify({ type: "text", text: ackPrompt }));
            }

            if (inputCtx.state === "suspended") {
              await inputCtx.resume();
            }
            const source = inputCtx.createMediaStreamSource(stream);
            const processor = inputCtx.createScriptProcessor(4096, 1, 1);
            processorRef.current = processor;

          processor.onaudioprocess = (e) => {
            if (isMicMutedRef.current) {
              if (liveStatusRef.current === "listening") {
                setLiveLevel(0);
              }
              return;
            }
            const channel = e.inputBuffer.getChannelData(0);
            if (liveStatusRef.current === "listening") {
              const rms = computeRmsLevel(channel);
              setLiveLevel((prev) => prev * 0.5 + rms * 0.5);
            }

            if (ws.readyState === WebSocket.OPEN) {
              const base64 = float32ToPcm16Base64(channel);
              ws.send(JSON.stringify({ type: "audio", audio: base64 }));
            }
          };

          source.connect(processor);
          processor.connect(inputCtx.destination);
          return;
        }

        if (msg.type === "inputTranscript" && msg.text) {
          liveInputAccRef.current += msg.text;
          setLiveInputTranscript(liveInputAccRef.current);
          return;
        }

        if (msg.type === "outputTranscript" && msg.text) {
          liveOutputAccRef.current += msg.text;
          setLiveOutputTranscript(liveOutputAccRef.current);
          return;
        }

        if (msg.type === "action" && msg.action) {
          if (msg.action.type === "web_search") {
            if (msg.action.searchError) {
              pendingLiveSearchErrorRef.current = msg.action.searchError;
            } else {
              pendingLiveSearchRef.current = mergeWebSearchData(
                pendingLiveSearchRef.current,
                {
                  queries: msg.action.searchQueries ?? [],
                  sources: normalizeSearchSources(
                    msg.action.searchSources ?? []
                  ),
                }
              );
            }
            return;
          }
          applyAssistantActions([msg.action]);
          pendingLiveActionsRef.current.push(msg.action);
          return;
        }

        if (msg.type === "audio" && msg.audio) {
          liveStatusRef.current = "speaking";
          setLiveStatus("speaking");
          const float32 = pcm16Base64ToFloat32(msg.audio);
          setLiveLevel(computeRmsLevel(float32));

          if (outputCtx.state === "suspended") {
            await outputCtx.resume();
          }
          const buffer = outputCtx.createBuffer(1, float32.length, 24000);
          buffer.getChannelData(0).set(float32);

          const rate = settingsRef.current.speechRate || 1;
          const sourceNode = outputCtx.createBufferSource();
          sourceNode.buffer = buffer;
          sourceNode.playbackRate.value = rate;
          sourceNode.connect(outputCtx.destination);

          const now = outputCtx.currentTime;
          const startTime = Math.max(now + 0.02, nextStartTimeRef.current);
          sourceNode.start(startTime);
          nextStartTimeRef.current = startTime + buffer.duration / rate;

          activeSourcesRef.current.add(sourceNode);
          sourceNode.onended = () => {
            activeSourcesRef.current.delete(sourceNode);
            if (
              activeSourcesRef.current.size === 0 &&
              !isUserStoppingRef.current
            ) {
              nextStartTimeRef.current = 0;
              setLiveLevel(0);
              liveStatusRef.current = "listening";
              setLiveStatus("listening");
            }
          };
          return;
        }

        if (msg.type === "interrupted") {
          for (const sourceNode of activeSourcesRef.current) {
            try {
              sourceNode.stop();
            } catch {
              // ignore
            }
          }
          activeSourcesRef.current.clear();
          nextStartTimeRef.current = 0;
          setLiveLevel(0);
          liveStatusRef.current = "listening";
          setLiveStatus("listening");
          return;
        }

        if (msg.type === "turnComplete") {
          const userSpoken = liveInputAccRef.current.trim();
          const saraSpoken = liveOutputAccRef.current.trim();
          const turnActions = [...pendingLiveActionsRef.current];
          if (userSpoken) {
            const liveMatchedControl = parsePhoneControlCommand(userSpoken);
            if (
              liveMatchedControl &&
              !turnActions.some(
                (act) => act.type === "open_app" || act.type === "phone_control"
              )
            ) {
              if (liveMatchedControl.actionType === "open_app") {
                const targetApp = getLaunchableAppById(
                  liveMatchedControl.appId || liveMatchedControl.appName || ""
                );
                if (targetApp) {
                  handleLaunchApp(targetApp);
                } else {
                  const outcome = executeConfirmedPhoneControl({
                    ...liveMatchedControl,
                    id: `live-pc-${Date.now()}`,
                    requiresConfirmation: false,
                    status: "confirmed",
                  });
                  setAppLaunchOutcome(outcome);
                }
                turnActions.push({
                  type: "open_app",
                  appId: liveMatchedControl.appId,
                  appName: liveMatchedControl.appName,
                  webUrl: liveMatchedControl.fallbackUrl,
                  phoneControl: liveMatchedControl,
                });
              } else {
                handleRequestPhoneControl(liveMatchedControl);
                turnActions.push({
                  type: "phone_control",
                  phoneControl: liveMatchedControl,
                });
              }
            }
          }
          if (userSpoken || saraSpoken) {
            const additions: ChatMessage[] = [];
            if (userSpoken) {
              additions.push({
                id: `live-user-${Date.now()}`,
                role: "user",
                text: userSpoken,
                timestamp: Date.now(),
                source: "live",
              });
            }
            if (saraSpoken) {
              additions.push({
                id: `live-sara-${Date.now() + 1}`,
                role: "model",
                text: saraSpoken,
                timestamp: Date.now() + 1,
                source: "live",
                actions: turnActions.length > 0 ? turnActions : undefined,
                searchResults: pendingLiveSearchRef.current,
                searchError: pendingLiveSearchErrorRef.current || undefined,
              });
            }
            setMessages((prev) => [...prev, ...additions]);
            if (userSpoken && saraSpoken) {
              void extractAndMergeMemories(userSpoken, saraSpoken);
            }
          }
          liveInputAccRef.current = "";
          liveOutputAccRef.current = "";
          pendingLiveActionsRef.current = [];
          pendingLiveSearchRef.current = undefined;
          pendingLiveSearchErrorRef.current = null;
          setLiveInputTranscript("");
          setLiveOutputTranscript("");

          // Ensure SARA returns to listening after each reply once audio finishes
          if (
            activeSourcesRef.current.size === 0 &&
            !isUserStoppingRef.current
          ) {
            nextStartTimeRef.current = 0;
            setLiveLevel(0);
            liveStatusRef.current = "listening";
            setLiveStatus("listening");
          }
          return;
        }

        if (msg.type === "error") {
          setLiveError(
            msg.message || "SARA's live voice session hit an unexpected issue."
          );
          liveStatusRef.current = "error";
          setLiveStatus("error");
          return;
        }

        if (msg.type === "closed" && !isUserStoppingRef.current) {
          stopLiveVoice();
        }
      };

      ws.onerror = () => {
        setLiveError("Unable to reach SARA's live voice service.");
        liveStatusRef.current = "error";
        setLiveStatus("error");
      };

      ws.onclose = () => {
        setLiveStatus((curr) => {
          if (curr === "error") return "error";
          liveStatusRef.current = "idle";
          return "idle";
        });
      };
    } catch (err) {
      stopLiveVoice();
      setLiveError(
        err instanceof Error
          ? err.message
          : "Microphone access is required for live voice conversation."
      );
      liveStatusRef.current = "error";
      setLiveStatus("error");
    }
  }, [
    applyAssistantActions,
    extractAndMergeMemories,
    handleLaunchApp,
    handleRequestPhoneControl,
    messages,
    notes,
    reminders,
    stopLiveVoice,
    stopTtsAudio,
    timer,
  ]);

  const handleToggleLive = useCallback(() => {
    if (
      liveStatus === "connecting" ||
      liveStatus === "listening" ||
      liveStatus === "speaking"
    ) {
      stopLiveVoice();
    } else {
      void startLiveVoice();
    }
  }, [liveStatus, startLiveVoice, stopLiveVoice]);

  // Voice Note (push-to-record + transcribe)
  const handleToggleVoiceNote = useCallback(async () => {
    if (isRecordingNote && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecordingNote(false);
      return;
    }

    setChatError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordedChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          recordedChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size < 400) return;

        setIsTranscribingNote(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const res = await fetch("/api/transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              audioBase64,
              mimeType: blob.type || "audio/webm",
            }),
          });
          const data = (await res.json()) as {
            transcript?: string;
            error?: string;
          };
          if (!res.ok) {
            throw new Error(data.error || "Could not transcribe voice note.");
          }
          if (data.transcript && data.transcript.trim()) {
            await sendMessageToSara(data.transcript, "voice-note", true);
          }
        } catch (err) {
          setChatError(
            err instanceof Error
              ? err.message
              : "Voice note transcription failed."
          );
        } finally {
          setIsTranscribingNote(false);
        }
      };

      recorder.start();
      setIsRecordingNote(true);
    } catch (err) {
      setChatError(
        err instanceof Error
          ? err.message
          : "Microphone permission is needed to record a voice note."
      );
    }
  }, [isRecordingNote, sendMessageToSara]);

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessageToSara(inputText, "text");
  };

  const handleLanguageQuickChange = (mode: LanguageMode) => {
    setSettings((prev) => ({ ...prev, languageMode: mode }));
  };

  const handleNewChat = () => {
    stopTtsAudio();
    setMessages([]);
    setStagedVisionImage(null);
    setActiveVisionImage(null);
    setChatError(null);
    setActiveView("assistant");
  };

  const handleTryPromptFromCapabilities = (prompt: string) => {
    setActiveView("assistant");
    void sendMessageToSara(prompt, "text");
  };

  const isLiveActive =
    liveStatus === "connecting" ||
    liveStatus === "listening" ||
    liveStatus === "speaking";

  const isBusyWithAudio =
    isLiveActive ||
    isRecordingNote ||
    isTranscribingNote ||
    playingMessageId !== null ||
    isSending;

  useEffect(() => {
    isBusyWithAudioRef.current = isBusyWithAudio;
  }, [isBusyWithAudio]);

  const sendMessageToSaraRef = useRef(sendMessageToSara);
  const startLiveVoiceRef = useRef(startLiveVoice);

  useEffect(() => {
    sendMessageToSaraRef.current = sendMessageToSara;
  }, [sendMessageToSara]);

  useEffect(() => {
    startLiveVoiceRef.current = startLiveVoice;
  }, [startLiveVoice]);

  const showWakeAck = useCallback((text: string) => {
    setWakeAckText(text);
    if (wakeAckTimerRef.current !== null) {
      window.clearTimeout(wakeAckTimerRef.current);
    }
    wakeAckTimerRef.current = window.setTimeout(() => {
      setWakeAckText(null);
      wakeAckTimerRef.current = null;
    }, 5000);
  }, []);

  const clearPendingWakeCommit = useCallback(() => {
    if (wakeCommitTimerRef.current !== null) {
      window.clearTimeout(wakeCommitTimerRef.current);
      wakeCommitTimerRef.current = null;
    }
    wakePendingRemainderRef.current = null;
  }, []);

  const commitWakeActivation = useCallback(
    (remainder: string) => {
      clearPendingWakeCommit();

      const now = Date.now();
      if (now - wakeLastTriggerRef.current < 3000) return;
      if (isBusyWithAudioRef.current) return;
      wakeLastTriggerRef.current = now;

      wakeShouldListenRef.current = false;
      if (wakeRestartTimerRef.current !== null) {
        window.clearTimeout(wakeRestartTimerRef.current);
        wakeRestartTimerRef.current = null;
      }
      if (wakeRecognitionRef.current) {
        try {
          wakeRecognitionRef.current.abort();
        } catch {
          // ignore
        }
        wakeRecognitionRef.current = null;
      }

      setWakeWordStatus("paused");
      setWakeWordError(null);
      playWakeChime();
      setActiveView("assistant");

      const cleanRemainder = remainder.trim();
      if (cleanRemainder.length >= 2) {
        showWakeAck(
          settingsRef.current.languageMode === "english"
            ? `SARA activated — "${cleanRemainder}"`
            : `SARA active — "${cleanRemainder}"`
        );
        void sendMessageToSaraRef.current(cleanRemainder, "voice-note", true);
      } else {
        showWakeAck(
          settingsRef.current.languageMode === "english"
            ? "SARA activated — Yes, I'm listening"
            : "SARA active — जी, बताइए? मैं सुन रही हूँ"
        );
        void startLiveVoiceRef.current({ wakeTriggered: true });
      }
    },
    [clearPendingWakeCommit, showWakeAck]
  );

  const handleToggleWakeWordEnabled = useCallback(
    (enabled: boolean) => {
      clearPendingWakeCommit();
      wakeFatalErrorRef.current = false;
      wakeErrorStreakRef.current = 0;
      wakeLastErrorKindRef.current = null;
      setWakeWordError(null);
      setWakeWordPaused(false);
      setSettings((prev) => ({ ...prev, wakeWordEnabled: enabled }));
      if (!enabled) {
        setWakeWordStatus(speechRecognitionSupported ? "off" : "unsupported");
      }
    },
    [clearPendingWakeCommit, speechRecognitionSupported]
  );

  const handleToggleWakeWordPaused = useCallback(() => {
    clearPendingWakeCommit();
    wakeFatalErrorRef.current = false;
    wakeErrorStreakRef.current = 0;
    wakeLastErrorKindRef.current = null;
    setWakeWordError(null);
    setWakeWordPaused((prev) => !prev);
  }, [clearPendingWakeCommit]);

  const handleRetryWakeWord = useCallback(() => {
    clearPendingWakeCommit();
    wakeFatalErrorRef.current = false;
    wakeErrorStreakRef.current = 0;
    wakeLastErrorKindRef.current = null;
    setWakeWordError(null);
    setWakeWordPaused(false);
    setWakeRetryTick((t) => t + 1);
  }, [clearPendingWakeCommit]);

  // Auto-recover wake word when network comes back online or tab becomes visible
  useEffect(() => {
    const handleOnline = () => {
      if (
        settingsRef.current.wakeWordEnabled &&
        !wakeWordPaused &&
        !isBusyWithAudioRef.current &&
        !wakeFatalErrorRef.current
      ) {
        wakeErrorStreakRef.current = 0;
        wakeLastErrorKindRef.current = null;
        setWakeWordError(null);
        setWakeRetryTick((t) => t + 1);
      }
    };
    const handleVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        settingsRef.current.wakeWordEnabled &&
        !wakeWordPaused &&
        !isBusyWithAudioRef.current &&
        !wakeFatalErrorRef.current &&
        !wakeRecognitionRef.current
      ) {
        setWakeRetryTick((t) => t + 1);
      }
    };
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [wakeWordPaused]);

  // Browser SpeechRecognition lifecycle for "SARA" / "Hey SARA" wake word
  useEffect(() => {
    if (wakeRestartTimerRef.current !== null) {
      window.clearTimeout(wakeRestartTimerRef.current);
      wakeRestartTimerRef.current = null;
    }

    if (!speechRecognitionSupported) {
      wakeShouldListenRef.current = false;
      setWakeWordStatus("unsupported");
      return;
    }

    if (!settings.wakeWordEnabled) {
      wakeShouldListenRef.current = false;
      if (wakeRecognitionRef.current) {
        try {
          wakeRecognitionRef.current.abort();
        } catch {
          // ignore
        }
        wakeRecognitionRef.current = null;
      }
      setWakeWordStatus("off");
      return;
    }

    if (wakeWordPaused || isBusyWithAudio) {
      wakeShouldListenRef.current = false;
      if (wakeRecognitionRef.current) {
        try {
          wakeRecognitionRef.current.abort();
        } catch {
          // ignore
        }
        wakeRecognitionRef.current = null;
      }
      setWakeWordStatus("paused");
      return;
    }

    if (wakeFatalErrorRef.current) {
      wakeShouldListenRef.current = false;
      setWakeWordStatus("error");
      return;
    }

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      wakeShouldListenRef.current = false;
      setWakeWordError(
        "Offline — wake-word recognition paused until internet reconnects."
      );
      setWakeWordStatus("error");
      return;
    }

    const SpeechCtor = getSpeechRecognitionConstructor();
    if (!SpeechCtor) {
      wakeShouldListenRef.current = false;
      setWakeWordStatus("unsupported");
      return;
    }

    wakeShouldListenRef.current = true;
    let cancelled = false;
    let recognitionInstance: BrowserSpeechRecognition | null = null;
    let hasTriggeredInInstance = false;

    const startRecognition = () => {
      if (
        cancelled ||
        !wakeShouldListenRef.current ||
        isBusyWithAudioRef.current ||
        wakeFatalErrorRef.current
      ) {
        return;
      }

      const recognition = new SpeechCtor();
      recognitionInstance = recognition;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 5;
      recognition.lang = settings.languageMode === "hindi" ? "hi-IN" : "en-IN";
      processedFinalUntilRef.current = -1;
      wakeLastErrorKindRef.current = null;
      wakeRecognitionRef.current = recognition;
      setWakeWordStatus("starting");

      recognition.onstart = () => {
        if (cancelled || hasTriggeredInInstance) return;
        wakeLastErrorKindRef.current = null;
        setWakeWordError(null);
        setWakeWordStatus("listening");
      };

      recognition.onresult = (event) => {
        if (
          cancelled ||
          hasTriggeredInInstance ||
          isBusyWithAudioRef.current
        ) {
          return;
        }
        wakeErrorStreakRef.current = 0;
        wakeLastErrorKindRef.current = null;

        const candidate = findWakeWordInRecognitionEvent(
          event,
          processedFinalUntilRef.current
        );
        if (!candidate) return;

        if (candidate.isFinal) {
          processedFinalUntilRef.current = candidate.resultIndex;
          hasTriggeredInInstance = true;
          commitWakeActivation(candidate.remainder);
          return;
        }

        // Partial match: capture any trailing words briefly, without letting onend discard it
        const prevPending = wakePendingRemainderRef.current;
        wakePendingRemainderRef.current = candidate.remainder;

        if (
          wakeCommitTimerRef.current === null ||
          (prevPending !== null &&
            candidate.remainder.length > prevPending.length)
        ) {
          if (wakeCommitTimerRef.current !== null) {
            window.clearTimeout(wakeCommitTimerRef.current);
          }
          wakeCommitTimerRef.current = window.setTimeout(() => {
            if (hasTriggeredInInstance || isBusyWithAudioRef.current) return;
            hasTriggeredInInstance = true;
            commitWakeActivation(wakePendingRemainderRef.current ?? "");
          }, 220);
        }
      };

      recognition.onerror = (event) => {
        if (cancelled) return;
        wakeLastErrorKindRef.current = event.error;

        if (
          event.error === "not-allowed" ||
          event.error === "service-not-allowed"
        ) {
          clearPendingWakeCommit();
          wakeFatalErrorRef.current = true;
          wakeShouldListenRef.current = false;
          setWakeWordError(
            "Microphone permission was denied. Allow mic access or activate SARA manually."
          );
          setWakeWordStatus("error");
          return;
        }

        if (event.error === "audio-capture") {
          clearPendingWakeCommit();
          wakeFatalErrorRef.current = true;
          wakeShouldListenRef.current = false;
          setWakeWordError(
            "No active microphone was detected for wake-word listening."
          );
          setWakeWordStatus("error");
          return;
        }

        if (event.error === "network") {
          setWakeWordError(
            "Speech recognition network interrupted. Attempting to recover..."
          );
          setWakeWordStatus("starting");
          return;
        }

        if (event.error !== "no-speech" && event.error !== "aborted") {
          setWakeWordStatus("starting");
        }
      };

      recognition.onend = () => {
        if (wakeRecognitionRef.current === recognition) {
          wakeRecognitionRef.current = null;
        }
        if (cancelled) return;

        // If recognition ended right after hearing a partial wake word, activate immediately
        if (
          wakePendingRemainderRef.current !== null &&
          !hasTriggeredInInstance &&
          !isBusyWithAudioRef.current
        ) {
          hasTriggeredInInstance = true;
          commitWakeActivation(wakePendingRemainderRef.current);
          return;
        }

        if (wakeFatalErrorRef.current) {
          setWakeWordStatus("error");
          return;
        }

        if (
          !wakeShouldListenRef.current ||
          isBusyWithAudioRef.current ||
          !settingsRef.current.wakeWordEnabled
        ) {
          setWakeWordStatus(
            settingsRef.current.wakeWordEnabled ? "paused" : "off"
          );
          return;
        }

        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          setWakeWordError(
            "Offline — wake-word recognition paused until internet reconnects."
          );
          setWakeWordStatus("error");
          return;
        }

        const errKind = wakeLastErrorKindRef.current;
        const isErrorRestart =
          Boolean(errKind) && errKind !== "no-speech" && errKind !== "aborted";

        if (isErrorRestart) {
          wakeErrorStreakRef.current += 1;
          if (wakeErrorStreakRef.current > 5) {
            wakeFatalErrorRef.current = true;
            wakeShouldListenRef.current = false;
            setWakeWordError(
              "Wake-word recognition could not recover from interruptions. Click Retry or activate manually."
            );
            setWakeWordStatus("error");
            return;
          }
        } else {
          wakeErrorStreakRef.current = 0;
        }

        const restartDelay = isErrorRestart
          ? Math.min(8000, 1000 * Math.pow(2, wakeErrorStreakRef.current - 1))
          : 250;

        setWakeWordStatus("starting");
        wakeRestartTimerRef.current = window.setTimeout(() => {
          if (
            !cancelled &&
            wakeShouldListenRef.current &&
            !isBusyWithAudioRef.current &&
            !wakeFatalErrorRef.current
          ) {
            setWakeRetryTick((t) => t + 1);
          }
        }, restartDelay);
      };

      try {
        recognition.start();
      } catch (err) {
        wakeRecognitionRef.current = null;
        wakeShouldListenRef.current = false;
        setWakeWordError(
          err instanceof Error
            ? err.message
            : "Could not start browser speech recognition."
        );
        setWakeWordStatus("error");
      }
    };

    // Wait briefly after recent activation/audio so speaker tail doesn't self-trigger
    const msSinceLastTrigger = Date.now() - wakeLastTriggerRef.current;
    const initialDelay = msSinceLastTrigger < 600 ? 500 : 0;

    if (initialDelay > 0) {
      setWakeWordStatus("starting");
      wakeRestartTimerRef.current = window.setTimeout(() => {
        wakeRestartTimerRef.current = null;
        startRecognition();
      }, initialDelay);
    } else {
      startRecognition();
    }

    return () => {
      cancelled = true;
      if (wakeRestartTimerRef.current !== null) {
        window.clearTimeout(wakeRestartTimerRef.current);
        wakeRestartTimerRef.current = null;
      }
      if (recognitionInstance) {
        try {
          recognitionInstance.abort();
        } catch {
          // ignore
        }
        if (wakeRecognitionRef.current === recognitionInstance) {
          wakeRecognitionRef.current = null;
        }
      }
    };
  }, [
    clearPendingWakeCommit,
    commitWakeActivation,
    isBusyWithAudio,
    settings.languageMode,
    settings.wakeWordEnabled,
    speechRecognitionSupported,
    wakeRetryTick,
    wakeWordPaused,
  ]);

  const activeAudioLevel = isLiveActive ? liveLevel : ttsLevel;

  const navItems: Array<{ id: WorkspaceView; label: string }> = [
    { id: "assistant", label: "Assistant" },
    { id: "voice-studio", label: "Voice Studio" },
    { id: "tasks-notes", label: "Tasks & Notes" },
    { id: "capabilities", label: "Capabilities" },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-[#0B0F17] dark:text-slate-100">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-[#0B0F17]/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-3.5">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#assistant"
            onClick={(e) => {
              e.preventDefault();
              setActiveView("assistant");
            }}
            className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-100"
          >
            SARA
          </a>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Primary Navigation"
            className="hidden items-center gap-7 md:flex"
          >
            {navItems.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`border-b-2 py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? "border-teal-700 text-teal-800 dark:border-teal-400 dark:text-teal-300"
                      : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action button */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleToggleLive}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                isLiveActive
                  ? "bg-rose-600 text-white hover:bg-rose-700"
                  : "bg-teal-700 text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
              }`}
            >
              <Mic className="h-4 w-4" />
              <span>{isLiveActive ? "End Voice Call" : "Talk to SARA"}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile View Switcher */}
      <div className="border-b border-slate-200 bg-white px-4 py-2 md:hidden dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="flex items-center gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                  active
                    ? "bg-teal-700 text-white dark:bg-teal-600"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Workspace Utility Toolbar (below header) */}
      <div className="border-b border-slate-200/80 bg-slate-50/80 dark:border-slate-800/80 dark:bg-[#0E131D]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Female Voice Assistant</span>
            <span aria-hidden="true">·</span>
            <span>{settings.voiceName}</span>
            <span aria-hidden="true">·</span>
            <span>
              {reminders.filter((r) => !r.completed).length} active reminders
            </span>

            {settings.wakeWordEnabled && (
              <>
                <span aria-hidden="true">·</span>
                {wakeWordStatus === "listening" ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-teal-700 dark:text-teal-400">
                    <Mic className="h-3.5 w-3.5" />
                    <span>Listening for &ldquo;SARA&rdquo; / &ldquo;Hey SARA&rdquo;</span>
                  </span>
                ) : wakeWordStatus === "starting" ? (
                  <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    <span>
                      {wakeWordError || "Starting wake-word mic..."}
                    </span>
                  </span>
                ) : wakeWordStatus === "error" ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-rose-600 dark:text-rose-400">
                    <MicOff className="h-3.5 w-3.5" />
                    <span>{wakeWordError || "Wake-word mic inactive"}</span>
                  </span>
                ) : wakeWordStatus === "unsupported" ? (
                  <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    <MicOff className="h-3.5 w-3.5" />
                    <span>Wake word unsupported</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                    <Pause className="h-3.5 w-3.5" />
                    <span>
                      {wakeWordPaused
                        ? "Wake word paused"
                        : "Wake word paused (SARA active)"}
                    </span>
                  </span>
                )}

                <div className="inline-flex items-center gap-1">
                  {wakeWordStatus === "error" ? (
                    <button
                      type="button"
                      onClick={handleRetryWakeWord}
                      className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 dark:bg-teal-600"
                    >
                      <Play className="h-3 w-3" />
                      <span>Retry</span>
                    </button>
                  ) : wakeWordStatus !== "unsupported" ? (
                    <button
                      type="button"
                      onClick={handleToggleWakeWordPaused}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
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
                    onClick={() => handleToggleWakeWordEnabled(false)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Square className="h-3 w-3" />
                    <span>Stop</span>
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Language Quick Segmented Control */}
            <div
              role="group"
              aria-label="Conversation language"
              className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-800"
            >
              {(
                [
                  { id: "bilingual", label: "Hindi + English" },
                  { id: "hindi", label: "हिंदी" },
                  { id: "english", label: "English" },
                ] as Array<{ id: LanguageMode; label: string }>
              ).map((lang) => (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => handleLanguageQuickChange(lang.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    settings.languageMode === lang.id
                      ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleNewChat}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Chat</span>
            </button>

            <button
              type="button"
              aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
              onClick={() => setDarkMode((prev) => !prev)}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {darkMode ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
              <span>{darkMode ? "Light" : "Dark"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-6 py-8">
        {/* In-App Due Reminder Alert Banner */}
        {dueAlertIds.length > 0 && (
          <div className="mb-6 space-y-2">
            {dueAlertIds
              .map((id) => reminders.find((r) => r.id === id && !r.completed))
              .filter((r): r is ReminderItem => Boolean(r))
              .map((dueItem) => (
                <div
                  key={dueItem.id}
                  role="status"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-sm text-amber-950 shadow-sm dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-100"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-200/80 text-amber-900 dark:bg-amber-800/60 dark:text-amber-200">
                      <BellRing className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-semibold">
                        Reminder Due: {dueItem.title}
                      </p>
                      <p className="text-xs opacity-80">
                        Scheduled for {dueItem.dueLabel}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setReminders((prev) =>
                          prev.map((r) =>
                            r.id === dueItem.id ? { ...r, completed: true } : r
                          )
                        );
                        setDueAlertIds((prev) =>
                          prev.filter((aid) => aid !== dueItem.id)
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 dark:bg-teal-600"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Complete</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSnoozeReminder(dueItem.id, 10)}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100/60 whitespace-nowrap shrink-0 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      <span>Snooze 10m</span>
                    </button>
                    <button
                      type="button"
                      aria-label="Dismiss reminder alert"
                      onClick={() =>
                        setDueAlertIds((prev) =>
                          prev.filter((aid) => aid !== dueItem.id)
                        )
                      }
                      className="rounded-lg p-1.5 text-amber-800 hover:bg-amber-200/60 dark:text-amber-200 dark:hover:bg-amber-900/40"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        )}

        {activeView === "assistant" && (
          <div className="grid items-start gap-8 lg:grid-cols-[1fr_360px]">
            {/* Conversation Canvas */}
            <section className="flex min-h-[640px] flex-col justify-between rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131822]">
              {/* Conversation Messages or Personal Greeting */}
              <div className="flex-1 space-y-6 overflow-y-auto p-6 sm:p-8">
                {messages.length === 0 ? (
                  <div className="mx-auto max-w-2xl py-6">
                    <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
                      <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                        <img
                          src="/src/assets/images/sara_emblem_1795459629848.jpg"
                          alt="SARA Assistant"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div>
                        <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
                          {greeting.english} · {greeting.hindi}
                        </p>
                        <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                          Hi, I&apos;m SARA.
                        </h1>
                        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                          I&apos;m your calm, friendly female AI assistant. Speak
                          or type naturally in Hindi, English, or Hinglish—I&apos;m
                          here to help you think, write, organize, and unwind.
                        </p>
                      </div>
                    </div>

                    <div className="mt-6 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          playingMessageId === "greeting-sample"
                            ? stopTtsAudio()
                            : void speakText(
                                greeting.spokenSample,
                                "greeting-sample"
                              )
                        }
                        className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0 dark:bg-teal-600 dark:hover:bg-teal-500"
                      >
                        {playingMessageId === "greeting-sample" ? (
                          <>
                            <Square className="h-4 w-4" />
                            <span>Stop Greeting</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-4 w-4" />
                            <span>Hear SARA&apos;s Greeting</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveView("voice-studio")}
                        className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <SlidersHorizontal className="h-4 w-4" />
                        <span>Voice Settings</span>
                      </button>
                    </div>

                    {/* Quick Bilingual Starters */}
                    <div className="mt-10 border-t border-slate-100 pt-6 dark:border-slate-800">
                      <h2 className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
                        Try asking SARA
                      </h2>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        {QUICK_STARTERS.map((starter) => (
                          <button
                            key={starter.label}
                            type="button"
                            onClick={() =>
                              void sendMessageToSara(starter.prompt, "text")
                            }
                            className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-left transition-colors hover:border-teal-600/40 hover:bg-teal-50/40 dark:border-slate-800 dark:bg-slate-900/40 dark:hover:border-teal-500/40 dark:hover:bg-teal-950/20"
                          >
                            <p className="text-xs font-semibold text-teal-800 dark:text-teal-400">
                              {starter.label}
                            </p>
                            <p className="mt-1 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                              {starter.prompt}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {messages.map((msg) => {
                      const isUser = msg.role === "user";
                      const isPlaying = playingMessageId === msg.id;
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${
                            isUser ? "items-end" : "items-start"
                          }`}
                        >
                          <div className="mb-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              {isUser ? "You" : "SARA"}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {new Date(msg.timestamp).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                            {msg.source === "live" && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Live voice</span>
                              </>
                            )}
                            {msg.source === "voice-note" && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Voice note</span>
                              </>
                            )}
                          </div>

                          <div
                            className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed sm:max-w-[78%] ${
                              isUser
                                ? "bg-teal-700 text-white dark:bg-teal-600"
                                : "border border-slate-200 bg-slate-50/80 text-slate-900 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-100"
                            }`}
                          >
                            {msg.imageAttachment && (
                              <div className="mb-2.5">
                                {msg.imageAttachment.previewDataUrl ? (
                                  <img
                                    src={msg.imageAttachment.previewDataUrl}
                                    alt={
                                      msg.imageAttachment.fileName ||
                                      "Shared image for SARA vision"
                                    }
                                    className="max-h-56 w-auto rounded-xl border border-white/20 object-contain bg-slate-950/10"
                                  />
                                ) : (
                                  <div className="rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-[11px]">
                                    Image shared (
                                    {msg.imageAttachment.source === "camera"
                                      ? "Camera capture"
                                      : "Uploaded photo"}
                                    )
                                  </div>
                                )}
                              </div>
                            )}
                            <p className="whitespace-pre-wrap">{msg.text}</p>

                            {/* Web search sources & links */}
                            {!isUser &&
                              msg.searchResults &&
                              msg.searchResults.sources.length > 0 && (
                                <div className="mt-3 space-y-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-700">
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-teal-800 dark:text-teal-300">
                                    <span className="inline-flex items-center gap-1.5">
                                      <Globe className="h-3.5 w-3.5 shrink-0" />
                                      <span>Web Sources</span>
                                    </span>
                                    {msg.searchResults.queries[0] && (
                                      <span className="truncate font-normal text-slate-500 dark:text-slate-400">
                                        {msg.searchResults.queries[0]}
                                      </span>
                                    )}
                                  </div>
                                  <div className="grid gap-1.5 sm:grid-cols-2">
                                    {msg.searchResults.sources.map((src, idx) => {
                                      const safeHref = sanitizeSearchUrl(src.url);
                                      if (!safeHref) return null;
                                      return (
                                        <a
                                          key={`${safeHref}-${idx}`}
                                          href={safeHref}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="group flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs transition-colors hover:border-teal-600/50 hover:bg-teal-50/50 dark:border-slate-700 dark:bg-slate-800/80 dark:hover:border-teal-500/50 dark:hover:bg-teal-950/30"
                                        >
                                          <div className="min-w-0">
                                            <p className="truncate font-medium text-slate-800 group-hover:text-teal-800 dark:text-slate-200 dark:group-hover:text-teal-300">
                                              {src.title}
                                            </p>
                                            {src.domain && (
                                              <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                                                {src.domain}
                                              </p>
                                            )}
                                          </div>
                                          <ExternalLink className="h-3 w-3 shrink-0 text-slate-400 group-hover:text-teal-700 dark:group-hover:text-teal-300" />
                                        </a>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                            {/* Clear notice if internet search failed */}
                            {!isUser && msg.searchError && (
                              <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-2 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-300">
                                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                <span>{msg.searchError}</span>
                              </div>
                            )}

                            {/* Actions confirmed or prepared by SARA */}
                            {!isUser &&
                              msg.actions &&
                              msg.actions.length > 0 && (
                                <div className="mt-3 space-y-1.5 border-t border-slate-200/80 pt-2.5 text-xs text-teal-800 dark:border-slate-700 dark:text-teal-300">
                                  {msg.actions.map((act, idx) => {
                                    if (
                                      act.type === "open_app" ||
                                      act.type === "phone_control"
                                    ) {
                                      const pc = act.phoneControl ?? {
                                        actionType: "open_app" as const,
                                        appId: act.appId,
                                        appName: act.appName,
                                        fallbackUrl: act.webUrl,
                                        requiresConfirmation: false,
                                        reasonSummary: `Open ${act.appName || "App"}`,
                                      };
                                      const envInfo = getPhoneControlEnvironment();
                                      const isDirectAppLaunch =
                                        pc.actionType === "open_app";
                                      const safeLink = sanitizePhoneActionUrl(
                                        envInfo.isAndroid
                                          ? pc.androidIntentUrl ||
                                              pc.fallbackUrl ||
                                              act.webUrl
                                          : pc.fallbackUrl || act.webUrl
                                      );
                                      const safeWebFallback =
                                        sanitizePhoneActionUrl(
                                          pc.fallbackUrl || act.webUrl
                                        );
                                      return (
                                        <div
                                          key={idx}
                                          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                                            isDirectAppLaunch
                                              ? "border-teal-200/80 bg-teal-50/70 text-teal-950 dark:border-teal-800/50 dark:bg-teal-950/30 dark:text-teal-100"
                                              : "border-amber-200/80 bg-amber-50/70 text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-100"
                                          }`}
                                        >
                                          <div className="min-w-0">
                                            <p className="font-medium">
                                              {pc.reasonSummary}
                                            </p>
                                            {isDirectAppLaunch && (
                                              <p className="mt-0.5 text-[11px] opacity-80">
                                                Runtime: {envInfo.runtimeLabel}
                                              </p>
                                            )}
                                            {pc.smsBody && (
                                              <p className="mt-0.5 truncate text-[11px] opacity-80">
                                                &ldquo;{pc.smsBody}&rdquo;
                                              </p>
                                            )}
                                          </div>
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            {!isDirectAppLaunch ? (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleConfirmPhoneControl({
                                                    ...pc,
                                                    id: `msg-${msg.id}-${idx}`,
                                                    status: "confirmed",
                                                  })
                                                }
                                                className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0 dark:bg-teal-600 dark:hover:bg-teal-500"
                                              >
                                                <Check className="h-3 w-3" />
                                                <span>Confirm &amp; Open</span>
                                              </button>
                                            ) : (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleConfirmPhoneControl({
                                                    ...pc,
                                                    id: `msg-${msg.id}-${idx}`,
                                                    requiresConfirmation: false,
                                                    status: "confirmed",
                                                  })
                                                }
                                                className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0 dark:bg-teal-600 dark:hover:bg-teal-500"
                                              >
                                                <ExternalLink className="h-3 w-3" />
                                                <span>
                                                  Open{" "}
                                                  {pc.appName ||
                                                    act.appName ||
                                                    "App"}
                                                </span>
                                              </button>
                                            )}
                                            {safeWebFallback &&
                                              safeWebFallback !== safeLink && (
                                                <a
                                                  href={safeWebFallback}
                                                  target={
                                                    safeWebFallback.startsWith(
                                                      "http"
                                                    )
                                                      ? "_blank"
                                                      : undefined
                                                  }
                                                  rel={
                                                    safeWebFallback.startsWith(
                                                      "http"
                                                    )
                                                      ? "noopener noreferrer"
                                                      : undefined
                                                  }
                                                  className="inline-flex items-center gap-1 rounded-md border border-teal-700/30 bg-white px-2.5 py-1 text-[11px] font-medium text-teal-800 transition-colors hover:bg-teal-50 whitespace-nowrap shrink-0 dark:border-teal-700 dark:bg-slate-900 dark:text-teal-300"
                                                >
                                                  <span>Open Web</span>
                                                  <ExternalLink className="h-3 w-3" />
                                                </a>
                                              )}
                                            {!isDirectAppLaunch && safeLink && (
                                              <a
                                                href={safeLink}
                                                target={
                                                  safeLink.startsWith("http")
                                                    ? "_blank"
                                                    : undefined
                                                }
                                                rel={
                                                  safeLink.startsWith("http")
                                                    ? "noopener noreferrer"
                                                    : undefined
                                                }
                                                className="inline-flex items-center gap-1 rounded-md border border-teal-700/30 bg-white px-2.5 py-1 text-[11px] font-medium text-teal-800 transition-colors hover:bg-teal-50 whitespace-nowrap shrink-0 dark:border-teal-700 dark:bg-slate-900 dark:text-teal-300"
                                              >
                                                <span>Open Link</span>
                                                <ExternalLink className="h-3 w-3" />
                                              </a>
                                            )}
                                          </div>
                                        </div>
                                      );
                                    }

                                    return (
                                      <div
                                        key={idx}
                                        className="flex items-center gap-1.5"
                                      >
                                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                        <span>
                                          {act.type === "add_reminder"
                                            ? `Reminder added: ${act.title} (${buildScheduledReminderFields({ dueDate: act.dueDate, dueTime: act.dueTime, dueLabel: act.dueLabel }).dueLabel})`
                                            : act.type === "update_reminder"
                                              ? `Reminder updated: ${act.title || act.targetTitle}`
                                              : act.type === "complete_reminder"
                                                ? `Reminder completed: ${act.targetTitle || act.title}`
                                                : act.type === "delete_reminder"
                                                  ? `Reminder deleted: ${act.targetTitle || act.title}`
                                                  : act.type === "save_note"
                                                    ? `Note saved: ${act.title}`
                                                    : act.type === "save_memory"
                                                      ? `Memory saved: ${act.memoryContent}`
                                                      : act.type === "forget_memory"
                                                        ? `Memory removed: ${act.memoryContent}`
                                                        : `Focus timer started: ${act.label} (${act.minutes} min)`}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                          </div>

                          {!isUser && (
                            <button
                              type="button"
                              onClick={() =>
                                isPlaying
                                  ? stopTtsAudio()
                                  : void speakText(msg.text, msg.id)
                              }
                              className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition-colors hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-400"
                            >
                              {isPlaying ? (
                                <>
                                  <Square className="h-3 w-3" />
                                  <span>Stop audio</span>
                                </>
                              ) : (
                                <>
                                  <Volume2 className="h-3.5 w-3.5" />
                                  <span>Listen</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      );
                    })}

                    {isSending && (
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <Loader2 className="h-4 w-4 animate-spin text-teal-700 dark:text-teal-400" />
                        <span>SARA is thinking...</span>
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>
                )}
              </div>

              {/* Error banner if any */}
              {chatError && (
                <div
                  role="alert"
                  className="mx-6 mb-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300"
                >
                  {chatError}
                </div>
              )}

              {/* Composer */}
              <form
                onSubmit={handleFormSubmit}
                className="border-t border-slate-200 p-4 dark:border-slate-800"
              >
                <input
                  ref={imageFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(e) => void handleVisionFileChange(e)}
                  className="hidden"
                  aria-hidden="true"
                />

                {stagedVisionImage && (
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-2.5 dark:border-teal-800/50 dark:bg-teal-950/30">
                    <div className="flex min-w-0 items-center gap-3">
                      <img
                        src={stagedVisionImage.previewDataUrl}
                        alt="Selected image preview"
                        className="h-14 w-14 shrink-0 rounded-lg border border-slate-200 object-cover dark:border-slate-700"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {stagedVisionImage.source === "camera"
                            ? "Camera photo ready"
                            : stagedVisionImage.fileName || "Uploaded image ready"}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              void sendMessageToSara(
                                "इस तस्वीर में क्या दिख रहा है? आसान हिंदी में बताइए।",
                                "text",
                                true,
                                stagedVisionImage
                              )
                            }
                            disabled={isSending}
                            className="rounded-lg border border-teal-700/30 bg-white px-2 py-0.5 text-[11px] font-medium text-teal-800 hover:bg-teal-50 dark:border-teal-700 dark:bg-slate-900 dark:text-teal-300"
                          >
                            Explain in Hindi
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void sendMessageToSara(
                                "Identify the objects, machines, or tools visible in this image.",
                                "text",
                                true,
                                stagedVisionImage
                              )
                            }
                            disabled={isSending}
                            className="rounded-lg border border-teal-700/30 bg-white px-2 py-0.5 text-[11px] font-medium text-teal-800 hover:bg-teal-50 dark:border-teal-700 dark:bg-slate-900 dark:text-teal-300"
                          >
                            Identify objects &amp; tools
                          </button>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStagedVisionImage(null)}
                      aria-label="Remove attached image"
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-white hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {!stagedVisionImage && activeVisionImage && (
                  <div className="mb-2.5 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                    <div className="flex min-w-0 items-center gap-2">
                      <img
                        src={activeVisionImage.previewDataUrl}
                        alt="Active image context"
                        className="h-7 w-7 shrink-0 rounded object-cover"
                      />
                      <span className="truncate">
                        Follow-up questions apply to your last shared image
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveVisionImage(null)}
                      className="shrink-0 font-medium text-teal-700 hover:underline dark:text-teal-400"
                    >
                      Clear
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleToggleVoiceNote()}
                    disabled={isTranscribingNote || isSending}
                    title="Record a voice note in Hindi or English"
                    aria-label={
                      isRecordingNote
                        ? "Stop recording voice note"
                        : "Record voice note"
                    }
                    className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                      isRecordingNote
                        ? "border-rose-600 bg-rose-600 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    }`}
                  >
                    {isTranscribingNote ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : isRecordingNote ? (
                      <Square className="h-4 w-4" />
                    ) : (
                      <Mic className="h-4 w-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => imageFileInputRef.current?.click()}
                    disabled={isSending || isProcessingImage}
                    title="Upload an image for SARA to analyze"
                    aria-label="Upload image for SARA to analyze"
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    {isProcessingImage ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ImagePlus className="h-4 w-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsCameraModalOpen(true)}
                    disabled={isSending || isProcessingImage}
                    title="Capture photo with camera (asks permission first)"
                    aria-label="Open camera to capture photo"
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Camera className="h-4 w-4" />
                  </button>

                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder={
                      isRecordingNote
                        ? "Recording voice note... click stop when done"
                        : isTranscribingNote
                          ? "Transcribing your voice..."
                          : stagedVisionImage
                            ? "Ask about this image (or press Send to analyze)..."
                            : "Ask SARA anything in Hindi or English..."
                    }
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />

                  <button
                    type="submit"
                    disabled={
                      (!inputText.trim() && !stagedVisionImage) ||
                      isSending ||
                      isProcessingImage
                    }
                    aria-label="Send message to SARA"
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-45 whitespace-nowrap shrink-0 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    <Send className="h-4 w-4" />
                    <span className="hidden sm:inline">Send</span>
                  </button>
                </div>
              </form>
            </section>

            {/* Right Companion Rail */}
            <aside className="space-y-6">
              <VoiceOrb
                liveStatus={liveStatus}
                isSpeakingTts={playingMessageId !== null}
                audioLevel={activeAudioLevel}
                isMicMuted={isMicMuted}
                liveInputTranscript={liveInputTranscript}
                liveOutputTranscript={liveOutputTranscript}
                liveError={liveError}
                settings={settings}
                wakeWordStatus={wakeWordStatus}
                wakeWordPaused={wakeWordPaused}
                wakeWordError={wakeWordError}
                wakeAckText={wakeAckText}
                onToggleLive={handleToggleLive}
                onToggleMute={() => setIsMicMuted((m) => !m)}
                onStopTts={stopTtsAudio}
                onToggleWakeWordPaused={handleToggleWakeWordPaused}
                onStopWakeWord={() => handleToggleWakeWordEnabled(false)}
                onRetryWakeWord={handleRetryWakeWord}
              />

              <AppLauncherPanel
                pendingControl={pendingPhoneControl}
                lastOutcome={appLaunchOutcome}
                onRequestPhoneControl={handleRequestPhoneControl}
                onConfirmPhoneControl={handleConfirmPhoneControl}
                onCancelPhoneControl={handleCancelPhoneControl}
                onLaunchApp={handleLaunchApp}
                onDismissOutcome={() => setAppLaunchOutcome(null)}
              />

              {/* Quick Voice & Auto-Speak Controls */}
              <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#131822]">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Voice Preferences
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveView("voice-studio")}
                    className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
                  >
                    Customize
                  </button>
                </div>

                <div className="mt-3.5 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    {(["Kore", "Zephyr"] as const).map((voice) => (
                      <button
                        key={voice}
                        type="button"
                        onClick={() =>
                          setSettings((prev) => ({ ...prev, voiceName: voice }))
                        }
                        className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                          settings.voiceName === voice
                            ? "border-teal-600 bg-teal-50/70 font-semibold text-teal-900 dark:border-teal-500 dark:bg-teal-950/30 dark:text-teal-200"
                            : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800/50"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span>{voice}</span>
                          <Waves className="h-3.5 w-3.5 opacity-70" />
                        </div>
                        <span className="mt-0.5 block text-[11px] font-normal opacity-80">
                          {voice === "Kore" ? "Calm & warm" : "Bright & friendly"}
                        </span>
                      </button>
                    ))}
                  </div>

                  <label className="flex cursor-pointer items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Auto-speak replies
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.autoSpeak}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          autoSpeak: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded accent-teal-700"
                    />
                  </label>
                </div>
              </section>

              {/* Workspace Snapshot: Active Timer & Next Reminders */}
              <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#131822]">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Upcoming &amp; Focus
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveView("tasks-notes")}
                    className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
                  >
                    Open planner
                  </button>
                </div>

                {timer && (
                  <div className="mt-3 flex items-center justify-between rounded-xl bg-teal-50/70 px-3.5 py-2.5 dark:bg-teal-950/30">
                    <span className="text-xs font-medium text-teal-900 dark:text-teal-200">
                      {timer.label}
                    </span>
                    <span className="font-mono text-sm font-semibold tabular-nums text-teal-800 dark:text-teal-300">
                      {String(Math.floor(timer.remainingSeconds / 60)).padStart(
                        2,
                        "0"
                      )}
                      :{String(timer.remainingSeconds % 60).padStart(2, "0")}
                    </span>
                  </div>
                )}

                <div className="mt-3 space-y-2.5">
                  {reminders.filter((r) => !r.completed).length === 0 ? (
                    <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      No upcoming reminders. Ask SARA in Hindi or English to
                      schedule one anytime.
                    </p>
                  ) : (
                    sortRemindersForPlanner(
                      reminders.filter((r) => !r.completed)
                    )
                      .slice(0, 4)
                      .map((item) => {
                        const timing = classifyReminderTiming(item);
                        return (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setReminders((prev) =>
                                  prev.map((r) =>
                                    r.id === item.id
                                      ? { ...r, completed: true }
                                      : r
                                  )
                                )
                              }
                              title="Mark reminder complete"
                              className="flex min-w-0 flex-1 items-center gap-2 text-left group"
                            >
                              <span className="h-3.5 w-3.5 shrink-0 rounded border border-slate-300 group-hover:border-teal-600 dark:border-slate-600" />
                              <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                                {item.title}
                              </span>
                            </button>
                            <span
                              className={`shrink-0 ${
                                timing === "overdue"
                                  ? "font-semibold text-rose-600 dark:text-rose-400"
                                  : timing === "today"
                                    ? "font-medium text-teal-700 dark:text-teal-400"
                                    : "text-slate-500 dark:text-slate-400"
                              }`}
                            >
                              {item.dueLabel}
                            </span>
                          </div>
                        );
                      })
                  )}
                </div>

                {/* Compact Browser & Background Notification Notice */}
                <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-400">
                      {notificationStatus.permission === "granted" ? (
                        <BellRing className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                      ) : notificationStatus.permission === "default" ? (
                        <Bell className="h-3.5 w-3.5 text-slate-500" />
                      ) : (
                        <BellOff className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                      )}
                      <span>
                        {notificationStatus.permission === "granted"
                          ? "Tab alerts enabled"
                          : notificationStatus.permission === "default"
                            ? "Browser alerts off"
                            : notificationStatus.permission === "denied"
                              ? "Notifications blocked"
                              : "Browser alerts unsupported"}
                      </span>
                    </span>
                    {notificationStatus.permission === "default" && (
                      <button
                        type="button"
                        onClick={() => void handleRequestNotificationPermission()}
                        className="font-semibold text-teal-700 hover:underline dark:text-teal-400"
                      >
                        Enable
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    Background notifications when this tab is closed are not
                    supported; in-app alerts work while SARA is open.
                  </p>
                </div>
              </section>
            </aside>
          </div>
        )}

        {activeView === "voice-studio" && (
          <VoiceSettingsPanel
            settings={settings}
            onChange={setSettings}
            onPreviewVoice={handlePreviewVoice}
            isPreviewLoading={isPreviewLoading}
            isSpeakingTts={playingMessageId !== null}
            onStopAudio={stopTtsAudio}
            wakeWordStatus={wakeWordStatus}
            wakeWordPaused={wakeWordPaused}
            wakeWordError={wakeWordError}
            speechRecognitionSupported={speechRecognitionSupported}
            isLiveActive={isLiveActive}
            onToggleWakeWordEnabled={handleToggleWakeWordEnabled}
            onToggleWakeWordPaused={handleToggleWakeWordPaused}
            onRetryWakeWord={handleRetryWakeWord}
            onManualActivate={handleToggleLive}
          />
        )}

        {activeView === "tasks-notes" && (
          <TasksNotesPanel
            reminders={reminders}
            notes={notes}
            memories={memories}
            timer={timer}
            notificationStatus={notificationStatus}
            onRequestNotificationPermission={handleRequestNotificationPermission}
            onSendTestNotification={handleSendTestNotification}
            onAddReminder={handleAddReminderFromPlanner}
            onUpdateReminder={handleUpdateReminderFromPlanner}
            onToggleReminder={(id) => {
              setReminders((prev) =>
                prev.map((item) =>
                  item.id === id
                    ? { ...item, completed: !item.completed }
                    : item
                )
              );
              setDueAlertIds((prev) => prev.filter((aid) => aid !== id));
            }}
            onDeleteReminder={(id) => {
              setReminders((prev) => prev.filter((item) => item.id !== id));
              setDueAlertIds((prev) => prev.filter((aid) => aid !== id));
            }}
            onAddNote={(title, content) =>
              setNotes((prev) => [
                {
                  id: `${Date.now()}`,
                  title,
                  content,
                  createdAt: Date.now(),
                },
                ...prev,
              ])
            }
            onDeleteNote={(id) =>
              setNotes((prev) => prev.filter((item) => item.id !== id))
            }
            onAddMemory={(content, category) => {
              if (isSensitiveMemoryContent(content)) {
                return {
                  ok: false,
                  error:
                    "Passwords, OTPs, PINs, card/bank details, and sensitive IDs cannot be saved.",
                };
              }
              let savedOk = false;
              setMemories((prev) => {
                const res = upsertMemoryItem(prev, { content, category });
                savedOk = Boolean(res.saved);
                return res.next;
              });
              return savedOk || content.trim().length >= 3
                ? { ok: true }
                : { ok: false, error: "Memory text is too short." };
            }}
            onUpdateMemory={(id, content, category) => {
              if (isSensitiveMemoryContent(content)) {
                return {
                  ok: false,
                  error:
                    "Passwords, OTPs, PINs, card/bank details, and sensitive IDs cannot be saved.",
                };
              }
              setMemories(
                (prev) =>
                  upsertMemoryItem(prev, {
                    content,
                    category,
                    replaceId: id,
                  }).next
              );
              return { ok: true };
            }}
            onDeleteMemory={(id) =>
              setMemories((prev) => prev.filter((item) => item.id !== id))
            }
            onClearMemories={() => setMemories([])}
            onStartTimer={(label, minutes) => {
              const total = Math.max(60, Math.round(minutes * 60));
              setTimer({
                label,
                totalSeconds: total,
                remainingSeconds: total,
                running: true,
              });
            }}
            onToggleTimer={() =>
              setTimer((prev) =>
                prev ? { ...prev, running: !prev.running } : prev
              )
            }
            onResetTimer={() => setTimer(null)}
          />
        )}

        {activeView === "capabilities" && (
          <CapabilitiesView onTryPrompt={handleTryPromptFromCapabilities} />
        )}
      </main>

      <VisionCameraModal
        isOpen={isCameraModalOpen}
        onClose={() => setIsCameraModalOpen(false)}
        onCaptured={handleVisionCaptured}
        onFallbackUpload={() => imageFileInputRef.current?.click()}
      />
    </div>
  );
}
