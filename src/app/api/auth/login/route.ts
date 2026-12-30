import { ensureTables } from "@/lib/db";
import { cleanUsername, createSession, playerResults, sessionCookie, verifyPassword } from "@/lib/auth";
export async function POST(req: Request) {
  const isForm = (req.headers.get("content-type") ?? "").includes("form");
  const body: Record<string, unknown> = isForm
    ? Object.fromEntries(await req.formData().catch(() => new FormData()))
    : await req.json().catch(() => ({}));
  const username = cleanUsername(body.username ?? body.name);
  const password = typeof body.password === "string" ? body.password : "";
  const db = await ensureTables().catch(() => null);
  if (!db) return Response.json({ error: "Accounts need the online database. Guest play still works on this device." }, { status: 503 });
  const rows = await db`SELECT id, nickname, username, class_code AS "classCode", shield_color AS shield, password_hash AS "passwordHash"
    FROM players WHERE username = ${username}`;
  const p = rows[0];
  if (!p || !verifyPassword(password, p.passwordHash as string | null))
    return Response.json({ error: "Wrong username or password." }, { status: 401 });
  const token = await createSession(db, p.id as string);
  if (isForm) return new Response(null, { status: 303,
    headers: { location: "/profile", "set-cookie": sessionCookie(token) } });
  return Response.json(
    { mode: "neon", playerId: p.id, username: p.username, nickname: p.nickname, classCode: p.classCode, shield: p.shield, results: await playerResults(db, p.id as string) },
    { headers: { "set-cookie": sessionCookie(token) } });
}
