import type {
  AndroidSettingId,
  LaunchableAppId,
  PhoneControlPayload,
} from "../types";

export interface LaunchableApp {
  id: LaunchableAppId;
  name: string;
  hindiName: string;
  description: string;
  androidPackage?: string;
  androidLink: string;
  iosLink?: string;
  webUrl?: string;
  requiresNativeCamera?: boolean;
}

export interface AndroidSettingTarget {
  id: AndroidSettingId;
  name: string;
  hindiName: string;
  description: string;
  intentAction: string;
  androidIntentUrl: string;
}

export const LAUNCHABLE_APPS: LaunchableApp[] = [
  {
    id: "youtube",
    name: "YouTube",
    hindiName: "यूट्यूब",
    description: "Videos & music",
    androidPackage: "com.google.android.youtube",
    androidLink:
      "intent://www.youtube.com/#Intent;scheme=https;package=com.google.android.youtube;S.browser_fallback_url=https%3A%2F%2Fwww.youtube.com;end",
    iosLink: "youtube://",
    webUrl: "https://www.youtube.com",
  },
  {
    id: "google-maps",
    name: "Google Maps",
    hindiName: "गूगल मैप्स",
    description: "Directions & places",
    androidPackage: "com.google.android.apps.maps",
    androidLink:
      "intent://maps.google.com/#Intent;scheme=https;package=com.google.android.apps.maps;S.browser_fallback_url=https%3A%2F%2Fmaps.google.com;end",
    iosLink: "comgooglemaps://",
    webUrl: "https://maps.google.com",
  },
  {
    id: "chrome",
    name: "Chrome",
    hindiName: "क्रोम",
    description: "Web browser",
    androidPackage: "com.android.chrome",
    androidLink:
      "intent://www.google.com/#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=https%3A%2F%2Fwww.google.com;end",
    iosLink: "googlechrome://",
    webUrl: "https://www.google.com",
  },
  {
    id: "phone",
    name: "Phone",
    hindiName: "फ़ोन",
    description: "Device dialer",
    androidLink: "tel:",
    iosLink: "tel:",
    webUrl: "tel:",
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    hindiName: "व्हाट्सऐप",
    description: "Chats & calls",
    androidPackage: "com.whatsapp",
    androidLink:
      "intent://send#Intent;scheme=whatsapp;package=com.whatsapp;S.browser_fallback_url=https%3A%2F%2Fwa.me%2F;end",
    iosLink: "whatsapp://",
    webUrl: "https://wa.me/",
  },
  {
    id: "camera",
    name: "Camera",
    hindiName: "कैमरा",
    description: "Android camera",
    androidLink:
      "intent:#Intent;action=android.media.action.IMAGE_CAPTURE;end",
    requiresNativeCamera: true,
  },
  {
    id: "gmail",
    name: "Gmail",
    hindiName: "जीमेल",
    description: "Email inbox",
    androidPackage: "com.google.android.gm",
    androidLink:
      "intent://mail.google.com/#Intent;scheme=https;package=com.google.android.gm;S.browser_fallback_url=https%3A%2F%2Fmail.google.com;end",
    iosLink: "googlegmail://",
    webUrl: "https://mail.google.com",
  },
  {
    id: "calendar",
    name: "Calendar",
    hindiName: "कैलेंडर",
    description: "Schedule & events",
    androidPackage: "com.google.android.calendar",
    androidLink:
      "intent://calendar.google.com/#Intent;scheme=https;package=com.google.android.calendar;S.browser_fallback_url=https%3A%2F%2Fcalendar.google.com;end",
    webUrl: "https://calendar.google.com",
  },
];

