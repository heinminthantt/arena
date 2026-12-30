"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CHAPTERS, MISSIONS, UI, type L, type Lang, type Mission } from "@/lib/content";
import { MAX_MISSION_SCORE, rankFor, runScore, starsFor } from "@/lib/scoring";
import { SHIELDS, cleanShield } from "@/lib/shield";
import ArenaQr from "@/components/ArenaQr";

type View = "home" | "journey" | "ranks" | "profile" | "play" | "presenter" | "review" | "admin" | "adminLogin" | "login" | "ai";
export interface InitialPlayer { id: string; username: string; nickname: string; classCode: string; shield: string }
const PATHS: Record<string, View> = { "/": "home", "/journey": "journey", "/ranks": "ranks", "/profile": "profile",
  "/login": "login", "/register": "login", "/review": "review", "/presenter": "presenter",
  "/admin": "admin", "/admin/login": "adminLogin", "/ai": "ai" };
interface Result { best: number; stars: number; attempts: number }
interface Ev { missionId: string; q: number; correct: boolean; ts: number }
interface Run { missionId: string; phase: "learn" | "quiz" | "result"; index: number; answers: (boolean | null)[]; picked: number | null; orders?: number[][] }

/* Random choice order for every attempt. Correct answers are spread
   across top, middle and bottom in a shuffled order, never always
   the middle, and the two wrong choices are shuffled too. The order
   is stored in the run, so refresh and language switch keep it. */
