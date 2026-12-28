import { connection } from "next/server";
import { ensureTables, hasDb } from "@/lib/db";
export async function GET() {
  await connection();
  if (!hasDb()) return Response.json({ ok: true, db: "local" });
  try { await ensureTables(); return Response.json({ ok: true, db: "connected" }); }
  catch { return Response.json({ ok: false, db: "error" }, { status: 503 }); }
}
