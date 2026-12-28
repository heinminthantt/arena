import { connection } from "next/server";
import { clean, ensureTables } from "@/lib/db";
export async function GET(req: Request) {
  await connection();
  const db = await ensureTables().catch(() => null);
  if (!db) return Response.json({ mode: "local", rows: [] });
  const code = (clean(new URL(req.url).searchParams.get("classCode"), 24) || "").toUpperCase();
  const rows = code
    ? await db`SELECT p.id, p.username, p.nickname, p.class_code AS "classCode", p.shield_color AS shield,
        COALESCE(SUM(r.best_score),0)::int AS points, COALESCE(SUM(r.stars),0)::int AS stars,
        COUNT(r.mission_id)::int AS missions
        FROM players p LEFT JOIN mission_results r ON r.player_id = p.id
        WHERE p.username IS NOT NULL AND p.class_code = ${code} GROUP BY p.id ORDER BY points DESC, stars DESC, p.created_at ASC LIMIT 200`
    : await db`SELECT p.id, p.username, p.nickname, p.class_code AS "classCode", p.shield_color AS shield,
        COALESCE(SUM(r.best_score),0)::int AS points, COALESCE(SUM(r.stars),0)::int AS stars,
        COUNT(r.mission_id)::int AS missions
        FROM players p LEFT JOIN mission_results r ON r.player_id = p.id
        WHERE p.username IS NOT NULL GROUP BY p.id ORDER BY points DESC, stars DESC, p.created_at ASC LIMIT 200`;
  return Response.json({ mode: "neon", rows });
}
