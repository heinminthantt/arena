export const MAX_MISSION_SCORE = 425; // learn 50 + 3x100 + perfect 50 + combo 25
export const RANKS = [
  { at: 0, en: "Rookie", my: "အစပြုသူ" },
  { at: 500, en: "Guardian", my: "အစောင့်အရှောက်" },
  { at: 1500, en: "Defender", my: "ကာကွယ်သူ" },
  { at: 3000, en: "Cyber Hero", my: "Cyber Hero" },
  { at: 4500, en: "Shield Master", my: "Shield Master" },
] as const;

export function runScore(correct: boolean[]): { total: number; perfect: boolean; combo: boolean } {
  const hits = correct.filter(Boolean).length;
  const perfect = correct.length > 0 && hits === correct.length;
  const combo = correct.length >= 3 && correct.slice(-3).every(Boolean);
  return { total: 50 + hits * 100 + (perfect ? 50 : 0) + (combo ? 25 : 0), perfect, combo };
}
export function starsFor(score: number): number {
  if (score >= 400) return 3;
  if (score >= 300) return 2;
  if (score >= 150) return 1;
  return 0;
}
export function rankFor(points: number) {
  let idx = 0;
  RANKS.forEach((r, i) => { if (points >= r.at) idx = i; });
  return { index: idx, rank: RANKS[idx], next: RANKS[idx + 1] ?? null };
}
export function bestRun(prevBest: number, run: number): number {
  return Math.max(prevBest, Math.min(run, MAX_MISSION_SCORE));
}
