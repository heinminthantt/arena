import { NextRequest, NextResponse } from "next/server";

/* Language switch that works even before/without client JS hydration
   (old touchscreen browsers): set the cookie server-side, go back. */
export async function GET(req: NextRequest) {
  const lang = req.nextUrl.searchParams.get("lang") === "my" ? "my" : "en";
  const rawNext = req.nextUrl.searchParams.get("next") ?? "/";
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";
  const res = NextResponse.redirect(new URL(next, req.nextUrl.origin));
  res.cookies.set("arena_lang", lang, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  return res;
}
