import { useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Camera,
  Check,
  Compass,
  ExternalLink,
  Globe,
  Info,
  Mail,
  MessageSquare,
  Phone,
  PlaySquare,
  Settings,
  ShieldAlert,
  X,
} from "lucide-react";
import type {
  LaunchableAppId,
  PhoneControlPayload,
} from "../types";
import {
  ANDROID_SETTINGS,
  LAUNCHABLE_APPS,
  buildDialUrl,
  buildSmsUrl,
  getPhoneControlEnvironment,
  sanitizePhoneActionUrl,
  sanitizePhoneNumber,
  type AppLaunchOutcome,
  type LaunchableApp,
} from "../utils/appLauncher";

interface AppLauncherPanelProps {
  pendingControl: PhoneControlPayload | null;
  lastOutcome: AppLaunchOutcome | null;
  onRequestPhoneControl: (
    control: Omit<PhoneControlPayload, "id" | "status">
  ) => void;
  onConfirmPhoneControl: (updated?: PhoneControlPayload) => void;
  onCancelPhoneControl: () => void;
  onLaunchApp?: (app: LaunchableApp) => void;
  onDismissOutcome: () => void;
}

function getAppIcon(id: LaunchableAppId) {
  switch (id) {
    case "youtube":
      return PlaySquare;
    case "google-maps":
      return Compass;
    case "chrome":
      return Globe;
    case "phone":
      return Phone;
    case "whatsapp":
      return MessageSquare;
    case "camera":
      return Camera;
    case "gmail":
      return Mail;
    case "calendar":
      return Calendar;
  }
}

