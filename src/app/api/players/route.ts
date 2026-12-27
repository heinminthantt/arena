import { createHash, randomUUID, randomBytes } from "crypto";
import { clean, ensureTables } from "@/lib/db";
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const nickname = clean(body.nickname, 24) || "Player";
  const classCode = (clean(body.classCode, 24) || "OPEN").toUpperCase();
  const db = await ensureTables().catch(() => null);
  if (!db) return Response.json({ mode: "local", nickname, classCode });
  const id = randomUUID();
  const token = randomBytes(24).toString("hex");
  const hash = createHash("sha256").update(token).digest("hex");
  await db`INSERT INTO players (id, nickname, class_code, token_hash) VALUES (${id}, ${nickname}, ${classCode}, ${hash})`;
  return Response.json({ mode: "neon", playerId: id, token, nickname, classCode });
}
