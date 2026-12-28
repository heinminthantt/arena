import { ensureTables } from "@/lib/db";
import { SESSION_COOKIE, clearCookie, hashToken, readCookie } from "@/lib/auth";
export async function POST(req: Request) {
  const token = readCookie(req, SESSION_COOKIE);
  const db = await ensureTables().catch(() => null);
  if (db && token) await db`DELETE FROM sessions WHERE token_hash = ${hashToken(token)}`.catch(() => {});
  return Response.json({ ok: true }, { headers: { "set-cookie": clearCookie(SESSION_COOKIE) } });
}
