import { ADMIN_COOKIE, adminConfigured, adminCookie, checkAdminPassword, clearCookie, makeAdminToken } from "@/lib/auth";
export async function POST(req: Request) {
  if (!adminConfigured())
    return Response.json({ error: "Admin is not set up yet. Set ARENA_ADMIN_PASSWORD in Vercel environment variables, then redeploy." }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  if (!checkAdminPassword(typeof body.password === "string" ? body.password : ""))
    return Response.json({ error: "Wrong admin password." }, { status: 401 });
  return Response.json({ ok: true }, { headers: { "set-cookie": adminCookie(makeAdminToken()) } });
}
export async function DELETE() {
  return Response.json({ ok: true }, { headers: { "set-cookie": clearCookie(ADMIN_COOKIE) } });
}