export const ANDROID_SETTINGS: AndroidSettingTarget[] = [
  {
    id: "main",
    name: "Device Settings",
    hindiName: "फ़ोन सेटिंग्स",
    description: "Main Android settings",
    intentAction: "android.settings.SETTINGS",
    androidIntentUrl: "intent:#Intent;action=android.settings.SETTINGS;end",
  },
  {
    id: "wifi",
    name: "Wi-Fi Settings",
    hindiName: "वाई-फ़ाई सेटिंग्स",
    description: "Network & Wi-Fi",
    intentAction: "android.settings.WIFI_SETTINGS",
    androidIntentUrl: "intent:#Intent;action=android.settings.WIFI_SETTINGS;end",
  },
  {
    id: "bluetooth",
    name: "Bluetooth Settings",
    hindiName: "ब्लूटूथ सेटिंग्स",
    description: "Paired devices",
    intentAction: "android.settings.BLUETOOTH_SETTINGS",
    androidIntentUrl:
      "intent:#Intent;action=android.settings.BLUETOOTH_SETTINGS;end",
  },
  {
    id: "location",
    name: "Location Settings",
    hindiName: "लोकेशन सेटिंग्स",
    description: "GPS & location",
    intentAction: "android.settings.LOCATION_SOURCE_SETTINGS",
    androidIntentUrl:
      "intent:#Intent;action=android.settings.LOCATION_SOURCE_SETTINGS;end",
  },
  {
    id: "sound",
    name: "Sound Settings",
    hindiName: "साउंड सेटिंग्स",
    description: "Volume & ringtone",
    intentAction: "android.settings.SOUND_SETTINGS",
    androidIntentUrl: "intent:#Intent;action=android.settings.SOUND_SETTINGS;end",
  },
  {
    id: "display",
    name: "Display Settings",
    hindiName: "डिस्प्ले सेटिंग्स",
    description: "Brightness & screen",
    intentAction: "android.settings.DISPLAY_SETTINGS",
    androidIntentUrl:
      "intent:#Intent;action=android.settings.DISPLAY_SETTINGS;end",
  },
  {
    id: "apps",
    name: "Apps & Permissions",
    hindiName: "ऐप्स सेटिंग्स",
    description: "Installed app permissions",
    intentAction: "android.settings.APPLICATION_SETTINGS",
    androidIntentUrl:
      "intent:#Intent;action=android.settings.APPLICATION_SETTINGS;end",
  },
  {
    id: "battery",
    name: "Battery Settings",
    hindiName: "बैटरी सेटिंग्स",
    description: "Power & usage",
    intentAction: "android.settings.BATTERY_SAVER_SETTINGS",
    androidIntentUrl:
      "intent:#Intent;action=android.settings.BATTERY_SAVER_SETTINGS;end",
  },
];

export function getLaunchableAppById(id: string): LaunchableApp | null {
  const normalized = id.trim().toLowerCase();
  if (normalized === "youtube" || normalized === "yt") {
    return LAUNCHABLE_APPS[0];
  }
  if (
    normalized === "google-maps" ||
    normalized === "google maps" ||
    normalized === "maps"
  ) {
    return LAUNCHABLE_APPS[1];
  }
  if (
    normalized === "chrome" ||
    normalized === "google chrome" ||
    normalized === "browser"
  ) {
    return LAUNCHABLE_APPS[2];
  }
  if (normalized === "phone" || normalized === "dialer") {
    return LAUNCHABLE_APPS[3];
  }
  if (normalized === "whatsapp" || normalized === "wa") {
    return LAUNCHABLE_APPS[4];
  }
  if (normalized === "camera") {
    return LAUNCHABLE_APPS[5];
  }
  if (normalized === "gmail" || normalized === "mail" || normalized === "email") {
    return LAUNCHABLE_APPS[6];
  }
  if (normalized === "calendar") {
    return LAUNCHABLE_APPS[7];
  }
  return null;
}

export function getAndroidSettingById(id: string): AndroidSettingTarget | null {
  const normalized = id.trim().toLowerCase();
  if (normalized === "wifi" || normalized === "wi-fi") {
    return ANDROID_SETTINGS.find((s) => s.id === "wifi") ?? null;
  }
  if (normalized === "bluetooth" || normalized === "bt") {
    return ANDROID_SETTINGS.find((s) => s.id === "bluetooth") ?? null;
  }
  if (normalized === "location" || normalized === "gps") {
    return ANDROID_SETTINGS.find((s) => s.id === "location") ?? null;
  }
  if (normalized === "sound" || normalized === "volume" || normalized === "audio") {
    return ANDROID_SETTINGS.find((s) => s.id === "sound") ?? null;
  }
  if (normalized === "display" || normalized === "brightness" || normalized === "screen") {
    return ANDROID_SETTINGS.find((s) => s.id === "display") ?? null;
  }
  if (normalized === "apps" || normalized === "permissions") {
    return ANDROID_SETTINGS.find((s) => s.id === "apps") ?? null;
  }
  if (normalized === "battery" || normalized === "power") {
    return ANDROID_SETTINGS.find((s) => s.id === "battery") ?? null;
  }
  if (
    normalized === "main" ||
    normalized === "settings" ||
    normalized === "device" ||
    normalized === "android"
  ) {
    return ANDROID_SETTINGS.find((s) => s.id === "main") ?? null;
  }
  return null;
}

