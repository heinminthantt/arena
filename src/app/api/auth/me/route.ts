import { ensureTables } from "@/lib/db";
import { playerFromRequest, playerResults } from "@/lib/auth";
export async function GET(req: Request) {
  const p = await playerFromRequest(req);
  if (!p) return Response.json({ player: null });
  const db = await ensureTables();
  return Response.json({ player: p, results: db ? await playerResults(db, p.id as string) : {} });
}
