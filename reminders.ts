import type { ReminderItem } from "../types";

export type ReminderTimingBucket =
  | "completed"
  | "overdue"
  | "today"
  | "upcoming"
  | "unscheduled";

export interface BrowserNotificationCapability {
  apiSupported: boolean;
  backgroundSupported: boolean;
  permission: NotificationPermission | "unsupported";
  notice: string;
}

export function formatLocalDateIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatLocalTime24(date: Date): string {
  const h = String(date.getHours()).padStart(2, "0");
  const m = String(date.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

export function isValidIsoDate(val?: string | null): val is string {
  return typeof val === "string" && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

export function isValidTime24(val?: string | null): val is string {
  if (typeof val !== "string" || !/^\d{2}:\d{2}$/.test(val.trim())) {
    return false;
  }
  const [hh, mm] = val.trim().split(":").map(Number);
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

export function combineDateAndTimeToTimestamp(
  dueDate?: string,
  dueTime?: string
): number | null {
  if (!isValidIsoDate(dueDate) || !isValidTime24(dueTime)) {
    return null;
  }
  const [year, month, day] = dueDate.split("-").map(Number);
  const [hour, minute] = dueTime.split(":").map(Number);
  const dt = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.getTime();
}

export function formatTime12Hour(time24: string): string {
  if (!isValidTime24(time24)) return time24;
  const [hh, mm] = time24.split(":").map(Number);
  const suffix = hh >= 12 ? "PM" : "AM";
  const hour12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${hour12}:${String(mm).padStart(2, "0")} ${suffix}`;
}

export function formatReminderScheduleLabel(
  dueDate?: string,
  dueTime?: string,
  fallbackLabel?: string,
  nowMs = Date.now()
): string {
  const hasDate = isValidIsoDate(dueDate);
  const hasTime = isValidTime24(dueTime);

  if (!hasDate && !hasTime) {
    return fallbackLabel?.trim() || "Anytime";
  }

  let datePart = "";
  if (hasDate) {
    const today = new Date(nowMs);
    const todayIso = formatLocalDateIso(today);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowIso = formatLocalDateIso(tomorrow);

    if (dueDate === todayIso) {
      datePart = "Today";
    } else if (dueDate === tomorrowIso) {
      datePart = "Tomorrow";
    } else {
      const [y, m, d] = dueDate.split("-").map(Number);
      const parsed = new Date(y, m - 1, d);
      datePart = parsed.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        ...(y !== today.getFullYear() ? { year: "numeric" } : {}),
      });
    }
  }

  const timePart = hasTime ? formatTime12Hour(dueTime) : "";
  if (datePart && timePart) return `${datePart} · ${timePart}`;
  return datePart || timePart || fallbackLabel?.trim() || "Anytime";
}

function parseTimeToken(raw: string): string | undefined {
  const text = raw.toLowerCase();

  // 12-hour format with AM/PM: "5 PM", "5:30 pm", "10.15am"
  const ampmMatch = text.match(/\b(1[0-2]|0?[1-9])(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/i);
  if (ampmMatch) {
    let hour = Number(ampmMatch[1]);
    const minute = ampmMatch[2] ? Number(ampmMatch[2]) : 0;
    const isPm = ampmMatch[3].toLowerCase().startsWith("p");
    if (isPm && hour < 12) hour += 12;
    if (!isPm && hour === 12) hour = 0;
    if (minute >= 0 && minute <= 59) {
      return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    }
  }

  // Hindi/Hinglish time phrases with period hint: "सुबह 9 बजे", "शाम 6:30 बजे", "रात 9 बजे", "दोपहर 2 बजे"
  const hindiPeriodMatch = text.match(
    /(?:(सुबह|subah|morning|dopahar|दोपहर|afternoon|शाम|shaam|sham|evening|रात|raat|night)\s*)(\d{1,2})(?:[:.](\d{2}))?\s*(?:बजे|baje)(?=$|[\s,.;!?])/i
  );
  if (hindiPeriodMatch) {
    const period = hindiPeriodMatch[1] || "";
    let hour = Number(hindiPeriodMatch[2]);
    const minute = hindiPeriodMatch[3] ? Number(hindiPeriodMatch[3]) : 0;
    const isEveningOrNight = /दोपहर|dopahar|afternoon|शाम|shaam|sham|evening|रात|raat|night/i.test(
      period
    );
    const isMorning = /सुबह|subah|morning/i.test(period);
    if (isEveningOrNight && hour < 12) {
      hour += 12;
    } else if (isMorning && hour === 12) {
      hour = 0;
    }
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    }
  }

  // Generic "9 बजे" / "9:30 baje" without AM/PM
  const bajeMatch = text.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(?:बजे|baje)(?=$|[\s,.;!?])/i);
  if (bajeMatch) {
    let hour = Number(bajeMatch[1]);
    const minute = bajeMatch[2] ? Number(bajeMatch[2]) : 0;
    const hasPmContext = /शाम|shaam|sham|evening|रात|raat|night|दोपहर|dopahar|afternoon/i.test(text);
    const hasAmContext = /सुबह|subah|morning/i.test(text);
    if (hasPmContext && hour < 12) hour += 12;
    if (hasAmContext && hour === 12) hour = 0;
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    }
  }

  // 24-hour explicit HH:mm (not part of date)
  const h24Match = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (h24Match) {
    const hour = Number(h24Match[1]);
    const minute = Number(h24Match[2]);
    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  }

  // Coarse time-of-day words when no exact clock number is given
  if (/\b(morning)\b|सुबह|\bsubah\b/i.test(text)) return "09:00";
  if (/\b(afternoon)\b|दोपहर|\bdopahar\b/i.test(text)) return "14:00";
  if (/\b(evening)\b|शाम|\bshaam\b|\bsham\b/i.test(text)) return "18:00";
  if (/\b(tonight|night)\b|रात|\braat\b/i.test(text)) return "21:00";

  return undefined;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

export function parseNaturalReminderSchedule(
  rawText: string,
  now = new Date()
): {
  dueDate?: string;
  dueTime?: string;
  dueLabel: string;
  dueAt: number | null;
} {
  const text = rawText.trim();
  if (!text) {
    return { dueLabel: "Anytime", dueAt: null };
  }

  // 1. Relative offset: "in 15 minutes", "in 2 hours", "30 मिनट में", "1 घंटे बाद", "आधे घंटे में"
  if (/आधे\s*घंटे\s*(?:में|बाद)|half\s*an?\s*hour/i.test(text)) {
    const target = new Date(now.getTime() + 30 * 60_000);
    const dueDate = formatLocalDateIso(target);
    const dueTime = formatLocalTime24(target);
    return {
      dueDate,
      dueTime,
      dueLabel: formatReminderScheduleLabel(dueDate, dueTime, text, now.getTime()),
      dueAt: target.getTime(),
    };
  }

  const relEnMatch = text.match(
    /\bin\s+(\d{1,3})\s*(min(?:ute)?s?|hrs?|hours?)\b/i
  );
  const relHiMatch = text.match(
    /(\d{1,3})\s*(मिनट|मिनिट|घंटे|घंटा|min(?:ute)?s?|hrs?|hours?)\s*(?:में|बाद|mein|baad)(?=$|[\s,.;!?])/i
  );
  const relMatch = relEnMatch || relHiMatch;
  if (relMatch) {
    const qty = Number(relMatch[1]);
    const unit = relMatch[2].toLowerCase();
    const isHours = /hr|hour|घंट/.test(unit);
    const target = new Date(now.getTime() + qty * (isHours ? 3_600_000 : 60_000));
    const dueDate = formatLocalDateIso(target);
    const dueTime = formatLocalTime24(target);
    return {
      dueDate,
      dueTime,
      dueLabel: formatReminderScheduleLabel(dueDate, dueTime, text, now.getTime()),
      dueAt: target.getTime(),
    };
  }

  // 2. Date extraction
  let dueDate: string | undefined;

  const isoMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) {
    dueDate = isoMatch[1];
  } else if (/\b(day after tomorrow)\b|परसों|\bparso\b/i.test(text)) {
    const d = new Date(now);
    d.setDate(d.getDate() + 2);
    dueDate = formatLocalDateIso(d);
  } else if (/\b(tomorrow)\b|कल|\bkal\b/i.test(text)) {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    dueDate = formatLocalDateIso(d);
  } else if (/\b(today|tonight)\b|आज|\baaj\b/i.test(text)) {
    dueDate = formatLocalDateIso(now);
  } else {
    const dmyMonthMatch = text.match(
      /\b(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(\d{4}))?\b/i
    );
    const monthDmyMatch = text.match(
      /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/i
    );
    if (dmyMonthMatch) {
      const day = Number(dmyMonthMatch[1]);
      const month = MONTH_MAP[dmyMonthMatch[2].toLowerCase()];
      const year = dmyMonthMatch[3] ? Number(dmyMonthMatch[3]) : now.getFullYear();
      if (month && day >= 1 && day <= 31) {
        dueDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      }
    } else if (monthDmyMatch) {
      const month = MONTH_MAP[monthDmyMatch[1].toLowerCase()];
      const day = Number(monthDmyMatch[2]);
      const year = monthDmyMatch[3] ? Number(monthDmyMatch[3]) : now.getFullYear();
      if (month && day >= 1 && day <= 31) {
        dueDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      }
    }
  }

  // 3. Time extraction
  const dueTime = parseTimeToken(text);

  // If a time was specified without an explicit date, schedule for today (or tomorrow if already >2 min past)
  if (dueTime && !dueDate) {
    const todayIso = formatLocalDateIso(now);
    const candidateMs = combineDateAndTimeToTimestamp(todayIso, dueTime);
    if (candidateMs !== null && candidateMs < now.getTime() - 2 * 60_000) {
      const tomorrow = new Date(now);
      tomorrow.setDate(tomorrow.getDate() + 1);
      dueDate = formatLocalDateIso(tomorrow);
    } else {
      dueDate = todayIso;
    }
  }

  const dueAt = combineDateAndTimeToTimestamp(dueDate, dueTime);
  const dueLabel = formatReminderScheduleLabel(
    dueDate,
    dueTime,
    text,
    now.getTime()
  );

  return {
    ...(dueDate ? { dueDate } : {}),
    ...(dueTime ? { dueTime } : {}),
    dueLabel,
    dueAt,
  };
}

export function buildScheduledReminderFields(input: {
  dueDate?: string;
  dueTime?: string;
  dueLabel?: string;
  now?: Date;
}): {
  dueDate?: string;
  dueTime?: string;
  dueLabel: string;
  dueAt: number | null;
} {
  const now = input.now ?? new Date();
  let dueDate = isValidIsoDate(input.dueDate) ? input.dueDate.trim() : undefined;
  let dueTime = isValidTime24(input.dueTime) ? input.dueTime.trim() : undefined;

  if ((!dueDate || !dueTime) && input.dueLabel && input.dueLabel.trim()) {
    const parsed = parseNaturalReminderSchedule(input.dueLabel, now);
    if (!dueDate && parsed.dueDate) dueDate = parsed.dueDate;
    if (!dueTime && parsed.dueTime) dueTime = parsed.dueTime;
  }

  if (dueTime && !dueDate) {
    dueDate = formatLocalDateIso(now);
  }

  const dueAt = combineDateAndTimeToTimestamp(dueDate, dueTime);
  const dueLabel = formatReminderScheduleLabel(
    dueDate,
    dueTime,
    input.dueLabel,
    now.getTime()
  );

  return {
    ...(dueDate ? { dueDate } : {}),
    ...(dueTime ? { dueTime } : {}),
    dueLabel,
    dueAt,
  };
}

export function normalizeReminderItem(
  raw: Partial<ReminderItem> & { title: string },
  now = new Date()
): ReminderItem {
  const scheduled = buildScheduledReminderFields({
    dueDate: raw.dueDate,
    dueTime: raw.dueTime,
    dueLabel: raw.dueLabel,
    now,
  });

  const dueAt =
    typeof raw.dueAt === "number" ? raw.dueAt : scheduled.dueAt;

  return {
    id: raw.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: raw.title.trim(),
    dueLabel: scheduled.dueLabel,
    ...(scheduled.dueDate ? { dueDate: scheduled.dueDate } : {}),
    ...(scheduled.dueTime ? { dueTime: scheduled.dueTime } : {}),
    dueAt,
    notifiedAt: typeof raw.notifiedAt === "number" ? raw.notifiedAt : null,
    completed: Boolean(raw.completed),
    createdAt: typeof raw.createdAt === "number" ? raw.createdAt : now.getTime(),
  };
}

export function classifyReminderTiming(
  item: ReminderItem,
  nowMs = Date.now()
): ReminderTimingBucket {
  if (item.completed) return "completed";
  if (typeof item.dueAt === "number" && item.dueAt < nowMs) {
    return "overdue";
  }
  const todayIso = formatLocalDateIso(new Date(nowMs));
  if (item.dueDate === todayIso) {
    return "today";
  }
  if (item.dueDate || typeof item.dueAt === "number") {
    return "upcoming";
  }
  return "unscheduled";
}

export function sortRemindersForPlanner(
  reminders: ReminderItem[]
): ReminderItem[] {
  return [...reminders].sort((a, b) => {
    if (a.completed !== b.completed) {
      return a.completed ? 1 : -1;
    }
    if (a.completed && b.completed) {
      return b.createdAt - a.createdAt;
    }

    const aHasAt = typeof a.dueAt === "number";
    const bHasAt = typeof b.dueAt === "number";
    if (aHasAt && bHasAt) {
      return (a.dueAt as number) - (b.dueAt as number);
    }
    if (aHasAt !== bHasAt) {
      return aHasAt ? -1 : 1;
    }

    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate);
    }
    if (Boolean(a.dueDate) !== Boolean(b.dueDate)) {
      return a.dueDate ? -1 : 1;
    }

    return b.createdAt - a.createdAt;
  });
}

export function findDueUnnotifiedReminders(
  reminders: ReminderItem[],
  nowMs = Date.now()
): ReminderItem[] {
  return reminders.filter(
    (item) =>
      !item.completed &&
      typeof item.dueAt === "number" &&
      item.dueAt <= nowMs &&
      !item.notifiedAt
  );
}

export function getBrowserNotificationStatus(): BrowserNotificationCapability {
  if (typeof window === "undefined" || typeof Notification === "undefined") {
    return {
      apiSupported: false,
      backgroundSupported: false,
      permission: "unsupported",
      notice:
        "Browser notifications and background alerts are not supported in this preview/browser. In-app reminder alerts will appear while SARA is open.",
    };
  }

  const permission = Notification.permission;
  if (permission === "denied") {
    return {
      apiSupported: true,
      backgroundSupported: false,
      permission: "denied",
      notice:
        "Browser notifications are blocked in site settings, and background notifications when this tab is closed are not supported. In-app alerts will still appear while SARA is open.",
    };
  }

  if (permission === "granted") {
    return {
      apiSupported: true,
      backgroundSupported: false,
      permission: "granted",
      notice:
        "Browser notifications are enabled while SARA is open. Background notifications when this tab or browser is closed are not supported without a background push service.",
    };
  }

  return {
    apiSupported: true,
    backgroundSupported: false,
    permission: "default",
    notice:
      "Allow notification permission for desktop/device alerts while SARA is open. Background notifications when the tab or browser is closed are not supported here.",
  };
}
