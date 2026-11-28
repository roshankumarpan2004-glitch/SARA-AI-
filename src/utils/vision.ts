import type { ChatMessage, LanguageMode, VisionImagePayload } from "../types";

export const ALLOWED_VISION_MIME_TYPES = new Set<
  VisionImagePayload["mimeType"]
>(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export const MAX_VISION_RAW_FILE_BYTES = 12 * 1024 * 1024;
export const MAX_VISION_BASE64_LENGTH = 5 * 1024 * 1024;
const MAX_DIMENSION_PX = 1024;

export interface VisionValidationResult {
  valid: boolean;
  mimeType?: VisionImagePayload["mimeType"];
  base64Data?: string;
  error?: string;
}

export function normalizeVisionMimeType(
  raw?: string | null
): VisionImagePayload["mimeType"] | null {
  if (!raw || typeof raw !== "string") return null;
  const clean = raw.trim().toLowerCase();
  if (clean === "image/jpg") return "image/jpeg";
  if (ALLOWED_VISION_MIME_TYPES.has(clean as VisionImagePayload["mimeType"])) {
    return clean as VisionImagePayload["mimeType"];
  }
  return null;
}

export function stripDataUrlPrefix(raw: string): string {
  const trimmed = raw.trim();
  const commaIdx = trimmed.indexOf(",");
  if (trimmed.startsWith("data:") && commaIdx >= 0) {
    return trimmed.slice(commaIdx + 1).trim();
  }
  return trimmed;
}

export function validateVisionImageInput(input: {
  mimeType?: unknown;
  base64Data?: unknown;
}): VisionValidationResult {
  const mimeType = normalizeVisionMimeType(
    typeof input.mimeType === "string" ? input.mimeType : null
  );
  if (!mimeType) {
    return {
      valid: false,
      error:
        "Unsupported image format. Please upload or capture a JPEG, PNG, WebP, or GIF image.",
    };
  }

  if (typeof input.base64Data !== "string" || !input.base64Data.trim()) {
    return {
      valid: false,
      error: "No image data was received.",
    };
  }

  const cleanBase64 = stripDataUrlPrefix(input.base64Data).replace(/\s+/g, "");
  if (cleanBase64.length < 64) {
    return {
      valid: false,
      error: "The image appears empty or corrupted.",
    };
  }
  if (cleanBase64.length > MAX_VISION_BASE64_LENGTH) {
    return {
      valid: false,
      error: "Image payload is too large. Please use a smaller image.",
    };
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64)) {
    return {
      valid: false,
      error: "Invalid base64 image data received.",
    };
  }

  return {
    valid: true,
    mimeType,
    base64Data: cleanBase64,
  };
}

export interface CameraCapabilityStatus {
  supported: boolean;
  secureContext: boolean;
  reason?: string;
}

export function getCameraCapabilityStatus(): CameraCapabilityStatus {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      supported: false,
      secureContext: false,
      reason: "Camera access requires a web browser.",
    };
  }
  const secureContext = window.isSecureContext !== false;
  const hasGetUserMedia = Boolean(
    navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === "function"
  );
  if (!secureContext) {
    return {
      supported: false,
      secureContext: false,
      reason:
        "Camera access requires a secure HTTPS connection. Please upload a photo instead.",
    };
  }
  if (!hasGetUserMedia) {
    return {
      supported: false,
      secureContext: true,
      reason:
        "Live camera access is unavailable in this browser or preview. You can upload a photo instead.",
    };
  }
  return {
    supported: true,
    secureContext: true,
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read the selected image file."));
      }
    };
    reader.onerror = () =>
      reject(new Error("Failed to read the selected image file."));
    reader.readAsDataURL(file);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image."));
    img.src = src;
  });
}

