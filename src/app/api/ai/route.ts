import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";

/* Shield AI: server-only Gemini proxy.
   The API key lives only in the GEMINI_API_KEY environment variable
   (set in Vercel by Min) and never reaches the browser.
   Free tier is NOT unlimited: quota is per Google project, so this
   route rate-limits per device/IP, caps output, caches explanations,
   and falls back gracefully so the site works fully without AI. */

/* Default model: Flash-Lite class, chosen for free-tier quota
   (about 15 requests/min and 500/day on free tier at time of writing,
   far more headroom than gemini-4-hydrogen). Min can switch any time
   by setting GEMINI_MODEL in Vercel, e.g. gemini-4-hydrogen, then
   redeploying. No code change needed. */
const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";
const MAX_QUESTION = 500;
const MAX_CONTEXT = 1200;
const DAILY_PER_DEVICE = 30;
const PER_MINUTE_PER_IP = 6;
const TIMEOUT_MS = 20000;

const SYSTEM = `You are Shield AI, a friendly cyber-safety coach inside CyberShield Arena, a school fair game for Grade 12 students in Myanmar.
Only answer about staying safe online: scams, fake KPay/WavePay messages, OTP and PIN safety, passwords, privacy, fake apps, QR traps, online shopping traps, task-job scams, game top-up scams, AI voice clones and deepfakes, and how to check if something is real.
If asked anything else (homework answers, essays, coding, personal advice, unrelated topics), politely decline in one sentence and offer a cyber-safety topic instead.
Never ask for, and tell students never to share, passwords, OTP codes, PINs, bank details, ID numbers, or personal information. If a student shares such information, tell them to stop sharing it and change the password/PIN.
Answer in the language requested (English or Burmese). Keep answers short: at most 120 words, simple words, 2-4 short sentences or a tiny list. Be warm and encouraging, never scary. Give one clear action the student can take.
You are not a bank, police, or official. For money already lost, tell them to contact their bank or wallet provider and a trusted adult or teacher quickly.`;

type Body = { mode?: string; question?: string; context?: string; lang?: string };

/* Best-effort in-memory limits (per server instance) plus a signed-off
   device cookie counter. Good enough for a fair; Google quota is the
   hard ceiling and 429s fall back gracefully. */
const ipHits = new Map<string, number[]>();
const explainCache = new Map<string, string>();

function ipLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (ipHits.get(ip) ?? []).filter(t => now - t < 60000);
  hits.push(now);
  ipHits.set(ip, hits);
  if (ipHits.size > 5000) ipHits.clear();
  return hits.length > PER_MINUTE_PER_IP;
}

function extractText(data: unknown): string {
  if (!data || typeof data !== "object") return "";
  const d = data as Record<string, unknown>;
  if (typeof d.output_text === "string" && d.output_text.trim()) return d.output_text.trim();
  const steps = Array.isArray(d.steps) ? d.steps : [];
  const parts: string[] = [];
  for (const step of steps) {
    if (!step || typeof step !== "object") continue;
    const s = step as Record<string, unknown>;
    if (s.type && s.type !== "model_output") continue;
    const content = Array.isArray(s.content) ? s.content : [];
    for (const c of content) {
      if (c && typeof c === "object") {
        const text = (c as Record<string, unknown>).text;
        if (typeof text === "string") parts.push(text);
      }
    }
    if (typeof s.text === "string") parts.push(s.text);
  }
  return parts.join("").trim();
}

export async function POST(req: NextRequest) {
  let body: Body;
  try { body = await req.json(); } catch {
    return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  }
  const mode = body.mode === "explain" ? "explain" : "chat";
  const lang = body.lang === "my" ? "my" : "en";
  const question = String(body.question ?? "").trim().slice(0, MAX_QUESTION);
  const context = String(body.context ?? "").trim().slice(0, MAX_CONTEXT);
  if (!question) return NextResponse.json({ ok: false, error: "empty" }, { status: 400 });

  const cacheKey = mode === "explain"
    ? createHash("sha256").update(`${lang}|${context}|${question}`).digest("hex")
    : "";
  if (cacheKey && explainCache.has(cacheKey)) {
    return NextResponse.json({ ok: true, text: explainCache.get(cacheKey), cached: true });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ ok: false, error: "not_configured" }, { status: 503 });
  }

  const ip = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  if (ipLimited(ip)) {
    return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429 });
  }

  /* Per-device daily cap via cookie (date:count). */
  const today = new Date().toISOString().slice(0, 10);
  const raw = req.cookies.get("arena_ai_count")?.value ?? "";
  const [cookieDay, cookieCount] = raw.split(":");
  const usedToday = cookieDay === today ? Number(cookieCount) || 0 : 0;
  if (usedToday >= DAILY_PER_DEVICE) {
    return NextResponse.json({ ok: false, error: "daily_limit" }, { status: 429 });
  }

  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
  const input = mode === "explain"
    ? `A student just answered a quiz question in a cyber-safety game.\nContext: ${context}\nStudent asks: ${question}\nExplain in simple words why the correct answer is right and what to watch for next time. Answer in ${lang === "my" ? "Burmese" : "English"}.`
    : `Student question: ${question}\nAnswer in ${lang === "my" ? "Burmese" : "English"}.`;

  let text = "";
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        model,
        input,
        system_instruction: SYSTEM,
        store: false,
        generation_config: { max_output_tokens: 300 },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 429) {
      return NextResponse.json({ ok: false, error: "quota" }, { status: 429 });
    }
    if (!res.ok) {
      return NextResponse.json({ ok: false, error: "upstream" }, { status: 502 });
    }
    text = extractText(await res.json().catch(() => null));
  } catch {
    return NextResponse.json({ ok: false, error: "upstream" }, { status: 502 });
  }
  if (!text) return NextResponse.json({ ok: false, error: "empty_reply" }, { status: 502 });

  if (cacheKey) {
    if (explainCache.size > 200) explainCache.clear();
    explainCache.set(cacheKey, text);
  }
  const out = NextResponse.json({ ok: true, text });
  out.cookies.set("arena_ai_count", `${today}:${usedToday + 1}`, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
    path: "/", maxAge: 60 * 60 * 24,
  });
  return out;
}
