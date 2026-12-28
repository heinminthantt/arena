import { randomUUID } from "crypto";
import { clean, ensureTables } from "@/lib/db";
import { cleanUsername, createSession, hashPassword, playerResults, sessionCookie } from "@/lib/auth";
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const username = cleanUsername(body.username);
  const password = typeof body.password === "string" ? body.password : "";
  const nickname = clean(body.nickname, 24) || username;
  const classCode = (clean(body.classCode, 24) || "OPEN").toUpperCase();
  if (username.length < 3) return Response.json({ error: "Username needs at least 3 letters or numbers." }, { status: 400 });
  if (password.length < 4) return Response.json({ error: "Password or PIN needs at least 4 characters." }, { status: 400 });
  const db = await ensureTables().catch(() => null);
  if (!db) return Response.json({ error: "Accounts need the online database. Guest play still works on this device." }, { status: 503 });
  const existing = await db`SELECT id FROM players WHERE username = ${username}`;
  if (existing.length) return Response.json({ error: "That username is taken. Try another, or log in." }, { status: 409 });
  const id = randomUUID();
  await db`INSERT INTO players (id, nickname, class_code, token_hash, username, password_hash)
    VALUES (${id}, ${nickname}, ${classCode}, '', ${username}, ${hashPassword(password)})`;
  const token = await createSession(db, id);
  return Response.json(
    { mode: "neon", playerId: id, username, nickname, classCode, results: await playerResults(db, id) },
    { headers: { "set-cookie": sessionCookie(token) } });
}
