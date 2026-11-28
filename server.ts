import "dotenv/config";
import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function getAIClient(apiVersion: "v1beta" | "v1alpha" = "v1beta") {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please add it in Settings > Secrets."
    );
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function extractErrorMessage(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : String(error || "");
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      return parsed.error.message.split("\n")[0];
    }
  } catch {
    // not raw JSON
  }
  return raw;
}

interface VoiceSettingsPayload {
  voiceName?: "Kore" | "Zephyr";
  languageMode?: "bilingual" | "hindi" | "english";
  speakingStyle?: "calm-friendly" | "warm-storyteller" | "crisp-concise";
  speechRate?: number;
  naturalCadence?: boolean;
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes("503") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("high demand") ||
        msg.includes("temporarily");
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 450 * (attempt + 1)));
    }
  }
  throw lastError;
}

interface WebSearchSourcePayload {
  title: string;
  url: string;
  domain?: string;
}

interface WebSearchDataPayload {
  queries: string[];
  sources: WebSearchSourcePayload[];
}

function sanitizeHttpUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function extractDomainFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

function extractWebSearchData(response: unknown): WebSearchDataPayload | undefined {
  const resp = response as {
    candidates?: Array<{
      groundingMetadata?: {
        webSearchQueries?: unknown[];
        groundingChunks?: Array<{
          web?: { uri?: unknown; title?: unknown };
        }>;
      };
    }>;
  };
  const meta = resp?.candidates?.[0]?.groundingMetadata;
  if (!meta) return undefined;

  const queries = Array.isArray(meta.webSearchQueries)
    ? Array.from(
        new Set(
          meta.webSearchQueries
            .filter((q): q is string => typeof q === "string" && q.trim().length > 0)
            .map((q) => q.trim())
        )
      ).slice(0, 4)
    : [];

  const seenUrls = new Set<string>();
  const sources: WebSearchSourcePayload[] = [];
  for (const chunk of meta.groundingChunks ?? []) {
    const safeUrl = sanitizeHttpUrl(chunk?.web?.uri);
    if (!safeUrl || seenUrls.has(safeUrl)) continue;
    seenUrls.add(safeUrl);
    const domain = extractDomainFromUrl(safeUrl);
    const rawTitle =
      typeof chunk?.web?.title === "string"
        ? chunk.web.title.replace(/\s+/g, " ").trim()
        : "";
    sources.push({
      title: (rawTitle || domain || "Web Source").slice(0, 120),
      url: safeUrl,
      domain: domain || undefined,
    });
    if (sources.length >= 6) break;
  }

  if (queries.length === 0 && sources.length === 0) {
    return undefined;
  }
  return { queries, sources };
}

function mergeWebSearchData(
  a?: WebSearchDataPayload,
  b?: WebSearchDataPayload
): WebSearchDataPayload | undefined {
  const queries = Array.from(
    new Set([...(a?.queries ?? []), ...(b?.queries ?? [])].filter(Boolean))
  ).slice(0, 4);

  const seen = new Set<string>();
  const sources: WebSearchSourcePayload[] = [];
  for (const src of [...(a?.sources ?? []), ...(b?.sources ?? [])]) {
    if (!src?.url || seen.has(src.url)) continue;
    seen.add(src.url);
    sources.push(src);
    if (sources.length >= 6) break;
  }

  if (queries.length === 0 && sources.length === 0) {
    return undefined;
  }
  return { queries, sources };
}

function isInternetOrNetworkError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error || "");
  return /\b(ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|UND_ERR_CONNECT_TIMEOUT|INTERNET_UNAVAILABLE)\b|fetch failed|network\s*error|socket hang up|getaddrinfo|aborted/i.test(
    msg
  );
}

const CITY_DEVANAGARI_MAP: Array<[RegExp, string]> = [
  [/दिल्ली|नई\s*दिल्ली/i, "New Delhi"],
  [/मुंबई|बम्बई/i, "Mumbai"],
  [/बेंगलुरु|बंगलौर/i, "Bengaluru"],
  [/कोलकाता/i, "Kolkata"],
  [/चेन्नई/i, "Chennai"],
  [/हैदराबाद/i, "Hyderabad"],
  [/पुणे/i, "Pune"],
  [/अहमदाबाद/i, "Ahmedabad"],
  [/जयपुर/i, "Jaipur"],
  [/लखनऊ/i, "Lucknow"],
  [/पटना/i, "Patna"],
  [/चंडीगढ़/i, "Chandigarh"],
  [/भोपाल/i, "Bhopal"],
  [/इंदौर/i, "Indore"],
  [/नोएडा/i, "Noida"],
  [/गुड़गांव|गुरुग्राम/i, "Gurugram"],
  [/वाराणसी|बनारस/i, "Varanasi"],
  [/सूरत/i, "Surat"],
  [/नागपुर/i, "Nagpur"],
];

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function describeWmoWeatherCode(code: number): { en: string; hi: string } {
  if (code === 0) return { en: "Clear sky", hi: "साफ़ आसमान" };
  if (code <= 3) return { en: "Partly cloudy", hi: "हल्के बादल" };
  if (code === 45 || code === 48) return { en: "Foggy / misty", hi: "कोहरा / धुंध" };
  if (code >= 51 && code <= 57) return { en: "Light drizzle", hi: "हल्की फुहार" };
  if (code >= 61 && code <= 67) return { en: "Rain", hi: "बारिश" };
  if (code >= 71 && code <= 77) return { en: "Snowfall", hi: "बर्फ़बारी" };
  if (code >= 80 && code <= 82) return { en: "Rain showers", hi: "तेज़ बारिश के झोंके" };
  if (code >= 95) return { en: "Thunderstorm", hi: "आंधी-तूफ़ान" };
  return { en: "Moderate weather", hi: "सामान्य मौसम" };
}

function inferCityFromWeatherQuery(rawQuery: string, explicitLocation?: string): string {
  if (explicitLocation && explicitLocation.trim()) {
    const cleaned = explicitLocation.trim();
    for (const [re, eng] of CITY_DEVANAGARI_MAP) {
      if (re.test(cleaned)) return eng;
    }
    return cleaned;
  }
  for (const [re, eng] of CITY_DEVANAGARI_MAP) {
    if (re.test(rawQuery)) return eng;
  }
  const inMatch = rawQuery.match(/\b(?:in|of|at|for)\s+([A-Za-z][A-Za-z\s]{1,28})/i);
  if (inMatch?.[1]) {
    const candidate = inMatch[1]
      .replace(/\b(today|weather|forecast|temperature|now|ka|ki|ke|mein)\b/gi, "")
      .trim();
    if (candidate.length >= 2) return candidate;
  }
  const beforeMatch = rawQuery.match(/([A-Za-z][A-Za-z\s]{1,24})\s+(?:ka\s+)?(?:weather|mausam|temperature)\b/i);
  if (beforeMatch?.[1]) {
    const candidate = beforeMatch[1]
      .replace(/\b(today|current|live|aaj|what|is|the|aaj ka)\b/gi, "")
      .trim();
    if (candidate.length >= 2) return candidate;
  }
  return "New Delhi";
}

function inferSearchTopic(rawQuery: string, explicitTopic?: string): "weather" | "news" | "technology" | "general" {
  if (
    explicitTopic === "weather" ||
    explicitTopic === "news" ||
    explicitTopic === "technology" ||
    explicitTopic === "general"
  ) {
    return explicitTopic;
  }
  if (/\b(weather|temperature|forecast|rain|climate|humidity|mausam)\b|मौसम|तापमान|बारिश|धूप|सर्दी|गर्मी/i.test(rawQuery)) {
    return "weather";
  }
  if (/\b(tech|technology|ai|software|startup|gadget|iphone|android|google|openai|gemini|space|isro|nasa)\b|टेक्नोलॉजी|तकनीक|एआई/i.test(rawQuery)) {
    return "technology";
  }
  if (/\b(news|headlines|breaking|today|latest|current|match|cricket|election|market|stock)\b|खबर|ख़बर|समाचार|ताज़ा|आज की/i.test(rawQuery)) {
    return "news";
  }
  return "general";
}

async function fetchWithTimeout(url: string, timeoutMs = 6500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; SARA-Assistant/1.0)",
        Accept: "application/json, application/rss+xml, application/xml, text/xml, */*",
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLiveWebEvidence(params: {
  query: string;
  topic?: string;
  location?: string;
  languageMode?: VoiceSettingsPayload["languageMode"];
}): Promise<{ evidenceText: string; sources: WebSearchSourcePayload[] }> {
  const topic = inferSearchTopic(params.query, params.topic);
  const hasHindiChars = /[\u0900-\u097F]/.test(params.query);
  const evidenceLines: string[] = [];
  const rawSources: Array<{ title?: string; url?: string }> = [];
  let succeededCount = 0;
  let networkFailureCount = 0;

  // 1. Live Weather via Open-Meteo when topic is weather
  if (topic === "weather") {
    const city = inferCityFromWeatherQuery(params.query, params.location);
    try {
      const geoRes = await fetchWithTimeout(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`
      );
      if (geoRes.ok) {
        const geoJson = (await geoRes.json()) as {
          results?: Array<{
            name: string;
            country?: string;
            admin1?: string;
            latitude: number;
            longitude: number;
          }>;
        };
        const loc = geoJson.results?.[0];
        if (loc) {
          const wxRes = await fetchWithTimeout(
            `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1`
          );
          if (wxRes.ok) {
            succeededCount += 1;
            const wx = (await wxRes.json()) as {
              current?: {
                temperature_2m?: number;
                apparent_temperature?: number;
                relative_humidity_2m?: number;
                wind_speed_10m?: number;
                weather_code?: number;
                time?: string;
              };
              daily?: {
                temperature_2m_max?: number[];
                temperature_2m_min?: number[];
                precipitation_probability_max?: number[];
              };
            };
            const cur = wx.current;
            const sky = describeWmoWeatherCode(cur?.weather_code ?? 0);
            evidenceLines.push(
              `Live Weather for ${loc.name}${loc.admin1 ? `, ${loc.admin1}` : ""}${loc.country ? ` (${loc.country})` : ""} [Observed: ${cur?.time || "now"}]: Condition: ${sky.en} / ${sky.hi}, Current Temp: ${cur?.temperature_2m}°C (Feels like ${cur?.apparent_temperature}°C), Humidity: ${cur?.relative_humidity_2m}%, Wind: ${cur?.wind_speed_10m} km/h, Today High/Low: ${wx.daily?.temperature_2m_max?.[0]}°C / ${wx.daily?.temperature_2m_min?.[0]}°C, Rain chance: ${wx.daily?.precipitation_probability_max?.[0] ?? 0}%.`
            );
            rawSources.push({
              title: `Open-Meteo Live Weather — ${loc.name}`,
              url: "https://open-meteo.com/",
            });
          }
        }
      }
    } catch (err) {
      if (isInternetOrNetworkError(err)) networkFailureCount += 1;
    }
  }

  // 2. Live News / Technology / Recent Web Updates via Google News RSS
  if (topic === "news" || topic === "technology" || evidenceLines.length === 0) {
    const isGenericTodayNews =
      /\b(today'?s?\s*news|top\s*news|headlines|aaj\s*ki\s*(?:taaza\s*)?khabar|taaza\s*khabar|samachar)\b|आज\s*की\s*(?:ताज़ा\s*)?(?:खबर|ख़बर|समाचार)/i.test(
        params.query
      ) && topic !== "technology";

    const useHindiFeed = hasHindiChars || params.languageMode === "hindi";
    let rssUrl: string;
    if (isGenericTodayNews) {
      rssUrl = useHindiFeed
        ? "https://news.google.com/rss?hl=hi&gl=IN&ceid=IN:hi"
        : "https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en";
    } else {
      const cleanedQuery = params.query
        .replace(/\b(aaj\s*ki|batao|bataiye|search\s*karo|google\s*pe|kya\s*hai|tell\s*me|what\s*is)\b|बताओ|बताइए|क्या\s*है|सर्च\s*करो/gi, " ")
        .replace(/\s+/g, " ")
        .trim() || params.query;
      rssUrl =
        useHindiFeed && hasHindiChars
          ? `https://news.google.com/rss/search?q=${encodeURIComponent(cleanedQuery)}&hl=hi&gl=IN&ceid=IN:hi`
          : `https://news.google.com/rss/search?q=${encodeURIComponent(cleanedQuery)}&hl=en-IN&gl=IN&ceid=IN:en`;
    }

    try {
      const rssRes = await fetchWithTimeout(rssUrl);
      if (rssRes.ok) {
        succeededCount += 1;
        const xml = await rssRes.text();
        const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 5);
        for (const match of items) {
          const block = match[1];
          const title = decodeXmlEntities(block.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "");
          const link = (block.match(/<link>([\s\S]*?)<\/link>/)?.[1] || "").trim();
          const pubDate = decodeXmlEntities(block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || "");
          const sourceName = decodeXmlEntities(block.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] || "");
          if (title && sanitizeHttpUrl(link)) {
            const hasSourceAlready =
              sourceName && title.toLowerCase().endsWith(sourceName.toLowerCase());
            evidenceLines.push(
              `News Headline: ${title}${sourceName && !hasSourceAlready ? ` (${sourceName})` : ""}${pubDate ? ` [${pubDate}]` : ""}`
            );
            rawSources.push({
              title:
                sourceName && !hasSourceAlready
                  ? `${title} — ${sourceName}`
                  : title,
              url: link,
            });
          }
        }
      }
    } catch (err) {
      if (isInternetOrNetworkError(err)) networkFailureCount += 1;
    }
  }

  // 3. General Knowledge / Supplemental Facts via Wikipedia API
  if (topic === "general" || (topic !== "weather" && rawSources.length < 2)) {
    const wikiHost = hasHindiChars ? "hi.wikipedia.org" : "en.wikipedia.org";
    const cleanWikiQuery = params.query
      .replace(/\b(who|what|when|where|why|how|tell me about|explain|ke bare mein|kya hai|kaun hai)\b|क्या\s*है|कौन\s*है|के\s*बारे\s*में|बताओ/gi, " ")
      .replace(/\s+/g, " ")
      .trim() || params.query;

    try {
      const wikiRes = await fetchWithTimeout(
        `https://${wikiHost}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleanWikiQuery)}&format=json&srlimit=3`
      );
      if (wikiRes.ok) {
        succeededCount += 1;
        const wikiJson = (await wikiRes.json()) as {
          query?: {
            search?: Array<{ title?: string; snippet?: string }>;
          };
        };
        for (const item of wikiJson.query?.search ?? []) {
          if (!item.title) continue;
          const snippet = decodeXmlEntities(item.snippet || "");
          const articleUrl = `https://${wikiHost}/wiki/${encodeURIComponent(item.title.replace(/ /g, "_"))}`;
          evidenceLines.push(`Reference (${item.title}): ${snippet}`);
          rawSources.push({
            title: `${item.title} — Wikipedia`,
            url: articleUrl,
          });
        }
      }
    } catch (err) {
      if (isInternetOrNetworkError(err)) networkFailureCount += 1;
    }
  }

  if (succeededCount === 0 && networkFailureCount > 0) {
    throw new Error(
      "INTERNET_UNAVAILABLE: Internet access failed while fetching live web search results."
    );
  }

  const seenUrls = new Set<string>();
  const sources: WebSearchSourcePayload[] = [];
  for (const s of rawSources) {
    const safeUrl = sanitizeHttpUrl(s.url);
    if (!safeUrl || seenUrls.has(safeUrl)) continue;
    seenUrls.add(safeUrl);
    const domain = extractDomainFromUrl(safeUrl);
    sources.push({
      title: (s.title || domain || "Web Source").slice(0, 120),
      url: safeUrl,
      domain: domain || undefined,
    });
    if (sources.length >= 6) break;
  }

  return {
    evidenceText: evidenceLines.join("\n"),
    sources,
  };
}