export function AppLauncherPanel({
  pendingControl,
  lastOutcome,
  onRequestPhoneControl,
  onConfirmPhoneControl,
  onCancelPhoneControl,
  onLaunchApp,
  onDismissOutcome,
}: AppLauncherPanelProps) {
  const [activeTab, setActiveTab] = useState<"apps" | "dial-sms" | "settings">(
    "apps"
  );
  const [dialInput, setDialInput] = useState("");
  const [smsInput, setSmsInput] = useState("");
  const [inputNotice, setInputNotice] = useState<string | null>(null);

  const env = getPhoneControlEnvironment();
  const safeOutcomeUrl = sanitizePhoneActionUrl(lastOutcome?.linkUrl);

  const handlePrepareDial = () => {
    const clean = sanitizePhoneNumber(dialInput);
    if (!clean) {
      setInputNotice("Please enter a valid phone number (at least 3 digits).");
      return;
    }
    setInputNotice(null);
    const telUrl = buildDialUrl(clean) || "tel:";
    onRequestPhoneControl({
      actionType: "dial_number",
      appId: "phone",
      appName: "Phone Dialer",
      phoneNumber: clean,
      androidIntentUrl: telUrl,
      fallbackUrl: telUrl,
      requiresConfirmation: true,
      reasonSummary: `Open Phone Dialer for ${clean}`,
    });
  };

  const handlePrepareSms = () => {
    const clean = dialInput.trim() ? sanitizePhoneNumber(dialInput) : "";
    if (dialInput.trim() && !clean) {
      setInputNotice("Please enter a valid recipient number or leave it blank.");
      return;
    }
    setInputNotice(null);
    const body = smsInput.trim().slice(0, 500);
    const smsUrl = buildSmsUrl(clean, body) || "sms:";
    onRequestPhoneControl({
      actionType: "prepare_sms",
      ...(clean ? { phoneNumber: clean } : {}),
      ...(body ? { smsBody: body } : {}),
      androidIntentUrl: smsUrl,
      fallbackUrl: smsUrl,
      requiresConfirmation: true,
      reasonSummary: clean
        ? `Prepare SMS to ${clean}`
        : "Open SMS app with prepared message",
    });
  };

  return (
    <section
      aria-label="Smart Phone Control"
      className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#131822]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Smart Phone Control
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Apps, Dialer, SMS &amp; Android Settings
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
          {(
            [
              { id: "apps", label: "Apps" },
              { id: "dial-sms", label: "Call/SMS" },
              { id: "settings", label: "Settings" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Confirmation Gate Card (Always asks confirmation before calls, SMS, settings, or app launch) */}
      {pendingControl && pendingControl.status === "pending" && (
        <div
          role="dialog"
          aria-label="Confirm phone action"
          className="mt-3.5 rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 text-xs text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/35 dark:text-amber-100"
        >
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Confirmation Required</p>
              <p className="mt-0.5 leading-relaxed opacity-90">
                {pendingControl.reasonSummary}
              </p>
              {pendingControl.phoneNumber && (
                <p className="mt-1 font-mono text-[11px] font-semibold">
                  Number: {pendingControl.phoneNumber}
                </p>
              )}
              {pendingControl.smsBody && (
                <p className="mt-1 rounded-lg bg-white/75 px-2.5 py-1.5 text-[11px] text-slate-800 dark:bg-slate-900/70 dark:text-slate-200">
                  &ldquo;{pendingControl.smsBody}&rdquo;
                </p>
              )}
              {pendingControl.settingLabel && (
                <p className="mt-1 text-[11px] opacity-85">
                  Target: Android {pendingControl.settingLabel}
                </p>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onConfirmPhoneControl(pendingControl)}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Confirm &amp; Open</span>
            </button>
            <button
              type="button"
              onClick={onCancelPhoneControl}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100/70 whitespace-nowrap shrink-0 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
            >
              <X className="h-3.5 w-3.5" />
              <span>Cancel</span>
            </button>
          </div>
        </div>
      )}

      {activeTab === "apps" && (
        <div className="mt-3.5 grid grid-cols-2 gap-2">
          {LAUNCHABLE_APPS.map((app) => {
            const Icon = getAppIcon(app.id);
            return (
              <button
                key={app.id}
                type="button"
                onClick={() => {
                  if (onLaunchApp) {
                    onLaunchApp(app);
                  } else {
                    onRequestPhoneControl({
                      actionType: "open_app",
                      appId: app.id,
                      appName: app.name,
                      androidIntentUrl: app.androidLink,
                      ...(app.webUrl ? { fallbackUrl: app.webUrl } : {}),
                      requiresConfirmation: false,
                      reasonSummary: `Open ${app.name}`,
                    });
                  }
                }}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-left transition-colors hover:border-teal-600/40 hover:bg-teal-50/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-teal-500/40 dark:hover:bg-teal-950/20"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-teal-700 shadow-xs dark:bg-slate-800 dark:text-teal-400">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {app.name}
                  </span>
                  <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {app.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {activeTab === "dial-sms" && (
        <div className="mt-3.5 space-y-2.5">
          <input
            type="tel"
            value={dialInput}
            onChange={(e) => setDialInput(e.target.value)}
            placeholder="Phone number (e.g., +91 98765 43210)"
            aria-label="Phone number"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <textarea
            rows={2}
            value={smsInput}
            onChange={(e) => setSmsInput(e.target.value)}
            placeholder="Optional SMS message..."
            aria-label="SMS message"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          {inputNotice && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400">
              {inputNotice}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handlePrepareDial}
              className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:border-teal-600/40 hover:bg-teal-50/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Phone className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
              <span>Prepare Call</span>
            </button>
            <button
              type="button"
              onClick={handlePrepareSms}
              className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Prepare SMS</span>
            </button>
          </div>
        </div>
      )}

      {activeTab === "settings" && (
        <div className="mt-3.5 grid grid-cols-2 gap-2">
          {ANDROID_SETTINGS.map((setting) => (
            <button
              key={setting.id}
              type="button"
              onClick={() =>
                onRequestPhoneControl({
                  actionType: "open_settings",
                  settingId: setting.id,
                  settingLabel: setting.name,
                  androidIntentUrl: setting.androidIntentUrl,
                  requiresConfirmation: true,
                  reasonSummary: `Open Android ${setting.name}`,
                })
              }
              className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-left transition-colors hover:border-teal-600/40 hover:bg-teal-50/50 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-teal-500/40 dark:hover:bg-teal-950/20"
            >
              <Settings className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" />
              <span className="min-w-0 truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                {setting.name.replace(" Settings", "")}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Honest Outcome & Permission Notice */}
      {lastOutcome && (
        <div
          role="status"
          className="mt-3.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-900/70"
        >
          <div className="flex items-start gap-2">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" />
            <p className="leading-relaxed text-slate-700 dark:text-slate-300">
              {lastOutcome.message}
            </p>
          </div>
          {lastOutcome.permissionNotice && (
            <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-2 text-[11px] text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{lastOutcome.permissionNotice}</span>
            </div>
          )}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            {safeOutcomeUrl && lastOutcome.linkLabel ? (
              <a
                href={safeOutcomeUrl}
                target={
                  safeOutcomeUrl.startsWith("http") ? "_blank" : undefined
                }
                rel={
                  safeOutcomeUrl.startsWith("http")
                    ? "noopener noreferrer"
                    : undefined
                }
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                <span>{lastOutcome.linkLabel}</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            ) : (
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Requires Android app / device support
              </span>
            )}
            <button
              type="button"
              onClick={onDismissOutcome}
              className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <p className="font-medium text-slate-700 dark:text-slate-300">
          Environment: {env.runtimeLabel}
        </p>
        <p className="mt-0.5">{env.capabilityNotice}</p>
      </div>
    </section>
  );
}
