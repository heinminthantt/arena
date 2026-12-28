import { createHash } from "crypto";
import { clean, ensureTables } from "@/lib/db";
import { playerFromRequest } from "@/lib/auth";
import { MAX_MISSION_SCORE, starsFor } from "@/lib/scoring";
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const db = await ensureTables().catch(() => null);
  if (!db) return Response.json({ mode: "local" });
  const sessionPlayer = await playerFromRequest(req);
  const playerId = sessionPlayer ? String(sessionPlayer.id) : clean(body.playerId, 64);
  const token = typeof body.token === "string" ? body.token : "";
  const missionId = clean(body.missionId, 48);
  const score = Math.max(0, Math.min(MAX_MISSION_SCORE, Math.round(Number(body.score) || 0)));
  if (!playerId || !missionId || (!token && !sessionPlayer)) return Response.json({ error: "bad request" }, { status: 400 });
  if (!sessionPlayer) {
    const hash = createHash("sha256").update(token).digest("hex");
    const rows = await db`SELECT id FROM players WHERE id = ${playerId} AND token_hash = ${hash}`;
    if (!rows.length) return Response.json({ error: "unknown player" }, { status: 401 });
  }
  await db`INSERT INTO mission_results (player_id, mission_id, best_score, stars, attempts)
    VALUES (${playerId}, ${missionId}, ${score}, ${starsFor(score)}, 1)
    ON CONFLICT (player_id, mission_id) DO UPDATE SET
      best_score = GREATEST(mission_results.best_score, EXCLUDED.best_score),
      stars = GREATEST(mission_results.stars, EXCLUDED.stars),
      attempts = mission_results.attempts + 1, updated_at = now()`;
  const answers: unknown[] = Array.isArray(body.answers) ? body.answers.slice(0, 10) : [];
  for (let i = 0; i < answers.length; i++) {
    await db`INSERT INTO answer_events (player_id, mission_id, question_index, correct)
      VALUES (${playerId}, ${missionId}, ${i}, ${answers[i] === true})`;
  }
  return Response.json({ mode: "neon", saved: true });
}
