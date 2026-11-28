import type { MemoryCategory, MemoryItem } from "../types";

export const MAX_SAVED_MEMORIES = 60;

const SENSITIVE_PATTERNS: RegExp[] = [
  // Passwords, passcodes, PINs, secrets
  /\b(password|passwd|pwd|passcode|passphrase|secret\s*key|api\s*key|access\s*token|refresh\s*token|private\s*key|auth\s*token|wifi\s*password|login\s*pin|atm\s*pin|upi\s*pin|mpin|tpin|cvv|cvc)\b/i,
  /(?:पासवर्ड|पिन\s*कोड|एटीएम\s*पिन|यूपीआई\s*पिन|सीवीवी)/i,
  // OTP / Verification codes
  /\b(otp|one[\s-]*time\s*password|verification\s*code|security\s*code|2fa\s*code|mfa\s*code)\b/i,
  /(?:ओटीपी|वेरिफिकेशन\s*कोड)/i,
  // Government / National IDs & Financial account identifiers
  /\b(aadhaar|aadhar|pan\s*(?:card|number|no)|passport\s*(?:number|no)|ssn|social\s*security|voter\s*id|driving\s*licen[cs]e\s*(?:number|no)|bank\s*account\s*(?:number|no)|account\s*number|ifsc\s*(?:code)?|routing\s*number|debit\s*card|credit\s*card|card\s*number)\b/i,
  /(?:आधार\s*(?:कार्ड|नंबर)|पैन\s*(?:कार्ड|नंबर)|बैंक\s*(?:खाता|अकाउंट)\s*(?:नंबर)?|डेबिट\s*कार्ड|क्रेडिट\s*कार्ड|पासपोर्ट\s*नंबर)/i,
  // Credit/debit card 13-19 digits with optional spaces/dashes
  /\b(?:\d[ -]*?){13,19}\b/,
  // 12-digit Aadhaar format (e.g., 1234 5678 9012 or 1234-5678-9012)
  /\b\d{4}[\s-]\d{4}[\s-]\d{4}\b/,
  // Indian PAN format (ABCDE1234F)
  /\b[A-Z]{5}\d{4}[A-Z]\b/,
  // US SSN format
  /\b\d{3}-\d{2}-\d{4}\b/,
  // API key / bearer token prefixes
  /\b(AIza[0-9A-Za-z\-_]{10,}|sk-[0-9A-Za-z\-_]{12,}|ghp_[0-9A-Za-z]{16,}|Bearer\s+[0-9A-Za-z._\-]{12,})\b/,
  // Explicit "pin is 1234" or "code is 123456"
  /\b(?:pin|code)\s*(?:is|=|:|hai|है)\s*["']?\d{4,8}["']?\b/i,
];

export function isSensitiveMemoryContent(rawText: string): boolean {
  const text = rawText.trim();
  if (!text) return false;
  return SENSITIVE_PATTERNS.some((pattern) => pattern.test(text));
}

export function normalizeMemoryKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function sanitizeMemoryCategory(
  raw?: string | null
): MemoryCategory {
  if (raw === "preference" || raw === "detail" || raw === "context") {
    return raw;
  }
  return "detail";
}

export function upsertMemoryItem(
  existing: MemoryItem[],
  candidate: {
    content: string;
    category?: MemoryCategory;
    replaceId?: string;
  }
): {
  next: MemoryItem[];
  saved: MemoryItem | null;
  blockedSensitive: boolean;
} {
  const cleanContent = candidate.content.replace(/\s+/g, " ").trim();
  if (!cleanContent || cleanContent.length < 3) {
    return { next: existing, saved: null, blockedSensitive: false };
  }

  if (isSensitiveMemoryContent(cleanContent)) {
    return { next: existing, saved: null, blockedSensitive: true };
  }

  const category = sanitizeMemoryCategory(candidate.category);
  const now = Date.now();
  const candidateKey = normalizeMemoryKey(cleanContent);
  if (!candidateKey) {
    return { next: existing, saved: null, blockedSensitive: false };
  }

  // If replacing a specific memory id, update it cleanly
  if (candidate.replaceId) {
    const targetIdx = existing.findIndex((m) => m.id === candidate.replaceId);
    if (targetIdx >= 0) {
      const updatedItem: MemoryItem = {
        ...existing[targetIdx],
        content: cleanContent,
        category,
        updatedAt: now,
      };
      const next = [
        updatedItem,
        ...existing.filter((m) => m.id !== candidate.replaceId),
      ].slice(0, MAX_SAVED_MEMORIES);
      return { next, saved: updatedItem, blockedSensitive: false };
    }
  }

  // Deduplicate exact or near-duplicate memories
  const duplicate = existing.find((item) => {
    const itemKey = normalizeMemoryKey(item.content);
    return (
      itemKey === candidateKey ||
      (itemKey.length >= 12 && candidateKey.includes(itemKey)) ||
      (candidateKey.length >= 12 && itemKey.includes(candidateKey))
    );
  });

  if (duplicate) {
    // Keep the more descriptive version if the new one is longer
    const shouldRefresh = cleanContent.length > duplicate.content.length;
    const updated: MemoryItem = {
      ...duplicate,
      content: shouldRefresh ? cleanContent : duplicate.content,
      category,
      updatedAt: now,
    };
    const next = [
      updated,
      ...existing.filter((m) => m.id !== duplicate.id),
    ].slice(0, MAX_SAVED_MEMORIES);
    return { next, saved: updated, blockedSensitive: false };
  }

  const created: MemoryItem = {
    id: `mem-${now}-${Math.random().toString(36).slice(2, 7)}`,
    content: cleanContent.slice(0, 280),
    category,
    createdAt: now,
    updatedAt: now,
  };

  return {
    next: [created, ...existing].slice(0, MAX_SAVED_MEMORIES),
    saved: created,
    blockedSensitive: false,
  };
}

export function forgetMatchingMemory(
  existing: MemoryItem[],
  query: string
): { next: MemoryItem[]; removedCount: number } {
  const normalizedQuery = normalizeMemoryKey(query);
  if (!normalizedQuery) {
    return { next: existing, removedCount: 0 };
  }

  const tokens = normalizedQuery.split(" ").filter((t) => t.length >= 2);
  const kept: MemoryItem[] = [];
  let removedCount = 0;

  for (const item of existing) {
    const itemKey = normalizeMemoryKey(item.content);
    const directMatch =
      itemKey.includes(normalizedQuery) || normalizedQuery.includes(itemKey);
    const tokenMatchCount = tokens.filter((t) => itemKey.includes(t)).length;
    const strongTokenMatch =
      tokens.length >= 2 &&
      tokenMatchCount >= Math.ceil(tokens.length * 0.65);

    if (directMatch || strongTokenMatch) {
      removedCount += 1;
    } else {
      kept.push(item);
    }
  }

  return { next: kept, removedCount };
}
