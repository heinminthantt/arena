import { neon } from "@neondatabase/serverless";

export const hasDb = () => Boolean(process.env.DATABASE_URL);

let ready: Promise<void> | null = null;
export function sql() {
  if (!process.env.DATABASE_URL) return null;
  return neon(process.env.DATABASE_URL);
}
export async function ensureTables() {
  const db = sql();
  if (!db) return null;
  if (!ready) {
    ready = (async () => {
      await db`CREATE TABLE IF NOT EXISTS players (
        id TEXT PRIMARY KEY, nickname TEXT NOT NULL, class_code TEXT NOT NULL,
        token_hash TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
      await db`CREATE TABLE IF NOT EXISTS mission_results (
        player_id TEXT NOT NULL REFERENCES players(id), mission_id TEXT NOT NULL,
        best_score INT NOT NULL, stars INT NOT NULL, attempts INT NOT NULL DEFAULT 1,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (player_id, mission_id))`;
      await db`ALTER TABLE players ADD COLUMN IF NOT EXISTS username TEXT`;
      await db`ALTER TABLE players ADD COLUMN IF NOT EXISTS password_hash TEXT`;
      await db`ALTER TABLE players ADD COLUMN IF NOT EXISTS shield_color TEXT NOT NULL DEFAULT '#141310'`;
      await db`CREATE UNIQUE INDEX IF NOT EXISTS players_username_idx ON players (username) WHERE username IS NOT NULL`;
      await db`CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES players(id),
        expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
      await db`CREATE TABLE IF NOT EXISTS answer_events (
        id BIGSERIAL PRIMARY KEY, player_id TEXT, mission_id TEXT NOT NULL,
        question_index INT NOT NULL, correct BOOLEAN NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
    })();
  }
  await ready;
  return db;
}
export const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, max) : "";
