import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  Bell,
  BellOff,
  BellRing,
  Brain,
  Calendar,
  Check,
  Clock,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import type {
  FocusTimer,
  MemoryCategory,
  MemoryItem,
  NoteItem,
  ReminderItem,
} from "../types";
import { isSensitiveMemoryContent } from "../utils/memory";
import {
  classifyReminderTiming,
  formatLocalDateIso,
  sortRemindersForPlanner,
  type BrowserNotificationCapability,
} from "../utils/reminders";

interface TasksNotesPanelProps {
  reminders: ReminderItem[];
  notes: NoteItem[];
  memories: MemoryItem[];
  timer: FocusTimer | null;
  notificationStatus: BrowserNotificationCapability;
  onRequestNotificationPermission: () => void | Promise<void>;
  onSendTestNotification: () => void;
  onAddReminder: (input: {
    title: string;
    dueDate?: string;
    dueTime?: string;
    dueLabel?: string;
  }) => void;
  onUpdateReminder: (
    id: string,
    updates: {
      title: string;
      dueDate?: string;
      dueTime?: string;
      dueLabel?: string;
    }
  ) => void;
  onToggleReminder: (id: string) => void;
  onDeleteReminder: (id: string) => void;
  onAddNote: (title: string, content: string) => void;
  onDeleteNote: (id: string) => void;
  onAddMemory: (
    content: string,
    category: MemoryCategory
  ) => { ok: boolean; error?: string };
  onUpdateMemory: (
    id: string,
    content: string,
    category: MemoryCategory
  ) => { ok: boolean; error?: string };
  onDeleteMemory: (id: string) => void;
  onClearMemories: () => void;
  onStartTimer: (label: string, minutes: number) => void;
  onToggleTimer: () => void;
  onResetTimer: () => void;
}

