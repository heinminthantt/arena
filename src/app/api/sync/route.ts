import { ensureTables } from "@/lib/db";
import { playerFromRequest, playerResults } from "@/lib/auth";
import { MAX_MISSION_SCORE, starsFor } from "@/lib/scoring";
import { cleanShield, shieldUnlockAt } from "@/lib/shield";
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
  /* Shield colour chosen on this device migrates to the account when
     it is a real colour unlocked by the merged points. */
  const unlockAt = shieldUnlockAt(body.shield);
  if (unlockAt !== null) {
    const rows = await db`SELECT COALESCE(SUM(best_score),0)::int AS points
      FROM mission_results WHERE player_id = ${p.id}`;
    if (Number(rows[0]?.points ?? 0) >= unlockAt)
      await db`UPDATE players SET shield_color = ${cleanShield(body.shield)} WHERE id = ${p.id}`;
  }
  const me = await db`SELECT shield_color AS shield FROM players WHERE id = ${p.id}`;
  return Response.json({ mode: "neon", shield: me[0]?.shield ?? cleanShield(body.shield),
    results: await playerResults(db, p.id as string) });
}