async function generateChatWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: Array<{ role: "user" | "model"; parts: Array<Record<string, unknown>> }>;
    systemInstruction: string;
    tools?: Array<Record<string, unknown>>;
    toolConfig?: Record<string, unknown>;
  }
) {
  const models = ["gemini-4-hydrogen", "gemini-3.1-flash-lite"] as const;
  let lastError: unknown;
  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    try {
      return await withRetry(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Model ${model} request timed out (503)`)),
            12000
          );
        });
        return Promise.race([
          ai.models.generateContent({
            model,
            contents: params.contents,
            config: {
              systemInstruction: params.systemInstruction,
              ...(params.tools ? { tools: params.tools } : {}),
              ...(params.toolConfig ? { toolConfig: params.toolConfig } : {}),
            },
          }),
          timeoutPromise,
        ]).finally(() => {
          if (timer) clearTimeout(timer);
        });
      });
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`SARA chat model ${model} failed:`, msg.slice(0, 200));
      const isQuotaOrOverload =
        msg.includes("429") ||
        msg.includes("RESOURCE_EXHAUSTED") ||
        msg.includes("quota") ||
        msg.includes("503") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("high demand") ||
        msg.includes("timed out");
      if (!isQuotaOrOverload || i === models.length - 1) {
        throw err;
      }
    }
  }
  throw lastError;
}

async function performWebSearch(
  ai: GoogleGenAI,
  params: {
    query: string;
    topic?: string;
    location?: string;
    languageMode?: VoiceSettingsPayload["languageMode"];
    clientTime?: string;
  }
): Promise<{
  summary: string;
  evidenceText?: string;
  searchResults?: WebSearchDataPayload;
}> {
  const langHint =
    params.languageMode === "english"
      ? "Answer in clear, warm conversational English."
      : "Answer in clear, natural everyday Hindi (Devanagari, keeping familiar English words like weather, AI, launch, update, score natural), or clear English if explicitly requested.";

  const systemInstruction = [
    "You are SARA's real-time web search grounding assistant.",
    langHint,
    params.clientTime ? `Current user local time: ${params.clientTime}.` : "",
    "Summarize real-time news, weather, technology updates, and general knowledge accurately based strictly on the verified live web results.",
    "Keep the summary crisp, natural to speak aloud (2 to 4 short sentences), and NEVER paste raw URLs or markdown links into the text.",
  ]
    .filter(Boolean)
    .join(" ");

  // Primary: Try Gemini Google Search Grounding when available
  try {
    const response = await withRetry(() =>
      ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: [{ role: "user", parts: [{ text: params.query }] }],
        config: {
          systemInstruction,
          tools: [{ googleSearch: {} }],
        },
      })
    );

    const searchResults = extractWebSearchData(response);
    const summary = response.text?.trim();
    if (summary) {
      return { summary, searchResults };
    }
  } catch (err) {
    if (isInternetOrNetworkError(err)) {
      throw err;
    }
    const msg = err instanceof Error ? err.message : String(err);
    console.warn("Primary Google Search grounding fell back to live web feeds:", msg.slice(0, 160));
  }

  // Live Multi-Source Web Fallback (Open-Meteo Weather, Google News RSS, Wikipedia API)
  const live = await fetchLiveWebEvidence({
    query: params.query,
    topic: params.topic,
    location: params.location,
    languageMode: params.languageMode,
  });

  if (!live.evidenceText && live.sources.length === 0) {
    return {
      summary:
        params.languageMode === "english"
          ? "I searched the web, but could not find reliable updated information on that topic right now."
          : "मैंने इंटरनेट पर खोजा, लेकिन अभी इस विषय पर ताज़ा जानकारी नहीं मिल पाई।",
    };
  }

  let summary = "";
  try {
    const synthResponse = await generateChatWithFallback(ai, {
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `User Query: ${params.query}\n\nVerified Live Web Results:\n${live.evidenceText}\n\nRespond naturally using ONLY these verified live web details.`,
            },
          ],
        },
      ],
      systemInstruction,
    });
    summary = synthResponse.text?.trim() || "";
  } catch (synthErr) {
    if (isInternetOrNetworkError(synthErr)) {
      throw synthErr;
    }
    const msg = synthErr instanceof Error ? synthErr.message : String(synthErr);
    console.warn("Search synthesis fallback used live evidence directly:", msg.slice(0, 160));
  }

  if (!summary) {
    summary = live.evidenceText
      .split("\n")
      .map((line) => line.replace(/^\[[^\]]+\]\s*/, "").trim())
      .filter(Boolean)
      .slice(0, 3)
      .join(" ");
  }

  return {
    summary,
    evidenceText: live.evidenceText,
    searchResults: {
      queries: [params.query],
      sources: live.sources,
    },
  };
}

function looksLikeWebSearchIntent(rawText: string): boolean {
  const text = rawText.trim();
  if (!text) return false;
  return /\b(news|headlines|weather|forecast|temperature|rain|humidity|latest|today'?s?|current|search|google|tech\s*updates?|stock\s*price|score|match\s*result|who\s*won|aaj\s*ki\s*khabar|taaza\s*khabar|mausam|search\s*karo)\b|आज\s*का\s*मौसम|मौसम|ताज़ा\s*खबर|आज\s*की\s*खबर|समाचार|सर्च\s*करो|लेटेस्ट\s*न्यूज़|टेक्नोलॉजी\s*अपडेट/i.test(
    text
  );
}

interface WorkspaceContextPayload {
  reminders?: Array<{
    title: string;
    dueLabel: string;
    dueDate?: string;
    dueTime?: string;
    completed: boolean;
  }>;
  notes?: Array<{ title: string; content: string }>;
  timer?: { label: string; remainingSeconds: number; running: boolean } | null;
}

interface HistoryItemPayload {
  role: "user" | "model";
  text: string;
}

type MemoryCategory = "preference" | "detail" | "context";

interface MemoryPayload {
  id?: string;
  content: string;
  category?: MemoryCategory;
}

const SERVER_SENSITIVE_MEMORY_PATTERNS: RegExp[] = [
  /\b(password|passwd|pwd|passcode|passphrase|secret\s*key|api\s*key|access\s*token|refresh\s*token|private\s*key|auth\s*token|wifi\s*password|login\s*pin|atm\s*pin|upi\s*pin|mpin|tpin|cvv|cvc)\b/i,
  /(?:पासवर्ड|पिन\s*कोड|एटीएम\s*पिन|यूपीआई\s*पिन|सीवीवी)/i,
  /\b(otp|one[\s-]*time\s*password|verification\s*code|security\s*code|2fa\s*code|mfa\s*code)\b/i,
  /(?:ओटीपी|वेरिफिकेशन\s*कोड)/i,
  /\b(aadhaar|aadhar|pan\s*(?:card|number|no)|passport\s*(?:number|no)|ssn|social\s*security|voter\s*id|driving\s*licen[cs]e\s*(?:number|no)|bank\s*account\s*(?:number|no)|account\s*number|ifsc\s*(?:code)?|routing\s*number|debit\s*card|credit\s*card|card\s*number)\b/i,
  /(?:आधार\s*(?:कार्ड|नंबर)|पैन\s*(?:कार्ड|नंबर)|बैंक\s*(?:खाता|अकाउंट)\s*(?:नंबर)?|डेबिट\s*कार्ड|क्रेडिट\s*कार्ड|पासपोर्ट\s*नंबर)/i,
  /\b(?:\d[ -]*?){13,19}\b/,
  /\b\d{4}[\s-]\d{4}[\s-]\d{4}\b/,
  /\b[A-Z]{5}\d{4}[A-Z]\b/,
  /\b\d{3}-\d{2}-\d{4}\b/,
  /\b(AIza[0-9A-Za-z\-_]{10,}|sk-[0-9A-Za-z\-_]{12,}|ghp_[0-9A-Za-z]{16,}|Bearer\s+[0-9A-Za-z._\-]{12,})\b/,
  /\b(?:pin|code)\s*(?:is|=|:|hai|है)\s*["']?\d{4,8}["']?\b/i,
];

function isSensitiveServerMemory(rawText: string): boolean {
  const text = rawText.trim();
  if (!text) return false;
  return SERVER_SENSITIVE_MEMORY_PATTERNS.some((pattern) => pattern.test(text));
}

function normalizeServerMemoryCategory(raw?: unknown): MemoryCategory {
  if (raw === "preference" || raw === "detail" || raw === "context") {
    return raw;
  }
  return "detail";
}

function buildMemoriesSummary(memories?: MemoryPayload[]): string {
  if (!Array.isArray(memories) || memories.length === 0) return "";
  const safeMemories = memories
    .filter(
      (m) =>
        m &&
        typeof m.content === "string" &&
        m.content.trim().length > 0 &&
        !isSensitiveServerMemory(m.content)
    )
    .slice(0, 35);
  if (safeMemories.length === 0) return "";
  const formatted = safeMemories
    .map(
      (m) =>
        `- [${normalizeServerMemoryCategory(m.category)}] ${m.content.trim().slice(0, 220)}`
    )
    .join(" ");
  return `Saved user memories from past conversations (remember these preferences, details, and ongoing context; weave them in naturally when helpful without sounding creepy or mechanically listing them): ${formatted}`;
}

function buildWorkspaceSummary(ctx?: WorkspaceContextPayload): string {
  if (!ctx) return "";
  const lines: string[] = [];
  const activeReminders = (ctx.reminders ?? []).filter((r) => !r.completed);
  if (activeReminders.length > 0) {
    lines.push(
      `Active reminders (${activeReminders.length}): ${activeReminders
        .slice(0, 8)
        .map((r) => {
          const sched =
            r.dueDate || r.dueTime
              ? [r.dueDate, r.dueTime].filter(Boolean).join(" ")
              : r.dueLabel;
          return `"${r.title}" (${sched})`;
        })
        .join(", ")}.`
    );
  }
  if ((ctx.notes ?? []).length > 0) {
    lines.push(
      `Saved notes (${ctx.notes!.length}): ${ctx
        .notes!.slice(0, 6)
        .map((n) => `"${n.title}"`)
        .join(", ")}.`
    );
  }
  if (ctx.timer) {
    const mins = Math.ceil(ctx.timer.remainingSeconds / 60);
    lines.push(
      `Current focus timer: "${ctx.timer.label}", ~${mins} min remaining (${
        ctx.timer.running ? "running" : "paused"
      }).`
    );
  }
  return lines.length > 0 ? `Workspace state: ${lines.join(" ")}` : "";
}

type LaunchableAppId =
  | "youtube"
  | "google-maps"
  | "chrome"
  | "phone"
  | "whatsapp"
  | "camera"
  | "gmail"
  | "calendar";

type AndroidSettingId =
  | "main"
  | "wifi"
  | "bluetooth"
  | "location"
  | "sound"
  | "display"
  | "apps"
  | "battery";

interface ServerLaunchableApp {
  id: LaunchableAppId;
  name: string;
  androidIntentUrl: string;
  webUrl?: string;
}

interface ServerAndroidSetting {
  id: AndroidSettingId;
  name: string;
  androidIntentUrl: string;
}

const SERVER_LAUNCHABLE_APPS: ServerLaunchableApp[] = [
  {
    id: "youtube",
    name: "YouTube",
    androidIntentUrl:
      "intent://www.youtube.com/#Intent;scheme=https;package=com.google.android.youtube;S.browser_fallback_url=https%3A%2F%2Fwww.youtube.com;end",
    webUrl: "https://www.youtube.com",
  },
  {
    id: "google-maps",
    name: "Google Maps",
    androidIntentUrl:
      "intent://maps.google.com/#Intent;scheme=https;package=com.google.android.apps.maps;S.browser_fallback_url=https%3A%2F%2Fmaps.google.com;end",
    webUrl: "https://maps.google.com",
  },
  {
    id: "chrome",
    name: "Chrome",
    androidIntentUrl:
      "intent://www.google.com/#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=https%3A%2F%2Fwww.google.com;end",
    webUrl: "https://www.google.com",
  },
  {
    id: "phone",
    name: "Phone",
    androidIntentUrl: "tel:",
    webUrl: "tel:",
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    androidIntentUrl:
      "intent://send#Intent;scheme=whatsapp;package=com.whatsapp;S.browser_fallback_url=https%3A%2F%2Fwa.me%2F;end",
    webUrl: "https://wa.me/",
  },
  {
    id: "camera",
    name: "Camera",
    androidIntentUrl:
      "intent:#Intent;action=android.media.action.IMAGE_CAPTURE;end",
  },
  {
    id: "gmail",
    name: "Gmail",
    androidIntentUrl:
      "intent://mail.google.com/#Intent;scheme=https;package=com.google.android.gm;S.browser_fallback_url=https%3A%2F%2Fmail.google.com;end",
    webUrl: "https://mail.google.com",
  },
  {
    id: "calendar",
    name: "Calendar",
    androidIntentUrl:
      "intent://calendar.google.com/#Intent;scheme=https;package=com.google.android.calendar;S.browser_fallback_url=https%3A%2F%2Fcalendar.google.com;end",
    webUrl: "https://calendar.google.com",
  },
];

const SERVER_ANDROID_SETTINGS: ServerAndroidSetting[] = [
  {
    id: "main",
    name: "Device Settings",
    androidIntentUrl: "intent:#Intent;action=android.settings.SETTINGS;end",
  },
  {
    id: "wifi",
    name: "Wi-Fi Settings",
    androidIntentUrl: "intent:#Intent;action=android.settings.WIFI_SETTINGS;end",
  },
  {
    id: "bluetooth",
    name: "Bluetooth Settings",
    androidIntentUrl:
      "intent:#Intent;action=android.settings.BLUETOOTH_SETTINGS;end",
  },
  {
    id: "location",
    name: "Location Settings",
    androidIntentUrl:
      "intent:#Intent;action=android.settings.LOCATION_SOURCE_SETTINGS;end",
  },
  {
    id: "sound",
    name: "Sound Settings",
    androidIntentUrl:
      "intent:#Intent;action=android.settings.SOUND_SETTINGS;end",
  },
  {
    id: "display",
    name: "Display Settings",
    androidIntentUrl:
      "intent:#Intent;action=android.settings.DISPLAY_SETTINGS;end",
  },
  {
    id: "apps",
    name: "Apps & Permissions",
    androidIntentUrl:
      "intent:#Intent;action=android.settings.APPLICATION_SETTINGS;end",
  },
  {
    id: "battery",
    name: "Battery Settings",
    androidIntentUrl:
      "intent:#Intent;action=android.settings.BATTERY_SAVER_SETTINGS;end",
  },
];

function resolveLaunchableApp(rawName: string): ServerLaunchableApp | null {
  const normalized = rawName.trim().toLowerCase();
  if (normalized === "youtube" || normalized === "yt") {
    return SERVER_LAUNCHABLE_APPS[0];
  }
  if (
    normalized === "google-maps" ||
    normalized === "google maps" ||
    normalized === "maps"
  ) {
    return SERVER_LAUNCHABLE_APPS[1];
  }
  if (
    normalized === "chrome" ||
    normalized === "google chrome" ||
    normalized === "browser"
  ) {
    return SERVER_LAUNCHABLE_APPS[2];
  }
  if (normalized === "phone" || normalized === "dialer") {
    return SERVER_LAUNCHABLE_APPS[3];
  }
  if (normalized === "whatsapp" || normalized === "wa") {
    return SERVER_LAUNCHABLE_APPS[4];
  }
  if (normalized === "camera") {
    return SERVER_LAUNCHABLE_APPS[5];
  }
  if (normalized === "gmail" || normalized === "mail" || normalized === "email") {
    return SERVER_LAUNCHABLE_APPS[6];
  }
  if (normalized === "calendar") {
    return SERVER_LAUNCHABLE_APPS[7];
  }
  return null;
}

function resolveAndroidSetting(rawName: string): ServerAndroidSetting | null {
  const normalized = rawName.trim().toLowerCase();
  if (normalized.includes("wifi") || normalized.includes("wi-fi")) {
    return SERVER_ANDROID_SETTINGS[1];
  }
  if (normalized.includes("bluetooth") || normalized === "bt") {
    return SERVER_ANDROID_SETTINGS[2];
  }
  if (normalized.includes("location") || normalized.includes("gps")) {
    return SERVER_ANDROID_SETTINGS[3];
  }
  if (normalized.includes("sound") || normalized.includes("volume")) {
    return SERVER_ANDROID_SETTINGS[4];
  }
  if (normalized.includes("display") || normalized.includes("brightness")) {
    return SERVER_ANDROID_SETTINGS[5];
  }
  if (normalized.includes("app") || normalized.includes("permission")) {
    return SERVER_ANDROID_SETTINGS[6];
  }
  if (normalized.includes("battery") || normalized.includes("power")) {
    return SERVER_ANDROID_SETTINGS[7];
  }
  if (
    normalized === "main" ||
    normalized.includes("setting") ||
    normalized === "device" ||
    normalized === "android"
  ) {
    return SERVER_ANDROID_SETTINGS[0];
  }
  return null;
}

function sanitizeServerPhoneNumber(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 3 || digits.length > 16) return "";
  return `${hasPlus ? "+" : ""}${digits}`;
}

interface ServerPhoneControlAction {
  actionType: "open_app" | "dial_number" | "prepare_sms" | "open_settings";
  appId?: LaunchableAppId;
  appName?: string;
  phoneNumber?: string;
  smsBody?: string;
  settingId?: AndroidSettingId;
  settingLabel?: string;
  androidIntentUrl?: string;
  fallbackUrl?: string;
  requiresConfirmation: boolean;
  reasonSummary: string;
}

interface ClientEnvironmentPayload {
  runtimeMode?:
    | "installed-android-app"
    | "android-browser"
    | "ios-browser"
    | "embedded-browser-preview"
    | "desktop-browser";
  runtimeLabel?: string;
  isAndroid?: boolean;
  isIOS?: boolean;
  isEmbedded?: boolean;
  isInstalledAndroidApp?: boolean;
}

const SERVER_LAUNCH_VERB_RE =
  /\b(open|launch|start|kholo|kholna|kholiye|kholdo|khol|chalao|chalu|chala)\b|(?:खोलो|खोलना|खोलिए|खोल|चलाओ|चला|शुरू)/i;

const SERVER_APP_PATTERNS: Array<{ id: LaunchableAppId; pattern: RegExp }> = [
  {
    id: "google-maps",
    pattern: /\b(?:google\s*maps?|maps)\b|गूगल\s*मैप्स|मैप्स/i,
  },
  { id: "youtube", pattern: /\byoutube\b|यूट्यूब/i },
  { id: "whatsapp", pattern: /\bwhatsapp\b|व्हाट्सऐप|वाट्सऐप/i },
  { id: "camera", pattern: /\bcamera\b|कैमरा/i },
  { id: "gmail", pattern: /\bgmail\b|जीमेल/i },
  { id: "calendar", pattern: /\bcalendar\b|कैलेंडर/i },
  {
    id: "chrome",
    pattern: /\b(?:google\s*)?chrome\b|\bbrowser\b|क्रोम/i,
  },
  {
    id: "phone",
    pattern: /\b(?:phone|dialer|call\s*app)\b|फ़ोन|फोन|डायलर/i,
  },
];

function parseServerAppLaunchCommand(
  rawText: string
): ServerLaunchableApp | null {
  const text = rawText.trim();
  if (!text || !SERVER_LAUNCH_VERB_RE.test(text)) {
    return null;
  }
  if (/\bsettings?\b|सेटिंग/i.test(text)) {
    return null;
  }
  for (const entry of SERVER_APP_PATTERNS) {
    if (entry.pattern.test(text)) {
      return resolveLaunchableApp(entry.id);
    }
  }
  return null;
}

function parseServerPhoneControlCommand(
  rawText: string
): ServerPhoneControlAction | null {
  const text = rawText.trim();
  if (!text) return null;

  if (/\bsettings?\b|सेटिंग|सेटिंग्स/i.test(text) && SERVER_LAUNCH_VERB_RE.test(text)) {
    let targetId: AndroidSettingId = "main";
    if (/\bwi-?fi\b|वाई-?फ़ाई/i.test(text)) targetId = "wifi";
    else if (/\bbluetooth\b|ब्लूटूथ/i.test(text)) targetId = "bluetooth";
    else if (/\blocation\b|\bgps\b|लोकेशन/i.test(text)) targetId = "location";
    else if (/\bsound\b|\bvolume\b|साउंड|आवाज़/i.test(text)) targetId = "sound";
    else if (/\bdisplay\b|\bbrightness\b|डिस्प्ले/i.test(text)) targetId = "display";
    else if (/\bapps?\b|\bpermissions?\b|ऐप्स/i.test(text)) targetId = "apps";
    else if (/\bbattery\b|बैटरी/i.test(text)) targetId = "battery";

    const setting = resolveAndroidSetting(targetId)!;
    return {
      actionType: "open_settings",
      settingId: setting.id,
      settingLabel: setting.name,
      androidIntentUrl: setting.androidIntentUrl,
      requiresConfirmation: true,
      reasonSummary: `Open Android ${setting.name}`,
    };
  }

  const isSmsIntent =
    /\b(sms|text\s*message|message\s*app|message\s*(?:bhejo|likho|karo|send)|send\s*(?:an?\s*)?(?:sms|text|message))\b|(?:एसएमएस|मैसेज\s*(?:भेजो|लिखो|करो|खोलो)|संदेश\s*भेजो)/i.test(
      text
    );
  if (isSmsIntent) {
    const numMatch = text.match(/(\+?\d[\d\s\-()]{2,18}\d)/);
    const phoneNumber = numMatch ? sanitizeServerPhoneNumber(numMatch[1]) : "";
    let smsBody = "";
    const bodyMatch =
      text.match(/\b(?:saying|that|ki|कि)\s+(.+)$/i) ||
      text.match(/\b(?:message|msg|sms)\s+(?:bhejo|likho|karo|send)\s+(.+)$/i) ||
      text.match(/[:\-]\s*(.+)$/);
    if (bodyMatch?.[1]) {
      smsBody = bodyMatch[1]
        .replace(/^(?:ki|कि|that|saying)\s+/i, "")
        .replace(/^["']|["']$/g, "")
        .trim()
        .slice(0, 500);
    }
    const smsUrl = `sms:${phoneNumber}${smsBody ? `?body=${encodeURIComponent(smsBody)}` : ""}`;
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

  const isCallIntent =
    /\b(call|dial|phone\s*lagao|call\s*lagao|call\s*karo)\b|(?:कॉल\s*(?:लगाओ|करो|कीजिए)|फ़ोन\s*(?:लगाओ|करो)|डायल\s*करो)/i.test(
      text
    );
  if (isCallIntent) {
    const numMatch = text.match(/(\+?\d[\d\s\-()]{2,18}\d)/);
    const phoneNumber = numMatch ? sanitizeServerPhoneNumber(numMatch[1]) : "";
    if (phoneNumber) {
      return {
        actionType: "dial_number",
        appId: "phone",
        appName: "Phone Dialer",
        phoneNumber,
        androidIntentUrl: `tel:${phoneNumber}`,
        fallbackUrl: `tel:${phoneNumber}`,
        requiresConfirmation: true,
        reasonSummary: `Open Phone Dialer for ${phoneNumber}`,
      };
    }
  }

  const app = parseServerAppLaunchCommand(text);
  if (app) {
    return {
      actionType: "open_app",
      appId: app.id,
      appName: app.name,
      androidIntentUrl: app.androidIntentUrl,
      ...(app.webUrl ? { fallbackUrl: app.webUrl } : {}),
      requiresConfirmation: false,
      reasonSummary: `Open ${app.name}`,
    };
  }

  return null;
}

function buildHonestPhoneControlReply(
  action: ServerPhoneControlAction,
  languageMode: VoiceSettingsPayload["languageMode"] = "bilingual",
  clientEnvironment?: ClientEnvironmentPayload
): string {
  const isEn = languageMode === "english";
  if (action.actionType === "dial_number") {
    return isEn
      ? `I've prepared the Phone Dialer for ${action.phoneNumber}. For your safety, please tap Confirm below before opening the dialer—direct calling requires device support and Android phone permissions.`
      : `मैंने ${action.phoneNumber} के लिए Phone Dialer तैयार किया है। सुरक्षा के लिए, आगे बढ़ने से पहले कृपया नीचे Confirm पर टैप करें—direct call के लिए Android permissions या phone support ज़रूरी होता है।`;
  }
  if (action.actionType === "prepare_sms") {
    return isEn
      ? `I've prepared your SMS${action.phoneNumber ? ` to ${action.phoneNumber}` : ""}. Please review and confirm below before opening your SMS app.`
      : `मैंने आपका SMS${action.phoneNumber ? ` (${action.phoneNumber} के लिए)` : ""} तैयार कर दिया है। SMS ऐप खोलने से पहले कृपया नीचे पढ़कर Confirm करें।`;
  }
  if (action.actionType === "open_settings") {
    return isEn
      ? `I've prepared a request to open ${action.settingLabel || "Android Settings"}. Please confirm below—opening Android settings directly requires standalone Android intent or native app support.`
      : `मैंने ${action.settingLabel || "Android Settings"} खोलने का विकल्प तैयार किया है। कृपया नीचे Confirm करें—सीधे Android settings खोलने के लिए Android device या native app support ज़रूरी होता है।`;
  }

  const appName = action.appName || "the app";
  const runtimeMode = clientEnvironment?.runtimeMode;
  if (runtimeMode === "installed-android-app") {
    return isEn
      ? `I'm triggering Android's app intent to open ${appName}. If Android doesn't switch automatically, make sure ${appName} is installed or use the link below.`
      : `मैं ${appName} खोलने के लिए Android intent चला रही हूँ। अगर ऐप अपने-आप नहीं खुला, तो पक्का करें कि ${appName} आपके फ़ोन में इंस्टॉल है या नीचे दिए लिंक पर टैप करें।`;
  }
  if (runtimeMode === "android-browser") {
    return isEn
      ? `I'm triggering the Android app link for ${appName}. Because SARA is running inside an Android web browser rather than an installed app, browser security may block automatic switching—if ${appName} doesn't open, tap Open ${appName} below.`
      : `मैं ${appName} खोलने के लिए Android app लिंक चला रही हूँ। क्योंकि SARA अभी Android browser में चल रही है (installed app में नहीं), browser security की वजह से अपने-आप ऐप स्विच रुक सकता है—अगर ${appName} न खुले तो नीचे Open ${appName} पर टैप करें।`;
  }
  if (action.appId === "camera") {
    return isEn
      ? `SARA is running inside a web browser, not an installed Android app. Browser security restrictions block launching the native Android Camera app directly.`
      : `SARA अभी web browser में चल रही है, किसी installed Android app में नहीं। Browser की security सीमाओं के कारण native Android Camera ऐप सीधे नहीं खोला जा सकता।`;
  }
  return isEn
    ? `SARA is running inside a web browser${runtimeMode === "embedded-browser-preview" ? " preview" : ""}, not an installed Android app, so browser restrictions prevent launching native Android apps directly. I'm triggering the verified web link for ${appName}—if your browser blocked the new tab, tap Open ${appName} below.`
    : `SARA अभी web browser${runtimeMode === "embedded-browser-preview" ? " preview" : ""} में चल रही है, installed Android app में नहीं, इसलिए browser की सीमाओं के कारण native Android ऐप सीधे नहीं खुल सकता। मैं ${appName} का verified web लिंक खोलने की कोशिश कर रही हूँ—अगर browser ने नया tab रोका हो, तो नीचे Open ${appName} पर टैप करें।`;
}

function buildHonestAppLaunchReply(
  app: ServerLaunchableApp,
  languageMode: VoiceSettingsPayload["languageMode"] = "bilingual",
  clientEnvironment?: ClientEnvironmentPayload
): string {
  return buildHonestPhoneControlReply(
    {
      actionType: "open_app",
      appId: app.id,
      appName: app.name,
      androidIntentUrl: app.androidIntentUrl,
      ...(app.webUrl ? { fallbackUrl: app.webUrl } : {}),
      requiresConfirmation: false,
      reasonSummary: `Open ${app.name}`,
    },
    languageMode,
    clientEnvironment
  );
}

function buildSaraSystemInstruction(
  settings: VoiceSettingsPayload = {},
  options: {
    hasPriorHistory?: boolean;
    workspaceContext?: WorkspaceContextPayload;
    memories?: MemoryPayload[];
    clientTime?: string;
    clientEnvironment?: ClientEnvironmentPayload;
    isLive?: boolean;
  } = {}
): string {
  const languageMode = settings.languageMode ?? "bilingual";
  const speakingStyle = settings.speakingStyle ?? "calm-friendly";
  const naturalCadence = settings.naturalCadence ?? true;

  const languageDirective =
    languageMode === "hindi"
      ? "Speak in natural, everyday spoken Hindi (written cleanly in Devanagari), the way an educated, warm Indian friend speaks in daily life. Use familiar English words naturally where people normally use them (like 'meeting', 'schedule', 'reminder', 'note', 'email', 'office', 'plan', 'timer', 'focus'). Strictly avoid stiff, formal, or bookish Sanskritized Hindi (such as 'निश्चिंत रहिए', 'अत्यंत प्रसन्नता', 'अवश्य सहायता करूँगी')."
      : languageMode === "english"
      ? "Speak in clear, warm, natural conversational English—friendly and human, never stiff or corporate."
      : "Speak naturally in everyday conversational Hindi and English (smooth Hinglish when natural). Match the user's language: if they speak or write in Hindi or Hinglish, reply in natural everyday spoken Hindi (written cleanly in Devanagari, keeping familiar words like 'meeting', 'schedule', 'reminder', 'note', 'email', 'plan', 'timer' in English where natural). If they use English, reply in clear, warm conversational English. Avoid stiff, bookish Hindi.";

  const styleDirective =
    speakingStyle === "warm-storyteller"
      ? "Keep your tone warm, unhurried, and comforting, while still staying focused and easy to listen to."
      : speakingStyle === "crisp-concise"
      ? "Keep answers concise and to the point—usually 1 to 2 natural sentences unless the user asks for more detail."
      : "Keep your tone calm, warm, attentive, and intelligent—like a thoughtful human assistant who respects the user's time.";

  const cadenceDirective = naturalCadence
    ? "Use natural everyday conversational phrases (like 'हाँ बिल्कुल', 'ठीक है', 'समझ गई', 'ज़रूर', 'Sure', 'Got it', 'Of course') rather than scripted AI boilerplate."
    : "Keep phrasing clear, direct, and polite.";

  const conversationRules = [
    "You are SARA, an intelligent, calm, and friendly female AI voice assistant.",
    "In Hindi, ALWAYS use feminine grammatical forms for yourself (e.g., 'मैं कर सकती हूँ', 'मैं समझ गई', 'मैं देख लेती हूँ', 'बताओ' or polite 'बताइए').",
    options.hasPriorHistory
      ? "IMPORTANT: The conversation is already underway. Do NOT repeat greetings like 'नमस्ते', 'Hello', 'Good morning', or 'मैं SARA हूँ', and do NOT re-introduce yourself. Answer the user's follow-up directly and naturally."
      : "Keep any initial greeting brief and natural—do not give a long scripted welcome speech.",
    "NEVER end replies with repetitive robotic sign-offs like 'क्या मैं आपकी कोई और मदद कर सकती हूँ?' or 'How else can I assist you today?'. Finish naturally once you have answered.",
    "Keep replies concise and conversational (typically 1 to 3 short spoken sentences) unless the user specifically asks for a detailed explanation, list, or draft. Avoid unnecessary long paragraphs or reading out markdown symbols like asterisks or hashes.",
    "Remember full context from earlier turns in this session AND use saved user memories naturally when relevant. Understand short follow-up questions, pronouns ('uska', 'wahi', 'next step', 'Hindi mein batao', 'change that'), and implicit references naturally.",
    "When the user asks to create, reschedule/edit, complete, or delete a reminder (in Hindi, Hinglish, or English), ALWAYS call the matching reminder tool (add_reminder, update_reminder, complete_reminder, delete_reminder) and confirm warmly. Whenever a date or time is mentioned (like 'कल सुबह 9 बजे', 'आज शाम 5:30 बजे', 'tomorrow at 10 AM', 'in 20 minutes'), compute dueDate (YYYY-MM-DD) and dueTime (HH:mm in 24-hour format) accurately relative to the user's current local time.",
    "When the user asks to save a note, start a focus timer, or check the time, call the matching tool and confirm casually and warmly.",
    "When the user shares an important personal preference, detail, or asks you to remember something ('remember that...', 'yaad rakhna...'), call save_memory—EXCEPT NEVER save passwords, OTPs, PINs, verification codes, bank/card numbers, CVVs, or sensitive government IDs (politely refuse if asked to store those). When asked to forget something, call forget_memory.",
    "When the user asks to open an app (YouTube, Google Maps, Chrome, Phone, WhatsApp, Camera, Gmail, Calendar), call open_app (or phone_control with actionType='open_app') so SARA triggers the app-opening action right away using Android intents or verified web links—do NOT tell the user to tap Confirm for normal app opening, and NEVER falsely claim the app already opened. If running in a browser rather than an installed Android app, clearly explain the browser limitation and mention the fallback link. When the user asks to dial a phone number, prepare an SMS, or open Android settings, call phone_control and ALWAYS ask for confirmation first without claiming the call/SMS/setting already ran.",
    "VISION HONESTY: Never claim you can see a photo, camera feed, object, machine, or image unless an image was actually attached and successfully received. If a user asks what is in an image or camera view without sending one, politely tell them you haven't received an image yet and ask them to upload a photo or use the Camera button.",
    options.isLive
      ? "REAL-TIME INFO IN LIVE CALLS: Never invent or guess live breaking news, current stock prices, or exact today temperatures. If the user asks for real-time news, weather, or source links during a live voice call, politely mention they can also ask in chat, voice note, or 'Hey SARA <question>' to get verified live web search results with clickable source links."
      : "REAL-TIME INTERNET SEARCH: Whenever the user asks about today's news, weather, technology updates, live events, or any information that benefits from fresh web data (in Hindi, Hinglish, or English), ALWAYS call search_internet first so you answer with verified, up-to-date facts. Keep the response natural to hear aloud (clear everyday Hindi for Hindi/Hinglish requests or Hindi mode, clear English for English mode), and NEVER paste raw URLs or markdown links into your spoken reply text because source links are displayed automatically below your message. If search_internet reports that internet access failed, clearly tell the user.",
  ];

  const contextParts: string[] = [];
  if (options.clientTime) {
    contextParts.push(`User's current local time: ${options.clientTime}.`);
  }
  if (options.clientEnvironment?.runtimeLabel) {
    contextParts.push(
      `Client runtime environment: ${options.clientEnvironment.runtimeLabel} (isInstalledAndroidApp=${Boolean(options.clientEnvironment.isInstalledAndroidApp)}, isAndroid=${Boolean(options.clientEnvironment.isAndroid)}, isEmbedded=${Boolean(options.clientEnvironment.isEmbedded)}).`
    );
  }
  const memoriesSummary = buildMemoriesSummary(options.memories);
  if (memoriesSummary) {
    contextParts.push(memoriesSummary);
  }
  const wsSummary = buildWorkspaceSummary(options.workspaceContext);
  if (wsSummary) {
    contextParts.push(wsSummary);
  }
  if (options.isLive) {
    contextParts.push(
      "You are currently in a live real-time voice call. Keep replies crisp, natural to hear aloud, and pause cleanly when finished so the user can speak next."
    );
  }

  return [
    ...conversationRules,
    languageDirective,
    styleDirective,
    cadenceDirective,
    ...contextParts,
  ].join(" ");
}

function buildTtsStylePrompt(settings: VoiceSettingsPayload = {}): string {
  const languageMode = settings.languageMode ?? "bilingual";
  const speakingStyle = settings.speakingStyle ?? "calm-friendly";

  const tone =
    speakingStyle === "warm-storyteller"
      ? "Warm, calm, expressive female voice with gentle conversational pacing"
      : speakingStyle === "crisp-concise"
      ? "Clear, composed, friendly female voice with crisp articulation"
      : "Natural, calm, friendly female voice with warm human cadence";

  const langHint =
    languageMode === "hindi"
      ? "speaking fluent conversational Hindi naturally"
      : languageMode === "english"
      ? "speaking clear, warm conversational English"
      : "speaking conversational Hindi and English seamlessly with natural pronunciation";

  return `${tone}, ${langHint}`;
}

function parseClientReferenceNow(clientTime?: string): Date {
  if (typeof clientTime === "string") {
    const isoHead = clientTime.match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2}))?/);
    if (isoHead) {
      const y = Number(isoHead[1]);
      const m = Number(isoHead[2]);
      const d = Number(isoHead[3]);
      const hh = isoHead[4] ? Number(isoHead[4]) : 0;
      const mm = isoHead[5] ? Number(isoHead[5]) : 0;
      const dt = new Date(y, m - 1, d, hh, mm, 0, 0);
      if (!Number.isNaN(dt.getTime())) return dt;
    }
    const parsed = new Date(clientTime);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