export function sanitizePhoneNumber(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const hasLeadingPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 3 || digits.length > 16) return "";
  return `${hasLeadingPlus ? "+" : ""}${digits}`;
}

export function buildDialUrl(phoneNumber: string): string | null {
  const clean = sanitizePhoneNumber(phoneNumber);
  if (!clean) return null;
  return `tel:${clean}`;
}

export function buildSmsUrl(
  phoneNumber?: string,
  smsBody?: string
): string | null {
  const cleanNumber = phoneNumber ? sanitizePhoneNumber(phoneNumber) : "";
  const cleanBody = (smsBody || "").trim().slice(0, 500);
  if (!cleanNumber && !cleanBody) return "sms:";
  const recipient = cleanNumber || "";
  if (!cleanBody) {
    return `sms:${recipient}`;
  }
  return `sms:${recipient}?body=${encodeURIComponent(cleanBody)}`;
}

const ALLOWED_SCHEMES = new Set([
  "https:",
  "http:",
  "tel:",
  "sms:",
  "intent:",
  "youtube:",
  "comgooglemaps:",
  "googlechrome:",
  "whatsapp:",
  "googlegmail:",
]);

export function sanitizePhoneActionUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^(?:javascript|data|vbscript|file):/i.test(trimmed)) {
    return null;
  }
  const colonIdx = trimmed.indexOf(":");
  if (colonIdx <= 0) return null;
  const scheme = trimmed.slice(0, colonIdx + 1).toLowerCase();
  if (!ALLOWED_SCHEMES.has(scheme)) {
    return null;
  }
  return trimmed;
}

const LAUNCH_VERB_RE =
  /\b(open|launch|start|kholo|kholna|kholiye|kholdo|khol|chalao|chalu|chala)\b|(?:खोलो|खोलना|खोलिए|खोल|चलाओ|चला|शुरू)/i;

const APP_KEYWORDS: Array<{ id: LaunchableAppId; pattern: RegExp }> = [
  { id: "google-maps", pattern: /\b(?:google\s*maps?|maps)\b|गूगल\s*मैप्स|मैप्स/i },
  { id: "youtube", pattern: /\byoutube\b|यूट्यूब/i },
  { id: "whatsapp", pattern: /\bwhatsapp\b|व्हाट्सऐप|वाट्सऐप/i },
  { id: "camera", pattern: /\bcamera\b|कैमरा/i },
  { id: "gmail", pattern: /\bgmail\b|जीमेल/i },
  { id: "calendar", pattern: /\bcalendar\b|कैलेंडर/i },
  { id: "chrome", pattern: /\b(?:google\s*)?chrome\b|\bbrowser\b|क्रोम/i },
  { id: "phone", pattern: /\b(?:phone|dialer|call\s*app)\b|फ़ोन|फोन|डायलर/i },
];

export function parseAppLaunchCommand(rawText: string): LaunchableApp | null {
  const text = rawText.trim();
  if (!text || !LAUNCH_VERB_RE.test(text)) {
    return null;
  }
  if (/\bsettings?\b|सेटिंग/i.test(text)) {
    return null;
  }
  for (const entry of APP_KEYWORDS) {
    if (entry.pattern.test(text)) {
      return getLaunchableAppById(entry.id);
    }
  }
  return null;
}

