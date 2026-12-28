import { randomBytes, randomUUID } from "crypto";
import { clean, ensureTables } from "@/lib/db";
import { cleanUsername, hashPassword, isAdmin } from "@/lib/auth";

const deny = () => Response.json({ error: "Admin login required." }, { status: 401 });

export async function GET(req: Request) {
  if (!isAdmin(req)) return deny();
  const db = await ensureTables().catch(() => null);
  if (!db) return Response.json({ error: "No database connected." }, { status: 503 });
  const rows = await db`SELECT p.id, p.username, p.nickname, p.class_code AS "classCode",
      p.created_at AS "createdAt", COALESCE(SUM(r.best_score),0)::int AS points,
      COUNT(r.mission_id)::int AS missions
    FROM players p LEFT JOIN mission_results r ON r.player_id = p.id
    WHERE p.username IS NOT NULL GROUP BY p.id ORDER BY points DESC, p.created_at ASC LIMIT 500`;
  return Response.json({ accounts: rows });
}

/* One click create: empty body generates a username and PIN and returns
   them once so the admin can hand them to the student. */
export async function POST(req: Request) {
  if (!isAdmin(req)) return deny();
  const db = await ensureTables().catch(() => null);
  if (!db) return Response.json({ error: "No database connected." }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  let username = cleanUsername(body.username);
  let password = typeof body.password === "string" && body.password.length >= 4 ? body.password : "";
  if (!username) username = `player-${randomBytes(3).toString("hex")}`;
  if (!password) password = String(Math.floor(1000 + Math.random() * 9000));
  const nickname = clean(body.nickname, 24) || username;
  const classCode = (clean(body.classCode, 24) || "OPEN").toUpperCase();
  const existing = await db`SELECT id FROM players WHERE username = ${username}`;
  if (existing.length) return Response.json({ error: "That username is taken." }, { status: 409 });
  const id = randomUUID();
  await db`INSERT INTO players (id, nickname, class_code, token_hash, username, password_hash)
    VALUES (${id}, ${nickname}, ${classCode}, '', ${username}, ${hashPassword(password)})`;
  return Response.json({ account: { id, username, nickname, classCode, points: 0, missions: 0 }, password });
}

export async function DELETE(req: Request) {
  if (!isAdmin(req)) return deny();
  const db = await ensureTables().catch(() => null);
  if (!db) return Response.json({ error: "No database connected." }, { status: 503 });
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!id) return Response.json({ error: "Missing account id." }, { status: 400 });
  await db`DELETE FROM sessions WHERE player_id = ${id}`;
  await db`DELETE FROM mission_results WHERE player_id = ${id}`;
  await db`DELETE FROM answer_events WHERE player_id = ${id}`;
  const rows = await db`DELETE FROM players WHERE id = ${id} RETURNING id`;
  if (!rows.length) return Response.json({ error: "Account not found." }, { status: 404 });
  return Response.json({ ok: true, deleted: id });
}
