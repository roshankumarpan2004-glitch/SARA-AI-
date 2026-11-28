export type VoicePersona = "Kore" | "Zephyr";

export type LanguageMode = "bilingual" | "hindi" | "english";

export type SpeakingStyle =
  | "calm-friendly"
  | "warm-storyteller"
  | "crisp-concise";

export interface VoiceSettings {
  voiceName: VoicePersona;
  languageMode: LanguageMode;
  speakingStyle: SpeakingStyle;
  speechRate: number;
  autoSpeak: boolean;
  naturalCadence: boolean;
  wakeWordEnabled: boolean;
}

export type LaunchableAppId =
  | "youtube"
  | "google-maps"
  | "chrome"
  | "phone"
  | "whatsapp"
  | "camera"
  | "gmail"
  | "calendar";

export type AndroidSettingId =
  | "main"
  | "wifi"
  | "bluetooth"
  | "location"
  | "sound"
  | "display"
  | "apps"
  | "battery";

export type PhoneControlActionType =
  | "open_app"
  | "dial_number"
  | "prepare_sms"
  | "open_settings";

export interface PhoneControlPayload {
  id: string;
  actionType: PhoneControlActionType;
  appId?: LaunchableAppId;
  appName?: string;
  phoneNumber?: string;
  smsBody?: string;
  settingId?: AndroidSettingId;
  settingLabel?: string;
  androidIntentUrl?: string;
  fallbackUrl?: string;
  requiresConfirmation: boolean;
  status: "pending" | "confirmed" | "cancelled";
  reasonSummary: string;
}

export type MemoryCategory = "preference" | "detail" | "context";

export interface MemoryItem {
  id: string;
  content: string;
  category: MemoryCategory;
  createdAt: number;
  updatedAt: number;
}

export interface WebSearchSource {
  title: string;
  url: string;
  domain?: string;
}

export interface WebSearchData {
  queries: string[];
  sources: WebSearchSource[];
}

export interface AssistantAction {
  type:
    | "add_reminder"
    | "update_reminder"
    | "complete_reminder"
    | "delete_reminder"
    | "save_note"
    | "start_focus_timer"
    | "open_app"
    | "phone_control"
    | "save_memory"
    | "forget_memory"
    | "web_search";
  title?: string;
  targetTitle?: string;
  reminderId?: string;
  dueLabel?: string;
  dueDate?: string;
  dueTime?: string;
  dueAt?: number | null;
  content?: string;
  label?: string;
  minutes?: number;
  appId?: LaunchableAppId;
  appName?: string;
  webUrl?: string;
  phoneControl?: Omit<PhoneControlPayload, "id" | "status">;
  memoryId?: string;
  memoryContent?: string;
  memoryCategory?: MemoryCategory;
  memoryBlockedReason?: string;
  searchQuery?: string;
  searchQueries?: string[];
  searchSources?: WebSearchSource[];
  searchError?: string;
}

export interface VisionImageAttachment {
  previewDataUrl: string;
  mimeType: string;
  source: "upload" | "camera";
  fileName?: string;
}

export interface VisionImagePayload {
  id: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  base64Data: string;
  previewDataUrl: string;
  source: "upload" | "camera";
  fileName?: string;
  width?: number;
  height?: number;
  capturedAt: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  timestamp: number;
  source?: "text" | "voice-note" | "live";
  actions?: AssistantAction[];
  searchResults?: WebSearchData;
  searchError?: string;
  imageAttachment?: VisionImageAttachment;
}

export interface ReminderItem {
  id: string;
  title: string;
  dueLabel: string;
  dueDate?: string;
  dueTime?: string;
  dueAt?: number | null;
  notifiedAt?: number | null;
  completed: boolean;
  createdAt: number;
}

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  createdAt: number;
}

export interface FocusTimer {
  label: string;
  totalSeconds: number;
  remainingSeconds: number;
  running: boolean;
}

export type WorkspaceView =
  | "assistant"
  | "voice-studio"
  | "tasks-notes"
  | "capabilities";

export type LiveStatus =
  | "idle"
  | "connecting"
  | "listening"
  | "speaking"
  | "error";

export type WakeWordStatus =
  | "off"
  | "starting"
  | "listening"
  | "paused"
  | "error"
  | "unsupported";