export function parsePhoneControlCommand(
  rawText: string
): Omit<PhoneControlPayload, "id" | "status"> | null {
  const text = rawText.trim();
  if (!text) return null;

  // 1. Android Settings commands
  if (/\bsettings?\b|सेटिंग|सेटिंग्स/i.test(text) && LAUNCH_VERB_RE.test(text)) {
    let settingId: AndroidSettingId = "main";
    if (/\bwi-?fi\b|वाई-?फ़ाई/i.test(text)) settingId = "wifi";
    else if (/\bbluetooth\b|ब्लूटूथ/i.test(text)) settingId = "bluetooth";
    else if (/\blocation\b|\bgps\b|लोकेशन/i.test(text)) settingId = "location";
    else if (/\bsound\b|\bvolume\b|साउंड|आवाज़/i.test(text)) settingId = "sound";
    else if (/\bdisplay\b|\bbrightness\b|डिस्प्ले/i.test(text)) settingId = "display";
    else if (/\bapps?\b|\bpermissions?\b|ऐप्स/i.test(text)) settingId = "apps";
    else if (/\bbattery\b|बैटरी/i.test(text)) settingId = "battery";

    const target = getAndroidSettingById(settingId)!;
    return {
      actionType: "open_settings",
      settingId: target.id,
      settingLabel: target.name,
      androidIntentUrl: target.androidIntentUrl,
      requiresConfirmation: true,
      reasonSummary: `Open Android ${target.name}`,
    };
  }

  // 2. SMS / Text message preparation commands (only when phone number or SMS app requested)
  const isSmsIntent =
    /\b(sms|text\s*message|message\s*app|message\s*(?:bhejo|likho|karo|send)|send\s*(?:an?\s*)?(?:sms|text|message))\b|(?:एसएमएस|मैसेज\s*(?:भेजो|लिखो|करो|खोलो)|संदेश\s*भेजो)/i.test(
      text
    );
  if (isSmsIntent) {
    const numberMatch = text.match(/(\+?\d[\d\s\-()]{2,18}\d)/);
    const phoneNumber = numberMatch ? sanitizePhoneNumber(numberMatch[1]) : "";
    let smsBody = "";
    const bodyMatch =
      text.match(/\b(?:saying|that|ki|कि)\s+(.+)$/i) ||
      text.match(/\b(?:message|msg|sms)\s+(?:bhejo|likho|karo|send)\s+(.+)$/i) ||
      text.match(/[:\-]\s*(.+)$/);
    if (bodyMatch?.[1]) {
      smsBody = bodyMatch[1]
        .replace(/^(?:ki|कि|that|saying)\s+/i, "")
        .replace(/^["']|["']$/g, "")
        .trim();
    }
    const smsUrl = buildSmsUrl(phoneNumber, smsBody) || "sms:";
    return {
      actionType: "prepare_sms",
      ...(phoneNumber ? { phoneNumber } : {}),
      ...(smsBody ? { smsBody } : {}),
      androidIntentUrl: smsUrl,
      fallbackUrl: smsUrl,
      requiresConfirmation: true,
      reasonSummary: phoneNumber
        ? `Prepare SMS to ${phoneNumber}`
        : "Open SMS app with prepared message",
    };
  }

  // 3. Dial / Call number commands
  const isCallIntent =
    /\b(call|dial|phone\s*lagao|call\s*lagao|call\s*karo)\b|(?:कॉल\s*(?:लगाओ|करो|कीजिए)|फ़ोन\s*(?:लगाओ|करो)|डायल\s*करो)/i.test(
      text
    );
  if (isCallIntent) {
    const numberMatch = text.match(/(\+?\d[\d\s\-()]{2,18}\d)/);
    const phoneNumber = numberMatch ? sanitizePhoneNumber(numberMatch[1]) : "";
    if (phoneNumber) {
      const dialUrl = buildDialUrl(phoneNumber) || "tel:";
      return {
        actionType: "dial_number",
        appId: "phone",
        appName: "Phone Dialer",
        phoneNumber,
        androidIntentUrl: dialUrl,
        fallbackUrl: dialUrl,
        requiresConfirmation: true,
        reasonSummary: `Open Phone Dialer for ${phoneNumber}`,
      };
    }
  }

  // 4. Installed App launch commands (triggers launch immediately instead of waiting for manual confirmation)
  const matchedApp = parseAppLaunchCommand(text);
  if (matchedApp) {
    return {
      actionType: "open_app",
      appId: matchedApp.id,
      appName: matchedApp.name,
      androidIntentUrl: matchedApp.androidLink,
      ...(matchedApp.webUrl ? { fallbackUrl: matchedApp.webUrl } : {}),
      requiresConfirmation: false,
      reasonSummary: `Open ${matchedApp.name}`,
    };
  }

  return null;
}

export type AppRuntimeMode =
  | "installed-android-app"
  | "android-browser"
  | "ios-browser"
  | "embedded-browser-preview"
  | "desktop-browser";

export interface PhoneControlEnvironment {
  isAndroid: boolean;
  isIOS: boolean;
  isEmbedded: boolean;
  isInstalledAndroidApp: boolean;
  runtimeMode: AppRuntimeMode;
  runtimeLabel: string;
  supportsDirectAndroidIntents: boolean;
  capabilityNotice: string;
}

export function getPhoneControlEnvironment(): PhoneControlEnvironment {
  const isBrowser = typeof window !== "undefined";
  const isEmbedded = isBrowser && window.self !== window.top;
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);

  let hasNativeAndroidBridge = false;
  let hasAndroidReferrer = false;
  let isStandaloneDisplay = false;
  if (isBrowser) {
    const winObj = window as unknown as Record<string, unknown>;
    const cap = winObj.Capacitor as
      | { isNativePlatform?: () => boolean; getPlatform?: () => string }
      | undefined;
    hasNativeAndroidBridge = Boolean(
      winObj.Android ||
        winObj.SARAAndroid ||
        winObj.ReactNativeWebView ||
        (cap?.isNativePlatform?.() && cap?.getPlatform?.() === "android")
    );
    hasAndroidReferrer =
      typeof document !== "undefined" &&
      document.referrer.startsWith("android-app://");
    isStandaloneDisplay = Boolean(
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
        window.matchMedia?.("(display-mode: fullscreen)")?.matches
    );
  }

  const isAndroidWebView = isAndroid && /;\s*wv\)/i.test(ua);
  const isInstalledAndroidApp =
    isBrowser &&
    !isEmbedded &&
    (hasNativeAndroidBridge ||
      hasAndroidReferrer ||
      isAndroidWebView ||
      (isAndroid && isStandaloneDisplay));

  let runtimeMode: AppRuntimeMode = "desktop-browser";
  let runtimeLabel = "Desktop Web Browser";
  if (isInstalledAndroidApp) {
    runtimeMode = "installed-android-app";
    runtimeLabel = "Installed Android App";
  } else if (isEmbedded) {
    runtimeMode = "embedded-browser-preview";
    runtimeLabel = "Embedded Browser Preview";
  } else if (isAndroid) {
    runtimeMode = "android-browser";
    runtimeLabel = "Android Web Browser";
  } else if (isIOS) {
    runtimeMode = "ios-browser";
    runtimeLabel = "iOS Web Browser";
  }

  const supportsDirectAndroidIntents =
    isBrowser && !isEmbedded && (isInstalledAndroidApp || isAndroid);

  let capabilityNotice =
    "Running in a Desktop Web Browser (not an installed Android app). Android intents (intent://) cannot launch native phone apps here—verified web app links are used when available, and calls/SMS/settings ask for confirmation first.";
  if (runtimeMode === "installed-android-app") {
    capabilityNotice =
      "Running inside an Installed Android App: Android app intents, dialer (tel:), and SMS (sms:) handoffs are supported when Android permits them.";
  } else if (runtimeMode === "android-browser") {
    capabilityNotice =
      "Running in an Android Web Browser: SARA triggers Android intent:// app links with web fallbacks. Note that mobile browsers can still restrict automatic app switching after async voice replies.";
  } else if (runtimeMode === "embedded-browser-preview") {
    capabilityNotice =
      "Running inside an Embedded Browser Preview (iframe), not an installed Android app. Browser security restrictions block native Android intents (intent://) and background app launching here; verified web links are provided as fallback.";
  } else if (runtimeMode === "ios-browser") {
    capabilityNotice =
      "Running in an iOS Web Browser (not an installed Android app). Android intents aren't supported here; verified app/web links are used when available.";
  }

  return {
    isAndroid,
    isIOS,
    isEmbedded,
    isInstalledAndroidApp,
    runtimeMode,
    runtimeLabel,
    supportsDirectAndroidIntents,
    capabilityNotice,
  };
}

