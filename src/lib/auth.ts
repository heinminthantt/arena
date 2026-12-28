import { createHash, randomBytes, scryptSync, timingSafeEqual, createHmac } from "crypto";
import { ensureTables } from "@/lib/db";

export const SESSION_COOKIE = "arena_session";
export const ADMIN_COOKIE = "arena_admin";
const MAX_AGE = 60 * 60 * 24 * 30;

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}
export function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored?.startsWith("scrypt:")) return false;
  const [, salt, hash] = stored.split(":");
  try {
    const calc = scryptSync(password, salt, 64);
    return timingSafeEqual(calc, Buffer.from(hash, "hex"));
  } catch { return false; }
}
export const cleanUsername = (v: unknown) =>
  typeof v === "string" ? v.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24) : "";

function cookie(name: string, value: string, maxAge: number) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}
export const sessionCookie = (token: string) => cookie(SESSION_COOKIE, token, MAX_AGE);
export const clearCookie = (name: string) => cookie(name, "", 0);
export const adminCookie = (value: string) => cookie(ADMIN_COOKIE, value, 60 * 60 * 12);

export function readCookie(req: Request, name: string): string {
  const raw = req.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return rest.join("=");
  }
  return "";
}

export async function createSession(db: NonNullable<Awaited<ReturnType<typeof ensureTables>>>, playerId: string) {
  const token = randomBytes(32).toString("hex");
  await db`INSERT INTO sessions (token_hash, player_id, expires_at)
    VALUES (${hashToken(token)}, ${playerId}, now() + interval '30 days')`;
  return token;
}

export async function playerFromToken(token: string) {
  if (!token) return null;
  const db = await ensureTables().catch(() => null);
  if (!db) return null;
  const rows = await db`SELECT p.id, p.nickname, p.username, p.class_code AS "classCode", p.shield_color AS shield
    FROM sessions s JOIN players p ON p.id = s.player_id
    WHERE s.token_hash = ${hashToken(token)} AND s.expires_at > now()`;
  return rows[0] ?? null;
}
export async function playerFromRequest(req: Request) {
  return playerFromToken(readCookie(req, SESSION_COOKIE));
}

export async function playerResults(db: NonNullable<Awaited<ReturnType<typeof ensureTables>>>, playerId: string) {
  const rows = await db`SELECT mission_id AS "missionId", best_score AS best, stars, attempts
    FROM mission_results WHERE player_id = ${playerId}`;
  const results: Record<string, { best: number; stars: number; attempts: number }> = {};
  for (const r of rows) results[r.missionId as string] = { best: r.best as number, stars: r.stars as number, attempts: r.attempts as number };
  return results;
}

/* Admin: password only from env, fail closed when unset. Cookie is an
   HMAC of an expiry timestamp keyed by the password hash, so no server
   secret beyond the env password is needed and nothing is stored. */
export const adminConfigured = () => Boolean(process.env.ARENA_ADMIN_PASSWORD);
export function checkAdminPassword(password: string): boolean {
  const expected = process.env.ARENA_ADMIN_PASSWORD ?? "";
  if (!expected || !password) return false;
  const a = createHash("sha256").update(password).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}
function adminSign(exp: number): string {
  const key = createHash("sha256").update(process.env.ARENA_ADMIN_PASSWORD ?? "").digest();
  return createHmac("sha256", key).update(String(exp)).digest("hex");
}
export function makeAdminToken(): string {
  const exp = Date.now() + 12 * 60 * 60 * 1000;
  return `${exp}.${adminSign(exp)}`;
}
export function isAdminToken(value: string): boolean {
  if (!adminConfigured()) return false;
  const [expStr, sig] = value.split(".");
  const exp = Number(expStr);
  if (!exp || exp < Date.now() || !sig) return false;
  try { return timingSafeEqual(Buffer.from(sig), Buffer.from(adminSign(exp))); } catch { return false; }
}

export function isAdmin(req: Request): boolean {
  return isAdminToken(readCookie(req, ADMIN_COOKIE));
}
