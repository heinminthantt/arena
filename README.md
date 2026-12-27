# CyberShield Arena v2

Non-AI learn -> quiz -> points site for the UCS Magway IT and Cyber Youth
Panel. 12 bilingual (EN/MY) missions, 4 chapters, Shield Points, stars,
ranks, mistake review, presenter stats, Neon leaderboard with full
offline/local fallback.

## Run locally

```bash
npm install
npm run build
npm run start   # or npm run dev
```

No env vars needed. Without `DATABASE_URL`, play, points, progress and
the local leaderboard work fully on device.

## Attach Neon on Vercel (later, when Min approves deploy)

1. Vercel project > Storage > Create Database > Neon (Singapore if offered).
2. Connect it to Production and Preview. This sets `DATABASE_URL`.
3. Redeploy. Tables (`players`, `mission_results`, `answer_events`)
   auto-create on first API call.
4. Check `/api/health` returns `{"ok":true,"db":"connected"}`.

## Design

Warm cream, ink, one lime accent, pastel chapter dots, Geist + MiSans
Myanmar, liquid-glass bottom dock. No scenery, no stickers, no marquee.
Responsive from 360px phones to 3840px 4K and large touch displays:
fluid type, stepped container widths, 72px+ targets at fair sizes.

Screenshots from verification are in `previews/`.