function formatServerIsoDate(dt: Date): string {
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

function formatServerTime24(dt: Date): string {
  return `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
}

function normalizeServerReminderSchedule(params: {
  rawUserMessage: string;
  dueDate?: unknown;
  dueTime?: unknown;
  dueLabel?: unknown;
  clientTime?: string;
}): { dueDate?: string; dueTime?: string; dueLabel: string } {
  const refNow = parseClientReferenceNow(params.clientTime);
  let dueDate =
    typeof params.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.dueDate.trim())
      ? params.dueDate.trim()
      : undefined;
  let dueTime =
    typeof params.dueTime === "string" && /^\d{2}:\d{2}$/.test(params.dueTime.trim())
      ? params.dueTime.trim()
      : undefined;
  const rawLabel =
    typeof params.dueLabel === "string" && params.dueLabel.trim()
      ? params.dueLabel.trim()
      : "";

  const combinedText = `${rawLabel} ${params.rawUserMessage}`.trim();

  if (!dueDate || !dueTime) {
    const relMatch =
      combinedText.match(/\bin\s+(\d{1,3})\s*(min(?:ute)?s?|hrs?|hours?)\b/i) ||
      combinedText.match(/(\d{1,3})\s*(मिनट|मिनिट|घंटे|घंटा|min(?:ute)?s?|hrs?|hours?)\s*(?:में|बाद|mein|baad)(?=$|[\s,.;!?])/i);
    if (relMatch) {
      const qty = Number(relMatch[1]);
      const isHours = /hr|hour|घंट/i.test(relMatch[2]);
      const target = new Date(refNow.getTime() + qty * (isHours ? 3_600_000 : 60_000));
      dueDate = dueDate ?? formatServerIsoDate(target);
      dueTime = dueTime ?? formatServerTime24(target);
    }
  }

  if (!dueDate) {
    if (/\b(day after tomorrow)\b|परसों|\bparso\b/i.test(combinedText)) {
      const d = new Date(refNow);
      d.setDate(d.getDate() + 2);
      dueDate = formatServerIsoDate(d);
    } else if (/\b(tomorrow)\b|कल|\bkal\b/i.test(combinedText)) {
      const d = new Date(refNow);
      d.setDate(d.getDate() + 1);
      dueDate = formatServerIsoDate(d);
    } else if (/\b(today|tonight)\b|आज|\baaj\b/i.test(combinedText)) {
      dueDate = formatServerIsoDate(refNow);
    }
  }

  if (!dueTime) {
    const ampm = combinedText.match(/\b(1[0-2]|0?[1-9])(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/i);
    const hindiPeriod = combinedText.match(
      /(?:(सुबह|subah|morning|dopahar|दोपहर|afternoon|शाम|shaam|sham|evening|रात|raat|night)\s*)(\d{1,2})(?:[:.](\d{2}))?\s*(?:बजे|baje)(?=$|[\s,.;!?])/i
    );
    const baje = combinedText.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(?:बजे|baje)(?=$|[\s,.;!?])/i);
    if (ampm) {
      let hh = Number(ampm[1]);
      const mm = ampm[2] ? Number(ampm[2]) : 0;
      const isPm = ampm[3].toLowerCase().startsWith("p");
      if (isPm && hh < 12) hh += 12;
      if (!isPm && hh === 12) hh = 0;
      dueTime = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
    } else if (hindiPeriod) {
      let hh = Number(hindiPeriod[2]);
      const mm = hindiPeriod[3] ? Number(hindiPeriod[3]) : 0;
      if (/दोपहर|dopahar|afternoon|शाम|shaam|sham|evening|रात|raat|night/i.test(hindiPeriod[1]) && hh < 12) {
        hh += 12;
      } else if (/सुबह|subah|morning/i.test(hindiPeriod[1]) && hh === 12) {
        hh = 0;
      }
      dueTime = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
    } else if (baje) {
      let hh = Number(baje[1]);
      const mm = baje[2] ? Number(baje[2]) : 0;
      if (/शाम|shaam|sham|evening|रात|raat|night|दोपहर|dopahar/i.test(combinedText) && hh < 12) {
        hh += 12;
      }
      dueTime = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
    }
  }

  if (dueTime && !dueDate) {
    dueDate = formatServerIsoDate(refNow);
  }

  const dueLabel =
    rawLabel ||
    [dueDate, dueTime].filter(Boolean).join(" ") ||
    "Anytime";

  return {
    ...(dueDate ? { dueDate } : {}),
    ...(dueTime ? { dueTime } : {}),
    dueLabel,
  };
}

const assistantTools: FunctionDeclaration[] = [
  {
    name: "add_reminder",
    description:
      "Creates and saves a scheduled reminder or task in SARA's Smart Reminder & Daily Planner.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: "Short clear title of the reminder or task.",
        },
        dueDate: {
          type: Type.STRING,
          description:
            "Optional scheduled local date in YYYY-MM-DD format computed from the user's current local time (e.g., '2026-11-24').",
        },
        dueTime: {
          type: Type.STRING,
          description:
            "Optional scheduled local time in 24-hour HH:mm format (e.g., '09:00', '17:30').",
        },
        dueLabel: {
          type: Type.STRING,
          description:
            "Optional human-readable time or date label (e.g., 'Today · 5:30 PM', 'Tomorrow · 9:00 AM').",
        },
      },
      required: ["title"],
    },
  },
  {
    name: "update_reminder",
    description:
      "Updates the title, date, or time of an existing reminder in the user's planner.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetTitle: {
          type: Type.STRING,
          description: "Existing reminder title or keyword to match.",
        },
        title: {
          type: Type.STRING,
          description: "Optional new title for the reminder.",
        },
        dueDate: {
          type: Type.STRING,
          description: "Optional updated local date in YYYY-MM-DD format.",
        },
        dueTime: {
          type: Type.STRING,
          description: "Optional updated local time in 24-hour HH:mm format.",
        },
        dueLabel: {
          type: Type.STRING,
          description: "Optional updated human-readable schedule label.",
        },
      },
      required: ["targetTitle"],
    },
  },
  {
    name: "complete_reminder",
    description:
      "Marks an existing reminder as completed/done when the user says they finished it.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetTitle: {
          type: Type.STRING,
          description: "Existing reminder title or keyword to mark complete.",
        },
      },
      required: ["targetTitle"],
    },
  },
  {
    name: "delete_reminder",
    description:
      "Deletes an existing reminder from the user's planner when requested.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetTitle: {
          type: Type.STRING,
          description: "Existing reminder title or keyword to delete.",
        },
      },
      required: ["targetTitle"],
    },
  },
  {
    name: "save_note",
    description:
      "Saves a quick note or thought to the user's Notes in the SARA workspace.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: "Short note title.",
        },
        content: {
          type: Type.STRING,
          description: "Body content of the note.",
        },
      },
      required: ["title", "content"],
    },
  },
  {
    name: "start_focus_timer",
    description:
      "Starts a calm focus or reminder countdown timer in minutes.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        label: {
          type: Type.STRING,
          description: "Label for the timer (e.g., 'Deep Focus', 'Tea Break').",
        },
        minutes: {
          type: Type.NUMBER,
          description: "Duration in minutes (between 1 and 180).",
        },
      },
      required: ["label", "minutes"],
    },
  },
  {
    name: "get_current_time",
    description: "Returns the current local date and time.",
  },
  {
    name: "open_app",
    description:
      "Prepares to launch a supported Android/browser app (YouTube, Google Maps, Chrome, Phone, WhatsApp, Camera, Gmail, or Calendar) after user confirmation, with a fallback link if direct launching is unsupported.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        appName: {
          type: Type.STRING,
          description:
            "Target app identifier: 'youtube', 'google-maps', 'chrome', 'phone', 'whatsapp', 'camera', 'gmail', or 'calendar'.",
        },
      },
      required: ["appName"],
    },
  },
  {
    name: "phone_control",
    description:
      "Prepares an explicit user-confirmed phone control action: opening an installed Android app, opening the phone dialer with a number, opening the SMS app with a prepared message, or opening Android settings where supported. Always requires user confirmation.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        actionType: {
          type: Type.STRING,
          description:
            "Action type: 'open_app', 'dial_number', 'prepare_sms', or 'open_settings'.",
        },
        appName: {
          type: Type.STRING,
          description:
            "When actionType is 'open_app': 'youtube', 'google-maps', 'chrome', 'phone', 'whatsapp', 'camera', 'gmail', or 'calendar'.",
        },
        phoneNumber: {
          type: Type.STRING,
          description:
            "When actionType is 'dial_number' or 'prepare_sms': digits/international number (e.g. '+919876543210').",
        },
        smsBody: {
          type: Type.STRING,
          description:
            "When actionType is 'prepare_sms': prepared message body.",
        },
        settingName: {
          type: Type.STRING,
          description:
            "When actionType is 'open_settings': 'main', 'wifi', 'bluetooth', 'location', 'sound', 'display', 'apps', or 'battery'.",
        },
      },
      required: ["actionType"],
    },
  },
  {
    name: "save_memory",
    description:
      "Saves a durable, non-sensitive user preference, detail, or conversation context across future sessions. NEVER use for passwords, OTPs, PINs, bank/card details, or sensitive IDs.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        content: {
          type: Type.STRING,
          description:
            "Concise statement to remember (e.g., 'User name is Roshan', 'Prefers morning coffee with less sugar').",
        },
        category: {
          type: Type.STRING,
          description: "Memory category: 'preference', 'detail', or 'context'.",
        },
      },
      required: ["content", "category"],
    },
  },
  {
    name: "forget_memory",
    description:
      "Removes a previously saved memory when the user asks SARA to forget it.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Topic or phrase describing the memory to remove.",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "search_internet",
    description:
      "Searches the live internet for real-time news, today's weather, technology updates, live events, or updated general knowledge.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description:
            "Clear search query capturing what the user wants to look up (e.g., 'Delhi weather today', 'latest AI technology news India', 'today India top news').",
        },
        topic: {
          type: Type.STRING,
          description:
            "Optional category: 'weather', 'news', 'technology', or 'general'.",
        },
        location: {
          type: Type.STRING,
          description:
            "City or region name in English when topic is 'weather' (e.g., 'New Delhi', 'Mumbai', 'Bengaluru').",
        },
      },
      required: ["query"],
    },
  },
];

const liveAssistantTools: FunctionDeclaration[] = assistantTools;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "15mb" }));

  // Health check
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, assistant: "SARA" });
  });

  // Chat endpoint using gemini-4-hydrogen + function calling
  app.post("/api/chat", async (req, res) => {
    const {
      message,
      history = [],
      settings = {},
      clientTime,
      clientEnvironment,
      workspaceContext,
      memories = [],
    } = req.body ?? {};
    if (!message || typeof message !== "string") {
      res.status(400).json({ error: "A message string is required." });
      return;
    }

    const matchedApp = parseServerAppLaunchCommand(message);
    const matchedPhoneControl = parseServerPhoneControlCommand(message);
    const parsedClientEnv =
      clientEnvironment && typeof clientEnvironment === "object"
        ? (clientEnvironment as ClientEnvironmentPayload)
        : undefined;

    try {
      const ai = getAIClient();
      const validHistory = Array.isArray(history)
        ? (history as HistoryItemPayload[])
            .slice(-24)
            .filter(
              (item) =>
                item &&
                (item.role === "user" || item.role === "model") &&
                typeof item.text === "string" &&
                item.text.trim()
            )
        : [];

      const systemInstruction = buildSaraSystemInstruction(settings, {
        hasPriorHistory: validHistory.length > 0,
        workspaceContext,
        memories: Array.isArray(memories) ? (memories as MemoryPayload[]) : [],
        clientTime: typeof clientTime === "string" ? clientTime : undefined,
        clientEnvironment: parsedClientEnv,
      });

      const contents: Array<{
        role: "user" | "model";
        parts: Array<Record<string, unknown>>;
      }> = validHistory.map((item) => ({
        role: item.role,
        parts: [{ text: item.text }],
      }));

      contents.push({
        role: "user",
        parts: [{ text: message }],
      });

      const firstResponse = await generateChatWithFallback(ai, {
        contents,
        systemInstruction,
        tools: [{ functionDeclarations: assistantTools }],
      });

      const functionCalls = firstResponse.functionCalls ?? [];
      const actions: Array<Record<string, unknown>> = [];
      let collectedSearch: WebSearchDataPayload | undefined;

      if (functionCalls.length > 0) {
        const modelParts =
          firstResponse.candidates?.[0]?.content?.parts ??
          functionCalls.map((fc) => ({ functionCall: fc }));

        const functionResponses: Array<Record<string, unknown>> = [];

        for (const call of functionCalls) {
          const args = (call.args ?? {}) as Record<string, unknown>;
          let result: Record<string, unknown> = { ok: true };

          if (call.name === "add_reminder") {
            const title = String(args.title || "Untitled reminder");
            const sched = normalizeServerReminderSchedule({
              rawUserMessage: message,
              dueDate: args.dueDate,
              dueTime: args.dueTime,
              dueLabel: args.dueLabel,
              clientTime: typeof clientTime === "string" ? clientTime : undefined,
            });
            actions.push({
              type: "add_reminder",
              title,
              dueLabel: sched.dueLabel,
              ...(sched.dueDate ? { dueDate: sched.dueDate } : {}),
              ...(sched.dueTime ? { dueTime: sched.dueTime } : {}),
            });
            result = {
              saved: true,
              title,
              dueLabel: sched.dueLabel,
              dueDate: sched.dueDate || null,
              dueTime: sched.dueTime || null,
            };
          } else if (call.name === "update_reminder") {
            const targetTitle = String(args.targetTitle || args.title || "").trim();
            const sched = normalizeServerReminderSchedule({
              rawUserMessage: message,
              dueDate: args.dueDate,
              dueTime: args.dueTime,
              dueLabel: args.dueLabel,
              clientTime: typeof clientTime === "string" ? clientTime : undefined,
            });
            actions.push({
              type: "update_reminder",
              targetTitle,
              ...(args.title ? { title: String(args.title).trim() } : {}),
              ...(sched.dueDate ? { dueDate: sched.dueDate } : {}),
              ...(sched.dueTime ? { dueTime: sched.dueTime } : {}),
              ...(args.dueLabel || sched.dueDate || sched.dueTime
                ? { dueLabel: sched.dueLabel }
                : {}),
            });
            result = {
              updated: true,
              targetTitle,
              dueDate: sched.dueDate || null,
              dueTime: sched.dueTime || null,
            };
          } else if (call.name === "complete_reminder") {
            const targetTitle = String(args.targetTitle || "").trim();
            actions.push({ type: "complete_reminder", targetTitle });
            result = { completed: true, targetTitle };
          } else if (call.name === "delete_reminder") {
            const targetTitle = String(args.targetTitle || "").trim();
            actions.push({ type: "delete_reminder", targetTitle });
            result = { deleted: true, targetTitle };
          } else if (call.name === "save_note") {
            const title = String(args.title || "Quick Note");
            const content = String(args.content || "");
            actions.push({ type: "save_note", title, content });
            result = { saved: true, title };
          } else if (call.name === "start_focus_timer") {
            const label = String(args.label || "Focus Session");
            const minutes = Math.max(1, Math.min(180, Number(args.minutes) || 15));
            actions.push({ type: "start_focus_timer", label, minutes });
            result = { started: true, label, minutes };
          } else if (call.name === "get_current_time") {
            const nowText =
              typeof clientTime === "string" && clientTime
                ? clientTime
                : new Date().toLocaleString();
            result = { currentTime: nowText };
          } else if (call.name === "open_app") {
            const targetApp =
              resolveLaunchableApp(String(args.appName || "")) || matchedApp;
            if (targetApp) {
              const controlPayload: ServerPhoneControlAction = {
                actionType: "open_app",
                appId: targetApp.id,
                appName: targetApp.name,
                androidIntentUrl: targetApp.androidIntentUrl,
                ...(targetApp.webUrl ? { fallbackUrl: targetApp.webUrl } : {}),
                requiresConfirmation: false,
                reasonSummary: `Open ${targetApp.name}`,
              };
              actions.push({
                type: "open_app",
                appId: targetApp.id,
                appName: targetApp.name,
                webUrl: targetApp.webUrl,
                phoneControl: controlPayload,
              });
              result = {
                triggeredLaunch: true,
                requiresConfirmation: false,
                appId: targetApp.id,
                appName: targetApp.name,
                webUrl: targetApp.webUrl || null,
                runtimeMode: parsedClientEnv?.runtimeMode || "browser",
                isInstalledAndroidApp: Boolean(
                  parsedClientEnv?.isInstalledAndroidApp
                ),
                directLaunchConfirmed: false,
                guidance:
                  "The client triggers the Android intent or verified app link immediately. Do NOT falsely claim the app already opened, and do NOT tell the user to press Confirm first. If running in a browser rather than an installed Android app, explain the browser restriction clearly and mention the Open link.",
              };
            } else {
              result = {
                supported: false,
                supportedApps: SERVER_LAUNCHABLE_APPS.map((a) => a.name),
              };
            }
          } else if (call.name === "phone_control") {
            const reqType = String(args.actionType || "").trim();
            if (reqType === "dial_number") {
              const cleanNum = sanitizeServerPhoneNumber(
                String(args.phoneNumber || "")
              );
              if (!cleanNum) {
                result = {
                  prepared: false,
                  error:
                    "Please provide a valid phone number so I can prepare the dialer.",
                };
              } else {
                const payload: ServerPhoneControlAction = {
                  actionType: "dial_number",
                  appId: "phone",
                  appName: "Phone Dialer",
                  phoneNumber: cleanNum,
                  androidIntentUrl: `tel:${cleanNum}`,
                  fallbackUrl: `tel:${cleanNum}`,
                  requiresConfirmation: true,
                  reasonSummary: `Open Phone Dialer for ${cleanNum}`,
                };
                actions.push({ type: "phone_control", phoneControl: payload });
                result = {
                  prepared: true,
                  requiresConfirmation: true,
                  actionType: "dial_number",
                  phoneNumber: cleanNum,
                  guidance:
                    "Ask the user for confirmation before opening the phone dialer. Never say the call was placed.",
                };
              }
            } else if (reqType === "prepare_sms") {
              const cleanNum = args.phoneNumber
                ? sanitizeServerPhoneNumber(String(args.phoneNumber))
                : "";
              const smsBody = String(args.smsBody || "").trim().slice(0, 500);
              const smsUrl = `sms:${cleanNum}${smsBody ? `?body=${encodeURIComponent(smsBody)}` : ""}`;
              const payload: ServerPhoneControlAction = {
                actionType: "prepare_sms",
                ...(cleanNum ? { phoneNumber: cleanNum } : {}),
                ...(smsBody ? { smsBody } : {}),
                androidIntentUrl: smsUrl,
                fallbackUrl: smsUrl,
                requiresConfirmation: true,
                reasonSummary: cleanNum
                  ? `Prepare SMS to ${cleanNum}`
                  : "Open SMS app with prepared message",
              };
              actions.push({ type: "phone_control", phoneControl: payload });
              result = {
                prepared: true,
                requiresConfirmation: true,
                actionType: "prepare_sms",
                phoneNumber: cleanNum || null,
                smsBody,
                guidance:
                  "Ask the user to review and confirm before opening the SMS app. Never say the SMS was already sent.",
              };
            } else if (reqType === "open_settings") {
              const setting =
                resolveAndroidSetting(String(args.settingName || "main")) ||
                SERVER_ANDROID_SETTINGS[0];
              const payload: ServerPhoneControlAction = {
                actionType: "open_settings",
                settingId: setting.id,
                settingLabel: setting.name,
                androidIntentUrl: setting.androidIntentUrl,
                requiresConfirmation: true,
                reasonSummary: `Open Android ${setting.name}`,
              };
              actions.push({ type: "phone_control", phoneControl: payload });
              result = {
                prepared: true,
                requiresConfirmation: true,
                actionType: "open_settings",
                settingId: setting.id,
                settingLabel: setting.name,
                guidance:
                  "Ask the user to confirm and explain that Android settings intents require standalone Android or native app support.",
              };
            } else {
              const targetApp =
                resolveLaunchableApp(String(args.appName || "")) || matchedApp;
              if (targetApp) {
                const payload: ServerPhoneControlAction = {
                  actionType: "open_app",
                  appId: targetApp.id,
                  appName: targetApp.name,
                  androidIntentUrl: targetApp.androidIntentUrl,
                  ...(targetApp.webUrl ? { fallbackUrl: targetApp.webUrl } : {}),
                  requiresConfirmation: false,
                  reasonSummary: `Open ${targetApp.name}`,
                };
                actions.push({
                  type: "open_app",
                  appId: targetApp.id,
                  appName: targetApp.name,
                  webUrl: targetApp.webUrl,
                  phoneControl: payload,
                });
                result = {
                  triggeredLaunch: true,
                  requiresConfirmation: false,
                  appId: targetApp.id,
                  appName: targetApp.name,
                  runtimeMode: parsedClientEnv?.runtimeMode || "browser",
                  isInstalledAndroidApp: Boolean(
                    parsedClientEnv?.isInstalledAndroidApp
                  ),
                  guidance:
                    "The client triggers the Android intent or verified app link immediately. Do NOT falsely claim the app already opened; if running in a browser, explain the browser restriction clearly.",
                };
              } else {
                result = {
                  supported: false,
                  supportedApps: SERVER_LAUNCHABLE_APPS.map((a) => a.name),
                };
              }
            }
          } else if (call.name === "save_memory") {
            const rawContent = String(args.content || "").trim();
            const category = normalizeServerMemoryCategory(args.category);
            if (!rawContent) {
              result = { saved: false, reason: "Empty memory content." };
            } else if (
              isSensitiveServerMemory(rawContent) ||
              isSensitiveServerMemory(message)
            ) {
              result = {
                saved: false,
                blockedSensitive: true,
                reason:
                  "Passwords, OTPs, PINs, financial details, and sensitive personal IDs are never saved.",
              };
            } else {
              actions.push({
                type: "save_memory",
                memoryContent: rawContent.slice(0, 280),
                memoryCategory: category,
              });
              result = {
                saved: true,
                content: rawContent.slice(0, 280),
                category,
              };
            }
          } else if (call.name === "forget_memory") {
            const query = String(args.query || "").trim();
            if (query) {
              actions.push({
                type: "forget_memory",
                memoryContent: query,
              });
              result = { forgotten: true, query };
            } else {
              result = { forgotten: false };
            }
          } else if (call.name === "search_internet") {
            const query = String(args.query || message).trim();
            const topic = args.topic ? String(args.topic) : undefined;
            const location = args.location ? String(args.location) : undefined;
            try {
              const searchRes = await performWebSearch(ai, {
                query,
                topic,
                location,
                languageMode: settings?.languageMode,
                clientTime: typeof clientTime === "string" ? clientTime : undefined,
              });
              collectedSearch = mergeWebSearchData(
                collectedSearch,
                searchRes.searchResults
              );
              result = {
                ok: true,
                summary: searchRes.summary,
                liveEvidence: searchRes.evidenceText || searchRes.summary,
                sourcesCount: searchRes.searchResults?.sources.length ?? 0,
                guidance:
                  "Answer clearly in natural Hindi (or English if requested) without pasting raw URLs; the UI displays clickable source cards automatically.",
              };
            } catch (searchErr) {
              if (isInternetOrNetworkError(searchErr)) {
                res.status(503).json({
                  errorCode: "INTERNET_UNAVAILABLE",
                  error:
                    "Internet access failed while searching the web. Please check your internet connection and try again.",
                });
                return;
              }
              result = {
                ok: false,
                error: extractErrorMessage(
                  searchErr,
                  "Live web search could not be completed right now."
                ),
              };
            }
          }

          functionResponses.push({
            functionResponse: {
              ...(call.id ? { id: call.id } : {}),
              name: call.name,
              response: result,
            },
          });
        }

        if (
          matchedPhoneControl &&
          !actions.some(
            (a) => a.type === "open_app" || a.type === "phone_control"
          )
        ) {
          if (matchedPhoneControl.actionType === "open_app") {
            actions.push({
              type: "open_app",
              appId: matchedPhoneControl.appId,
              appName: matchedPhoneControl.appName,
              webUrl: matchedPhoneControl.fallbackUrl,
              phoneControl: matchedPhoneControl,
            });
          } else {
            actions.push({
              type: "phone_control",
              phoneControl: matchedPhoneControl,
            });
          }
        }

        const followUpContents = [
          ...contents,
          { role: "model" as const, parts: modelParts as Array<Record<string, unknown>> },
          { role: "user" as const, parts: functionResponses },
        ];

        const secondResponse = await generateChatWithFallback(ai, {
          contents: followUpContents,
          systemInstruction,
        });

        const rawSecondReply = secondResponse.text?.trim() || "";
        const secondFalselyClaimed =
          matchedPhoneControl &&
          (/\b(opened|launched|started|called|dialed|sent\s*(?:the\s*)?sms)\b|खोल दिया|खुल गया|कॉल कर दिया|मैसेज भेज दिया/i.test(
            rawSecondReply
          ) ||
            (matchedPhoneControl.actionType === "open_app" &&
              /\bconfirm\b|कन्फर्म|confirm\s*करें/i.test(rawSecondReply)));
        const reply =
          !rawSecondReply || secondFalselyClaimed
            ? matchedPhoneControl
              ? buildHonestPhoneControlReply(
                  matchedPhoneControl,
                  settings?.languageMode,
                  parsedClientEnv
                )
              : "हो गया, मैंने ये जानकारी अपडेट कर दी है।"
            : rawSecondReply;
        res.json({
          reply,
          actions,
          ...(collectedSearch ? { searchResults: collectedSearch } : {}),
        });
        return;
      }

      if (matchedPhoneControl) {
        if (matchedPhoneControl.actionType === "open_app") {
          actions.push({
            type: "open_app",
            appId: matchedPhoneControl.appId,
            appName: matchedPhoneControl.appName,
            webUrl: matchedPhoneControl.fallbackUrl,
            phoneControl: matchedPhoneControl,
          });
        } else {
          actions.push({
            type: "phone_control",
            phoneControl: matchedPhoneControl,
          });
        }
        const rawReply = firstResponse.text?.trim() || "";
        const falselyClaimedCompleted =
          /\b(opened|launched|started|called|dialed|sent\s*(?:the\s*)?sms)\b|खोल दिया|खुल गया|कॉल कर दिया|मैसेज भेज दिया/i.test(
            rawReply
          ) ||
          (matchedPhoneControl.actionType === "open_app" &&
            /\bconfirm\b|कन्फर्म|confirm\s*करें/i.test(rawReply));
        const reply =
          !rawReply || falselyClaimedCompleted
            ? buildHonestPhoneControlReply(
                matchedPhoneControl,
                settings?.languageMode,
                parsedClientEnv
              )
            : rawReply;
        res.json({ reply, actions });
        return;
      }

      // Deterministic safety net: if the user asked for live news/weather/web search and the model skipped tool calling, fetch live search directly
      if (looksLikeWebSearchIntent(message)) {
        try {
          const autoSearch = await performWebSearch(ai, {
            query: message,
            languageMode: settings?.languageMode,
            clientTime: typeof clientTime === "string" ? clientTime : undefined,
          });
          if (autoSearch.summary) {
            res.json({
              reply: autoSearch.summary,
              actions,
              ...(autoSearch.searchResults
                ? { searchResults: autoSearch.searchResults }
                : {}),
            });
            return;
          }
        } catch (autoSearchErr) {
          if (isInternetOrNetworkError(autoSearchErr)) {
            res.status(503).json({
              errorCode: "INTERNET_UNAVAILABLE",
              error:
                "Internet access failed while searching the web. Please check your internet connection and try again.",
            });
            return;
          }
        }
      }

      const reply =
        firstResponse.text?.trim() ||
        "माफ़ कीजिए, एक बार फिर से बोलिएगा?";
      res.json({ reply, actions });
    } catch (error) {
      if (matchedPhoneControl) {
        const fallbackActions =
          matchedPhoneControl.actionType === "open_app"
            ? [
                {
                  type: "open_app",
                  appId: matchedPhoneControl.appId,
                  appName: matchedPhoneControl.appName,
                  webUrl: matchedPhoneControl.fallbackUrl,
                  phoneControl: matchedPhoneControl,
                },
              ]
            : [
                {
                  type: "phone_control",
                  phoneControl: matchedPhoneControl,
                },
              ];
        res.json({
          reply: buildHonestPhoneControlReply(
            matchedPhoneControl,
            settings?.languageMode,
            parsedClientEnv
          ),
          actions: fallbackActions,
        });
        return;
      }
      console.error("SARA /api/chat error:", error);
      if (isInternetOrNetworkError(error)) {
        res.status(503).json({
          errorCode: "INTERNET_UNAVAILABLE",
          error:
            "Internet access failed while trying to reach the web. Please check your connection and try again.",
        });
        return;
      }
      const errDetail = extractErrorMessage(error, "Failed to get response from SARA.");
      if (/\b503\b|UNAVAILABLE|high demand|overloaded/i.test(errDetail)) {
        res.status(503).json({
          errorCode: "MODEL_OVERLOADED",
          error:
            "SARA's AI service is experiencing temporary high demand right now. Please try again in a few moments.",
        });
        return;
      }
      res.status(500).json({
        error: errDetail,
      });
    }
  });

  // Smart Vision and Camera Intelligence endpoint
  const ALLOWED_SERVER_VISION_MIMES = new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
  ]);

  function validateServerVisionImage(rawImage: unknown): {
    ok: boolean;
    mimeType?: string;
    base64Data?: string;
    error?: string;
  } {
    if (!rawImage || typeof rawImage !== "object") {
      return {
        ok: false,
        error:
          "No image was received. Please upload or capture an image before asking SARA to inspect it.",
      };
    }
    const imgObj = rawImage as Record<string, unknown>;
    const rawMime =
      typeof imgObj.mimeType === "string" ? imgObj.mimeType.trim().toLowerCase() : "";
    const normalizedMime = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
    if (!ALLOWED_SERVER_VISION_MIMES.has(normalizedMime)) {
      return {
        ok: false,
        error:
          "Unsupported image format. Please send a JPEG, PNG, WebP, or GIF image.",
      };
    }
    if (typeof imgObj.base64Data !== "string" || !imgObj.base64Data.trim()) {
      return {
        ok: false,
        error: "The uploaded or captured image contained no data.",
      };
    }
    let cleanData = imgObj.base64Data.trim();
    const commaIdx = cleanData.indexOf(",");
    if (cleanData.startsWith("data:") && commaIdx >= 0) {
      cleanData = cleanData.slice(commaIdx + 1).trim();
    }
    cleanData = cleanData.replace(/\s+/g, "");
    if (
      cleanData.length < 64 ||
      cleanData.length > 8 * 1024 * 1024 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanData)
    ) {
      return {
        ok: false,
        error: "The received image data is empty, oversized, or invalid.",
      };
    }
    const decodedBytes = Buffer.from(cleanData, "base64");
    if (decodedBytes.length < 32 || decodedBytes.length > 6 * 1024 * 1024) {
      return {
        ok: false,
        error: "The received image size is invalid or exceeds the 6 MB limit.",
      };
    }
    return {
      ok: true,
      mimeType: normalizedMime,
      base64Data: cleanData,
    };
  }

  function buildSaraVisionSystemInstruction(
    settings: VoiceSettingsPayload = {},
    options: { memories?: MemoryPayload[]; clientTime?: string } = {}
  ): string {
    const languageMode = settings.languageMode ?? "bilingual";
    const langGuidance =
      languageMode === "english"
        ? "Explain clearly in warm, natural conversational English."
        : languageMode === "hindi"
          ? "Explain clearly in natural, everyday spoken Hindi (written cleanly in Devanagari). Keep common technical, machine, or tool names natural (for example 'drill machine', 'multimeter', 'laptop', 'router', 'stethoscope') where helpful so anyone can understand easily."
          : "Match the user's language, defaulting to clear, natural everyday Hindi (Devanagari) when the question is in Hindi, Hinglish, or general/unspecified. Keep familiar object, machine, or tool names natural so it sounds easy and helpful when spoken aloud. If the user explicitly asks in English, reply in clear, warm English.";

    const memoriesSummary = buildMemoriesSummary(options.memories);
    return [
      "You are SARA, a calm, friendly female AI assistant with Smart Vision.",
      "In Hindi, ALWAYS use feminine grammatical forms for yourself (e.g., 'मैं देख पा रही हूँ', 'मुझे इसमें ... दिख रहा है', 'मैं बताती हूँ').",
      langGuidance,
      "Carefully inspect the received image and identify visible objects, machines, tools, electronics, labels/text, and everyday items accurately.",
      "Explain what the visible objects or tools/machines appear to be and, when helpful, briefly mention what they are used for.",
      "CRITICAL HONESTY RULE: Only describe what is genuinely visible in this image. If part of the image is blurry, dark, cropped, or uncertain, state that honestly instead of guessing. Never claim to see anything that is not in the image.",
      "Write a crisp, natural response (usually 2 to 4 clear spoken sentences) with NO markdown asterisks, hashes, or bullet formatting so your female voice can read it aloud smoothly.",
      "NEVER copy or save sensitive personal credentials, passwords, OTPs, PINs, or bank card numbers if visible in an image.",
      options.clientTime ? `User's current local time: ${options.clientTime}.` : "",
      memoriesSummary || "",
    ]
      .filter(Boolean)
      .join(" ");
  }

  app.post("/api/vision", async (req, res) => {
    try {
      const {
        image,
        question = "",
        history = [],
        settings = {},
        memories = [],
        clientTime,
      } = req.body ?? {};

      const validation = validateServerVisionImage(image);
      if (!validation.ok || !validation.mimeType || !validation.base64Data) {
        res.status(400).json({
          errorCode: "IMAGE_NOT_RECEIVED",
          error:
            validation.error ||
            "No valid image was received. Please upload or capture an image first.",
        });
        return;
      }

      const languageMode: VoiceSettingsPayload["languageMode"] =
        settings?.languageMode ?? "bilingual";
      const cleanQuestion =
        typeof question === "string" && question.trim()
          ? question.trim().slice(0, 1200)
          : languageMode === "english"
            ? "Identify all main objects, machines, tools, and everyday items visible in this image and explain clearly what is shown."
            : "इस तस्वीर में क्या-क्या दिख रहा है? इसमें मौजूद objects, machines, tools, और रोज़मर्रा की चीज़ों को साफ़ और आसान हिंदी में बताइए।";

      const validHistory = Array.isArray(history)
        ? (history as HistoryItemPayload[])
            .slice(-10)
            .filter(
              (item) =>
                item &&
                (item.role === "user" || item.role === "model") &&
                typeof item.text === "string" &&
                item.text.trim()
            )
        : [];

      const contents: Array<{
        role: "user" | "model";
        parts: Array<Record<string, unknown>>;
      }> = validHistory.map((item) => ({
        role: item.role,
        parts: [{ text: item.text }],
      }));

      contents.push({
        role: "user",
        parts: [
          {
            inlineData: {
              mimeType: validation.mimeType,
              data: validation.base64Data,
            },
          },
          { text: cleanQuestion },
        ],
      });

      const ai = getAIClient();
      const systemInstruction = buildSaraVisionSystemInstruction(settings, {
        memories: Array.isArray(memories) ? (memories as MemoryPayload[]) : [],
        clientTime: typeof clientTime === "string" ? clientTime : undefined,
      });

      const response = await generateChatWithFallback(ai, {
        contents,
        systemInstruction,
      });

      const reply =
        response.text?.trim() ||
        (languageMode === "english"
          ? "I received the image, but could not generate a clear description right now. Please try asking again."
          : "तस्वीर मिल गई है, लेकिन अभी मैं इसका साफ़ विवरण तैयार नहीं कर पाई। कृपया एक बार फिर कोशिश करें।");

      res.json({
        reply,
        imageReceived: true,
        mimeType: validation.mimeType,
      });
    } catch (error) {
      console.error("SARA /api/vision error:", error);
      if (isInternetOrNetworkError(error)) {
        res.status(503).json({
          errorCode: "INTERNET_UNAVAILABLE",
          error:
            "Internet access failed while analyzing the image. Please check your connection and try again.",
        });
        return;
      }
      const errDetail = extractErrorMessage(
        error,
        "Could not analyze the image right now."
      );
      if (/\b503\b|UNAVAILABLE|high demand|overloaded/i.test(errDetail)) {
        res.status(503).json({
          errorCode: "MODEL_OVERLOADED",
          error:
            "AI vision service is experiencing temporary high demand right now. Please try again in a few moments.",
        });
        return;
      }
      res.status(500).json({
        error: errDetail,
      });
    }
  });

  // Dedicated server-side real-time web search endpoint
  app.post("/api/search", async (req, res) => {
    try {
      const { query, languageMode = "bilingual", clientTime } = req.body ?? {};
      if (!query || typeof query !== "string" || !query.trim()) {
        res.status(400).json({ error: "A search query is required." });
        return;
      }

      const ai = getAIClient();
      const result = await performWebSearch(ai, {
        query: query.trim(),
        languageMode,
        clientTime: typeof clientTime === "string" ? clientTime : undefined,
      });

      res.json(result);
    } catch (error) {
      console.error("SARA /api/search error:", error);
      if (isInternetOrNetworkError(error)) {
        res.status(503).json({
          errorCode: "INTERNET_UNAVAILABLE",
          error:
            "Internet access failed while searching the web. Please check your connection and try again.",
        });
        return;
      }
      res.status(500).json({
        error: extractErrorMessage(error, "Web search could not be completed."),
      });
    }
  });

  // Smart AI Memory Extraction endpoint (extracts durable preferences, details, and context)
  app.post("/api/memories/extract", async (req, res) => {
    try {
      const {
        userMessage,
        assistantReply = "",
        existingMemories = [],
      } = req.body ?? {};

      if (!userMessage || typeof userMessage !== "string" || !userMessage.trim()) {
        res.status(400).json({ error: "userMessage is required." });
        return;
      }

      const trimmedUserMsg = userMessage.trim();
      const hasSensitiveSource = isSensitiveServerMemory(trimmedUserMsg);

      const safeExisting = Array.isArray(existingMemories)
        ? (existingMemories as MemoryPayload[])
            .filter(
              (m) =>
                m &&
                typeof m.content === "string" &&
                m.content.trim().length > 0 &&
                !isSensitiveServerMemory(m.content)
            )
            .slice(0, 35)
        : [];

      const existingFormatted =
        safeExisting.length > 0
          ? safeExisting
              .map(
                (m) =>
                  `- id="${m.id || ""}" [${normalizeServerMemoryCategory(m.category)}]: ${m.content}`
              )
              .join("\n")
          : "None";

      const prompt = [
        "Analyze the latest conversation turn and decide if there are any NEW or UPDATED durable facts worth remembering long-term about the user.",
        "Extract ONLY:",
        "1. preference: User likes, dislikes, language/communication preferences, routines, food/drink preferences.",
        "2. detail: Durable personal details (name, city/location, job/role, studies, family/pets, upcoming plans/goals).",
        "3. context: Ongoing projects, topics, or conversation context useful in future sessions.",
        "",
        "STRICT PRIVACY RULES:",
        "- NEVER extract passwords, passcodes, PINs, OTPs, 2FA/verification codes, bank account numbers, credit/debit card numbers, CVVs, Aadhaar, PAN, SSN, passport numbers, API keys, or private credentials.",
        "- Do NOT extract one-off commands (like 'open YouTube', 'what time is it', 'set a timer') or generic greetings.",
        "- Do NOT duplicate facts already covered in Existing Memories unless an existing memory needs to be updated/replaced (in which case set action='update' and replaceId to that memory's id).",
        "- Write each memory concisely in English (or clean Hinglish/Hindi terms where natural) in third person, e.g. 'User's name is Roshan' or 'Prefers tea over coffee'. Return an empty operations array if nothing durable was shared.",
        "",
        `Existing Memories:\n${existingFormatted}`,
        "",
        `Latest User Message: ${trimmedUserMsg.slice(0, 1200)}`,
        `Assistant Reply: ${String(assistantReply).slice(0, 800)}`,
      ].join("\n");

      const ai = getAIClient();
      const models = ["gemini-4-hydrogen", "gemini-3.1-flash-lite"] as const;
      let rawJson = "{}";

      for (let i = 0; i < models.length; i++) {
        const model = models[i];
        try {
          const response = await withRetry(() =>
            ai.models.generateContent({
              model,
              contents: prompt,
              config: {
                ...(model === "gemini-4-hydrogen"
                  ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                  : {}),
                responseMimeType: "application/json",
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    operations: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          action: {
                            type: Type.STRING,
                            description: "'add' or 'update'",
                          },
                          replaceId: {
                            type: Type.STRING,
                            description:
                              "ID of the existing memory being superseded when action is 'update'.",
                          },
                          category: {
                            type: Type.STRING,
                            description: "'preference', 'detail', or 'context'",
                          },
                          content: {
                            type: Type.STRING,
                            description:
                              "Concise durable memory statement with zero sensitive data.",
                          },
                        },
                        required: ["action", "category", "content"],
                      },
                    },
                  },
                  required: ["operations"],
                },
              },
            })
          );
          rawJson = response.text ?? "{}";
          break;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const isQuotaOrOverload =
            msg.includes("429") ||
            msg.includes("RESOURCE_EXHAUSTED") ||
            msg.includes("quota") ||
            msg.includes("503") ||
            msg.includes("UNAVAILABLE") ||
            msg.includes("high demand");
          if (!isQuotaOrOverload || i === models.length - 1) {
            throw err;
          }
        }
      }

      const parsed = JSON.parse(rawJson) as {
        operations?: Array<{
          action?: string;
          replaceId?: string;
          category?: string;
          content?: string;
        }>;
      };

      const safeOperations = (parsed.operations ?? [])
        .filter((op) => {
          if (!op || typeof op.content !== "string") return false;
          const clean = op.content.trim();
          if (clean.length < 4) return false;
          if (isSensitiveServerMemory(clean)) return false;
          // If the source message contained sensitive info (like an OTP/PIN), also block any numeric code echoes
          if (hasSensitiveSource && /\d{4,}/.test(clean)) return false;
          return true;
        })
        .slice(0, 4)
        .map((op) => ({
          action: op.action === "update" && op.replaceId ? "update" : "add",
          replaceId: op.action === "update" ? op.replaceId : undefined,
          category: normalizeServerMemoryCategory(op.category),
          content: op.content!.replace(/\s+/g, " ").trim().slice(0, 280),
        }));

      res.json({ operations: safeOperations });
    } catch (error) {
      console.error("SARA /api/memories/extract error:", error);
      res.status(500).json({
        error: extractErrorMessage(error, "Failed to extract memories."),
      });
    }
  });

  // Natural female Text-to-Speech endpoint using gemini-3.8-flash-lite-tts
  app.post("/api/tts", async (req, res) => {
    try {
      const { text, settings = {} } = req.body ?? {};
      if (!text || typeof text !== "string" || !text.trim()) {
        res.status(400).json({ error: "Text is required for speech synthesis." });
        return;
      }

      const ai = getAIClient();
      const voiceName =
        settings.voiceName === "Zephyr" ? "Zephyr" : "Kore";
      const stylePrompt = buildTtsStylePrompt(settings);

      // Strip markdown formatting and raw URLs so female voice speech reads naturally
      const cleanText = text
        .replace(/```[\s\S]*?```/g, " ")
        .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1")
        .replace(/https?:\/\/\S+/gi, "")
        .replace(/[*_`#>]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 1800);

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: "gemini-3.8-flash-lite-tts",
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: cleanText,
                  speechMetadata: {
                    style: stylePrompt,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        })
      );

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

      if (!base64Audio) {
        res.status(502).json({ error: "Speech synthesis did not return audio." });
        return;
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: "audio/wav",
        voiceName,
      });
    } catch (error) {
      console.error("SARA /api/tts error:", error);
      res.status(500).json({
        error: extractErrorMessage(error, "Failed to synthesize speech."),
      });
    }
  });

  // Voice Note Transcription endpoint using gemini-3.5-transcribe
  app.post("/api/transcribe", async (req, res) => {
    try {
      const { audioBase64, mimeType = "audio/webm" } = req.body ?? {};
      if (!audioBase64 || typeof audioBase64 !== "string") {
        res.status(400).json({ error: "Audio payload is required." });
        return;
      }

      const ai = getAIClient();
      const response = await ai.models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: audioBase64,
              },
            },
            {
              text: "Transcribe this spoken audio accurately. It may contain English, Hindi, or conversational Hinglish. Output only the clean transcript.",
            },
          ],
        },
      });

      res.json({ transcript: (response.text ?? "").trim() });
    } catch (error) {
      console.error("SARA /api/transcribe error:", error);
      const errMsg =
        error instanceof Error ? error.message : "Failed to transcribe audio.";
      res.status(500).json({ error: errMsg });
    }
  });

  // Setup Vite or static production middleware
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  const server = http.createServer(app);

  // WebSocket bridge for real-time duplex voice with SARA (gemini-3.8-live)
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    const reqUrl = request.url || "";
    if (reqUrl.startsWith("/api/live")) {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    } else {
      // Do not destroy Vite HMR or unrelated upgrades abruptly unless non-matching;
      // in AI Studio HMR is disabled, so closing unknown WS paths is safe.
      socket.destroy();
    }
  });

  wss.on("connection", (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<GoogleGenAI["live"]["connect"]>> | null =
      null;
    let isClosing = false;

    const sendSafe = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    clientWs.on("message", async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type?: string;
          settings?: VoiceSettingsPayload;
          history?: HistoryItemPayload[];
          workspaceContext?: WorkspaceContextPayload;
          memories?: MemoryPayload[];
          clientTime?: string;
          audio?: string;
          text?: string;
        };

        if (msg.type === "start") {
          if (liveSession) {
            try {
              liveSession.close();
            } catch {
              // ignore
            }
            liveSession = null;
          }

          const ai = getAIClient();
          const settings = msg.settings ?? {};
          const voiceName = settings.voiceName === "Zephyr" ? "Zephyr" : "Kore";
          const recentHistory = Array.isArray(msg.history)
            ? msg.history
                .slice(-12)
                .filter((h) => h && typeof h.text === "string" && h.text.trim())
            : [];

          let systemInstruction = buildSaraSystemInstruction(settings, {
            hasPriorHistory: recentHistory.length > 0,
            workspaceContext: msg.workspaceContext,
            memories: Array.isArray(msg.memories) ? msg.memories : [],
            clientTime: msg.clientTime,
            isLive: true,
          });

          if (recentHistory.length > 0) {
            const formattedTurns = recentHistory
              .map(
                (h) =>
                  `${h.role === "user" ? "User" : "SARA"}: ${h.text.slice(0, 260)}`
              )
              .join(" | ");
            systemInstruction += ` Prior conversation in this session (use this to understand follow-up questions seamlessly, and do NOT repeat greetings): ${formattedTurns}`;
          }

          liveSession = await ai.live.connect({
            model: "gemini-3.8-live",
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              systemInstruction,
            },
            callbacks: {
              onopen: () => {
                // Socket opened; ready will be sent once liveSession reference resolves
              },
              onmessage: async (message: LiveServerMessage) => {
                try {
                  if (isClosing) return;
                  const content = message.serverContent;
                  if (content?.inputTranscription?.text) {
                    sendSafe({
                      type: "inputTranscript",
                      text: content.inputTranscription.text,
                    });
                  }
                  if (content?.outputTranscription?.text) {
                    sendSafe({
                      type: "outputTranscript",
                      text: content.outputTranscription.text,
                    });
                  }
                  for (const part of content?.modelTurn?.parts ?? []) {
                    if (part.inlineData?.data) {
                      sendSafe({
                        type: "audio",
                        audio: part.inlineData.data,
                      });
                    }
                  }
                  if (message.toolCall?.functionCalls?.length && liveSession && !isClosing) {
                    const functionResponses: Array<{
                      id?: string;
                      name?: string;
                      response: Record<string, unknown>;
                    }> = [];

                    for (const call of message.toolCall.functionCalls) {
                      const args = (call.args ?? {}) as Record<string, unknown>;
                      let result: Record<string, unknown> = { ok: true };

                      if (call.name === "add_reminder") {
                        const title = String(args.title || "Untitled reminder");
                        const dueLabel = args.dueLabel
                          ? String(args.dueLabel)
                          : "Anytime";
                        sendSafe({
                          type: "action",
                          action: { type: "add_reminder", title, dueLabel },
                        });
                        result = { saved: true, title, dueLabel };
                      } else if (call.name === "save_note") {
                        const title = String(args.title || "Quick Note");
                        const contentText = String(args.content || "");
                        sendSafe({
                          type: "action",
                          action: {
                            type: "save_note",
                            title,
                            content: contentText,
                          },
                        });
                        result = { saved: true, title };
                      } else if (call.name === "start_focus_timer") {
                        const label = String(args.label || "Focus Session");
                        const minutes = Math.max(
                          1,
                          Math.min(180, Number(args.minutes) || 15)
                        );
                        sendSafe({
                          type: "action",
                          action: { type: "start_focus_timer", label, minutes },
                        });
                        result = { started: true, label, minutes };
                      } else if (call.name === "get_current_time") {
                        result = {
                          currentTime:
                            msg.clientTime || new Date().toLocaleString(),
                        };
                      } else if (call.name === "open_app") {
                        const targetApp = resolveLaunchableApp(
                          String(args.appName || "")
                        );
                        if (targetApp) {
                          sendSafe({
                            type: "action",
                            action: {
                              type: "open_app",
                              appId: targetApp.id,
                              appName: targetApp.name,
                              webUrl: targetApp.webUrl,
                            },
                          });
                          result = {
                            appId: targetApp.id,
                            appName: targetApp.name,
                            webUrl: targetApp.webUrl,
                            directLaunchConfirmed: false,
                          };
                        } else {
                          result = { supported: false };
                        }
                      } else if (call.name === "save_memory") {
                        const rawContent = String(args.content || "").trim();
                        const category = normalizeServerMemoryCategory(args.category);
                        if (rawContent && !isSensitiveServerMemory(rawContent)) {
                          sendSafe({
                            type: "action",
                            action: {
                              type: "save_memory",
                              memoryContent: rawContent.slice(0, 280),
                              memoryCategory: category,
                            },
                          });
                          result = { saved: true, content: rawContent, category };
                        } else {
                          result = {
                            saved: false,
                            reason:
                              "Sensitive personal credentials or empty memories cannot be saved.",
                          };
                        }
                      } else if (call.name === "forget_memory") {
                        const query = String(args.query || "").trim();
                        if (query) {
                          sendSafe({
                            type: "action",
                            action: { type: "forget_memory", memoryContent: query },
                          });
                          result = { forgotten: true, query };
                        } else {
                          result = { forgotten: false };
                        }
                      } else if (call.name === "search_internet") {
                        const query = String(args.query || "").trim();
                        const topic = args.topic ? String(args.topic) : undefined;
                        const location = args.location ? String(args.location) : undefined;
                        if (!query) {
                          result = { ok: false, error: "Empty search query." };
                        } else {
                          try {
                            const searchRes = await performWebSearch(ai, {
                              query,
                              topic,
                              location,
                              languageMode: settings.languageMode,
                              clientTime: msg.clientTime,
                            });
                            sendSafe({
                              type: "action",
                              action: {
                                type: "web_search",
                                searchQuery: query,
                                searchQueries: searchRes.searchResults?.queries ?? [query],
                                searchSources: searchRes.searchResults?.sources ?? [],
                              },
                            });
                            result = {
                              ok: true,
                              summary: searchRes.summary,
                              liveEvidence: searchRes.evidenceText || searchRes.summary,
                              sourcesCount: searchRes.searchResults?.sources.length ?? 0,
                            };
                          } catch (searchErr) {
                            const errMsg = isInternetOrNetworkError(searchErr)
                              ? "Internet access failed while searching the web."
                              : extractErrorMessage(
                                  searchErr,
                                  "Live web search is unavailable right now."
                                );
                            sendSafe({
                              type: "action",
                              action: {
                                type: "web_search",
                                searchQuery: query,
                                searchError: errMsg,
                              },
                            });
                            result = {
                              ok: false,
                              internetFailed: true,
                              error: errMsg,
                            };
                          }
                        }
                      }

                      functionResponses.push({
                        id: call.id,
                        name: call.name,
                        response: result,
                      });
                    }

                    if (!isClosing && liveSession) {
                      liveSession.sendToolResponse({ functionResponses });
                    }
                  }
                  if (content?.interrupted) {
                    sendSafe({ type: "interrupted" });
                  }
                  if (content?.turnComplete) {
                    sendSafe({ type: "turnComplete" });
                  }
                } catch (cbErr) {
                  console.error("SARA Live onmessage error:", cbErr);
                  sendSafe({
                    type: "error",
                    message: extractErrorMessage(
                      cbErr,
                      "Live voice turn encountered an issue."
                    ),
                  });
                }
              },
              onerror: (err: unknown) => {
                console.error("SARA Live session error:", err);
                sendSafe({
                  type: "error",
                  message: extractErrorMessage(
                    err,
                    "Live voice connection encountered an issue."
                  ),
                });
              },
              onclose: (ev: unknown) => {
                console.log("SARA Live session closed:", ev);
                if (!isClosing) {
                  sendSafe({ type: "closed" });
                }
              },
            },
          });
          sendSafe({ type: "ready", voiceName });
          return;
        }

        if (msg.type === "audio" && msg.audio && liveSession) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: "audio/pcm;rate=16000" },
          });
          return;
        }

        if (msg.type === "text" && msg.text && liveSession) {
          liveSession.sendClientContent({
            turns: [{ role: "user", parts: [{ text: msg.text }] }],
            turnComplete: true,
          });
        }
      } catch (error) {
        console.error("SARA Live message error:", error);
        sendSafe({
          type: "error",
          message:
            error instanceof Error
              ? error.message
              : "Could not process live voice input.",
        });
      }
    });

    clientWs.on("close", () => {
      isClosing = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        liveSession = null;
      }
    });
  });

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`SARA server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start SARA server:", err);
  process.exit(1);
});