export interface AppLaunchOutcome {
  app?: LaunchableApp;
  actionType?: PhoneControlPayload["actionType"];
  runtimeMode?: AppRuntimeMode;
  runtimeLabel?: string;
  status: "attempted" | "unsupported";
  message: string;
  linkUrl?: string;
  linkLabel?: string;
  intentUrl?: string;
  permissionNotice?: string;
}

function dispatchSafeBrowserNavigation(url: string): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  const safe = sanitizePhoneActionUrl(url);
  if (!safe) return false;
  try {
    const anchor = document.createElement("a");
    anchor.href = safe;
    if (safe.startsWith("http://") || safe.startsWith("https://")) {
      anchor.target = "_blank";
    }
    anchor.rel = "noopener noreferrer";
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    return true;
  } catch {
    return false;
  }
}

export function attemptAppLaunch(app: LaunchableApp): AppLaunchOutcome {
  return executeConfirmedPhoneControl({
    id: `app-${app.id}`,
    actionType: "open_app",
    appId: app.id,
    appName: app.name,
    androidIntentUrl: app.androidLink,
    fallbackUrl: app.webUrl,
    requiresConfirmation: false,
    status: "confirmed",
    reasonSummary: `Open ${app.name}`,
  });
}

export function executeConfirmedPhoneControl(
  action: PhoneControlPayload
): AppLaunchOutcome {
  const env = getPhoneControlEnvironment();
  const isBrowser = typeof window !== "undefined";

  if (action.actionType === "open_settings") {
    const setting = action.settingId
      ? getAndroidSettingById(action.settingId)
      : getAndroidSettingById("main");
    const settingName = action.settingLabel || setting?.name || "Android Settings";
    const safeIntent = sanitizePhoneActionUrl(
      action.androidIntentUrl || setting?.androidIntentUrl
    );

    if (!env.supportsDirectAndroidIntents || !safeIntent) {
      return {
        actionType: "open_settings",
        status: "unsupported",
        message: `Opening ${settingName} directly isn't supported in this browser preview.`,
        permissionNotice:
          "Android OS security restricts web pages from opening system settings directly without standalone Android intent support or native Android app permissions.",
      };
    }

    try {
      const anchor = document.createElement("a");
      anchor.href = safeIntent;
      anchor.rel = "noopener noreferrer";
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      return {
        actionType: "open_settings",
        status: "attempted",
        message: `Requested Android to open ${settingName}. If Android blocks the intent in your browser, open Settings manually or via a native Android wrapper.`,
        linkUrl: safeIntent,
        linkLabel: `Retry ${settingName}`,
      };
    } catch {
      return {
        actionType: "open_settings",
        status: "unsupported",
        message: `Could not launch ${settingName} from this browser.`,
        permissionNotice:
          "Native Android app permissions or Android intent handler support are required to open this settings screen.",
      };
    }
  }

  if (action.actionType === "dial_number") {
    const telUrl = action.phoneNumber
      ? buildDialUrl(action.phoneNumber)
      : "tel:";
    const safeTel = sanitizePhoneActionUrl(telUrl || action.fallbackUrl);
    const label = action.phoneNumber
      ? `Open Dialer (${action.phoneNumber})`
      : "Open Phone Dialer";

    if (!isBrowser || env.isEmbedded || (!env.isAndroid && !env.isIOS) || !safeTel) {
      return {
        actionType: "dial_number",
        app: getLaunchableAppById("phone") ?? undefined,
        status: "unsupported",
        message: action.phoneNumber
          ? `Direct dialing for ${action.phoneNumber} isn't supported in this browser preview. Use the Open Dialer link below on a calling-capable device.`
          : "Direct Phone Dialer launch isn't supported in this browser preview.",
        linkUrl: safeTel ?? undefined,
        linkLabel: label,
        permissionNotice:
          "Web apps cannot place calls secretly. Opening the dialer requires a phone-capable device, and direct calling requires native Android CALL_PHONE permission.",
      };
    }

    try {
      const anchor = document.createElement("a");
      anchor.href = safeTel;
      anchor.rel = "noopener noreferrer";
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      return {
        actionType: "dial_number",
        app: getLaunchableAppById("phone") ?? undefined,
        status: "attempted",
        message: `Opened Phone Dialer with ${action.phoneNumber || "the requested number"}. You still choose whether to press Call in your Phone app.`,
        linkUrl: safeTel,
        linkLabel: label,
      };
    } catch {
      return {
        actionType: "dial_number",
        status: "unsupported",
        message: "Could not open the Phone Dialer automatically.",
        linkUrl: safeTel,
        linkLabel: label,
        permissionNotice:
          "Device dialer handoff or native Android CALL_PHONE permission is required.",
      };
    }
  }

  if (action.actionType === "prepare_sms") {
    const smsUrl = sanitizePhoneActionUrl(
      buildSmsUrl(action.phoneNumber, action.smsBody) || action.fallbackUrl
    );
    const label = action.phoneNumber
      ? `Open SMS App (${action.phoneNumber})`
      : "Open SMS App";

    if (!isBrowser || env.isEmbedded || (!env.isAndroid && !env.isIOS) || !smsUrl) {
      return {
        actionType: "prepare_sms",
        status: "unsupported",
        message:
          "Opening your SMS app with a prepared message directly isn't supported in this browser preview. Use the Open SMS App link below on a mobile device.",
        linkUrl: smsUrl ?? undefined,
        linkLabel: label,
        permissionNotice:
          "Web apps cannot send SMS messages silently. Opening the SMS composer requires mobile SMS app support, and direct background sending requires native Android SEND_SMS permission.",
      };
    }

    try {
      const anchor = document.createElement("a");
      anchor.href = smsUrl;
      anchor.rel = "noopener noreferrer";
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      return {
        actionType: "prepare_sms",
        status: "attempted",
        message:
          "Opened your SMS app with the prepared message. Review and tap Send inside your SMS app.",
        linkUrl: smsUrl,
        linkLabel: label,
      };
    } catch {
      return {
        actionType: "prepare_sms",
        status: "unsupported",
        message: "Could not open the SMS app automatically.",
        linkUrl: smsUrl,
        linkLabel: label,
        permissionNotice:
          "Mobile SMS app support or native Android SEND_SMS permission is required.",
      };
    }
  }

  // Default: open_app — trigger the supported Android intent or verified app link directly
  const app = action.appId ? getLaunchableAppById(action.appId) : null;
  const appName = action.appName || app?.name || "App";
  const safeIntent = sanitizePhoneActionUrl(
    action.androidIntentUrl || app?.androidLink
  );
  const safeFallback = sanitizePhoneActionUrl(action.fallbackUrl || app?.webUrl);
  const safeIosLink = sanitizePhoneActionUrl(app?.iosLink || safeFallback);
  const linkLabel =
    app?.id === "phone" ? "Open Phone Dialer" : `Open ${appName}`;

  if (env.runtimeMode === "installed-android-app") {
    const targetUrl = safeIntent || safeFallback;
    const triggered = targetUrl ? dispatchSafeBrowserNavigation(targetUrl) : false;
    if (triggered) {
      return {
        app: app ?? undefined,
        actionType: "open_app",
        runtimeMode: env.runtimeMode,
        runtimeLabel: env.runtimeLabel,
        status: "attempted",
        message: `Triggered Android intent to open ${appName}. Android will switch to ${appName} if it is installed and permitted on this device.`,
        linkUrl: safeFallback ?? safeIntent ?? undefined,
        linkLabel: safeFallback || safeIntent ? linkLabel : undefined,
        intentUrl: safeIntent ?? undefined,
      };
    }
    return {
      app: app ?? undefined,
      actionType: "open_app",
      runtimeMode: env.runtimeMode,
      runtimeLabel: env.runtimeLabel,
      status: "unsupported",
      message: `Could not launch ${appName} automatically inside this Android app container.`,
      linkUrl: safeFallback ?? safeIntent ?? undefined,
      linkLabel: safeFallback || safeIntent ? linkLabel : undefined,
      intentUrl: safeIntent ?? undefined,
      permissionNotice: app?.requiresNativeCamera
        ? "Android Camera intent & CAMERA permission are required to launch the camera."
        : "Android could not resolve this app intent automatically. Use the link below if available.",
    };
  }

  if (env.runtimeMode === "android-browser") {
    const targetUrl = safeIntent || safeFallback;
    const triggered = targetUrl ? dispatchSafeBrowserNavigation(targetUrl) : false;
    return {
      app: app ?? undefined,
      actionType: "open_app",
      runtimeMode: env.runtimeMode,
      runtimeLabel: env.runtimeLabel,
      status: triggered ? "attempted" : "unsupported",
      message: triggered
        ? `Triggered Android app intent for ${appName}. Because SARA is running in an Android browser, the browser may block automatic switching after voice/chat turns—if ${appName} didn't open, tap ${linkLabel} below.`
        : `Could not launch ${appName} automatically from this Android browser.${safeFallback ? ` Tap ${linkLabel} below.` : ""}`,
      linkUrl: safeFallback ?? safeIntent ?? undefined,
      linkLabel: safeFallback || safeIntent ? linkLabel : undefined,
      intentUrl: safeIntent ?? undefined,
      permissionNotice:
        "Running in an Android web browser (not an installed Android app). Browser security rules can require a direct tap to switch into another app.",
    };
  }

  if (env.runtimeMode === "ios-browser") {
    const targetUrl = safeIosLink || safeFallback;
    const triggered = targetUrl ? dispatchSafeBrowserNavigation(targetUrl) : false;
    return {
      app: app ?? undefined,
      actionType: "open_app",
      runtimeMode: env.runtimeMode,
      runtimeLabel: env.runtimeLabel,
      status: triggered ? "attempted" : "unsupported",
      message: targetUrl
        ? `Triggered the ${appName} app link from your iOS browser. If iOS blocked automatic switching, tap ${linkLabel} below.`
        : `Direct launching for ${appName} requires Android or native app support, which isn't available in this iOS browser.`,
      linkUrl: safeFallback ?? safeIosLink ?? undefined,
      linkLabel: safeFallback || safeIosLink ? linkLabel : undefined,
      permissionNotice:
        "Running in an iOS web browser (not an installed Android app). Safari/iOS may require a direct tap before switching apps.",
    };
  }

  // Embedded browser preview or Desktop browser:
  // Browser restrictions prevent native Android intents (intent://); trigger verified web app link when available.
  if (safeFallback && isBrowser) {
    dispatchSafeBrowserNavigation(safeFallback);
    return {
      app: app ?? undefined,
      actionType: "open_app",
      runtimeMode: env.runtimeMode,
      runtimeLabel: env.runtimeLabel,
      status: "unsupported",
      message:
        env.runtimeMode === "embedded-browser-preview"
          ? `SARA is running in an embedded browser preview, not an installed Android app. Triggered the verified web link for ${appName}; if your browser blocked the new tab, tap ${linkLabel} below.`
          : `SARA is running in a desktop web browser, not an installed Android app. Triggered the verified web link for ${appName}; if your browser blocked the new tab, tap ${linkLabel} below.`,
      linkUrl: safeFallback,
      linkLabel,
      intentUrl: safeIntent ?? undefined,
      permissionNotice:
        env.runtimeMode === "embedded-browser-preview"
          ? "Browser & iframe restrictions prevent launching native Android apps (intent://) directly from this preview."
          : "Android intents (intent://) are unsupported on desktop web browsers.",
    };
  }

  return {
    app: app ?? undefined,
    actionType: "open_app",
    runtimeMode: env.runtimeMode,
    runtimeLabel: env.runtimeLabel,
    status: "unsupported",
    message: safeFallback
      ? `Running in ${env.runtimeLabel} (not an installed Android app). Native Android app launching isn't supported here—use ${linkLabel} below.`
      : `Cannot launch ${appName} from ${env.runtimeLabel}: native Android app & intent support are unavailable in this browser.`,
    linkUrl: safeFallback ?? undefined,
    linkLabel: safeFallback ? linkLabel : undefined,
    intentUrl: safeIntent ?? undefined,
    permissionNotice: app?.requiresNativeCamera
      ? "Browser restrictions block native Android Camera intents (android.media.action.IMAGE_CAPTURE) and require an installed Android app with CAMERA permission."
      : "SARA is running inside a browser rather than an installed Android app. Native Android intents require Android device or app support.",
  };
}