function formatSeconds(total: number): string {
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

const MEMORY_CATEGORY_LABELS: Record<MemoryCategory, string> = {
  preference: "Preference",
  detail: "Detail",
  context: "Context",
};

export function TasksNotesPanel({
  reminders,
  notes,
  memories,
  timer,
  notificationStatus,
  onRequestNotificationPermission,
  onSendTestNotification,
  onAddReminder,
  onUpdateReminder,
  onToggleReminder,
  onDeleteReminder,
  onAddNote,
  onDeleteNote,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
  onClearMemories,
  onStartTimer,
  onToggleTimer,
  onResetTimer,
}: TasksNotesPanelProps) {
  const [filter, setFilter] = useState<"upcoming" | "today" | "all" | "done">(
    "upcoming"
  );
  const [reminderTitle, setReminderTitle] = useState("");
  const [reminderDate, setReminderDate] = useState(() =>
    formatLocalDateIso(new Date())
  );
  const [reminderTime, setReminderTime] = useState("");
  const [editingReminderId, setEditingReminderId] = useState<string | null>(
    null
  );
  const [editingReminderTitle, setEditingReminderTitle] = useState("");
  const [editingReminderDate, setEditingReminderDate] = useState("");
  const [editingReminderTime, setEditingReminderTime] = useState("");

  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [timerMinutes, setTimerMinutes] = useState(15);

  const [memoryFilter, setMemoryFilter] = useState<"all" | MemoryCategory>("all");
  const [newMemoryText, setNewMemoryText] = useState("");
  const [newMemoryCategory, setNewMemoryCategory] =
    useState<MemoryCategory>("detail");
  const [memoryError, setMemoryError] = useState<string | null>(null);
  const [editingMemoryId, setEditingMemoryId] = useState<string | null>(null);
  const [editingMemoryText, setEditingMemoryText] = useState("");
  const [editingMemoryCategory, setEditingMemoryCategory] =
    useState<MemoryCategory>("detail");
  const [confirmClearMemories, setConfirmClearMemories] = useState(false);

  const nowMs = Date.now();
  const sortedReminders = sortRemindersForPlanner(reminders);
  const filteredReminders = sortedReminders.filter((item) => {
    const bucket = classifyReminderTiming(item, nowMs);
    if (filter === "upcoming") return !item.completed;
    if (filter === "today") {
      return !item.completed && (bucket === "today" || bucket === "overdue");
    }
    if (filter === "done") return item.completed;
    return true;
  });

  const filteredMemories = memories.filter((item) => {
    if (memoryFilter === "all") return true;
    return item.category === memoryFilter;
  });

  const handleReminderSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!reminderTitle.trim()) return;
    onAddReminder({
      title: reminderTitle.trim(),
      dueDate: reminderDate.trim() || undefined,
      dueTime: reminderTime.trim() || undefined,
    });
    setReminderTitle("");
    setReminderTime("");
  };

  const handleStartEditReminder = (item: ReminderItem) => {
    setEditingReminderId(item.id);
    setEditingReminderTitle(item.title);
    setEditingReminderDate(item.dueDate || "");
    setEditingReminderTime(item.dueTime || "");
  };

  const handleSaveEditReminder = (id: string) => {
    const trimmed = editingReminderTitle.trim();
    if (!trimmed) return;
    onUpdateReminder(id, {
      title: trimmed,
      dueDate: editingReminderDate.trim() || undefined,
      dueTime: editingReminderTime.trim() || undefined,
    });
    setEditingReminderId(null);
  };

  const handleNoteSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() && !noteContent.trim()) return;
    onAddNote(noteTitle.trim() || "Quick Note", noteContent.trim());
    setNoteTitle("");
    setNoteContent("");
  };

  const handleMemorySubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newMemoryText.trim();
    if (!trimmed) return;
    if (isSensitiveMemoryContent(trimmed)) {
      setMemoryError(
        "Passwords, OTPs, PINs, card/bank details, and sensitive IDs cannot be saved."
      );
      return;
    }
    const res = onAddMemory(trimmed, newMemoryCategory);
    if (!res.ok) {
      setMemoryError(res.error || "Could not save memory.");
      return;
    }
    setMemoryError(null);
    setNewMemoryText("");
  };

  const handleStartEditMemory = (item: MemoryItem) => {
    setMemoryError(null);
    setEditingMemoryId(item.id);
    setEditingMemoryText(item.content);
    setEditingMemoryCategory(item.category);
  };

  const handleSaveEditMemory = (id: string) => {
    const trimmed = editingMemoryText.trim();
    if (!trimmed) return;
    if (isSensitiveMemoryContent(trimmed)) {
      setMemoryError(
        "Passwords, OTPs, PINs, card/bank details, and sensitive IDs cannot be saved."
      );
      return;
    }
    const res = onUpdateMemory(id, trimmed, editingMemoryCategory);
    if (!res.ok) {
      setMemoryError(res.error || "Could not update memory.");
      return;
    }
    setMemoryError(null);
    setEditingMemoryId(null);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Tasks, Notes & Focus Timer
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Ask SARA in Hindi or English to add a reminder, jot down a note, or
            start a calm focus timer—everything syncs right here.
          </p>
        </div>
      </div>

      {/* Focus Timer Strip */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#131822]">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-400">
              <Clock className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {timer ? timer.label : "Focus Timer"}
              </p>
              <p className="font-mono text-3xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {timer
                  ? formatSeconds(timer.remainingSeconds)
                  : formatSeconds(timerMinutes * 60)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[10, 15, 25, 45].map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => {
                  setTimerMinutes(mins);
                  onStartTimer("Focus Session", mins);
                }}
                className="min-h-[38px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs font-medium tabular-nums text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {mins} min
              </button>
            ))}

            {timer ? (
              <>
                <button
                  type="button"
                  onClick={onToggleTimer}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  {timer.running ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      <span>Resume</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onResetTimer}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onStartTimer("Calm Focus", timerMinutes)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Start Timer</span>
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Smart Reminders & Daily Planner */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#131822]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Reminders &amp; Daily Planner
              </h2>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {(
                [
                  { id: "upcoming", label: "Upcoming" },
                  { id: "today", label: "Today" },
                  { id: "all", label: "All" },
                  { id: "done", label: "Done" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    filter === tab.id
                      ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Browser Notification Permission & Background Support Notice */}
          <div
            className={`mt-4 rounded-xl border px-3.5 py-3 text-xs ${
              notificationStatus.permission === "granted"
                ? "border-teal-200 bg-teal-50/70 text-teal-900 dark:border-teal-800/60 dark:bg-teal-950/30 dark:text-teal-200"
                : notificationStatus.permission === "denied" ||
                    notificationStatus.permission === "unsupported"
                  ? "border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200"
                  : "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                {notificationStatus.permission === "granted" ? (
                  <BellRing className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" />
                ) : notificationStatus.permission === "default" ? (
                  <Bell className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <BellOff className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                )}
                <span>
                  {notificationStatus.permission === "granted"
                    ? "Browser Alerts Active"
                    : notificationStatus.permission === "denied"
                      ? "Browser Notifications Blocked"
                      : notificationStatus.permission === "unsupported"
                        ? "Background Notifications Unsupported"
                        : "Browser Notifications"}
                </span>
              </span>

              <div className="flex items-center gap-2">
                {notificationStatus.permission === "default" && (
                  <button
                    type="button"
                    onClick={() => void onRequestNotificationPermission()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    <BellRing className="h-3 w-3" />
                    <span>Enable Notifications</span>
                  </button>
                )}
                {notificationStatus.permission === "granted" && (
                  <button
                    type="button"
                    onClick={onSendTestNotification}
                    className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-[11px] font-medium text-teal-800 transition-colors hover:bg-teal-50 whitespace-nowrap shrink-0 dark:border-teal-700 dark:bg-slate-900 dark:text-teal-300 dark:hover:bg-slate-800"
                  >
                    <Bell className="h-3 w-3" />
                    <span>Test Alert</span>
                  </button>
                )}
              </div>
            </div>
            <p className="mt-1.5 flex items-start gap-1.5 leading-relaxed opacity-90">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{notificationStatus.notice}</span>
            </p>
          </div>

          <form onSubmit={handleReminderSubmit} className="mt-4 space-y-2.5">
            <input
              type="text"
              value={reminderTitle}
              onChange={(e) => setReminderTitle(e.target.value)}
              placeholder="Add a reminder (e.g., Doctor appointment, Call Mom)..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <input
                  type="date"
                  aria-label="Reminder date"
                  value={reminderDate}
                  onChange={(e) => setReminderDate(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <input
                  type="time"
                  aria-label="Reminder time"
                  value={reminderTime}
                  onChange={(e) => setReminderTime(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                aria-label="Add reminder"
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                <Plus className="h-4 w-4" />
                <span>Add</span>
              </button>
            </div>
          </form>

          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {filteredReminders.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No reminders in this view. Try asking SARA: &ldquo;कल सुबह 9 बजे
                मीटिंग याद दिलाना&rdquo; or &ldquo;Remind me to call Mom at 6 PM.&rdquo;
              </p>
            ) : (
              filteredReminders.map((item) => {
                const isEditing = editingReminderId === item.id;
                const bucket = classifyReminderTiming(item, nowMs);
                return (
                  <div key={item.id} className="py-3">
                    {isEditing ? (
                      <div className="space-y-2.5 rounded-xl border border-teal-200 bg-teal-50/40 p-3 dark:border-teal-800/60 dark:bg-teal-950/20">
                        <input
                          type="text"
                          value={editingReminderTitle}
                          onChange={(e) =>
                            setEditingReminderTitle(e.target.value)
                          }
                          aria-label="Edit reminder title"
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="date"
                            aria-label="Edit reminder date"
                            value={editingReminderDate}
                            onChange={(e) =>
                              setEditingReminderDate(e.target.value)
                            }
                            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                          <input
                            type="time"
                            aria-label="Edit reminder time"
                            value={editingReminderTime}
                            onChange={(e) =>
                              setEditingReminderTime(e.target.value)
                            }
                            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveEditReminder(item.id)}
                            aria-label="Save reminder"
                            className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 dark:bg-teal-600"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Save</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingReminderId(null)}
                            aria-label="Cancel editing reminder"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          >
                            <X className="h-3.5 w-3.5" />
                            <span>Cancel</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => onToggleReminder(item.id)}
                          className="flex min-w-0 flex-1 items-start gap-3 text-left"
                        >
                          <span
                            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                              item.completed
                                ? "border-teal-600 bg-teal-600 text-white"
                                : "border-slate-300 dark:border-slate-600"
                            }`}
                          >
                            {item.completed && <Check className="h-3.5 w-3.5" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p
                                className={`truncate text-sm font-medium ${
                                  item.completed
                                    ? "text-slate-400 line-through dark:text-slate-500"
                                    : "text-slate-900 dark:text-slate-100"
                                }`}
                              >
                                {item.title}
                              </p>
                              {bucket === "overdue" && (
                                <span className="rounded-md bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                                  Due
                                </span>
                              )}
                              {bucket === "today" && (
                                <span className="rounded-md bg-teal-100 px-1.5 py-0.5 text-[10px] font-semibold text-teal-800 dark:bg-teal-950/60 dark:text-teal-300">
                                  Today
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {item.dueLabel}
                            </p>
                          </div>
                        </button>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            aria-label="Edit reminder"
                            onClick={() => handleStartEditReminder(item)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-teal-700 dark:hover:bg-slate-800 dark:hover:text-teal-400"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            aria-label="Delete reminder"
                            onClick={() => onDeleteReminder(item.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Quick Notes */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#131822]">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Quick Notes
          </h2>

          <form onSubmit={handleNoteSubmit} className="mt-4 space-y-2.5">
            <input
              type="text"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Note title..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <div className="flex gap-2">
              <textarea
                rows={2}
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                placeholder="Write a note or ask SARA to save one for you..."
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                aria-label="Save note"
                className="inline-flex min-h-[40px] items-center justify-center self-end rounded-xl bg-teal-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-teal-800 shrink-0 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                Save
              </button>
            </div>
          </form>

          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {notes.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No saved notes yet. Ask SARA: &ldquo;Ek note save karo: Grocery
                list.&rdquo;
              </p>
            ) : (
              notes.map((note) => (
                <div
                  key={note.id}
                  className="flex items-start justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {note.title}
                    </p>
                    {note.content && (
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {note.content}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label="Delete note"
                    onClick={() => onDeleteNote(note.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* SARA Smart Memory */}
      <section
        aria-label="SARA Saved Memories"
        className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#131822]"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-400">
              <Brain className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Saved Memories ({memories.length})
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Important details, preferences, and context SARA remembers
                across conversations—saved persistently in this browser.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "preference", label: "Preferences" },
                  { id: "detail", label: "Details" },
                  { id: "context", label: "Context" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMemoryFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    memoryFilter === tab.id
                      ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {memories.length > 0 &&
              (confirmClearMemories ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClearMemories();
                      setConfirmClearMemories(false);
                      setEditingMemoryId(null);
                    }}
                    className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-rose-700 whitespace-nowrap shrink-0"
                  >
                    Confirm Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearMemories(false)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearMemories(true)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-rose-600 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-rose-400"
                >
                  Clear All
                </button>
              ))}
          </div>
        </div>

        <div className="mt-3 flex items-center gap-2 rounded-xl bg-slate-50 px-3.5 py-2 text-xs text-slate-600 dark:bg-slate-900/60 dark:text-slate-400">
          <ShieldCheck className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
          <span>
            Privacy guard active: passwords, OTPs, PINs, card/bank details, and
            sensitive IDs are never saved.
          </span>
        </div>

        <form
          onSubmit={handleMemorySubmit}
          className="mt-4 flex flex-wrap gap-2 sm:flex-nowrap"
        >
          <input
            type="text"
            value={newMemoryText}
            onChange={(e) => {
              setNewMemoryText(e.target.value);
              if (memoryError) setMemoryError(null);
            }}
            placeholder="Add a memory (e.g., I prefer morning coffee without sugar)..."
            className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <select
            aria-label="Memory category"
            value={newMemoryCategory}
            onChange={(e) =>
              setNewMemoryCategory(e.target.value as MemoryCategory)
            }
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="detail">Detail</option>
            <option value="preference">Preference</option>
            <option value="context">Context</option>
          </select>
          <button
            type="submit"
            aria-label="Add memory"
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3.5 text-sm font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            <Plus className="h-4 w-4" />
            <span>Save Memory</span>
          </button>
        </form>

        {memoryError && (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300"
          >
            {memoryError}
          </p>
        )}

        <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
          {filteredMemories.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {memories.length === 0
                ? "No saved memories yet. As you chat or speak with SARA, she will naturally remember your helpful preferences, details, and context."
                : "No memories in this category yet."}
            </p>
          ) : (
            filteredMemories.map((item) => {
              const isEditing = editingMemoryId === item.id;
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-start justify-between gap-3 py-3"
                >
                  {isEditing ? (
                    <div className="flex w-full flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={editingMemoryText}
                        onChange={(e) => setEditingMemoryText(e.target.value)}
                        aria-label="Edit memory text"
                        className="min-w-0 flex-1 rounded-xl border border-teal-600 bg-white px-3 py-1.5 text-sm text-slate-900 focus:outline-none dark:bg-slate-900 dark:text-slate-100"
                      />
                      <select
                        aria-label="Edit memory category"
                        value={editingMemoryCategory}
                        onChange={(e) =>
                          setEditingMemoryCategory(
                            e.target.value as MemoryCategory
                          )
                        }
                        className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        <option value="detail">Detail</option>
                        <option value="preference">Preference</option>
                        <option value="context">Context</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleSaveEditMemory(item.id)}
                        aria-label="Save edited memory"
                        className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 dark:bg-teal-600"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Save</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMemoryId(null);
                          setMemoryError(null);
                        }}
                        aria-label="Cancel editing memory"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Cancel</span>
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm leading-relaxed text-slate-900 dark:text-slate-100">
                          {item.content}
                        </p>
                        <p className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-medium text-teal-700 dark:text-teal-400">
                            {MEMORY_CATEGORY_LABELS[item.category]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Updated{" "}
                            {new Date(item.updatedAt).toLocaleDateString([], {
                              month: "short",
                              day: "numeric",
                            })}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label="Edit memory"
                          onClick={() => handleStartEditMemory(item)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-teal-700 dark:hover:bg-slate-800 dark:hover:text-teal-400"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="Delete memory"
                          onClick={() => onDeleteMemory(item.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
