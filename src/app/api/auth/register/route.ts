import { randomBytes, randomUUID } from "crypto";
import { clean, ensureTables } from "@/lib/db";
import { cleanUsername, createSession, hashPassword, sessionCookie } from "@/lib/auth";

/* Self-service account creation (Min, 2026-12-30). Admin creation in
   /admin still works too. Simple per-IP cap stops bulk fake accounts. */
const hits = new Map<string, number[]>();
function limited(req: Request): boolean {
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter(t => now - t < 60 * 60 * 1000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 20;
}

export async function POST(req: Request) {
  if (limited(req)) return Response.json({ error: "Too many accounts from this network. Try again later." }, { status: 429 });
  const isForm = (req.headers.get("content-type") ?? "").includes("form");
  const body: Record<string, unknown> = isForm
    ? Object.fromEntries(await req.formData().catch(() => new FormData()))
    : await req.json().catch(() => ({}));
  const name = clean(body.name ?? body.username, 24);
  let username = cleanUsername(body.name ?? body.username);
  const password = typeof body.password === "string" ? body.password : "";
  if (!name)
    return Response.json({ error: "Enter your name." }, { status: 400 });
  if (password.length < 4)
    return Response.json({ error: "Password or PIN needs at least 4 characters." }, { status: 400 });
  const nickname = name;
  const classCode = (clean(body.classCode, 24) || "OPEN").toUpperCase();
  const db = await ensureTables().catch(() => null);
  if (!db) return Response.json({ error: "Accounts need the online database. Guest play still works on this device." }, { status: 503 });
  if (username.length < 3) username = `player-${randomBytes(3).toString("hex")}`;
  const existing = await db`SELECT id FROM players WHERE username = ${username}`;
  if (existing.length) username = `${username.slice(0, 18)}-${randomBytes(2).toString("hex")}`;
  const id = randomUUID();
  try {
    await db`INSERT INTO players (id, nickname, class_code, token_hash, username, password_hash)
      VALUES (${id}, ${nickname}, ${classCode}, '', ${username}, ${hashPassword(password)})`;
  } catch {
    return Response.json({ error: "That username is taken. Try another one." }, { status: 409 });
  }
  const token = await createSession(db, id);
  if (isForm) return new Response(null, { status: 303,
    headers: { location: "/profile", "set-cookie": sessionCookie(token) } });
  return Response.json(
    { mode: "neon", playerId: id, username, nickname, classCode, shield: "#141310", results: {} },
    { headers: { "set-cookie": sessionCookie(token) } });
}
