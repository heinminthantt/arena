import { cookies } from "next/headers";
import ArenaApp, { type InitialPlayer } from "@/components/ArenaApp";
import { SESSION_COOKIE, playerFromToken } from "@/lib/auth";
import type { Lang } from "@/lib/content";

/* Server wrapper for every routed page: reads the language cookie and
   the httpOnly session cookie server-side, so refresh/deep-link renders
   already know the language and the logged-in player. */
export default async function ArenaPage() {
  const store = await cookies();
  const lang = (store.get("arena_lang")?.value === "my" ? "my" : "en") as Lang;
  const token = store.get(SESSION_COOKIE)?.value ?? "";
  const p = token ? await playerFromToken(token).catch(() => null) : null;
  const initialPlayer: InitialPlayer | null = p
    ? { id: String(p.id), username: String(p.username ?? ""), nickname: String(p.nickname), classCode: String(p.classCode), shield: String(p.shield ?? "#141310") }
    : null;
  return <ArenaApp initialLang={lang} initialPlayer={initialPlayer} />;
}
