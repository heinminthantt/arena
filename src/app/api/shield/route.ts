import { ensureTables } from "@/lib/db";
import { playerFromRequest } from "@/lib/auth";
import { cleanShield, shieldUnlockAt } from "@/lib/shield";

/* Save the logged-in player's shield colour on their account, so it
   syncs across devices and shows beside their name on the leaderboard.
   The server checks the colour is real and unlocked by their points. */
export async function POST(req: Request) {
  const p = await playerFromRequest(req);
  if (!p) return Response.json({ error: "not logged in" }, { status: 401 });
  const db = await ensureTables().catch(() => null);
  if (!db) return Response.json({ error: "no database" }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  const unlockAt = shieldUnlockAt(body.shield);
  if (unlockAt === null) return Response.json({ error: "Unknown shield colour." }, { status: 400 });
  const rows = await db`SELECT COALESCE(SUM(best_score),0)::int AS points
    FROM mission_results WHERE player_id = ${p.id}`;
  const points = Number(rows[0]?.points ?? 0);
  if (points < unlockAt)
    return Response.json({ error: `This shield unlocks at ${unlockAt.toLocaleString()} points.`, unlockAt, points }, { status: 403 });
  const shield = cleanShield(body.shield);
  await db`UPDATE players SET shield_color = ${shield} WHERE id = ${p.id}`;
  return Response.json({ ok: true, shield });
}