function computeScaledDimensions(
  width: number,
  height: number,
  maxEdge = MAX_DIMENSION_PX
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: maxEdge, height: maxEdge };
  }
  if (width <= maxEdge && height <= maxEdge) {
    return { width, height };
  }
  const scale = maxEdge / Math.max(width, height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export async function processImageFileForVision(
  file: File,
  source: "upload" | "camera" = "upload"
): Promise<VisionImagePayload> {
  const mimeType = normalizeVisionMimeType(file.type);
  if (!mimeType) {
    throw new Error(
      "Please select a valid image (JPEG, PNG, WebP, or GIF)."
    );
  }
  if (file.size <= 0) {
    throw new Error("The selected image file is empty.");
  }
  if (file.size > MAX_VISION_RAW_FILE_BYTES) {
    throw new Error("Image is larger than 12 MB. Please choose a smaller image.");
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadHtmlImage(rawDataUrl);
  const { width, height } = computeScaledDimensions(
    img.naturalWidth || img.width,
    img.naturalHeight || img.height
  );

  // Preserve animated/transparent GIFs or small PNGs directly when already under limit
  if (mimeType === "image/gif" && file.size <= 2 * 1024 * 1024) {
    const base64Data = stripDataUrlPrefix(rawDataUrl);
    return {
      id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      mimeType,
      base64Data,
      previewDataUrl: rawDataUrl,
      source,
      fileName: file.name,
      width: img.naturalWidth || width,
      height: img.naturalHeight || height,
      capturedAt: Date.now(),
    };
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize image processor in this browser.");
  }
  ctx.drawImage(img, 0, 0, width, height);

  const outputMime: VisionImagePayload["mimeType"] =
    mimeType === "image/png" && file.size <= 1.5 * 1024 * 1024
      ? "image/png"
      : "image/jpeg";
  const previewDataUrl =
    outputMime === "image/png"
      ? canvas.toDataURL("image/png")
      : canvas.toDataURL("image/jpeg", 0.85);
  const base64Data = stripDataUrlPrefix(previewDataUrl);

  const check = validateVisionImageInput({ mimeType: outputMime, base64Data });
  if (!check.valid || !check.base64Data) {
    throw new Error(check.error || "Image could not be processed.");
  }

  return {
    id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    mimeType: outputMime,
    base64Data: check.base64Data,
    previewDataUrl,
    source,
    fileName: file.name,
    width,
    height,
    capturedAt: Date.now(),
  };
}

export function captureVideoFrameForVision(
  video: HTMLVideoElement
): VisionImagePayload {
  if (
    !video ||
    video.readyState < 2 ||
    video.videoWidth <= 0 ||
    video.videoHeight <= 0
  ) {
    throw new Error(
      "Camera frame isn't ready yet. Please wait a moment and try capturing again."
    );
  }

  const { width, height } = computeScaledDimensions(
    video.videoWidth,
    video.videoHeight
  );
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not capture camera image in this browser.");
  }
  ctx.drawImage(video, 0, 0, width, height);

  const previewDataUrl = canvas.toDataURL("image/jpeg", 0.85);
  const base64Data = stripDataUrlPrefix(previewDataUrl);
  const check = validateVisionImageInput({ mimeType: "image/jpeg", base64Data });
  if (!check.valid || !check.base64Data) {
    throw new Error(check.error || "Captured frame was empty.");
  }

  return {
    id: `cam-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    mimeType: "image/jpeg",
    base64Data: check.base64Data,
    previewDataUrl,
    source: "camera",
    fileName: `camera-${new Date().toISOString().slice(11, 19).replace(/:/g, "-")}.jpg`,
    width,
    height,
    capturedAt: Date.now(),
  };
}

export function buildDefaultVisionPrompt(languageMode: LanguageMode): string {
  if (languageMode === "english") {
    return "Analyze this image clearly. Identify any visible objects, machines, tools, or everyday items, and explain what is visible in natural conversational English.";
  }
  return "इस तस्वीर को ध्यान से देखकर आसान और साफ़ हिंदी में बताइए कि इसमें क्या दिख रहा है, और इसमें कौन-कौन से objects, machines, tools, या रोज़मर्रा की चीज़ें मौजूद हैं।";
}

export function looksLikeVisionQuestion(rawText: string): boolean {
  const text = rawText.trim();
  if (!text) return false;
  return (
    /\b(this\s+(?:image|photo|picture|pic|snapshot|tool|machine|object|device|item)|in\s+(?:the|this)\s+(?:image|photo|picture|pic)|what\s+is\s+(?:this|that|it)(?:\s+used\s+for)?|how\s+does\s+(?:this|it)\s+work|explain\s+(?:this|it)|describe\s+(?:this|it)|can\s+you\s+see|look\s+at\s+this|analyze\s+(?:this|the)\s+(?:image|photo)|read\s+(?:this|the)\s+(?:text|label)|is\s+(?:photo|image|tasveer|tashveer|pic)\s+(?:mein|me|ke|par|ko)|kya\s+dikh\s+raha|ye\s+(?:kya\s+hai|kaun\s*sa?\s*(?:tool|machine|object|item|cheez)|kis\s+kaam|machine|tool)|yeh\s+kya\s+hai|iska\s+(?:kya\s+kaam|upyog|use)|hindi\s+mein\s+(?:batao|samjhao))\b/i.test(
      text
    ) ||
    /(?:इस\s*(?:तस्वीर|फ़ोटो|फोटो|इमेज|चित्र)|तस्वीर\s*में|फ़ोटो\s*में|फोटो\s*में|क्या\s*दिख\s*रहा|यह\s*(?:क्या\s*है|कौन[- ]?सी\s*मशीन|कौन[- ]?सा\s*टूल|औज़ार|किस\s*काम)|इसका\s*(?:क्या\s*काम|उपयोग)|हिंदी\s*में\s*(?:बताओ|बताइए|समझाओ|समझाइए))/i.test(
      text
    )
  );
}

export function requestsSpokenVisionReply(rawText: string): boolean {
  const text = rawText.trim();
  if (!text) return false;
  return (
    /\b(speak|read\s*(?:(?:it|this|that)\s*)?(?:aloud|out(?:\s*loud)?)|say\s*(?:(?:it|this|that)\s*)?(?:aloud|out(?:\s*loud)?)|bol\s*kar|bolkar|sunao|aawaz\s*mein|awaz\s*mein|voice\s*mein)\b/i.test(
      text
    ) || /(?:बोल\s*कर|बोलकर|सुनाओ|आवाज़\s*में)/i.test(text)
  );
}

export function persistMessagesSafely(
  storageKey: string,
  messages: ChatMessage[]
): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(storageKey, JSON.stringify(messages));
  } catch {
    // Strip heavy base64 previews if localStorage quota is tight so text history never fails
    try {
      const stripped = messages.map((m) =>
        m.imageAttachment
          ? {
              ...m,
              imageAttachment: {
                ...m.imageAttachment,
                previewDataUrl: "",
              },
            }
          : m
      );
      localStorage.setItem(storageKey, JSON.stringify(stripped));
    } catch {
      // Ignore unrecoverable storage quota errors
    }
  }
}
