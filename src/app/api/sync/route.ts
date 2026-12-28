import { ensureTables } from "@/lib/db";
import { playerFromRequest, playerResults } from "@/lib/auth";
import { MAX_MISSION_SCORE, starsFor } from "@/lib/scoring";
/* Merge this device's local best scores into the account (best wins,
   attempts not inflated), then return the server truth so every device
   converges on the same progress and leaderboard. */
export async function POST(req: Request) {
  const p = await playerFromRequest(req);
  if (!p) return Response.json({ error: "not logged in" }, { status: 401 });
  const db = await ensureTables().catch(() => null);
  if (!db) return Response.json({ error: "no database" }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  const local: Record<string, { best?: unknown; attempts?: unknown }> =
    body.results && typeof body.results === "object" ? body.results : {};
  for (const [missionId, r] of Object.entries(local).slice(0, 24)) {
    const score = Math.max(0, Math.min(MAX_MISSION_SCORE, Math.round(Number(r?.best) || 0)));
    if (!/^[a-z0-9-]{1,48}$/.test(missionId) || score <= 0) continue;
    await db`INSERT INTO mission_results (player_id, mission_id, best_score, stars, attempts)
      VALUES (${p.id}, ${missionId}, ${score}, ${starsFor(score)}, ${Math.max(1, Math.round(Number(r?.attempts) || 1))})
      ON CONFLICT (player_id, mission_id) DO UPDATE SET
        best_score = GREATEST(mission_results.best_score, EXCLUDED.best_score),
        stars = GREATEST(mission_results.stars, EXCLUDED.stars), updated_at = now()`;
  }
  return Response.json({ mode: "neon", results: await playerResults(db, p.id as string) });
}