const shuffled = <T,>(items: T[]): T[] => {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const makeOrders = (m: Mission): number[][] => {
  const positions = shuffled([0, 1, 2]);
  return m.quiz.map((q, qi) => {
    const wrong = shuffled(q.options.map((_, i) => i).filter(i => i !== q.answer));
    const order: number[] = [];
    for (let slot = 0; slot < q.options.length; slot++)
      order.push(slot === positions[qi % positions.length] ? q.answer : wrong.shift() as number);
    return order;
  });
};
interface State {
  lang: Lang; nickname: string; username: string; classCode: string; playerId: string; token: string;
  shield: string; results: Record<string, Result>; events: Ev[]; run: Run | null; synced: boolean;
}
const KEY = "cybershield-arena-v2";
const fresh = (): State => ({ lang: "en", nickname: "", username: "", classCode: "", playerId: "", token: "", shield: "#141310", results: {}, events: [], run: null, synced: false });

function Shield({ color, size = 54 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path d="M24 3 42 9v13c0 11-7.5 19.5-18 23C13.5 41.5 6 33 6 22V9Z" fill={color} />
      <path d="m16.5 24.5 5.5 5.5L32 19" stroke="#f4f1ea" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* Abstract background decoration only: soft colour glows, a fading dot
   field, concentric arcs, diagonal hairlines and an outlined shield
   watermark. No scenery. Sits behind everything, never interactive. */
function Backdrop({ intensity }: { intensity: "strong" | "medium" | "subtle" }) {
  return (
    <div className={`backdrop backdrop-${intensity}`} aria-hidden="true">
      <div className="glow glow-lime" />
      <div className="glow glow-mint" />
      <div className="glow glow-sky" />
      <div className="glow glow-pink" />
      <div className="dots dots-a" />
      <div className="dots dots-b" />
      <div className="hatch" />
      <svg className="arcs" viewBox="0 0 400 400" fill="none">
        {[70, 120, 170, 220, 270, 320, 370].map(r => (
          <circle key={r} cx="400" cy="400" r={r} />
        ))}
      </svg>
      <svg className="shield-mark" viewBox="0 0 48 48" fill="none">
        <path d="M24 3 42 9v13c0 11-7.5 19.5-18 23C13.5 41.5 6 33 6 22V9Z" />
        <path className="shield-mark-inner" d="M24 9.5 36.5 13.6V22c0 7.6-5.1 13.7-12.5 16.6C16.6 35.7 11.5 29.6 11.5 22v-8.4Z" />
        <path className="shield-mark-check" d="m16.5 24.5 5.5 5.5L32 19" />
      </svg>
    </div>
  );
}

export default function ArenaApp({ initialLang = "en", initialPlayer = null }:
  { initialLang?: Lang; initialPlayer?: InitialPlayer | null }) {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const missionMatch = pathname.match(/^\/mission\/([^/]+)(?:\/(quiz|result))?\/?$/);
  const routeMissionId = missionMatch?.[1] ?? "";
  const routePhase = (missionMatch?.[2] ?? "learn") as Run["phase"];
  const view: View = missionMatch ? "play" : (PATHS[pathname] ?? "home");
  /* Server-render the full first screen instead of a heading-only
     loading state. Big touchscreens and slow networks then show the
     real page immediately; saved progress merges in after mount. */
  const [S, setS] = useState<State>(() => {
    const initial = { ...fresh(), lang: initialLang };
    if (initialPlayer) { initial.playerId = initialPlayer.id; initial.username = initialPlayer.username;
      initial.nickname = initialPlayer.nickname; initial.classCode = initialPlayer.classCode;
      initial.shield = cleanShield(initialPlayer.shield); initial.synced = true; }
    const routeMission = MISSIONS.find(m => m.id === routeMissionId);
    if (routeMission) initial.run = { missionId: routeMissionId, phase: routePhase, index: 0,
      answers: [null, null, null], picked: null,
      orders: routeMission.quiz.map(q => q.options.map((_, i) => i)) };
    return initial;
  });
  const [board, setBoard] = useState<{ nickname: string; classCode: string; shield?: string; points: number; stars: number; missions: number }[]>([]);
  const [boardMode, setBoardMode] = useState("local");
  const [boardScope, setBoardScope] = useState<"all" | "class">("all");
  const [nick, setNick] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register">("register");
  const [regName, setRegName] = useState(""); const [regClass, setRegClass] = useState("");
  const [password, setPassword] = useState(""); const [authMsg, setAuthMsg] = useState(""); const [busy, setBusy] = useState(false);
  const [adminPw, setAdminPw] = useState(""); const [adminMsg, setAdminMsg] = useState("");
  const [accounts, setAccounts] = useState<{ id: string; username: string; nickname: string; classCode: string; points: number; missions: number }[] | null>(null);
  const [created, setCreated] = useState("");
  const [aiMsgs, setAiMsgs] = useState<{ role: "you" | "ai"; text: string }[]>([]);
  const [aiInput, setAiInput] = useState(""); const [aiBusy, setAiBusy] = useState(false);
  const [explain, setExplain] = useState(""); const [explainBusy, setExplainBusy] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    let initial = { ...fresh(), lang: initialLang };
    try { const raw = localStorage.getItem(KEY); if (raw) initial = { ...fresh(), ...JSON.parse(raw) }; } catch { /* fresh */ }
    const cookieLang = document.cookie.match(/(?:^|; )arena_lang=(en|my)/)?.[1] as Lang | undefined;
    if (cookieLang) initial.lang = cookieLang;
    if (initialPlayer) { initial.playerId = initialPlayer.id; initial.username = initialPlayer.username;
      initial.nickname = initialPlayer.nickname; initial.classCode = initialPlayer.classCode; initial.shield = cleanShield(initialPlayer.shield); initial.synced = true; }
    if (routeMissionId && MISSIONS.some(m => m.id === routeMissionId)) {
      const routeMission = MISSIONS.find(m => m.id === routeMissionId) as Mission;
      if (!initial.run || initial.run.missionId !== routeMissionId)
        initial.run = { missionId: routeMissionId, phase: routePhase, index: 0, answers: [null, null, null], picked: null, orders: makeOrders(routeMission) };
      else {
        if (initial.run.phase !== routePhase && routePhase !== "result") initial.run.phase = routePhase;
        if (!initial.run.orders)
          initial.run.orders = initial.run.picked === null && initial.run.answers.every(a => a === null)
            ? makeOrders(routeMission)
            : routeMission.quiz.map(q => q.options.map((_, i) => i));
      }
    }
    loaded.current = true;
    setS(initial); // eslint-disable-line react-hooks/set-state-in-effect -- hydrating from localStorage once
    fetch("/api/auth/me").then(r => r.json()).then(async d => {
      if (!d.player) return;
      const sync = await fetch("/api/sync", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ results: initial.results, shield: initial.shield }) }).then(r => r.json()).catch(() => null);
      setS(prev => ({ ...prev, playerId: d.player.id, username: d.player.username ?? "", nickname: d.player.nickname,
        classCode: d.player.classCode, shield: cleanShield(sync?.shield ?? d.player.shield ?? prev.shield), synced: true, results: sync?.results ?? d.results ?? prev.results }));
    }).catch(() => {});
  }, []);
  useEffect(() => { if (S && loaded.current) { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* full */ } } }, [S]);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => {
    if (view !== "admin") return;
    fetch("/api/admin/accounts").then(r => r.json().then(d => ({ ok: r.ok, d })))
      .then(({ ok, d }) => { if (ok) setAccounts(d.accounts ?? []); else { setAdminMsg(d.error ?? "Could not load accounts."); setAccounts(null); } })
      .catch(() => setAccounts(null));
  }, [view]);

  const points = useMemo(() => Object.values(S.results).reduce((a, r) => a + r.best, 0), [S]);
  const doneCount = Object.keys(S.results).length;
  const totalStars = Object.values(S.results).reduce((a, r) => a + r.stars, 0);

  useEffect(() => {
    if (view !== "ranks") return;
    const load = () => fetch(boardScope === "class" && S.classCode
      ? `/api/leaderboard?classCode=${encodeURIComponent(S.classCode)}`
      : "/api/leaderboard")
      .then(r => r.json()).then(d => { setBoard(d.rows ?? []); setBoardMode(d.mode ?? "local"); })
      .catch(() => setBoardMode("local"));
    load();
    const timer = setInterval(load, 15000);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => { clearInterval(timer); window.removeEventListener("focus", onFocus); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, S?.classCode, boardScope]);

  const lang = S.lang;
  const t = (x: L) => x[lang];
  const mut = (fn: (d: State) => void) => setS(prev => { const n: State = JSON.parse(JSON.stringify(prev)); fn(n); return n; });
  const rank = rankFor(points);
  const nextMission = MISSIONS.find(m => !S.results[m.id]) ?? MISSIONS[MISSIONS.length - 1];
  const missionById = (id: string) => MISSIONS.find(m => m.id === id) ?? MISSIONS[0];

  const startMission = (m: Mission) => {
    mut(d => { d.run = { missionId: m.id, phase: "learn", index: 0, answers: [null, null, null], picked: null, orders: makeOrders(m) }; });
    router.push(`/mission/${m.id}`);
  };

  const finishRun = (m: Mission, answers: boolean[]) => {
    const score = runScore(answers);
    mut(d => {
      const prev = d.results[m.id];
      const best = Math.max(prev?.best ?? 0, score.total);
      d.results[m.id] = { best, stars: starsFor(best), attempts: (prev?.attempts ?? 0) + 1 };
      answers.forEach((c, i) => d.events.push({ missionId: m.id, q: i, correct: c, ts: Date.now() }));
      if (d.events.length > 600) d.events = d.events.slice(-600);
    });
    if (S.playerId) {
      fetch("/api/results", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ playerId: S.playerId, token: S.token, missionId: m.id, score: score.total, answers }) })
        .then(r => r.json()).then(d => { if (d.mode === "neon") mut(s => { s.synced = true; }); }).catch(() => {});
    }
    return score;
  };

  const applyAccount = async (d: { playerId: string; username: string; nickname: string; classCode: string; shield?: string; results?: Record<string, Result> }) => {
    const sync = await fetch("/api/sync", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ results: S.results, shield: S.shield }) }).then(r => r.json()).catch(() => null);
    mut(s => { s.playerId = d.playerId; s.username = d.username; s.nickname = d.nickname; s.classCode = d.classCode;
      s.shield = cleanShield(sync?.shield ?? d.shield ?? s.shield);
      s.token = ""; s.synced = true; if (sync?.results) s.results = sync.results; else if (d.results) s.results = d.results; });
  };
  const chooseShield = async (color: string) => {
    mut(d => { d.shield = color; });
    if (!S.username) return;
    const r = await fetch("/api/shield", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ shield: color }) }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (r?.ok && d.shield) mut(s => { s.shield = cleanShield(d.shield); });
  };
  const auth = async () => {
    setBusy(true); setAuthMsg("");
    try {
      const r = await fetch(authMode === "register" ? "/api/auth/register" : "/api/auth/login", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: nick, username: nick, password }) });
      const d = await r.json();
      if (!r.ok) { setAuthMsg(d.error ?? "Something went wrong. Try again."); return; }
      await applyAccount(d); setPassword(""); router.push("/profile"); router.refresh();
      setAuthMsg(lang === "en"
        ? (authMode === "register" ? `Account created. You are logged in as ${d.username}.` : `Logged in as ${d.username}. Your points now sync on every device.`)
        : (authMode === "register" ? `Account ဖွင့်ပြီးပြီ။ ${d.username} အနေနဲ့ login ဝင်ထားတယ်။` : `${d.username} အနေနဲ့ login ဝင်ပြီးပြီ။ Points တွေက စက်တိုင်းမှာ sync ဖြစ်နေမယ်။`));
    } catch { setAuthMsg(lang === "en" ? "No connection. Guest play still works." : "Connection မရှိဘူး။ Guest အနေနဲ့တော့ ကစားလို့ရသေးတယ်။"); }
    finally { setBusy(false); }
  };
  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    const langKeep = S.lang;
    setS({ ...fresh(), lang: langKeep }); setNick(""); setPassword(""); setAuthMsg(""); router.push("/");
  };
  const adminLogin = async () => {
    setAdminMsg("");
    const r = await fetch("/api/admin/login", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: adminPw }) }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) { setAdminMsg(d.error ?? "Admin login failed."); return; }
    setAdminPw(""); router.push("/admin");
  };
  const loadAccounts = async () => {
    const r = await fetch("/api/admin/accounts").catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) { setAdminMsg(d.error ?? "Could not load accounts."); setAccounts(null); return; }
    setAccounts(d.accounts ?? []);
  };
  const adminCreate = async () => {
    const r = await fetch("/api/admin/accounts", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) { setAdminMsg(d.error ?? "Create failed."); return; }
    setCreated(`${d.account.username} / PIN ${d.password}`);
    loadAccounts();
  };
  const adminResetPin = async (id: string, username: string) => {
    if (!window.confirm(`Reset PIN for ${username}? The old PIN will stop working.`)) return;
    const r = await fetch("/api/admin/accounts", { method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ id }) }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) { setAdminMsg(d.error ?? "PIN reset failed."); return; }
    setCreated(`${d.account.username} / PIN ${d.password}`);
    setAdminMsg("");
  };
  const adminDelete = async (id: string, username: string) => {
    if (!window.confirm(`Delete account ${username} and all its points?`)) return;
    const r = await fetch(`/api/admin/accounts?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { setAdminMsg("Delete failed."); return; }
    loadAccounts();
  };

  const aiFallback = lang === "en"
    ? "Shield AI is resting right now. The missions still work, and the explanation above is the important part. Try again in a little while."
    : "Shield AI အခု ခဏ အနားယူနေတယ်။ Mission တွေကတော့ ပုံမှန်အတိုင်း ကစားလို့ရတယ်၊ အပေါ်က ရှင်းပြချက်က အရေးကြီးဆုံးပဲ။ ခဏနေမှ ပြန်စမ်းကြည့်။";
  const askAi = async (question: string) => {
    const q = question.trim(); if (!q || aiBusy) return;
    setAiMsgs(prev => [...prev, { role: "you", text: q }]); setAiInput(""); setAiBusy(true);
    try {
      const r = await fetch("/api/ai", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode: "chat", question: q, lang }) });
      const d = await r.json().catch(() => ({}));
      setAiMsgs(prev => [...prev, { role: "ai", text: d.ok && d.text ? d.text : aiFallback }]);
    } catch { setAiMsgs(prev => [...prev, { role: "ai", text: aiFallback }]); }
    finally { setAiBusy(false); }
  };
  const explainAi = async (context: string) => {
    if (explainBusy) return;
    setExplainBusy(true); setExplain("");
    try {
      const r = await fetch("/api/ai", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode: "explain", question: "Explain why the correct answer is right.", context, lang }) });
      const d = await r.json().catch(() => ({}));
      setExplain(d.ok && d.text ? d.text : aiFallback);
    } catch { setExplain(aiFallback); }
    finally { setExplainBusy(false); }
  };
  const explainBlock = (context: string) => (
    <div style={{ marginTop: "1rem" }}>
      <button className="ghost" onClick={() => explainAi(context)} disabled={explainBusy}>
        {explainBusy ? "…" : lang === "en" ? "Explain with AI" : "AI ကို ရှင်းပြခိုင်း"}
      </button>
      {explain ? <p className="feedback" role="status"><b>Shield AI.</b> {explain}</p> : null}
    </div>
  );

  const dock = (
    <nav className="dock" aria-label="Main">
      {([["home", "/"], ["journey", "/journey"], ["ai", "/ai"], ["ranks", "/ranks"], ["profile", "/profile"]] as const).map(([v, href]) => (
        <Link key={v} href={href} className={view === v || (v === "journey" && view === "play") || (v === "profile" && (view === "login" || view === "admin" || view === "adminLogin")) ? "on" : ""}>
          {v === "ai" ? "Shield AI" : t(UI[v])}
        </Link>
      ))}
    </nav>
  );
  const topbar = (
    <header className="topbar">
      <span className="wordmark">CyberShield</span>
      <a className="langbtn" href={`/api/lang?lang=${lang === "en" ? "my" : "en"}&next=${encodeURIComponent(pathname)}`}
        onClick={e => { e.preventDefault(); const next = lang === "en" ? "my" : "en";
          document.cookie = `arena_lang=${next}; Path=/; SameSite=Lax; Max-Age=${60 * 60 * 24 * 365}`;
          mut(d => { d.lang = next; }); }} aria-label="Switch language">
        {lang === "en" ? "EN · မြန်မာ" : "မြန်မာ · EN"}
      </a>
    </header>
  );
  const stars = (n: number) => "★".repeat(n) + "☆".repeat(3 - n);
  const missionRow = (m: Mission, i: number) => {
    const r = S.results[m.id];
    const ch = CHAPTERS[m.chapter - 1];
    return (
      <Link key={m.id} className="row" href={`/mission/${m.id}`} onClick={() => mut(d => { d.run = { missionId: m.id, phase: "learn", index: 0, answers: [null, null, null], picked: null, orders: makeOrders(m) }; })}>
        <span className="num">{String(i + 1).padStart(2, "0")}</span>
        <span className="chip" style={{ background: ch.color }} />
        <span style={{ minWidth: 0 }}><b>{t(m.title)}</b><small>{r ? `${t(UI.complete)} · ${r.best} pts` : t(m.sub)}</small></span>
        <span className="stars">{r ? stars(r.stars) : "☆☆☆"}</span>
      </Link>
    );
  };

  let body: React.ReactNode = null;

  if (view === "home") {
    body = (
      <div className="fade">
        <div className="hero-wrap">
          <div>
            <h1 className="hero">{lang === "en" ? <>Learn.<br />Play.<br />Earn your<br /><em>shield.</em></> : <>သင်ယူ။<br />ကစား။<br />ကိုယ့်<em>ဒိုင်း</em>ကို<br />ရယူ။</>}</h1>
            <p className="lede">{t(UI.intro)}</p>
            <ArenaQr lang={lang} />
          </div>
          <div>
            <div className="stats">
              <div className="stat"><b>{points.toLocaleString()}</b><span>{t(UI.points)}</span></div>
              <div className="stat"><b>{rank.rank[lang]}</b><span>{t(UI.rank)}</span></div>
              <div className="stat"><b>{doneCount} / 12</b><span>{t(UI.missions)}</span></div>
            </div>
            <Link className="cta" href={S.run ? `/mission/${S.run.missionId}${S.run.phase === "learn" ? "" : "/" + S.run.phase}` : `/mission/${nextMission.id}`}
              onClick={() => { if (!S.run) mut(d => { d.run = { missionId: nextMission.id, phase: "learn", index: 0, answers: [null, null, null], picked: null, orders: makeOrders(nextMission) }; }); }}>
              <span>{t(UI.continue)} · {t(S.run ? missionById(S.run.missionId).title : nextMission.title)}</span><span aria-hidden="true">→</span>
            </Link>
            <p className="sub" style={{ marginTop: "1rem" }}>
              {rank.next ? `${(rank.next.at - points).toLocaleString()} ${t(UI.toNext)} ${rank.next[lang]}` : t(UI.maxRank)}
              {" · "}{S.synced ? t(UI.synced) : t(UI.savedDevice)}
            </p>
            <Link className="ghost" href="/ai" style={{ marginTop: ".4rem" }}>{lang === "en" ? "Ask Shield AI about scams" : "လိမ်နည်းတွေအကြောင်း Shield AI ကို မေးကြည့်"}</Link>
          </div>
        </div>
        <div className="grid2">
          {CHAPTERS.map(ch => (
            <section key={ch.id} className="chapter-section">
              <span className="ghost-num" aria-hidden="true">{String(ch.id).padStart(2, "0")}</span>
              <div className="chapter-head"><span className="chip" style={{ background: ch.color }} /><h2>{t(ch.title)}</h2></div>
              {MISSIONS.filter(m => m.chapter === ch.id).map(m => missionRow(m, MISSIONS.indexOf(m)))}
            </section>
          ))}
        </div>
      </div>
    );
  }

  if (view === "journey") {
    body = (
      <div className="fade">
        <h1 className="h-title">{t(UI.journey)}</h1>
        <p className="sub">{points.toLocaleString()} {t(UI.points)} · {totalStars} {t(UI.stars)} · {rank.rank[lang]}</p>
        <div className="grid2">
          {CHAPTERS.map(ch => (
            <section key={ch.id} className="chapter-section">
              <span className="ghost-num" aria-hidden="true">{String(ch.id).padStart(2, "0")}</span>
              <div className="chapter-head"><span className="chip" style={{ background: ch.color }} /><h2>{t(ch.title)}</h2></div>
              {MISSIONS.filter(m => m.chapter === ch.id).map(m => missionRow(m, MISSIONS.indexOf(m)))}
            </section>
          ))}
        </div>
        <div style={{ marginTop: "2rem", display: "flex", gap: ".8rem", flexWrap: "wrap" }}>
          <Link className="ghost" href="/review">{t(UI.mistakes)}</Link>
          <Link className="ghost" href="/presenter">{t(UI.presenter)}</Link>
        </div>
      </div>
    );
  }

  if (view === "play" && S.run) {
    const run = S.run; const m = missionById(run.missionId);
    const idx = MISSIONS.indexOf(m);
    const totalSteps = 6;
    const step = run.phase === "learn" ? run.index : run.phase === "quiz" ? 3 + run.index : 6;
    const head = (
      <>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", paddingTop: "1.6rem" }}>
          <span className="kicker">{t(UI.mission)} {String(idx + 1).padStart(2, "0")} · {run.phase === "learn" ? `${t(UI.learn)} ${run.index + 1} ${t(UI.of)} 3` : run.phase === "quiz" ? `${t(UI.quiz)} ${run.index + 1} ${t(UI.of)} 3` : t(UI.result)}</span>
          <span style={{ fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>★ {points.toLocaleString()}</span>
        </div>
        <div className="prog" role="progressbar" aria-valuenow={Math.round(step / totalSteps * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${step / totalSteps * 100}%` }} /></div>
      </>
    );
    if (run.phase === "learn") {
      const card = m.learn[run.index];
      body = (
        <div className="fade" key={`l${run.index}`}>
          {head}
          <p className="kicker">{t(card.kicker)} · {t(m.title)}</p>
          <h1 className="q" style={{ maxWidth: "22ch" }}>{t(card.title)}</h1>
          <p className="learn-body">{t(card.body)}</p>
          {card.example ? <div className="msg">{t(card.example)}</div> : null}
          <div className="sticky-cta">
            <button className="cta" onClick={() => { mut(d => { if (!d.run) return; if (d.run.index < 2) d.run.index += 1; else { d.run.phase = "quiz"; d.run.index = 0; } }); if (run.index >= 2) router.push(`/mission/${m.id}/quiz`); }}>
              <span>{run.index < 2 ? t(UI.next) : t(UI.startQuiz)}</span><span aria-hidden="true">→</span>
            </button>
            <button className="ghost" style={{ marginTop: ".8rem" }} onClick={() => mut(d => { if (d.run && d.run.index > 0) d.run.index -= 1; })} disabled={run.index === 0}>{t(UI.back)}</button>
          </div>
        </div>
      );
    } else if (run.phase === "quiz") {
      const q = m.quiz[run.index];
      const picked = run.picked;
      body = (
        <div className="fade" key={`q${run.index}`}>
          {head}
          <h1 className="q">{t(q.scenario)}</h1>
          {(run.orders?.[run.index] ?? q.options.map((_, i) => i)).map(i => { const o = q.options[i];
            const cls = picked === null ? "opt" : i === q.answer ? "opt sel" : i === picked ? "opt wrong" : "opt";
            return (
              <button key={i} className={cls} disabled={picked !== null}
                onClick={() => mut(d => { if (!d.run) return; d.run.picked = i; d.run.answers[d.run.index] = i === q.answer; })}>
                <i>{picked !== null && i === q.answer ? "✓" : picked === i ? "✕" : ""}</i><span>{t(o)}</span>
              </button>
            );
          })}
          {picked !== null ? (
            <>
              <p className="feedback"><b>{picked === q.answer ? `${t(UI.correct)} · +100` : t(UI.notQuite)}.</b> {t(q.why)}</p>
              {explainBlock(`Mission: ${m.title.en}. Scenario: ${q.scenario.en}. Correct answer: ${q.options[q.answer].en}. Student picked: ${q.options[picked].en}. Static explanation: ${q.why.en}`)}
              <div className="sticky-cta">
                <button className="cta" onClick={() => {
                  if (run.index < 2) mut(d => { if (d.run) { d.run.index += 1; d.run.picked = null; } });
                  else {
                    const answers = run.answers.map(a => a === true);
                    finishRun(m, answers);
                    mut(d => { if (d.run) { d.run.phase = "result"; d.run.picked = null; } }); router.push(`/mission/${m.id}/result`);
                  }
                }}><span>{run.index < 2 ? t(UI.nextQuestion) : t(UI.result)}</span><span aria-hidden="true">→</span></button>
              </div>
            </>
          ) : null}
        </div>
      );
    } else {
      const answers = run.answers.map(a => a === true);
      const score = runScore(answers);
      const best = S.results[m.id]?.best ?? score.total;
      const next = MISSIONS[idx + 1];
      body = (
        <div className="fade">
          {head}
          <div style={{ display: "flex", alignItems: "center", gap: "1.2rem" }}>
            <Shield color={S.shield} size={72} />
            <div><p className="kicker">{t(m.title)}</p><div className="stars" style={{ fontSize: "1.3rem" }}>{stars(starsFor(best))}</div></div>
          </div>
          <div className="big-points">+{score.total}</div>
          <p className="sub" style={{ marginBottom: ".4rem" }}>{t(UI.earned)}{score.perfect ? ` · ${t(UI.perfect)} +50` : ""}{score.combo ? ` · ${t(UI.combo)} +25` : ""}</p>
          <p className="sub">{t(UI.bestCounts)} ({best} / {MAX_MISSION_SCORE})</p>
          <p className="takeaway">{t(m.takeaway)}</p>
          <p className="tonight"><b>{t(UI.tonight)}.</b> {t(m.tonight)}</p>
          {explainBlock(`Mission: ${m.title.en}. Takeaway: ${m.takeaway.en}. Student scored ${score.total} of ${MAX_MISSION_SCORE}.`)}
          <div className="sticky-cta" style={{ display: "grid", gap: ".8rem" }}>
            {next ? <button className="cta lime" onClick={() => startMission(next)}><span>{t(UI.nextMission)} · {t(next.title)}</span><span aria-hidden="true">→</span></button> : null}
            <button className="ghost" onClick={() => startMission(m)}>{t(UI.replay)}</button>
            <Link className="ghost" href="/" onClick={() => mut(d => { d.run = null; })}>{t(UI.homeBtn)}</Link>
          </div>
        </div>
      );
    }
  }

  if (view === "ranks") {
    const rows = board.length ? board : [{ nickname: S.nickname || t(UI.guest), classCode: S.classCode || "-", shield: S.shield, points, stars: totalStars, missions: doneCount }];
    body = (
      <div className="fade">
        <h1 className="h-title">{t(UI.leaderboard)}</h1>
        <p className="sub">{boardMode === "neon" ? t(UI.synced) : t(UI.savedDevice)}{boardScope === "class" && S.classCode ? ` · ${S.classCode}` : ""}</p>
        <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", margin: "0 0 1.2rem" }}>
          <button type="button" className={boardScope === "all" ? "ghost on" : "ghost"} onClick={() => setBoardScope("all")}>{t(UI.allPlayers)}</button>
          <button type="button" className={boardScope === "class" ? "ghost on" : "ghost"} onClick={() => setBoardScope("class")} disabled={!S.classCode}>{t(UI.myClass)}{S.classCode ? ` · ${S.classCode}` : ""}</button>
        </div>
        <table className="board">
          <thead><tr><th>#</th><th>{t(UI.nickname)}</th><th>{t(UI.classCode)}</th><th>{t(UI.points)}</th><th>{t(UI.stars)}</th></tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={i}><td>{i + 1}</td><td><span style={{ display: "inline-flex", alignItems: "center", gap: ".55rem" }}><Shield color={cleanShield(r.shield)} size={26} /><b>{r.nickname}</b></span></td><td>{r.classCode}</td><td><b>{r.points.toLocaleString()}</b></td><td>{r.stars}</td></tr>
          ))}</tbody>
        </table>
        {!S.playerId ? <div style={{ marginTop: "1.6rem" }}><Link className="cta" href="/login"><span>{t(UI.joinTitle)}</span><span aria-hidden="true">→</span></Link></div> : null}
      </div>
    );
  }

  if (view === "profile" || view === "login") {
    body = (
      <div className="fade">
        <h1 className="h-title">{t(UI.profile)}</h1>
        <div className="stats">
          <div className="stat"><b>{points.toLocaleString()}</b><span>{t(UI.points)}</span></div>
          <div className="stat"><b>{rank.rank[lang]}</b><span>{t(UI.rank)}</span></div>
          <div className="stat"><b>{totalStars} ★</b><span>{t(UI.stars)}</span></div>
        </div>
        <div className="card">
          <div className="shield-row">
            <Shield color={S.shield} size={76} />
            <div>
              <b style={{ fontSize: "1.1rem" }}>{S.nickname || t(UI.guest)}</b>
              <p className="sub" style={{ margin: ".2rem 0 0" }}>{t(UI.shieldSub)}</p>
              <div style={{ display: "flex", gap: ".6rem", marginTop: ".8rem", flexWrap: "wrap" }}>
                {SHIELDS.map(s => (
                  <span key={s.color} style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", gap: ".3rem" }}>
                    <button type="button" className={`swatch ${S.shield === s.color ? "on" : ""}`} style={{ background: s.color }}
                      disabled={points < s.at} aria-pressed={S.shield === s.color}
                      aria-label={points < s.at ? `Shield colour, unlocks at ${s.at} points` : "Choose this shield colour"}
                      title={points < s.at ? `Unlocks at ${s.at.toLocaleString()} points` : "Choose this shield colour"}
                      onClick={() => chooseShield(s.color)} />
                    <small style={{ color: "var(--faint)", fontSize: ".72rem", fontWeight: 700 }}>
                      {points < s.at ? `${s.at.toLocaleString()} pts` : S.shield === s.color ? (lang === "en" ? "Current" : "အခုသုံး") : (lang === "en" ? "Open" : "ပွင့်ပြီ")}
                    </small>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
        <div className="card">
          <h2 style={{ margin: "0 0 .4rem", fontSize: "1.15rem" }}>
            {S.username ? (lang === "en" ? `Logged in as ${S.username}` : `${S.username} အနေနဲ့ ဝင်ထားတယ်`)
              : lang === "en" ? "Your account" : "ကိုယ့် account"}
          </h2>
          <p className="sub">{lang === "en"
            ? "Just your name and a PIN. One tap and your account is ready, points and leaderboard follow you on every device."
            : "နာမည်နဲ့ PIN ပဲ လိုတယ်။ တစ်ချက်နှိပ်လိုက်တာနဲ့ account ရပြီ။ Points နဲ့ leaderboard က စက်တိုင်းမှာ လိုက်လာမယ်။"}</p>
          {S.username ? (
            <>
              <p className="sub">{S.classCode} · {points.toLocaleString()} {t(UI.points)} · {t(UI.synced)}</p>
              <button className="cta" onClick={logout}><span>{lang === "en" ? "Log out" : "Logout ထွက်"}</span><span aria-hidden="true">→</span></button>
            </>
          ) : (
            <>
              <form method="post" action={authMode === "register" ? "/api/auth/register" : "/api/auth/login"}
                onSubmit={e => { e.preventDefault(); void auth(); }}>
              <label className="flabel" htmlFor="nick">{lang === "en" ? "Your name" : "ကိုယ့်နာမည်"}</label>
              <input id="nick" name="name" className="input" value={nick} placeholder={lang === "en" ? "e.g. Aung" : "ဥပမာ အောင်"} autoComplete="username" onChange={e => setNick(e.target.value)} maxLength={24} />
              <label className="flabel" htmlFor="pw">PIN</label>
              <input id="pw" name="password" className="input" type="password" inputMode="numeric" value={password} placeholder="e.g. 1234" autoComplete={authMode === "register" ? "new-password" : "current-password"} onChange={e => setPassword(e.target.value)} maxLength={64} />
              <button type="submit" className="cta" disabled={busy}>
                <span>{busy ? "…" : authMode === "register" ? (lang === "en" ? "Create account" : "Account ဖွင့်မယ်") : (lang === "en" ? "Log in" : "Login ဝင်")}</span><span aria-hidden="true">→</span>
              </button>
              </form>
              <button type="button" className="ghost" style={{ marginTop: ".8rem" }} onClick={() => setAuthMode(authMode === "register" ? "login" : "register")}>
                {authMode === "register"
                  ? (lang === "en" ? "Already have an account? Log in" : "Account ရှိပြီးသားလား? Login ဝင်")
                  : (lang === "en" ? "New here? Create account" : "အသစ်လား? Account ဖွင့်မယ်")}
              </button>
            </>
          )}
          {authMsg ? <p className="sub" style={{ marginTop: "1rem" }} role="status">{authMsg}</p> : null}
        </div>
        <div style={{ display: "flex", gap: ".8rem", flexWrap: "wrap" }}>
          <Link className="ghost" href="/review">{t(UI.mistakes)}</Link>
          <Link className="ghost" href="/presenter">{t(UI.presenter)}</Link>
          <Link className="ghost" href="/admin">Admin</Link>
          <button className="ghost" onClick={() => { if (window.confirm(t(UI.reset) + "?")) { const langKeep = S.lang; setS({ ...fresh(), lang: langKeep }); router.push("/"); } }}>{t(UI.reset)}</button>
        </div>
      </div>
    );
  }

  if (view === "review") {
    const missed = new Map<string, { m: Mission; q: number }>();
    S.events.filter(e => !e.correct).forEach(e => missed.set(`${e.missionId}:${e.q}`, { m: missionById(e.missionId), q: e.q }));
    const list = [...missed.values()];
    body = (
      <div className="fade">
        <h1 className="h-title">{t(UI.mistakes)}</h1>
        <p className="sub">{t(UI.reviewSub)}</p>
        {list.length === 0 ? <p className="learn-body">{t(UI.noMistakes)}</p> : list.map(({ m, q }) => (
          <div className="mistake" key={`${m.id}${q}`}>
            <span className="kicker">{t(m.title)}</span>
            <b>{t(m.quiz[q].scenario)}</b>
            <p>{t(m.quiz[q].why)}</p>
            <button className="ghost" style={{ marginTop: ".7rem" }} onClick={() => startMission(m)}>{t(UI.replay)}</button>
          </div>
        ))}
      </div>
    );
  }

  if (view === "presenter") {
    const counts = new Map<string, { m: Mission; q: number; wrong: number; total: number }>();
    S.events.forEach(e => {
      const k = `${e.missionId}:${e.q}`;
      const c = counts.get(k) ?? { m: missionById(e.missionId), q: e.q, wrong: 0, total: 0 };
      c.total += 1; if (!e.correct) c.wrong += 1; counts.set(k, c);
    });
    const top = [...counts.values()].sort((a, b) => b.wrong - a.wrong).slice(0, 8);
    const exportCsv = () => {
      const rows = [["mission", "question", "wrong", "total"], ...top.map(c => [c.m.id, String(c.q + 1), String(c.wrong), String(c.total)])];
      const blob = new Blob([rows.map(r => r.join(",")).join("\n")], { type: "text/csv" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "arena-presenter.csv"; a.click();
    };
    body = (
      <div className="fade">
        <h1 className="h-title">{t(UI.presenter)}</h1>
        <div className="stats">
          <div className="stat"><b>{points.toLocaleString()}</b><span>{t(UI.points)}</span></div>
          <div className="stat"><b>{doneCount} / 12</b><span>{t(UI.missions)}</span></div>
          <div className="stat"><b>{S.events.length}</b><span>{t(UI.quiz)}</span></div>
        </div>
        <h2 style={{ fontSize: "1.15rem" }}>{t(UI.mostMissed)}</h2>
        {top.length === 0 ? <p className="sub">{t(UI.noMistakes)}</p> : top.map(c => (
          <div className="mistake" key={`${c.m.id}${c.q}`}>
            <b>{t(c.m.title)} · Q{c.q + 1} · {c.wrong}/{c.total}</b>
            <p>{t(c.m.quiz[c.q].why)}</p>
          </div>
        ))}
        <div style={{ display: "flex", gap: ".8rem", flexWrap: "wrap", marginTop: "1.6rem" }}>
          <button className="ghost" onClick={exportCsv}>{t(UI.exportCsv)}</button>
          <button className="ghost" onClick={() => { if (window.confirm(t(UI.resetSession) + "?")) mut(d => { d.results = {}; d.events = []; d.run = null; }); }}>{t(UI.resetSession)}</button>
        </div>
      </div>
    );
  }

  if (view === "ai") {
    const suggestions = lang === "en"
      ? ["Someone asked for my KPay OTP. What do I do?", "How do I spot a fake online shop?", "A voice message sounds like my friend asking for money. Is it real?", "How do I make a strong password I can remember?"]
      : ["တစ်ယောက်က KPay OTP တောင်းနေတယ်။ ဘာလုပ်ရမလဲ?", "Online shop အတုကို ဘယ်လိုသိနိုင်မလဲ?", "သူငယ်ချင်း အသံနဲ့ ပိုက်ဆံ တောင်းတဲ့ voice message ရောက်လာတယ်။ အစစ်လား?", "မှတ်မိလွယ်ပြီး ခိုင်တဲ့ password ဘယ်လိုလုပ်ရမလဲ?"];
    body = (
      <div className="fade">
        <h1 className="h-title">Shield AI</h1>
        <p className="sub">{lang === "en"
          ? "Ask about scams, OTP safety, passwords, fake shops and deepfakes. Short, simple answers."
          : "လိမ်နည်းတွေ၊ OTP လုံခြုံရေး၊ password၊ ဆိုင်အတုနဲ့ deepfake အကြောင်း မေးကြည့်။ အဖြေကို တိုတိုရှင်းရှင်းပဲ ပေးမယ်။"}</p>
        <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", margin: "1.2rem 0" }}>
          {suggestions.map(q => <button key={q} className="ghost" onClick={() => askAi(q)} disabled={aiBusy}>{q}</button>)}
        </div>
        {aiMsgs.map((msg, i) => (
          <div key={i} className="msg" style={msg.role === "you" ? { borderLeftColor: "var(--ink)" } : undefined}>
            <div className="from">{msg.role === "you" ? (lang === "en" ? "You" : "ကိုယ်") : "Shield AI"}</div>
            {msg.text}
          </div>
        ))}
        {aiBusy ? <p className="sub" role="status">Shield AI…</p> : null}
        <label className="flabel" htmlFor="aiq">{lang === "en" ? "Your question" : "မေးချင်တာ"}</label>
        <input id="aiq" className="input" value={aiInput} maxLength={500}
          placeholder={lang === "en" ? "e.g. Is this QR code safe to scan?" : "ဥပမာ ဒီ QR code ကို scan လုပ်ရင် လုံခြုံလား?"}
          onChange={e => setAiInput(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") askAi(aiInput); }} />
        <button className="cta lime" onClick={() => askAi(aiInput)} disabled={aiBusy || !aiInput.trim()}>
          <span>{lang === "en" ? "Ask Shield AI" : "Shield AI ကို မေး"}</span><span aria-hidden="true">→</span>
        </button>
        <p className="sub" style={{ marginTop: "1.2rem" }}>{lang === "en"
          ? "Never type passwords, OTP codes, PINs or personal information here. Questions are sent to Google Gemini to generate answers, and on the free tier Google may use them to improve its products."
          : "Password၊ OTP၊ PIN နဲ့ ကိုယ်ရေးအချက်အလက်တွေကို ဒီမှာ လုံးဝ မရိုက်နဲ့။ မေးခွန်းတွေကို အဖြေထုတ်ဖို့ Google Gemini ဆီ ပို့တယ်။ Free tier မှာဆိုရင် Google က သူ့ product တွေ ပိုကောင်းလာဖို့ အဲဒါတွေကို သုံးနိုင်တယ်။"}</p>
      </div>
    );
  }

  if (view === "admin" || view === "adminLogin") {
    body = (
      <div className="fade">
        <h1 className="h-title">Admin</h1>
        {accounts === null ? (
          <div className="card">
            <p className="sub">Admin password only. Accounts, points and the leaderboard live in the online database.</p>
            <label className="flabel" htmlFor="adminpw">Admin password</label>
            <input id="adminpw" className="input" type="password" value={adminPw} autoComplete="current-password"
              onChange={e => setAdminPw(e.target.value)} onKeyDown={e => { if (e.key === "Enter") adminLogin(); }} />
            <button className="cta" onClick={adminLogin} disabled={!adminPw}><span>Log in as admin</span><span aria-hidden="true">→</span></button>
            {adminMsg ? <p className="sub" style={{ marginTop: "1rem" }} role="status">{adminMsg}</p> : null}
          </div>
        ) : (
          <>
            <p className="sub">{accounts.length} accounts. One click creates a ready account with a username and PIN to hand to a student.</p>
            <button className="cta lime" onClick={adminCreate}><span>Create account in one click</span><span aria-hidden="true">+</span></button>
            {created ? <p className="feedback" role="status"><b>Username / PIN:</b> {created} <span className="sub">(shown once, write it down. Forgotten? Reset PIN below.)</span></p> : null}
            {adminMsg ? <p className="sub" role="status">{adminMsg}</p> : null}
            <table className="board" style={{ marginTop: "1.4rem" }}>
              <thead><tr><th>Username</th><th>{t(UI.classCode)}</th><th>{t(UI.points)}</th><th></th></tr></thead>
              <tbody>{accounts.map(a => (
                <tr key={a.id}><td><b>{a.username}</b></td><td>{a.classCode}</td><td><b>{a.points.toLocaleString()}</b></td>
                  <td><div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap", justifyContent: "flex-end" }}>
                    <button className="ghost" onClick={() => adminResetPin(a.id, a.username)}>Reset PIN</button>
                    <button className="ghost danger" onClick={() => adminDelete(a.id, a.username)}>Delete</button>
                  </div></td></tr>
              ))}</tbody>
            </table>
            <div style={{ display: "flex", gap: ".8rem", flexWrap: "wrap", marginTop: "1.6rem" }}>
              <button className="ghost" onClick={loadAccounts}>Refresh</button>
              <button className="ghost" onClick={async () => { await fetch("/api/admin/login", { method: "DELETE" }).catch(() => {}); setAccounts(null); setCreated(""); router.push("/admin/login"); }}>Admin log out</button>
            </div>
          </>
        )}
      </div>
    );
  }

  const intensity = view === "home" || (view === "play" && S.run?.phase === "result")
    ? "strong"
    : view === "play" ? "subtle" : "medium";

  return (
    <main className="shell" data-lang={lang} data-view={view}>
      <Backdrop intensity={intensity} />
      <div className="content">
        {topbar}
        {view === "play" ? <div className="play-wrap">{body}</div> : body}
      </div>
      {dock}
    </main>
  );
}
