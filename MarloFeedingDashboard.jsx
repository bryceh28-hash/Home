import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Sunrise,
  Sun,
  Sunset,
  Moon,
  Check,
  RotateCcw,
  DoorClosed,
  Timer,
  UtensilsCrossed,
  Cat,
  Sparkles,
  Heart,
  PartyPopper,
  Cloud,
  CloudOff,
  Copy,
  RefreshCw,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/*  Marlo's Weekly Feeding Dashboard 🐾                                */
/*  Single-file React component · Tailwind CSS · lucide-react icons    */
/*                                                                     */
/*  Shared mode: state lives in a free JSON "room" (jsonblob.com) so   */
/*  Ashley, Liv & the helper all see the same checkmarks. The room id  */
/*  rides in the URL (?room=…) — everyone uses the same link. If the   */
/*  network is unreachable the tracker still works on-device.          */
/* ------------------------------------------------------------------ */

const SLOTS = [
  { id: "morning", label: "Morning", time: "7:00 – 8:00 AM", Icon: Sunrise },
  { id: "midday", label: "Midday", time: "12:00 – 1:00 PM", Icon: Sun },
  { id: "evening", label: "Evening", time: "5:00 – 6:00 PM", Icon: Sunset },
  { id: "night", label: "Night", time: "9:00 – 10:00 PM", Icon: Moon },
];

const FEEDERS = {
  ashley: {
    name: "Ashley",
    emoji: "🎀",
    chip: "bg-[#FCE1EE] border-[#F2AECF] text-[#BE3D7F]",
    dot: "bg-[#F48FBE]",
    fill: "bg-[#FDEFF6]",
  },
  liv: {
    name: "Liv",
    emoji: "🫧",
    chip: "bg-[#DDF0FC] border-[#9FD4F0] text-[#2A79AE]",
    dot: "bg-[#7FC3EA]",
    fill: "bg-[#EEF7FD]",
  },
  helper: {
    name: "Helper",
    emoji: "🌿",
    chip: "bg-[#DFF5E7] border-[#A4E0BE] text-[#2E8F60]",
    dot: "bg-[#8CD9AF]",
    fill: "bg-[#EFFAF3]",
  },
};

// Day order matches JS Date.getDay(): 0 = Sunday … 6 = Saturday
const WEEK = [
  { name: "Sunday", short: "Sun", slots: { morning: "ashley", midday: "ashley", evening: "ashley", night: "ashley" } },
  { name: "Monday", short: "Mon", slots: { morning: "ashley", midday: "ashley", evening: "ashley", night: "ashley" } },
  { name: "Tuesday", short: "Tue", slots: { morning: "liv", midday: "liv", evening: "liv", night: "liv" } },
  { name: "Wednesday", short: "Wed", slots: { morning: "liv", midday: "liv", evening: "liv", night: "liv" } },
  { name: "Thursday", short: "Thu", slots: { morning: "liv", midday: "liv", evening: "liv", night: "liv" } },
  { name: "Friday", short: "Fri", slots: { morning: "ashley", midday: "ashley", evening: "ashley", night: "ashley" } },
  {
    name: "Saturday",
    short: "Sat",
    split: true,
    slots: { morning: "ashley", midday: "ashley", evening: "liv", night: "liv" },
  },
];

const STORAGE_KEY = "marlo-feeding-week-v2";
const ROOM_KEY = "marlo-feeding-room";
const ME_KEY = "marlo-feeding-me";
const TOTAL_MEALS = 7 * SLOTS.length;
const CLOUD_API =
  (typeof window !== "undefined" && window.__MARLO_CLOUD_API__) ||
  "https://jsonblob.com/api/jsonBlob";
const POLL_MS = 12000;

/* ---------- date helpers ---------- */

function weekKeyFor(date) {
  // Key the data to the week's Sunday so a new week starts fresh
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return d.toISOString().slice(0, 10);
}

function weekDates(date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - start.getDay());
  return WEEK.map((_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
}

/* ---------- shared-state helpers ----------
   State shape: { weekKey, resetAt, checks: { "dayIdx-slotId": { on, by, t } } }
   Every checkmark carries a timestamp; merging keeps the newest entry per
   slot, so three people can tap away at once without clobbering each other.
   "Reset Week" stamps resetAt and drops anything older than it.            */

function freshState(weekKey) {
  return { weekKey, resetAt: 0, checks: {} };
}

function normalizeState(s, weekKey) {
  return s && s.weekKey === weekKey && s.checks ? s : freshState(weekKey);
}

function mergeStates(a, b, weekKey) {
  a = normalizeState(a, weekKey);
  b = normalizeState(b, weekKey);
  const resetAt = Math.max(a.resetAt || 0, b.resetAt || 0);
  const checks = {};
  for (const src of [a.checks, b.checks]) {
    for (const [k, v] of Object.entries(src)) {
      if (!v || (v.t || 0) <= resetAt) continue;
      if (!checks[k] || (checks[k].t || 0) < (v.t || 0)) checks[k] = v;
    }
  }
  return { weekKey, resetAt, checks };
}

function statesEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function loadLocal(weekKey) {
  try {
    return normalizeState(JSON.parse(localStorage.getItem(STORAGE_KEY)), weekKey);
  } catch {
    return freshState(weekKey);
  }
}

function readStored(key) {
  try {
    return localStorage.getItem(key) || "";
  } catch {
    return "";
  }
}

function writeStored(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable — session still works */
  }
}

function roomFromUrl() {
  try {
    return new URLSearchParams(window.location.search).get("room") || "";
  } catch {
    return "";
  }
}

async function cloudFetch(url, opts = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    return await fetch(url, {
      ...opts,
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    });
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- tiny presentational bits ---------- */

function FeederChip({ id, size = "md", suffix, selected, onClick }) {
  const f = FEEDERS[id];
  const pad = size === "sm" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs";
  const cls = `inline-flex items-center gap-1 rounded-full border-2 font-bold ${pad} ${f.chip} ${
    selected ? "ring-2 ring-offset-1 ring-[#BE3D7F]" : ""
  }`;
  if (onClick) {
    return (
      <button onClick={onClick} aria-pressed={!!selected} className={`${cls} transition-transform hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BE3D7F]`}>
        <span aria-hidden="true">{f.emoji}</span>
        {f.name}
        {selected && <span className="opacity-70">· you</span>}
        {suffix && <span className="font-extrabold opacity-70">{suffix}</span>}
      </button>
    );
  }
  return (
    <span className={cls}>
      <span aria-hidden="true">{f.emoji}</span>
      {f.name}
      {suffix && <span className="font-extrabold opacity-70">{suffix}</span>}
    </span>
  );
}

function PawDots({ done }) {
  return (
    <div className="flex items-center justify-center gap-1" aria-hidden="true">
      {SLOTS.map((s, i) => (
        <span
          key={s.id}
          className={`h-2 w-2 rounded-full transition-all duration-300 ${
            i < done ? "scale-110 bg-[#F0A24B]" : "bg-[var(--line)]"
          }`}
        />
      ))}
    </div>
  );
}

/* ---------- main component ---------- */

export default function MarloFeedingDashboard() {
  const today = useMemo(() => new Date(), []);
  const weekKey = useMemo(() => weekKeyFor(today), [today]);
  const dates = useMemo(() => weekDates(today), [today]);
  const todayIdx = today.getDay();

  const [state, setState] = useState(() => loadLocal(weekKey));
  const [openDay, setOpenDay] = useState(todayIdx);
  const [resetArmed, setResetArmed] = useState(false);
  const [justPopped, setJustPopped] = useState(null);
  const [me, setMe] = useState(() => readStored(ME_KEY));
  const [room, setRoom] = useState(() => roomFromUrl() || readStored(ROOM_KEY));
  // cloud: connecting | synced | offline | expired
  const [cloud, setCloud] = useState("connecting");
  const [copied, setCopied] = useState(false);

  const resetTimer = useRef(null);
  const pushTimer = useRef(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const roomRef = useRef(room);
  roomRef.current = room;

  const checks = state.checks;

  /* ----- local persistence ----- */
  useEffect(() => {
    writeStored(STORAGE_KEY, JSON.stringify(state));
  }, [state]);

  /* ----- cloud sync engine ----- */

  const applyMerged = (merged) => {
    if (!statesEqual(merged, stateRef.current)) setState(merged);
  };

  const pushToCloud = async () => {
    const id = roomRef.current;
    if (!id) return;
    try {
      // read-merge-write so simultaneous taps from two phones both survive
      let remote = null;
      const res = await cloudFetch(`${CLOUD_API}/${id}`);
      if (res.status === 404) {
        setCloud("expired");
        return;
      }
      if (res.ok) remote = await res.json();
      const merged = mergeStates(stateRef.current, remote, weekKey);
      applyMerged(merged);
      const put = await cloudFetch(`${CLOUD_API}/${id}`, {
        method: "PUT",
        body: JSON.stringify(merged),
      });
      setCloud(put.ok ? "synced" : "offline");
    } catch {
      setCloud("offline");
    }
  };

  const queuePush = () => {
    clearTimeout(pushTimer.current);
    pushTimer.current = setTimeout(pushToCloud, 600);
  };

  const pullFromCloud = async () => {
    const id = roomRef.current;
    if (!id) return;
    try {
      const res = await cloudFetch(`${CLOUD_API}/${id}`);
      if (res.status === 404) {
        setCloud("expired");
        return;
      }
      if (!res.ok) throw new Error("bad status");
      const remote = await res.json();
      const merged = mergeStates(stateRef.current, remote, weekKey);
      applyMerged(merged);
      setCloud("synced");
      // our device had newer entries the room hasn't seen — publish them
      if (!statesEqual(merged, normalizeState(remote, weekKey))) queuePush();
    } catch {
      setCloud("offline");
    }
  };

  const createRoom = async () => {
    setCloud("connecting");
    try {
      const res = await cloudFetch(CLOUD_API, {
        method: "POST",
        body: JSON.stringify(stateRef.current),
      });
      const loc = res.headers.get("Location") || res.headers.get("location");
      if (!res.ok || !loc) throw new Error("no room id");
      const id = loc.split("/").filter(Boolean).pop();
      setRoom(id);
      roomRef.current = id;
      writeStored(ROOM_KEY, id);
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("room", id);
        window.history.replaceState(null, "", url.toString());
      } catch {
        /* history API unavailable — link can still be copied below */
      }
      setCloud("synced");
    } catch {
      setCloud("offline");
    }
  };

  // boot: join the room in the URL, or create one so the link is shareable
  useEffect(() => {
    if (roomRef.current) {
      writeStored(ROOM_KEY, roomRef.current);
      pullFromCloud();
    } else {
      createRoom();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // keep fresh: poll while visible + refresh the moment the tab wakes up
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      if (roomRef.current) pullFromCloud();
      else if (cloud === "offline") createRoom();
    };
    const iv = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", tick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloud]);

  /* ----- interactions ----- */

  const doneCount = Object.values(checks).filter((c) => c && c.on).length;
  const pct = Math.round((doneCount / TOTAL_MEALS) * 100);
  const dayDone = (i) => SLOTS.filter((s) => checks[`${i}-${s.id}`]?.on).length;

  const toggle = (dayIdx, slotId) => {
    const key = `${dayIdx}-${slotId}`;
    setState((s) => {
      const cur = s.checks[key];
      return {
        ...s,
        checks: {
          ...s.checks,
          // off-entries stay as tombstones so an un-check syncs too
          [key]: { on: !(cur && cur.on), by: me || "", t: Date.now() },
        },
      };
    });
    setJustPopped(key);
    queuePush();
  };

  const handleReset = () => {
    if (!resetArmed) {
      setResetArmed(true);
      clearTimeout(resetTimer.current);
      resetTimer.current = setTimeout(() => setResetArmed(false), 3000);
      return;
    }
    clearTimeout(resetTimer.current);
    setState({ weekKey, resetAt: Date.now(), checks: {} });
    setResetArmed(false);
    queuePush();
  };

  const pickMe = (id) => {
    const next = me === id ? "" : id;
    setMe(next);
    writeStored(ME_KEY, next);
  };

  const copyLink = async () => {
    const link = window.location.href;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link and send it to the crew:", link);
    }
  };

  const day = WEEK[openDay];
  const fmt = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });

  const todayBanner =
    todayIdx === 6
      ? "Ashley’s got the AM, Liv takes the PM — split-shift Saturday!"
      : `${FEEDERS[WEEK[todayIdx].slots.morning].name}’s on kitten duty today!`;

  const cloudBadge = {
    synced: { Icon: Cloud, cls: "border-[#A4E0BE] bg-[#DFF5E7] text-[#2E8F60]", label: "Synced — everyone sees this" },
    connecting: { Icon: RefreshCw, cls: "border-[var(--line)] bg-[var(--card)] text-[var(--sub)]", label: "Connecting…", spin: true },
    offline: { Icon: CloudOff, cls: "border-[var(--line)] bg-[var(--card)] text-[var(--sub)]", label: "Device-only (no connection)" },
    expired: { Icon: CloudOff, cls: "border-[#F5C6C6] bg-[#FFEDED] text-[#C4373C]", label: "Shared room expired" },
  }[cloud];

  return (
    <div className="marlo-app min-h-screen w-full pb-12 text-[var(--ink)]">
      {/* Component-scoped styles: fonts, theme tokens, paw pattern, animations */}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Baloo+2:wght@600;800&family=Nunito:wght@400;700&display=swap');

        .marlo-app {
          --bg: #FFF6EC;
          --card: #FFFFFF;
          --ink: #4A2B3A;
          --sub: #A07A8C;
          --line: #F3DFE3;
          --shadow: 0 6px 20px -6px rgba(190, 61, 127, .18);
          background-color: var(--bg);
          background-image:
            url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160' viewBox='0 0 160 160'%3E%3Cg fill='%23F48FBE' fill-opacity='0.16'%3E%3Cg transform='translate(28 30) rotate(-18)'%3E%3Cellipse cx='0' cy='8' rx='9' ry='7.5'/%3E%3Ccircle cx='-9' cy='-4' r='4'/%3E%3Ccircle cx='-3' cy='-8' r='4'/%3E%3Ccircle cx='4' cy='-8' r='4'/%3E%3Ccircle cx='10' cy='-4' r='4'/%3E%3C/g%3E%3Cg transform='translate(112 108) rotate(14)'%3E%3Cellipse cx='0' cy='8' rx='9' ry='7.5'/%3E%3Ccircle cx='-9' cy='-4' r='4'/%3E%3Ccircle cx='-3' cy='-8' r='4'/%3E%3Ccircle cx='4' cy='-8' r='4'/%3E%3Ccircle cx='10' cy='-4' r='4'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E");
          font-family: 'Nunito', ui-rounded, 'Hiragino Maru Gothic ProN', Quicksand, Comfortaa, system-ui, sans-serif;
        }
        @media (prefers-color-scheme: dark) {
          .marlo-app {
            --bg: #2B2436;
            --card: #383047;
            --ink: #F6E7EE;
            --sub: #C7ABBB;
            --line: #4C4160;
            --shadow: 0 6px 20px -6px rgba(0, 0, 0, .45);
          }
        }
        :root[data-theme="light"] .marlo-app {
          --bg: #FFF6EC; --card: #FFFFFF; --ink: #4A2B3A; --sub: #A07A8C;
          --line: #F3DFE3; --shadow: 0 6px 20px -6px rgba(190,61,127,.18);
        }
        :root[data-theme="dark"] .marlo-app {
          --bg: #2B2436; --card: #383047; --ink: #F6E7EE; --sub: #C7ABBB;
          --line: #4C4160; --shadow: 0 6px 20px -6px rgba(0,0,0,.45);
        }
        .font-display { font-family: 'Baloo 2', 'Nunito', ui-rounded, system-ui, sans-serif; }
        @keyframes marlo-pop {
          0% { transform: scale(.4) rotate(-20deg); }
          55% { transform: scale(1.35) rotate(8deg); }
          100% { transform: scale(1) rotate(0deg); }
        }
        .animate-marlo-pop { animation: marlo-pop .45s cubic-bezier(.34,1.56,.64,1) both; }
        @keyframes marlo-wiggle {
          0%,100% { transform: rotate(-6deg); } 50% { transform: rotate(-2deg); }
        }
        .marlo-photo { animation: marlo-wiggle 5s ease-in-out infinite; }
        @keyframes marlo-spin { to { transform: rotate(360deg); } }
        .marlo-spin { animation: marlo-spin 1.2s linear infinite; }
        @media (prefers-reduced-motion: reduce) {
          .animate-marlo-pop, .marlo-photo, .marlo-spin { animation: none; }
          .marlo-app * { transition-duration: 0.01ms !important; }
        }
      `}</style>

      <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
        {/* ---------- header ---------- */}
        <header className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
          <div className="marlo-photo relative shrink-0">
            <img
              src="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBUODAsLDBkSEw8VHhsgHx4bHR0hJTApISMtJB0dKjkqLTEzNjY2ICg7Pzo0PjA1NjP/2wBDAQkJCQwLDBgODhgzIh0iMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzP/wAARCAGkAaQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDuPKc8bqj8mTeQSMDrUjnyoyxbNUWu88rvakBcSQIdoxj1qNrq3D4aRSfQHNZwhuLiZ3mmKRjoqf1p626QBnjUe5xSGOi/4+v3ShI1JyMYq8sscr8dB2rLNzGDtB5NPjfc2d3tSbGaagZbLAAU0qrZwcNVAF0fbzjNSrs3ht5yKQFgwq+N7HAPbinNhfujA9MVBLcyEDaAAKh+1SbTzk9qdwsXnCyx/OAR71W3ryqAZHasy8uLm5bCHao7U+1EqEZIzSuFh0sazFg0SlT3PUGomj8pcHO0dBmp2OXJ5POeKR/mBUHnsaAIAVkABXFOSNARnkU6O1OwgninywKkOQcH1oAhd03kKvSop9rKBncTyfah7Q8PI7FT/dHWo2hkiOxBkE8knmkBPHFDtyw3e1W44VXBXCr6VnJGwcDdmrr3DxR5ZQw7UXCxLKsCNvc7ifSoZLWKeTcMAeoqjLebvmH5VEdTkiG0qFB7nrT5gsarRRxqFDfrT2KhU29cc1htdO6hsgnPFaFuZDGu5cZ70ajLI3Fhnle9JcyxRLuZsAdQKlY5jUCs++snu0MStgEcmhCMv/hJ42mKx2kpQfxGgeJo2lVFikaQ/wAI4qYaBOEEEV0kaA5wV5J96LLQoLC4aefE03qKTQXEkGp38qtJHFbQ4z8pyx+pq/b2EEMJJJZ2/izz+dTmQzKRgAelQElXwx4HalcdixFcXEJHmP5ij+I9a1YrkMuScr2INY0uqWqqI2Bzj7qjJNSW4umjMsUflx+j9aoDRmhVwdznFRrYRn5iu8dhUccyTAFuX9DVyONnjyXx7DtRcVio1gFRvK2r+tQQXSqTE4KsODnvV15fLBUMMmqUkSvJv25PtTeoDrq5SFPMYsB6KM1Qm16URYgtHk92yBWjDGZMqq7gOmR0pWKhfLaHPPLZqRmbY380rDzImQ/pWn5iEnqBRI8AQEDgdaqT3KEDyuQKTAttMqoWAzVYXhQ72TIqo888cBkzjd0Bqj/a0kSsSmVHUdqWrHoa39pFmJELBRxk8UC83E5kLE9qyoNUnvSHCr5SfwkU9ZGnuOCAAeOwpXA2EORu4OPWqOoTCNcA5duiipwNsQ25J/nUVntnnJkTcwPII6U0DNDSlTyAW+Ukc1JeNBbtvlcAUS8rtQBcDHFUryFJrRkkUEjrTQmNm1+wTC7+Mc8cVKby3MIbzVUn7uD1rkLjT47feYtxjPUMeAaqWk8x/dSqFSPhQGzxRZhc6251JbZfMlf5M9etRpHHcYnQMVbkEd6xiYpYBuk+XPIJrUtdctFjjtYQ7FeMquR+dDGaKwqF5XmipElEihjnn1FFK4G8WwrAjKnjFZtwJbRGkjjMgH8I61p3ILfd6e1UvNIcoFx7mtjMxhrE94rLb2xQg4PmHHNMSK7kB8+ZiD/Cp4q5MyxyfulU7my2BVryFkClTtwKTGZi6bGW3PLIVPUE1IogtiwiZgi9yc1ZuIuQgBwe9ZeoWcyQDySzhjgbRQBKdZQfO8coUfxFetQLr0U0gCo49yMVo6bp3kRA3iKxI6dcfhU8um2xO6MJnuMUtBlczO+x1J9xnrUo/fMNgOfTHSpY4xHghOelW7eLY24CgCiI/KJzwfQ0r2jTodpx7A9a1GgjmUl+TVdoPLGY24HagCklq0YwWpvkIhJGffmp2DyZzjNRi2dRln3UrASbh5PFVhFNMDvyAOnvTZGlDEAdD+FAuXCB2YbRSGOkDRRkbiMd6yXkcEvyc1ovP5w5OQeuKovD5jcBsdaNxMpf2i0UhCsSfQil+2XV0dsf3e4qc2YWQtt49cUiRCKT/YPXHaiwXHW9hcy/Oy/L6k1I2nl5N0jFtvYVoW00axk+YNo45PSpVuIVkUKVdDyxBoHqU7TT1V2cqevANWwrFwpU8flVgzJk7Bn0qJi7N6UxEbyOCFGNopjGU9ARUwj+fOMgdaHjkK542iiwESRtISGYj3qO8DQx7gcn1FWlIz9KeYt4wwG0nvQBzSNcyFjHuAPOTVmOOa7Gxs4A61rStFFneQAOg6VGl2CpEKDPqaLIBllpNtZN5pA3ep5NW5rmMjbC5OOy96qMZHI82YH/AGV4pEkSBjsUA/zoAle0Fy6OxMW3oR1NTsxhUqCT75qtHK7dXyTSySHG0kZPpSGOEoUq20MT69qc17HCmdpOewqBYBKMbiCKkFsgUo/zA+tAEBvLoqDCAiNzxU1vMtwNhPzd6iSzaJHVGIT60RhYkDIoB7mlYZPM0dv8uNw71WEYZtwxg84FWSVcbuCT1qI7VJAwtDEMubrywsRiUoRjaRVZ1jmiEZjAHSpXkUvyNxFOcxtwBz2xS2ApxQwW+Y4lKg9cVILMupKrjvV2G2RZAzEDHerEjKD8rDpQBViuYI1Ee8sR/dGcmmuJZWDJiNR0I6mmyRrE7SptX/ZJ4zTrY/aUJXPXBpjLqNM2AQBtHX1qCawkkUj7Sy5PJA61Mkki/KRwvBoaTJz2oEZF/arHaFBlznHPesT+z55xiKFmHTAH9a6ad/MI3gYH6Ubn8nMIH1zjNO4rHMrot35qxzJ5cZPzNuHSt5YrWyYQ2cZc9gFz+ZqU2JlRXnlJP91TgVeto1gx5SgDoc1LGint1MnmKJfZqK02dHbcXxRSuh6lxpW2nI2r6d6rSsHzgHFT2xWaEPJndjnPapGhjIJU4rYgzxbl3GBjNWvszFNvQipEKgYzkipBktjIApXAqmI8oMnHrQFaNgSVCdxVwbQPfvWdql9DaRFsq0mOFzQMcZCTsXoepPaqj31pExCmRyOvljOayrIy6vlri4VEU58tDj866ELDbWzPHGPlHQd6LAZ9zqLGEeUjRvg8SDmmw3MgUGS5ZSByKzmuJ7uVpFcuoPQD7tPVXJBZHHoxFKw0aKauiEhpGKHux5FOubojau9trcZHWsny41uNx5YdQelWbCbz70ljgRngdcik0Bt29q6RAvJvz0ply5gYDDY74FNkvGDbcjZ39aia5Aj3FuOnPemIidzc4UA7umPWqxhu1yp6DgLnpVuOdSp8rr600x7lJEhYjr25oAzhbSxyiYFueozxU0chGcjvU6DCY+81QMspOdvXoKACS6VVK9/SoI50X78MjEnggcVKqEnlRuqdcKMOOnQ0DKd07ThY41Az14q5bwRJFgLzUsMUlySYIdxHfoDWqbVI7cfdEg6gdKWg2mZnzhcKOPbrT0QhgzsT61IEYycnvT2CKcrkmmSIzjqinHvTWKjlzj2p4bIPIFVbu389cByGJ6igBJbpFOY1LVGJrmQ4xhMYPFVUuGtpDDdbSueHUfzrREsCqCXUE9s0XSHZlWW1Rsu2Wx6mqzu5Uqibcd6s3Go20I2b1LdduelZUuuWq7gRknjp0pOaW4cr6DZbwqfnJyKkjuolyxYtnoM9Ky572J+Ey3HUiqPnyB9wwEHJqXUihqDN6S7d26kKB0HFWILhY0G/OO3tXOHxDZq6jY5OOcDNTLrdu5HySbfUip9tDuP2cux10EwdQUYEVOxDqSTgDrXLf2tbS2xhXzkJHDLwRUdvZXtyci6lZCeS5OSKFNPYOVrc7BWV0Cq3GOaglhLjC4AHaorLT2tIxnc792zU+2QSE7cAetaEkcR2KU2Nu7HtUTrjPmBtp61YmYygbQF29SB1psF2Y2w2DH3zSGUZDHCWcE4IwBVeOdVcN82frWhfPDOdqxrj+Eio005Wj8x8qPQUaMWpG11uXADEnoF61YtYLqdeWMSD0OWNVRaKjjbK31Aq2Lp7bCyE7ezAUbDFexiV9zhnI/vGiK7EcqqqYAPWrEjtJBuVQzdqoJFnO/I57UbiLN3PJ5RdCCzmkt28q2/eNud/ToKphd820NuFWjbLjIcjj14pDIJ4JmgYw8kjpUlncK8axY27OGBFRzLMW8uFyvcuehpwiU43yMXHcUMDVDW7YUrioLuzZkJhkMZPQ5qux2ICpz71LBIZY3Vz09aV7BYzWhvkO03cZx7UVbfG7gAj1opDNNomnmSZC2M9B0NX/LO3B4Ipm/bgL0pZH3ZOcccVuzMhk5YBQQ3c1WFy0RZY1ZyDyKSSWRj8rHANVJL2aFzHHbNK55znAosMnu7qT7PvZvs6/wAWayNLifUr5rg7vs6Ngb+N30qwljqOrSMLpvJi4xHitQ2X2GDOS23pigLGLd6DI12r2UxhHcAVv29vMkSxySA4HUVmjU3MmDbT59VHFalndxyqMZD9weKTZXKx8doicKoBJ64pJ9kbhnwcdBipX3H2rK1Bp+kakp1LjnFBJS1a+MUWyGBWZ+xrISwvY089hICeSF9K17a0nmcSBGk/2nHAqa8nntrYoXBc9NopiILNLRoA8krM2fululTSpH/rRKNn90Gsq30ecx+a7ktnODUkEFm74kVllXrk8GptYdy5JqVlAu1XyP8AZGTmnJeRTgJE2ZD2FV2srSeQCAqDnnFXLXTbe2mDLnf3osFySPfHjIx65qVsNzuxxT28ppAHOTST+XG+ThVxnmgaKkitGdwOPQ1ZtrDzVWS5JMXUKT1qFJlmYMeVX7o7GnXV44j2rxnjjtWTd2aqIajqLwIUhGzHoMVn6Vqsk16Ynb5SDjJ5zWfqFzMFO8tsP4k1S0iZG1aIsxC5Py9aTlY1UNDrpbkwBVIy7dPWmiSXH71lReue+K5XVfFDW0geKENIp2oW54rBm1jUtVkJnlYRZ+4pwDUzrxiZqi2dnqXiC3sVPlusoUZ+U9axZvGVxcOEtbX5e7Mea5+XB+V859PSo/MMfyx5GK5Z4mV9DWNFdTXutb1KdWjMkaRn720dvSsj7S4kLs7cerUK28neSR2ANJNG0mOFVcdKxlUlLdmigkMW/nmlZYQVHdvWnFJQDvk5+tPaSG2jSJT+8bvUcbF5evHbNS5MqxLbiQAM5I+ppbmbzQFCnHTjvRI5jXnuPyqu92vl7VI3HuaE3shWvqOQJwHG1c9B3qZZYi5wCQOPaqyA7cuCPUk0pZeFTAXvSux2NaOdI1EhwAOwrTs9dlBHloMD+I1zSEufX3NW4g5AAznFbQqSIlBHead4ilZwJmUr6Yrp49moxgIAhI644ryy0aeNwSufau38PX9yxCSMPYV2U6j6nPOC6Gm+j3ozuQMpHVTWVFY3kNwVls3Zc/eFdzAxdVJ6UXMW9Tjr9K6FqjC9mcs1vlhmHj3HSo5oVVCzsQg7VoXzSQ5DenUVzl1fEvt3/L0we9S3YaVyRJBLKRCnyj+I0+9tmnjUM/fotY8V8ltcbgTj0zxWxbXSXA3Idw7c9KSmmU42JISIoggJ4HWm7hkggEe9MOBPjeKjeVVchmAApiHGIH7gxk1Qvi3mRxPIVjY8kVJNqyRz+UoBXHLelSMkVynBDKRRcLEwKlFCt0FKyYGTgn2rKRLmwldWcTW3VSfvL7e4rTiZbqIGNxtPcGk9BlWVJ2B2Sf8AARUFu063SrIWbHVfStNYSjAA5+lTnbEfn2g0BcYrRsuQdvtRUDSWzMSJkH0ailoBvW+94hvCg45xTGXanJYgd6mTCylCcAd6lYZTaqjB6GtzMzLZkuHkRMsEOG46Gpfs4MnKDA5B9KseQwB2EBs8imgN3H1oGSQFjnC/jUesXaWUSqw3ORk5q3a7WlAHRRyK4vXtTW4vZXDHbnCiokzalC7L8OoBpAVGDV+N43nViwBAIrmrSTI3Agn+VakJc4L8VKNpRNl7oqNijLHoewqWJG2b+Dn06VRUNwqDJI5OafHMYVdWOOfunvTuYyh2JbrzChEa9etZqWjlwz+vetFZd6deM9KS6KhDsfnHPtVqSMWildziKIrEu+TPSoU0V3H2iZyHP8GeKryuIpQZJVX3Jp02uQwx/wCtEmByBzUuSQ+VsmFxb2ICiLJ7lRmlluhMAULLxnNYravaEiVi4yeBtrOv/E/ljyomyTzyuKzlWjFXuXGlJ6HTm7trcGSYliB8uKzpNQOo3TSHP2cfdU9zXK/2hNezxxHjca2WuBDKkW3aqcDFc6xHPtsbKlynQp5oh3sOv3apXeoeSSWjyDxgVfsdU024g8uaYckZX0pdQ0i3vo91lcBn/unpWyemgtnqchqerxBgkQILD5vrTvDwLamrvjjLDjrxWVrWj6jZyPI8HydmU5xV/wAMqyW0zyNucKTweaxbfNqdLS5NDL1Da0hGGYg5H0qos7QgAcE1bMZAeRuHPb0qi6MZAD+dctR3kEdi7CN6ZJJY1FIqRkM5JJPAqRZCqc8ADCiq8ytJh8E4PBNZJh1Hq7jnaoJ7DsKdvLDBPNUXnER+Y8d6iNyJCNh6dTVcjYzRIiHXlqhXHnBugHQVUDsT8vQdRU0Qd2+YgChxsgJ75nlTCEDjrVOC2kRTLJjHar5AKYHT1qGR8rhuVHQCiMnawIoy7w4ckmmwGWSQnaSKvL+9wXUKgq2FCg4CgfSqdSytYdxsDlQF4U1uWcRmC5Kr6lqw7eMb9z9K6PSY98qrjilS+KxnU2Niy0pZCFL7v90V12j6RHD8+w5z1NRaRYooVgBg108IVVAFelCNjjnIdHHtAGOKnKBhSACnitkYszbu1d1+UBse1cVrGmElzENrZ5U16OapXdjFcIQyjJ7jrQ43HGVjxy5jkiYhhgimQ30kA6kD2rrdd8PTRMZIlMi917/hXI3UZiJAXB7gjBFck4uLOiLTLseoKxBYtu9c0sjiRs+ZkfWshJkJx90+lWYnG/I+7TjVvoxygXItPlmO5QMEd6sW9rcW7ZMigelS2925QCFF9yTTnN3Jll8tB/tLmt00zJ6FpEDrhzn1zUDWyQS74XaMnqB0NJCl05PmurL/ALK7as+SCpUjcD1yaBEKeaG3/bJD/s4AqSRPMtzubJ9zSJaxR5BLFT2JqCcQQ/IHOM/dx1oAo/ZWycHjPpRWmlvAyg+eRntRUj1OpjjVCTIcsf1oxwOdqg9fSh5QFBdeaiWcOCrL+Fb3IHXLi3heQDcepwetY8t+064QEe+a1iqt8pT5T1zVSTT7bOURufRqAQafczReaS4YbDjPUcV51qE0gmPzZIOa9FhtRC0g2sdykYPSvNNWgaK6lBGMscfnWNS52YazY621iZCd+zaCOnU1uWuvJKyg1xhTI61f0Wzmub3IYBEHJPSsYzd7HXUgrXPU9If7U4IUkn9BUXiFPLBKcbOrU3S9QtNOgOZFZjwSGFZ2q3r6iGEbYTOcHua2b0OSzuUYbyS6PkiQo+PlOaxL+81KNp4pLmYEdj3rXitDCBIRg9j6GnXKLNGDKN0meD7VxyckrXKstzkI/PvHBV2aTqMnrWjbxPdafKI+LqBwSufvDuKyvEiS6VOlxbnaA4YAHFdZoytcWUGsW0QeSQbpYiOHHQ1NKDvdjk9LlC6sLqG0hm2kpcoTGPUjrWZFHFfWmx1Imh6HvXqWs6KNT8IYsh5csA86HP6iuautGX+0rW/ijKpc2q+ZHjpJW06XYyjUONtZYkuPMViHU9DWmxa52sTjvzVHVdNay1RZFGUkY5/2TWksZEOcclcDNcqg4ysbNpq5jySSrOUiUnJ6g4xT21C4giAE7gD0Y1NcRNDbsdu52OABWJqGnagYlljy6DooPGfWt436DjZvUuPqt1fTpAZnx0Jz2rq9J06eCylMQJLITmvJxcXMMv3mD56V6v4HuLmSMRXWWSTg5PqK05WnqXVS5dDn5jliT1PaqjAAM7MABWjrMA03WLiBecsSPYZ6VjyxGT5XOB6VxVF7+pEdh6yhhuByO1RySMFK7sjtQWjiTav5Coky0mSPzpJdSipcxsygNwPTNPgQlwiLz3PYU+7iIIduSTgAU+Abcb+ntWvN7oFiNI40ZsFgOp9T7U+NCyb2XaT29KaZQ2FU/LTXmIUZ6HpWOrAbPcAHYoLY6gU1X/dl3yMdcVTnV1BkeQIh7VesrRrpEzlUPOWFacqSHoiKK53tkqQOwPWp4rxHd8/Nt7U8WyqWLLtQDAA+81NjtlkfasaxgchF5P1NS+VhcTexkDOcL2UV2OhqwEZC+lYtnYgyKx7DuK7HRbPey8dD6VpSi3K5jUlpY7XSUxbISvJrWSqNpHsQD0q6DivRicUtyUE04MaYGxTuPWqIJAcjNB5qPPrRvIPWncBk0KyKQRXD+JNDLMZtgYAdR1rvdwaqN7EksTI/Q0pJNFRlZnid/aPA54yOzDrVW3nO/aWI+tdlr2nGBmzyp6YrkZbYbj/Ce1cFWm07o6oyTRdgvZIpMYytbEV7EqDG6Rj/AAqM4rkYrl7aQB8sM10tndRSRh0/IVrQqKWhNSNjVWaVkwq7OO/amhbmNAwm3P3yOtOtzv8AmPQ9qdJNhgQMKv610mIxJ2YlXB3094iWUuvToaqTTRs/DHPt2qKSW8m/di4Cp2Crz+dKwFx57ZWw0kan0LCiqo0+3QYeJXbuxHWigDrJWJUjcNwpY5Agwy9f4qsm3jEnmDHNMlCucHAxWpJGw5+Y4BPFJvWB8luKbc20jqNuSvbb2quYlkXbIZA6njjg0AWmvlwAF5rlPGOlMziaFCd43nA6VuPHswwzwec9K0ri2FxFDcNkoE+YDvUyWljajLllc8Mv2e2UHBAB5rIk1i5j/dxSsiHqBXSeNtQgu790gULsONq9APSuHnU7x2JNc0KceY9WU2qd7HaaTqd1fkRwmKONMABhn6kn1ruNLwxKlg5xye2a5bT/AAy7NaXQZrd9qmaNOFc4rrra0NqhweCckCjZHJNpvQ03CBNhAI7iqT+WWKngHp7VJ87rgVHLENmW7d6wk7ko5nxJYNfWnkrnzQdy8da1vh68kTW2n3Ue1UU9f8+9XEtjJEx2gsASpz+lW/CAin1TEiYkVxtJ7U6V0yZvSx6VbWkcdsFUYQDG3Has99Ih3hscLwAK2oxsUjsarSuEZh2Nd19Dk6nn+u+HyrPKU3J6+grAW0LMABkV6THfQXstxbEfMhwR61jHSUhZzHyCTjjpWU4KWxrGbWhw09hjcWXjsBVWR2+zvHgKMEAAV240nzSSQfpWNf6OEJBBA/lWXI1saKR5lFoiRzAS7nbP4Zrv9PZNJtTOVOVHQetR2tukUpUqOD1rUvLOO502RQdvHWkr3NJTbOBvb2TUL+a6lGGc/lURwRnNJdA2++IEEk8VXRuQpzgda45Jt3Zoths4ZX+UZT1pYyCpyOavbFZe3sKrrFEkjPyW/SlzaAV52JIG3p61E+4Iyk4Y+lFyXQlh1PQUsSMIQ8g+Z60SsrjRVWaRHCAkgHitOKJnQM3J7CqAi/0hcjgd61oz5aDbnNFRrSwMjtrMXM3zgNg5IPat4QrDbhQAAB1qlpUDGbJ4B9e9a1zA8uFQFvfsKqCurmcmZXlLIST07VYtbNIn3KvJ/iNWrfT3MhJ6dhWlBp7M3IO0dMURp6kuRFZ2370dSTXa6VaGFAcDp3rO03SnLK7IQCeOOK6eCDYOldUI2MJyLMTfKDVgPUCr046VIMelaoxJN3NODcGoqXOD9aq4iQMcU4Pnr1pgINL06UxD92KjmwUNPPIqvMdqGmByGuyDa8ZwEYcZ7Vwk8EsM5VwdueOcjFdZ4nulguju6HqO1c5dqJYhJFIfl/hPcVzVVfQ3pmRdQZYFc4J4/wAKZb372MoPVSfmWtBlygzyTWTdqVkbcOnauR3i7o6FqrM7WG4LxK6Dhu4qbcpTZggn1rn9D1BTEISfnXsfSt6O5wd20E13QnzJM5pRs7Fd7FWPzMVFX7WOCFNxO44qBmEx3McY7CmBl347VbdyUWmVGYtuPPpRVU3IBwo4ooGbEN/cW98ILs/uWPysB09q1nRX/wBUfl7E1npANRQmUfQ0jW9/agR27oU7bskitSEyzHdSWzYmkATOCCahudXt4iRHG8jE9FXNU5NOd5BJdszP2GcCp3b7PF8oUBR1osMiX7Te/eYxRH+Eiuo05VexEJOQBjmuOg1eKaRlV9204Oa3NOvHE6qrDyz1zUsa0OO8U+DY1kmKQDLHergcj2ryvWtMlhm27WyTxxX1W0MdxDtkUMpHQ1zlz4Y0aN9/2KNnXJBbk1zyfK+ZHXCtePKzktLnA8O2UEu4vFEqkt14FWYiZdoPIHenalbxwsI4l289M1Uik8ohT1PJrmlMrc1EUK3ai6s5XhOw9apQyuZxjG01vS3tpY2hluJURFHJY9KI6iehl6PBJHdnzhlD14rUtLSGz1gXMRxjkD1rg9R+KOnWdwyWiCcD+IA4q/onxHsdTvo0ktzGGIU56c966YRUdzKWux7RFKJFXHpVa9Q5znimWTBVUA5XHH0q3crujrexzPc4q+iGn6r9qj6y8sO3FR/2mUmLMThjwD2q7rCsbgLjIwCK8t+ImsS2k1vpsMxheZCWKnoP/r1NjRM7a88eaBpcvl3Woxo3dApZh+HapjqdhrsCS6fKsytzuUY4r5xsZxb3v7+ESqflZW6j3B7EV6/8KGe7uLoFcQ7jsz9Oo/Gias7BF9TrzoyyjPyhvpWVqMUlvYzxFhuHftiu9TTo48sGJJ71zfii0U2UskYwwBBqXDQcZ62PHL6QRXDsfvHpmmW58xRniotUQm9YcEqefaoYpm8zaBwOlcMoaHatjaiwTzzjpVafkttB4PJp0MuO2TUkzeZCRwAKwWjBlByu0M+CRzj0qq16ZHIHRKkfEW7ux9azlhMSuzsFH1rphFPcpGhA/muGJwBWmkijliSOw9awLS5O9V4C+9a3mrhWHJFRVg0wOn0aMyODIRjGQorqUsTMoA4UelcxoD71Bzk5613liFKe9a0fhOaq7MgsdHxuZhjPQVuW2mRRgEKCfeprZVGMjmrygZroSOdtkcUCxjAAqYLSgU7tVogZzS5PpTyue1Jg0xXEHWlx3pMGjDdjQA6jBwcUwuV+8KXzAehpiFJIqCdt6Fc1Kz8VQuZsRknggVQHC+J0eW4KAg4/SuY+0mDdHKMBTgV0Op4kvncMc+3Oawb5TISrJuNc9WNzemyH7YqKNzZBPB9KZdFZ1EgHzLxkelQw2p+ZX6ZyKuQwheDg5GOtcVmdGhkRTLDcqdxTJ7V1kEkjxhs8kVz+pabG8ZYkKw7+lWvD2onBsrknzY1+Uk/eFdFF20ZFRcyujcjEmdrDAq2IkTDZ4xzmmhoyozwaV8OMKuR3rqOcgku4Q2Agb3FFH9nxk5DFc9qKWo7o3Ibn7LE0YcFh+VWItTiWPEzqXI4CnNc5fzzTTN9nUqo4UYrLtlumdt7DcDj61q0Qjp7vWw0uxB8q/wB4darG+ur1Gi8hSjcdcGkt1t2gWKfDOOcA9K1IkjC7o0GcdaAMRNJNp+8hckn7wPOK17KQxMrSSjg56VM6xMm5R8/esDWbtYmETEoSc8ccU9wWh6ZaXKy24ZXDYHJFUL6XJLbiBisTwbqcDxtamRixOQT6V01zbCVGUD7wxmuSrE3gzgb+43Xh9B1NZWqa3aafGWJVnxwo6k10HiezFhZny1LSvxwOa4/SvCM+rXYadZFRcZyK43B8x0RatqQ6Zrmo6pehbe0OwEbuOmatfECyvYdIilXc0KMGmQfxDpivRdO0C30uICGNR1wcc1ZltIb63e1uIg8bjBBFdFKKiyJyvsfM2uWNvbSwyWkvmxTRh8Y5XPY0yG5mt7CN2cq0bgxep9fwr1rVPg9HLMz6deeQCSdrDI+mKbpvwjjWYS6jdG4dOikfL+Vdm6SMOtz0Lwbraax4etpgT5iqobPXpXXs+Yhn0rkfDmiDSUKIAIwMACupJyoB9KCZIyL6FTMW4rx74h+GLvV9fjnikWLYuwFgeR14xXtdwqZ5rMn02G5mDtjcBjnmmgPC7P4dareTAzsojP8Ay0jTDH869Z8KaFB4ftEhiXB24POSPxrZGlsrdcqO9WPLEYHqKOUHIvxuCtYPiZCNOlIGQevvWvFKpHBrD8VyE6f5IZlD9cdxRbQhbnh+oKG1CReOWyaja3SOP5B8x75rTv8ASnjuZJNwx0wfas/aVYq2R6GvNqJqR6EXdEVrKxYr/dParzMTEFUD8azlYRS9AAf1q2JcjK9MVlNa3RTKhiVXc4JcnJZj1qEW+9nZgCvarDvGZRubHP51awoXgBR/Or52hnOyQOt0Co+XsK1GJEAWMHpyaW5A3KEGfeolkYjy89OuO9auTmkwR0Xh28LFUxhR1+tejafKWVSrYrzLRD5MwAHfnNeg2DttXbwKKPWxz1lqdfbvgdavo4zgHpWJbTBQoJ5rUikGCcj6V0o5mXVPpTumKiRsiphyKpEscBmnbKFp+apCGFcU3A61KRkUxlPY07CIyoYGoGiGcg4IqZsiqVxIV5VsGgBzhjkZzWHrU5gt3KnnBHPetB7wovJBrA1e8gnjMcgOMc4700BxN7eSiTd9nuASeTFyKoXuo3Bhzguo5w+Mj8q6Q2tuwJhnCj0zg1lXlkWUhpAVHfFYVIs2g+5nW18twhHAcds80PBdySAxhsdiKfaWkaOH2gZHatqB1TgD6Zrk5LvU6L9jGM8iw4lT5sfMW7isrKw3CzRno3A9Pautukili2SAFT0+tcRrMMulTiVAWtpGx64quR30CL7ne2kqXCI+e3ArTjcR8bciuJ8PaikkSru4Hqa6tb6NowqhmPtXVCXMjCceV2J5Hy5IwBRVcm4c5WNQO2aKszNtJYyxQKqsOxHJrLfT55JJgEEZzu3MOtVYjdPKWZixB4NdBBM0kW2UcgYrS9iTAsrqZJWhaMMinCyYzmt2OZzH5bW/ydnWn2umxwwnK7sk8EcVbcRpGAOpwMCjQepTAwvA+XNQS2yTSkyRK/HUjNXmCxpj36GoftES4RerccGi47EmkWMdveoyRbT2wK7mJVeMZBrn9MjSVVZWBcDnFdFblgAuM+9TLUChe6FbXsqySJuYepqe20uK3UKqAAcVpjn0FLjvUOKHzsqG0jK4KiohYxK5IHFXm6VE2e1HKhczKslsG6Ui2QxknHtVtFyadJgLzV3C5WEQQUySfHX0oe8hU4Zgvbmuf1y41L/W6eYiFH3XGQaTZUUT6leYGA2O9Vba/j8wbpACfeuHGs6hcQ3LajGsMiH5TGTg+2D3qHTRPqGoLIZX+zxkZAbhjSVzVw0uetbl8sMDweapXbEDp9KqLehtoCkjGAKtSt5sY4xWiZztEUBIIGar6z5bwYkYfKOPap9uxM5rMuIVnBUngHmk2CPPNUtZJbhmUZjBzn1NZMiIch8BvYdK67VrfDFEQhf51x9/5tu2xQXJ6+grirw6nVTl0KEyRbt2/J/lQpAHXJqpKpjVnY5Y80y2uSWA29Op9Kw5G1dHQiaWIBxIxAIpROpHyndUOoOjRbNx3nnisz7Q6R7V49K0hTc4jubbAPHknFZ5k8mcqRheu6prK4M0ZU/e7mqd8jA48zjPSnTjaTixHQ6JL506nkCvQLSbagrzrw8rBE+bd/Su3tptqDFOmkm7GFV3Z08MuVGG6VqW827GTXMQTEAHNattMW+6enauhHOzqIn8wZGRjvVpBzWbZuWQZGD3rUjxirRDJAKdxSZwKXNWiRce9MclRTt/rS8NTAqSnKE5xVCRh0PIrRnj3AgVz9/utwckiiwFLUm2KSucd8VwWqhxKZI7mRD6FuK6e7vlcFSSa5rVSGRipDcUrjS1MRdcu4Zgspjde52VONUW6fZGO/rXM3F0IboK8bockYJ4q1pLpcagCgIIJ49q5ptnRFI6BmlSYKF4btVS7vryOX9zGzRp94itNSoG4DJq1a+UhcSgKT2rB2ZrczbTUzLEPOXbnjn17VFfFXgeOdQ1vJ8rZ7H1roZrKGeBo/LBVxzxXJarI+nTrbz5aF/lDkUNPoJaswbeOXTNSC7mMO7r/eFekadPGYkZE/CvO7ucxXawTLmMcxsOtdnpdw6WysuMH1reDbd2KstjpPP9eKKqCMTqHZXzjtRW1jnNBenyAA1L9pDjYQVI7mqhuI4MqXAYdajlvI5I+QcDmrEdPa3SC0w7DOODWfc3gLfKSDnisEalc7GTZkDofQVpRRM8UYmPLjIc/wANAEV3HPDLvW53A8suc1esXgmBcqPOXGQKrXMEcLFVUsCPvevvV3SbGzupEVhIkwPD+vtRYLnYaTCrxhlQKTzx3rdSLaOKr2EGyMdOB6VfxSEQkYNJuqV0yKrNkGhoQrtmo8j14prZ6UzB7UWAsBlGMGmTONvHNR4OMHpTSrD3ppBczrguzE5RQPX1rNubkIME5HoK1LuEsucZrkdVkmSQxxxsSe+OBSUdTRM5/wAXXEC6e5ZQpPTBwTmpNCkhi0uKO3ZVTGRtOearXmmS3TZuPm7c9hT7LRJoJFS3O32qmi+ZctjpLRpHdAXfGeMVvIrnHP4nvVGxtPs8QU/e7mtREYAcUjFszr+WVFIAwPWoLVg5GT1q5eEAkOCfwqG1RDJlRz9KlrUpPQg1OyikjO4DkZzXnmt2DhyIE3AdWJ4r0zU7d5bfaG4FcDrEjwLsZ+M9KiotNSoPU4i4gKthsmqTusbYC4Fb84WUnYoPsa5++tLhpwSVC56CuSKV7dDrjIYz5UkD5j39KpBWkzhMAcZPU1oJA2ORU0Fm5wCevWrU1Et2M+yVxLjaQp6+9WL2zyNwIBx1rQWx8qTJY/SluLZnUAGodR890TzIk0OExBcNkV18Y3Q8Gub063aKIZOa6C0fYmMcGqp3u2zCoXreUgYLZIrYspfm56msNHXcABWrYvtYBuh6Gt4mTOysCzoMYrVjzWLYEIBntWvE+QPfpW6Rkyzt546U7YKahzTxzTEJtBpdvFKT6U7igCB1NYWsophbcRn3roWIzWPrFsJoC68OPSmCPM9TZkJaJgfVfauQ1OaaRGHzDHp3rudTtZNx3AMB0I61yeoosZIbIJ9qymtC4nFXMzySfOS2DjLdq1vDSkNLnks2M+1Vrq3BkLH14rX0aApFlfvsevoKwlL3bHRE0Z58TxRx8jPJqgb+T7TdliSCMZ7DHpWqbJm+6RgL1681Jb6MjxjcMhvvZ71zcrZpzJFfQ/Ef2pltnOG6IfXFWNbsV1PTpEZvnT5lJ7GqF/4YexMdzZA4D5Kjt7iobTVXlkKynlW2sK0fuPQTs9Ucs0hmlW3uPlmgbaGI616PpEEAihZlJwBxniuO1KzSfUVlUbX7epFdzpCFLSMNlnA5JHWt4NS1RFR6K5sG7QcbaKxbzUJ47gpEh2geneitbGNy9qVizyb7Vlkbd8yjtTYrRym6TII4rWBkViTGAo9O9VbyKaeI+WCo9q2Mye3MQjGQP8ank3Om5BnHb0rLt4FtItxcu2cc1fgu2Zvm2qDxxUDJIpJFTZJGArcBuuK3dCiRJQXXJHRgueazYbczsDGpYk9K7TStNMcas45HOO1NILmtbgCMYz+NSZ5po4opCJOopjKD1FKCaQ5NCAqvEdx2jgd6jKkCrpFRsgA6UxFMk9MUm/Hap2jqB0xRYBpZSOe9U5rOGUEFRzVmROeM1DLlFyATTC5mTadEHULGCB601LOOJi6JlieT61pOy7MkH8qbGElUFQyj/aGKAuVooieo5Jq2qgVIIwKZI4XjFICpeIW4Vc1HaIu7ldp71YYhvvA+2KEVUXdzQxoh1BQLckcjHNecayIjvacjHYDtXoGoyqbVxu2+9eXazeqkmCCwJxwOlZVXaJpTRit94hAQB3qtcQBkBYkN2rTOfLBwACOKpMGdvlUsRXAzpTsVIYJDIoI4NbMVkuwYx71FbW0yyBnAx2HpWwEAjGaunHqyZzuUPsWeeKryWxU8jIrUfPamEqRggGteVEJsqQ5QfKBnuKtLJjk1FtCHHANRSyYyP1pWBs01nBAYVfsLj96AT9K5WG+CSGNzgHoav2175coJYY9zWidiWj06yk84DB7VtQfdUfyriNJ1VRKq5rtbWVJANvpmulMxZejznpxUwFQLk1OuO5oJuApQhPel3KRj9aeu3HXFAFaUMB1rIuZ5F3ByAvTpXQMgZTmud1aK4WTCR/Ked2aJbFR3Oav49sjEDKt1BNcpqlmJd3yH2rqbyCZGLyHaPc1h3coxwCc9xWd+5rynCX9qEkwobNXrFSiIp27iO1aN9aCYnJ2iqtnCBdBzwEOAvqawmi0a0kkVla75CM8cZ5JqJtdt4iLcsN4GTx0rO1ZpJ5FJUsqH7o71jpo+pz2887IPMduDu5FR6Git1O6tNTg1CIpGwOB681xPiO3/ALO1F7hAQkp5A7EUlnNJpd7CzZUqu1ge4rS1949QsBJE2Rnk46U4u+jC1ndHO2Usl9qMJB4jORz2r06xWPygVPOOleX6Esi3+1QTjuBXpWmQXEjAAKEA5PetYKzsiKrTZe47xqfqKKuCEAYPJorUyFuL6NPkKkgd+lUv7WQMyCLK/wB7Oa1bkxiHZ5atx96sA2jtK5iUcdjWlrozLTSLImQPwpLSG4mmCiMnntUVrBO0wR1PXj0rvfDmiyxSu08asmAVZTn60gbNHRtHjgjD4JB5w3UGt9UCjA6UqKEUADAp4pgREYpuKkYZplSwE5BpaT60Z5oGOA4pCM06nAZoEQbKiePNXNtRuMA0xWKMsfTAqB1c/MAD7VdcjGDURxjilcCoGwfu4p42vSsMHK1XckGmBJJhaqSglic8CntIW71XdyvUc0wHtkAMD7GmySARkDljUZk461VnuAgNIZQ1aYG2fDYYe9eY6yziVtoyc9a7jUZvMLgjg9a5S6t0kbjJGaxqe8rGtN2M61SS4UBwQB0q6lqsfbJPWpoYUhXpgUksgB9BWUYWRcpXGZ2jpSmYgdcVA0w45qGW5UDrzQItmX5Tk1DLMrD0NZz365K1Xa8xHvJyueaVxmhNcgKMtyOlZF1qgQlWbj1zVTUdTCELnhhmuYmneSVmyea0hTciW7Gtdax8+F5I7g1KuuM8RO07l5zXPVIj7UYetbOjGxKqano2la8s00SRSYLR5+h9K9N0PxBG6pFK4EnTp1r5yt7uS2mSWNiCtdzpOv8AnInmDy2OOfehJxJkr6o+hre4Eigg9qtBg4rznRfE4jijhnYfKQMjrXf2UqzwLIOh5qzMtBCRTANmTg1OrACmvhxnJFIBgkOKSa3juYjG/Q9aiZ2j70xLsk5IA+lF7FI5vVNDEUrMZ2VD0yuRXK6jbGN9qDI9RXp8kkU6bZFDA+orkNTtEtrxlYfu25Ge1ZSiaxfQ89v3aMlB6Vn2s5eYhm4Sup1vScwtLCO3NcPIJIHKKpBbgk96xaLW51NpAt1KNh+UDn3roY9NhEexjjjjFc/oUsdvYq0nDAc89TUtx4gJnMaHDFTsApLRXG0QeIvDyzxu6D95tJRh/KuG0q/nhll02dSU5HI5U13j+IYfPWORTsWMAt2yOprL1fRo726j1KABTIAHCngjs1Vo07DTaWo3SNNSJi0QGW9a7myhWKJcMA2OaxdJhhEYWMhiOCRW0V+Tg4bsK2jHQwe5bDJ6ZoqupYDDHminYCqssyooMZOahmnmEu1IGUeo5rQYMHLbuKZct5UIcI2R7VpYkt6FGs8y71Oc9K9Ks4xHEBjFcN4bRpsylgm44Cgcmu6jf5QKVxdSyKeBxUKt61MhBHWlcBjCojnNTPxUJoYBR0pM0ZpAAOTjNWEAxVdetTrQMUmoJmOMCpT0qCZhg460CKrtk7fbrVV2YNip5HUDHeomx1b0piGOzgA4yKgckAkc+1SlyOnSoZCVUkDPtTQFdpQ4IxgjrVeSQKeScVNKyNyDzVSU/KfemAx5wOjD6VRupVKkA0TEA/4VWZlPXipbGULmIMeay5YkU+laV44jBxyK56+vhGh2yLn0NKw0E7qo68VjXt2VB2EfiarS3pkYmQ8egqtLafa0O3d+BrJq5ohk+rGMDJVQffrWbJrAlON+GBqNtEl81llc8HPPepjpEQTHVvaptFbsu4iXSk7t4+lCSqXwh3KeCKWPSMLuAI/CpRpkkQygwTU2XQehjXY8yZlz93uarfZWZQQOTW5/Zp3ncM57U77L5XylcntWntOVaCaTMIWLYBPGaWW3CJlRnFdAloXBDLyab/Y7M3U01WbeouRHO7NqZKGrSX80Kr8rDbjb7VqyWzRHCwZxxuPSn2tpLc3UaDDu3G3b0p+0v0E9EXPC+ozzXjJNkBzkFz6V7V4e1Uqiwglwe45rhdC+H+q3Exa6tmtY+xcAhh+HSvU9E0K00W2EcW5m65Y1ojF6s24CWiBYY9qeZFFU5JtqZqnJdso5Xr0pXYWJ72Y7TsXPODzUJKmMIjdeuKrSyPKcHIFTQxGNsL0pjQjMcbcnFZOqSKy7sbseta9yowSTisbUTElseefc0mropPU5+6uMqQ3SuC1P5rrc5O1TxXS6neBCV3AE1y+oyi4QLwxHRvSud9ja9y7p8rTl9mSoGfatay8LTapdw3LZCxdB61jaZILVY4cfM+MkV7Hp6Q29mgAAIjyx7ZpRV9wbscRf+CDIkm0keYCCw9awLZbnTv8AiW3Y5QYRvUV6PN4ltFViclMda5/VI7XVY0uY3UupJyvetElfQm76mdYvHAMDIJ9K1VmZsFQTWZC6x/eAOKvJMwUNF8o9CK1IZZzcH+6Pais2a7ujKSBgdgKKLkmnJeyg7UhXjgmoLm/fytuRu9BUyMkw3bvmA9KozssVwGKZz1OKYHX+GEyivuBwa7OI1xPhm4R/kB568V2sR4qea6CxYyMVXa78ls54qRvu1mXTEZ4qJbAjVFwkoyGBo3iuRvL28sh5tuQyj7y4yRUuneK7S5XbLIEkzyDVRlfcGjqN2elIDziqaXaSKCrDn0NTJJVkFkdRU4PFVVcEirC9KnqUI/K1XlwE2j8TViRsLVB33sR2piIZgGXn6VXxghT07VO4CrjPFVHJQ+vsaoRHKSTtJK91IqBp2AIbrTnlP97Kn9KruA4OOTQBHLKCecZ9qqTudpqd0H3iMGqEzEuSDx60wKM1yVfB6CmO4ZCwPNR6g6iPJxmsFtUVCV3nPoalopakmp6gqAoThq5zyfOl3u2M9BV26LXB3kZHrTFgYcgjAHShspIo/ZoYW5Uk55Jp7RiDDxchqlaAucsSSe1SOyWkO6QgKKze5RVa0M7liDQbMQ4IXJpn9pPJctFAv44okv5lZllVXI/uVDdxky7g2XAA9qdt8w4CEfWpLdXmgEhi2E9ieRV6KMlfmFJAZhs/mBIBpG05XBJFbYtgyZIwKljsjKQuM544quUVzm47DbJjkgHvWzY6NJesEhUPJ6ZruNB8FDzEuLiRdmcmPZ/U12sdnaWg/dQRqemQgBpqn3JczgLH4eQy4e+aM88LtyRXY2Oi6dp0QSCBPlAGSAT9c1Ylc87FOe1NXcOp5rVRS2JvcnYjb1qFnAzgknFDBmGB1qLGM+tAFW4kY4Qck00b2IDgcVO+E7DPWqklwYm3cY70AXk2bDuAqs9wkYPPSs671VYxlWB+hrEu9YLZyQopXA3LvVYwhB5Irjtc8QGFGAG49AM1T1K+DghHBLDsax4rB5cs7s5PrSbfQoy7mebUpT8pBzwAelW7aw2D5gSa2bXRzvBEePethdNSGMblBbHWo5NS+Y520tG+2CTZkjG3NdpLqEi2DKOecVglhE3zDoeKeb0vEEIHD7uKVrBuPtdAk1BnMu5Y2B21KNCudOQtCzOij5kPcV1Lzxx2CzJgLx071lRz3sjOVH0B6EelJaDME25kfdu47VZRAq5Lcr7067jYMXIMLE/MPQ1GzxKmeHY8VpcixP59v/E6g0Vh3VrLNNuRgoxjG2ijUNDoIp/JfBAB7e9F1FJIpdULZ5xTElt5Lk7MM6dCRxVp7lz85fBA6Y4qtiTV8JA+c25Np4rvYs9a4bw3Mr3ZwRnHNdxF9wVKGyzjK1QvVBHAq7uqrcMCDmk3oI5vUFZQSnGOtcFrdvumaeHMUw6snG7613mqfdbacZPSuK1XMYZs8jrWaLMzQvG01rceTKW/d8bJDzXo2neJYLxF5wxGTivnvxNciG782Ph2POOKm0XxfLbmNJWy5bnkgVUeZK/QmSR9Q2s/m7SDx61pg/LXFeCNaOr2YZvvhQSO1dg74WtFqT0GyuTkVRYhXI5qR5yHxtNM3q/yNwaoRHuU98ioJSDxmlmj8l9wPy/yqjcTEHAxTsIWReCRVVpCvb8qDcDdg5BqGWQg5xQA6STevpWXdy+Wp6VYkk2AktWJd3O5yCeKBmbqNw86sBxisFoSzZk6VuzujkgYrOaNedzD8KTehSRGGVIwo6YpkgUgNnk0Y3NgDjtUi220Ev8AePepKuQb8OFCc+tV72zku1VAm5c564Na0Vsd2GIC9acCEJ2jJHpU2HcyI9NnhIcrgnqR2p/2Vi4CxcE8nHNbALydBUkVu2/5+BScbiIY7bEe3gU5LcxkgkkmrZjYHIXin/LgbgPwqlELlcRlsAMM12PhfQmIF3Oq7B9z1zXLQqolBxkDkj1r0+N/s+lo6KeEBC/WqQmXUVYxio5ZAT1ApyKwjBc8kZquIw1wZG+6owoPrTuSPYDb8o/GoUPJU9Kez84qvPOsQOaYIklkSMHJrLm1GOFvmPFYWu+K7S1ZomlQP3BIFcPc+NrV3ZlmLdsIKlyS3HZnpdxq8e0srA/WsS+1uIgr5gH+8cVws2vXV4B9kDbT/E3So4rW8vQBdurjsCOlJO+w7dzR1PXZvMKxxliD1U8VQ8y+vJBvZlQjODV+30xIHBOFA5xW3bWdvcocY3D3p27h6GNa6d5mBjnua3rXTESPL7QPUnpVa/uV0yB0AzOeEAH86m0/UBfW4SUgsDyV6GldIRomEqBswR2IqOaCVo85OD3qzbQyqx2gGI/dFW5y3k44HFUkBy+o2UmxcDK9azltZQ24/KvpmulK7mLbSx9Kz7uCR+2AOgHak0UnYksr3ZZ/Z3bcFOVrpUWJrVMnapGVP901wqxyRvkdq6LTdQLWRgkwXUZFYyiUmNvWF7DLC6jzFzg+tcbYRXP2hky67nyS3Oa6t1kNwHA4fvQII0lBLLu9AelWloJlcWEwUYmTp3FFaJCD+IUU7CuZd1Cu4yRDG3k471npcyO2Gz9K0FmWPBDB1I6n1pjQwPmQjbk/wmrdnuStDT8PlhqCNt2pmvToW/dg15toGJb5I0BODz7V6RGNsYHoKhoZNuzVW4OBVjNVbo8ZzUCOcv5AXPU1yWrAOG4rpb+QeYxPb0rn77Y4bHepRR434ujMN+i56jOKz9FDPqEaLbiYsQoz2NbfjmBo9Qh4zuBqXwhpd1cXsWVGN4C4HOa1vy07E7s+hPA9sbbQ4gYwhbn3rp3PHFZulwNaadDEx+ZUAP1qeSYr0OKpCZFKW3ZyQ36UxpuORyKWWVcgmoXYMu5CPeq0EPMyTIUJB9jWTcxtbsW5aP8AlUs5+YMMg+1QvcZBVvmHemtBMpyuThx3pvnEpg0MyKCB+FVJplSI84PWkBWvLhVUgnr0FYdzOSfUetLeXW9z8w9sVnSXAGecj2pFJBKu7Dbj1pNgOM06KQSJgrg9qYvmO2FicnPUjAqbFDlQbs+lTYJI/rVW3vFkmMLIY5V6gjGfcVpLbszLjpQA1YSRlzxTxFjoOtWlhKkDhvar8NrvGWUDPGBTsFzPgiUEcVbZV2ZxV1bRQuB2qOVBGdrCnyiuVNh2gn7uaHgXHT8aa00aSY3g9sVLI2EDAZBHFLUCCLakuepFel2kvn2EB4IYAmvMHQ43AHHfFbug+IY7OE21w+wKcqxP86AO9dskVn3d7Fa3HlzNsDfdY9DVW08Q6begmK7iLDqC2KxfE/iPSo7YwySpI5+6FYGqSF1Nm71e1tYt5mQ/jmuP1DxZFMszI4/dqT6V5leeIheai6WfnmMnBwKt29nNeIUYtEh+96tU3dzRpJHJXhvvEWrzXUpIEjkjPRRW7p3hYFR8z11WnaAiPuVAQPwrdgtUikVdgPqMVbV9yL2Mqx0tYYlQJ+lXmsZIFLIoJAzj1rbigjiJkCb8dFWtRIozal5QoUjJB7UlYTZxElu13ERM0cIP8Skg1Tl8PTRL5lrcY4BBLFefrXewLan5oQroOOBmmTwxzPlolwO2OKYtTz+2sb2aQ+b87g4yXzXR2NvbxqsERUuBz5Y4H41sCzs8NK8K5QcDFZGmTS3GrzRwgJCpySBwTU2S1GdFBGYoFXcMhabMA0eVFWAAoOUJJpJEXG4Nt9VpgZaq2/BXipWgjbJAJNXBGu3PcUbJH4VPyoAxpLZMHavNVzatH+9UYx6VttbEKxKMG96aqx7FVl3d8ZqbDTONudZn+4iYGcHFZbXa2V0biZjuxnDV6AJLTeYHg2bhwNvH51wuv6NC97vtvMKlsNnLA/jTSHc3LLxpohtwP7PlkZeGfgZNFY0FhJFCEjsJAo6bYgc0UrMVxRdo6AZ2sO1SI7M+MsfbtTNQtrZsPZwEc5xuq9pyCWMxyRjeRimwOg8IAC+Aw3zf7Jwfxr0YHis3QrCOx05EVcZ5x6Vq4A4qWgK0jlQeeazry4JU81ozoNpJP4Vh6kuxN361nJFIoTQtKhJGQa5+eDbNtZTnPAroIHmuSEiUkeprXh0mLcsk43MKEgZxc3gKPXZkkuUdIxghgRn6V12ieFtJ8Pp/oduA/d25atbzVQbQABVdrjrjqKpWJLDzhRjvVWeYFR1qjLOZSVxj0NLDIVGGOfrVWEWWVmAAPGKhe2dfuMae0gB3LmnC4RhwefQ1SCxAGdRh1GTVK6UqfkwAetXZXLH0qhdNtyxbpVEmdcSBQxPasG/1BCGQEk+1O1rVEhjYF8H2rj7zVGZN9uu/2qZOw0i5PfFEYmMuwONq9TVeJri7jO5fs59OprKhvNQu3WQhUwcbcV0dhmXKuApAH41FyyxYQrHhSWcZ+83Wt0QxsgOcU2w04ORnkVs/2UAAegqkhNnPy2ImU/ICw+63eo7Vbi1VYb0bAxOyTGRiukFksZywOPap5rWCSMJKA6jpmqsJMyxEkKYPLE/epXmjhXLuV74HU0smnXES7Ypfk/hyM4FSW9gsjZkTew4DtRYLkUU13Oha3t/l/vy9PwFSHT2ny00khY9QpwK1oD5S7GwQeMelTKkZJUHJHSgLHNT6bGE2ogUjvVEvcWn7plZk7MBnbXWXESKvIBzwcVTlgDwvDlgh4O04p7gc/JLiMENgmsueaUHakTyyscfIOPqTXTwaZbxKR5eeP4jmpBbxKoiIUA85xStYdzix4f8AtcjG7Dgk8BGKgD3qL/hD7WLLcuS3A64/Gu4e2Zj5agEDvUy2n7v7u4jqAKdwuzgf7AbSboSW0StGeWU9fwrp4LGKVI3iQIzAcE1pvA2fnUKPcVVaya0m81HLtnOB2obC5ZgsiuPlIfvjpU8wtbWNpbiQRhRz7/SqdzLf3yCOJWgQYJZBya0LPR0mjXztzsOhc5NIRVtL+e43CwgCj+Fpf61JHpFzO/majeCYBuY1+VRW0lsiFUVQmOw71FKm0kADn2oEZT+bp8oa1QC3P3wwz+VTT38UVuJCC5J6Ac1qQxllKseaoXlm9pJ9pgG8Dlgw/lT3DYznmub5CkMBSNuGdzjj6VpaXYJZ2aBFGTyfrTI72Hau8pGWP3emfwq2JpdhWMAYPAIpDLIyyktjA71WkmgQNkNI/ZR3PpTktjKVaZ2Lf3BwKuCJI8bcKT0FAGObyWxUSXUJWJ+gHJWrtrcCZfMQYTsanlA8tg8QcdwelY86TWUjT2kXmoesecY+nrQ1cRrbw5O85xVSRI9+5VOM4qHTrxbxDKDuyeVHap5Cdx2cUhkvmR+V5RUHnt1pjRt2VVQ+2SBSROgI3Dn1qR18zJjORTAcY17Niiq7QT54ljUdgaKAODM0drKXeLeoBKgnrTLCfVbzVYDFa7YN4ww+tONtLMqlHXaeu4dK0/DV3JZ61Ek5HkYPOOnHBqZIpM9XhIXYh61NL93NZ9lI02JccdselXJJCRSuDGIfMQk9PeqV1apcja33RU7uET2qq1x6UgHxpFbptQDgUyS6xjnioGlwc5/CqjTA7gWNFhXLEtxvbGcD1qKKVkmPmHr6d6qtMMEY6VKJUdOGyMcU7CLEojHzD6iogV9Ac1UWfZlHPy9vamyS7MfNx6irsIsM7ISA2VzULylSWDZqtPOwIdT9RVO6v0ii+ZsGmBpfbAE+Y/WsLWdZSIFVcbscVk3viFQCqspPselYEzHUJhIxZgp6dKm/YCnq1xLMrlSZM8YFVtOgnYgKmBnJBrei0k+aCFCoRyDV6OwEPAA/Kk7MFe5TitCWDFAH7jFX0t/LwzDA7mpG2JhZDjHTFXrQ2xG0t9QxzSKLOm3qRkoI2x/Ca6KF3YBXUnPasOB7OByxGE7itRdZtwgCkfN93caaaAuTRqq7d2f6VT86ONiC4IHBrPm1CR3f5tuRwxPFZiXhmkcl3bHAXPFO4jfN7FNNtjb5QuGPpWDqOuvHP5cYBToDu28/jUSZ8xpJCUTrtU5JpJobK6Rn8knsFfr+FK/QB0F9Ow3NIc9fvZqzJr3lNsbfuI7cZrGbTwse03dygHRI2x+uKgjsLiNfkDyLnPzvuP50kmh3RtJ4hVZF8wFEJ+8TkCtGPUmeUqg4I4x0PvXOjS5rjCMpI6nFbFnC0CgOoG0/KB2q0guWlM0c+GXKnoau7Y2O8gA+p7UizoQC4JPsKq3E6qSUXJPRaBF6MIzeWrZ9SKLnU4dNhLbS69zXJR6hcwXkkhLqQ3KkVJrWoLex24UmNWGWXsTTtqF0GoeKjNlEQDHIJPT8qn0nUby7VnEQkHbAxVOySygcGWF5c87VXAP41qQ6xK2IrSJYs8LuXJosFzfsVne2DTEKc/cxzWwNjrhRsK9mrE0+O5jYPNKH7nAwBWszySEOMnNICVm3KCFwQOtVxE7ncODVS9vvJKozbS3aj+0HjjzjK460g0JcbZA4yAvUUrX0bKAc56GqR1eNsGRTyedo6Ut3qOm28aOGO4nAGOtMBRDA0rSmIF+xIqzGVD7y2DWel8kkg8whVb7pFXpPKWNTnHcH1ouBfBABC4BxUUk8S/KwBYHk1mPdvM4SJGRh3Jpsl3Ba5N0x8zuEGSaAua0rq8YZDkn0qq65PX6ioIdWgmTFuXTHXcMVIb2NFwuH469aVwMq+tnsXW8sYsMp+dB0cVoWd3Hfxggorj76Z5Wo0vGnOwJ8tZuqWJhuPttrIRMo5VeNw9DVWuBvbY4ye56ZNDuxQ+WAAOprH0rUftTBLoGGUj7r1r+X1K8DOMd6kZUaLccsWJoq9sTHBH50UAcoNPvRIII7Yvv6bRmuk8P+DRARdaiBLJ1SNuQtdVbWMVqnyjnuaseYCKGxIjUJEu1QAB0AGKhml2jk06Rsc9qryYZTmpsMicj35quvDYJGaW4l4AU4IqvDJvdsnr0osBFM2XYp0qscKeTzUszBWJJ+lZMl5skbPNXYkvOUaTP8WOlQGdUzk478Vmz34PzZCkDqKzbjVo4Vy7ZGeoNG24zde6icEMcelU7i+WKLAOQPeuRvfEqPkQ5zn8KzGfVtRwYmOM5UDg0lLXQLGzqfi42sgii+dm4A6frWT5upap88tx5SeiNmnjRp57XddRvHJ/e9K09J0xbO1YM25m5JNJp7hdFK10fF15pbPOcGtprTyhkpVmC1jjkDzNuH8O3pmtDaswx91O+aFoFjKiUuMv8ALjp71JGXdCpOT06VddrR9tuVG5uAw600QG3xG3PPBoGVV0l7g72JGOmOasnT0hw5Y5rQjYwwFlGAfWqdxDFK4JvcMedi96ZIbInZQXVUx371DBpzvcgs26NPu47VBMiJOAvBAz8xq2t/GuEwS3Ue9LYYt3ZSPgbsHsoqlbQTSu0VmgeReozzV83V1Njy0RR6nmqZsJGm85GMdyrbhIpx+dV0FsJqFjcW8SNM0ccr/wDLJWyap2sVwjHLEknoa1UVmuj5xaa4ccu3QfT0p4tYiCySYcZyKmw7kKRPcMoYMgA5z3rVhhjRtsa8D7xIqjHM8/VSwQgbgOtX4rpjcBI7ZnPcEHFVqIshrndttLKDJHzMeAamfT3kCtIBGT95R2NalmWZA7KqH+6KyNa1yOyvAphuHYfe2LwPegZJc6eixKEYnHpVBLY+fu/u9qp3viuzjiG0TSPnlETke5qHTvEMF3c+VHFIPc9c0XGXdVsVu7fcgCyg4JA7Vz00UQZIpF8xkG1Se1dlhTgrgccnFZ+o6Ylz8yDa4Gd4H86aZDRW0vT5EjOLgGF/4QOa27XTra2QyRxDzexPWuWt7yeym2xusgB+ZTW1Hr8DKpZwoxz7Um2VZG0IJHQAKAT1qxGRBsBbDY571kL4n0+IqPOye5FS/wBrWMwMqSgAjqaLgSajFDOXkP8ArGAAY9azLuR47Ta52qq8gVL/AGhaS/ulnEjDvVWSG4uZcCdEU8fdzTJZz8mpSi6PkSBVPY96tPeR3MCqJAWU/McZFR32inzdq/PIp+8q4BHpWhp/h2aRVkAQjPzAnABpWC5GlqyQmaeQtH144AFRt4ljgDCC1kmC8DPAzU/iOwlto0hmuUy/IjTOcVhx20srAKAecYzQwL8msz3aBipiY8AA4qtb3Uj8yKwJPylz196hl026WdWZwQvqa0be1kkGD87evYUWC5KlteOVOAYCOWzWnaEwn5E3Y456UllprRyBpZSARwO1aTNFGQgI/CjYaIoIZHk3thR6CrAijcZOPrUPmEttjOfrTflQHznwAODQMi1C0W4RkhUKV/5aKOaz7fV57K5+yak/z4ysing1cm1iBFMVuj3MnpHyB+NZsmn3+quv2kxwwDkKnL/nVbgb8QYoGjHytzRTLSKS1tkhTJVOBu60VNhndyHcvHaqSv8AMc1JFKXVs9c1BICGNRuLYfI3ydKgdhtz2AoeUIhDHFZt1cfu22kAYppALcSI0Sno2ayLm5aBmw4GOnvVHUdbjgiDM4GByDXKar4xtgHjRjJIvXbzj2qlZbgdPe6vHswzBdvOc9K5TUfE9qvmxxzeZKozhOcVyR1DUtanljLNHbyDbtwfzz61uab4bS0QShSQR85fkmi72AyZfEuoXk4jt49qtwS3FW7TTJrtg8pYkn5iTXQQaRDccpGg9sc1YXS3hkCgMQfXilZAZMOiQqDuUFu1aVpp8kBVg2GP92tNIY1wG6+tPDpG+2NvnFAC/ZppkYTPgAcZ61DbwQvcBWJAC4+tXLqVo7YS/wAR6j1qO1lGBKYwrHjmhsdhgFxvKDHlA8k8VdijiERLHORg02dw8eYsH+tOtNkkQCsd2eQaQFT7GIrjzVOBjpioXnlhYzSEuo6+1X0SU3ZSQZz900y7sZYfmi27XGDk0/URZsNSieBlC7i394ZFRmBZWJmO3nKbFHFZ8Vm0MqRwy789V9Kt3Ie1gLyHgdloSBi6hpS3VuAreXJjG7PQetY1vp8ljjzrh5/9phipkutUmmVoZ/Mh/wCeTAD8M1oDZdfLL+6ZeoBzzTfmIdBNHHbKA2HzxUd3dk8IP3pPXHWoJ4ZIWxEvm56nOMVZggYqpkgLEchl7GlYNyslxeX92tukGx1Gc42jH1rZ07TVabEq7mJ+fsMUqmWUqVA3jjJ/lTp9Yhst6Aj7QDgAc5oGbC6fDCh2KAB0XsKsxWqxpuDYc9KqWGoG6iBYCNyKuIrhiTjb600xFG6luoUJiXL4+UDmuZn03XNSdZXjZY8nLEgA12qIQ5Kpg+ppJJJcZxuA6imBwF9oWoRQLvRHU8DYMHNaOgaZJY/NeQCNj06ZroRIZn2HAVRnJ7UvkJIdu4Mv+yaWg0jG1XU1slCQws0zdFA4/OsqGLWdWcfaGEEB6qp5NdVLaW02FnX7v3SDSpAkYO1QFxxijQLMy4vDdnFcQ7mJTBySep+tS3Gk2kfypAu0dj3qzcEvCoVtrLyB61Y877TbLkbHA7incLGW32a3hMUcC57jArLMLTyEtEIwfugDAravIwidQG7mslrlcmMNuOcZ9KCWUXEdq5Ee3d3qA6kwZSWyPY1YvbNhKqqNqkcms5dGS3uGlef5HPC0NAmacOpXTsqQDK5wzN2q3c6lcabGwjyu85JHrUenxma4EFsg3Yz9am1DSLopvX5vUHtQkFzmrrUXY+bM7SynvnmprKVm2OH2Hv71LJZWzIVkk2TY+U9s1nrb6gk2xIg4zwVNDXYEzdRZhlmcZ6DPPFWYZvsrDYC7n+FRmoktjJb/AL5ikgx06GtWxSFkGAAV4yKQ0S/aUliXcrDj8c0xp4IInuJTtRF5ZhyKWWPaxEbde3rTFjBQpKA4PYinYZDHdm4G6xQvn+OQ7f0ps2jy3e2S7uGk9UHAHtVZdMmsLiSewJVGO5oOu4+1aNnqqXcWCuxx1XvmnsG46GCOzCxQxKkQHzbRyTVqJcJuAyO2OtFvktuk6HuKsJCi5cHAH60rgM8zHBzn3opSyE8bT+NFAGyZBHu+YjjrTWvRtXPPYmqF3NjJU8Gs179Yo3J6KM81CQzTu7yNY2JYY75Ncdq3iL7O00MKtI4X5SOhNMP2vxHvjtZGRegYCiz8PX2m3SLqCCZSf9aoz+YqhHEXkGr605Lq0UeThPWl03wrLDcb5kzntivV0srSVCFCFvcjj8KZJp3mLtQ4I74p2QjkYbVbcBdgVuhwKl89owVXaT7jIrbudMSGFg5Lsx69MVkPbsFJVwEPGCOaVhjGcRwiRJ0EvXanan2+q/aRibZGQOuetZ82ky7lcHYh5JVs5ps0FikQaWYq69CrVLGjVS4VW+6Xz2q88ET2uQo3sOMda5+xuCJMrnJ4y3cV0cJ3KGOAtJMGjCDzGR4SChU8g1btrCQESXEpP91QcVduIomBL/e67h1qO1vJGzC8BZUOVbvVMRctoImO0/Lt71AxWC9LQNkA529aivLtgCNhTJ/Gqlpdwi4IBORw1Q7lJFyadt29WCuOeaz5bqS+YMkwPOG45/A0+YrI8gTdtzzk9Kie0hsrcsjbO689TQBIt4bW72sSshHDEZGaltLlmZ2lmD9wMcCs+OGO4PmNdD/gVXLeNA+1csepOOKoDo7KBpofOVI8AclV5qncxWU03mxNsnTllHAarumXH2aDcxOO5UfpUrWtnKxkjjCu/LD1ppkMzYZBcTiIRjzenStKEy2Qd5Ygy9AFPI960bO2s4XyYYw5X/WdCDVe+hTy2YyAL1YL1oAybotNOWjViCevTFJ/Z0KFZZCrHOSCajLyhzCrDbkMDnmrizmQNEqABcZkPei4EMt/a2b5MgVPVuNtW7bxLbuyR+Zv3fddV4JrLvNNFzcb5pCExjaB1qKzt7bS7ktaptGMYY5/GkNHb28jyRbpTjPYVia54rsdIYxsSSFO75TjNMt9dhtgN6u5PT0FUdW8OQ6432maUpGcsdo4xVITuctd+L725j8hCssUh/gUKSDVnQNd+zXuyWd9g4KMeBXN6hpkdvezrp0j+WBhd5zt9cVa0Xw5dPEZpLlVPXaeS31pyh1uCkd1rfiK1hsXe0P2icjAVRkD61xdv4xfSrmSZklkk2/NEW4zUOrXYs5Rax4MgxkrVi18GXGqRC481YnkPG4ZJFCS6hd9Dd8M6/q3iE+feW9vbQdQEXDGuvVyF+Xha57RfBU2nSrNPqMkiL0iAxj24rpJITFHveRVXvu4pWKuU5GEku0bmz3xSHTFkwDgkHjIq3GYcBlZFfoCTwaa+qwW8oS4ljLAZytO4rEFxpxlRQ/C+3asLVfskMwtoQWbGSxOfyrW1DxBCYWWAFgRw/bNcxDNCNUiknRz83OaYmjo9Ksvsyq5B3jkmtiS2NzL5shyMcr2NQxTRyAMOmMirEV1wPLXjoc1NyrGXPoVtNI5EYyex7VEdGKgHzV4+6MdK0LnUoINwkuYo9x6FhmqP9sWZcstwrKOOTTuJRM+80u4kkCrcFAOcrV+2tzDGEB3ju2OtTh0uxuhIKn06UnmPFC2GwBxjvRuCVhlxBJ8pQKOwGaQAqB5hG7+VTPuMIYEnIzg1TlmhjQvNKFx2zzQMuRhXfn14qnqumoAtxBtS4Vtysves2a9viimwiMgc4DMcAfX0pq6TqUrJNqV22R/yzhbC/8A16Fcl2NHStSe7RoXXEsZwVz1rRDsBgqc1Ws44LSABYl3j+IdaklvJI4yVh3segBpFEht2JyCeeaKyl1K/UYNhOPqRRRzDsX72/jQAg9O1ec+LvGKWds8Nq4e4kOMdgvc1l694n1HVHEGnI6Ier96wIvDcs7F7iVyx6nrWfPHqx8rPTfhv430U2wtdRnFvdsdqmQgAn6165D9muo8wXEcv+6wNfMS+G41QFQCR0J71LaX+raFdLc6dfTRMh+5uyPpioVaN7Ip0mz6Qu9NglUhlCE/xKMGsNJJNMuhb3e1g+fKlxw3sfek8DeNYPF1l9nuF8rUoV/eIRw49RWzqth9qtJIWUdMqe4NbJ8yMmmnZmNdL8pLYOec9q5y/tdigbvlOc1orqE0ava3A3SJ8u7Hb1qCcrOh6EgU0FjEZnhHlA/LisW8sYvMNxNucqcgDsKt32UlO6UooqJm82DZubDD73ehoLkI16BgkdrbsGHBLck/TFbFpqYuogglKEcEMOhrDhiXTyZvJDjHT+Kpbwi70/zFha3m+8mOv41Fncu6saa6rPLO1s14FKnAKgDP41o28kybjgOmPvdxWZpmn22oWiOy5vFQc9j6/jWjbXcViwguJoxtPQnBpkiTFpAPXrVQ2s6hphtwOAmOWrTe6hMqpBCSWPDAVLPaiKBpJFLFh/D2NFguULYNgoUViwyV9DVOTSrq6mWK6VhA/A2mtG3tZYyHBJc84HpWlbxySSYlYrxSsDZgW/hc6fLs+ZoN24HJOTXU6fo++0Zg3GeO2BVSUXBTYshDDp9Ktw3cljArMeSPusODVWF0JZoXtYVUMrr22f1qnLcuoEgO0/3VHJqe6vZLmEBEAB6hRVSKaOE7pjxVMRcW7aaGNfLdHfgL3NVpJGWVlAPHBHatK2uI7vbNHk46cVUv4dxYqGAPLikkgehSt7NA7yecyyPxtUZxTLpL8ZiSQMO5f/61VnnMd2GjfYNvfvWgt4ZUyVUMRjd60AYv2i8QGN3yueOKFefzdxiAA9+tWru3cBXk4HUCpft0Bt0gSPMi/fbFJodymIZpJvNLqIzwF6YqTUYnubbyy7FVH3QSAanhxLOoB+QdRUN9cG0vB5Lq4X74FNCZzUaXcEpit9Nnmc9PlO0e+atX+n3tjZC5YyJIxyyqeTntXRadqV80vm5UxN27kVv3GnwahbYIHI49QarmE1oeMx291e3CSxoVIb5lPUe+a7vw+NSDRSQiUxhsEsPlxXQWvhSzhi5BaTOSV6H8K6GCK1t4USJQir/DQ7MFckUYRWbJPtVW5txfRPExZQ3HTmrjMZVOwbdvWsjW7sW9i292Rs4BXrUoopP4StUnxFNIGHLANU0Hhy03MsxZ8cgk9K46ybVZjItvcTgt1bfy341IL3WbPfFJePzxtbnn60rsaR2LQW0GYwiuvTla57X9Kka7E9qqkFctjjBrS0ueeW1T7WN0n95e9abmJV4CkHrkcCqUhWOEttSv7CYwzMWXrgjpTpNdv5GIXaqd8cGuh1DTIbtT5OfMUdcVyd3Z3cU3lOCuD2HWnZMTbQ+Jbe7kJnnWNyerc1r28Hhyy2ObrzZh13DI/Kqmkadby3G6ZA+0+vQ+taM3hixmnLGRiTyR0x9KSSAbN4tgt38m0jWQ44yNoP41oaFPPqEEtxeMN7MAo6ADvVW38LWUbq7R+YM8BjxWwIIIVX+EDso6ClYdzFv9Quv7R+yCYWcZ/wCWhXJYe1T2unQxMHlLTP18xuc1o30cV3aGFQMkfK3p71iWdzf2Wo/Y78hoWGY5h0+hqgRsHbGQR06cVOAkoUEEjrTXiCghhnPSpYHURbAQHA70rgKlvjkcL71FcjyYSyLuYcippJfkwHzVJmlLfMCkY5wR1oAxJpr6eQuwlHt0oraWWMj7w/GilZFcxwEdikQ2In6VL9kwmWwK12iQD5RgVVkhy23JxXCbGY0Sg/SqdzaLLk4xnrit026A47VXlgOflAxUco7nO6fPe6Nfpe2UpimibKt6+x9q980DWrfxRocV9GNsgG2WP0Ydfwrxmaz35BH/ANetTwZrkvhjWAkzH+z5ziVf7v8AtVrRnyvyIqLmVzuNf00sWuoBtcHBAHWsuxtft0BZG2kcMPeu9njSeMOmHRwCp7YrkLqGbRL1yiH7HM33+6mu0wRg6lowlT5492DxnpWG1rLLceWzHAOABxXohRTG6sQysMg9qxrmxQSPOsWM/Kv+NFwsYrQRbTGeOOvWoILmGylINt531NTSkW5IyTikSJ2P7uPG4Zz7UDK4nl+0NJBEYoxzgVq2dhbX9rIAwFy2SdwyTU1tZzTGOMFVz13dKs3OmTWTrKnlqe+D1qfQBllpL220zSFmXoQMYqzeQsY2RXABOc9c0R6lbtB5TTI0o/hU5NPDJKyGM/ORyDRcLGRFfm1LLJnA4OO9Pj1aJ5hvU4Y8kHGKnv7T7S5VscH5eKrRaKxk27N5I/AVTVxXZpRyRDMzXAIU5X1PtVprxLu3CyKvHTdxis5bGOFhC0ecd88fnTrv+ytginlVXTovJNLYC7LNFBZGRFBYcEjkGsyOM31rKX2q+cg+gppktpLRfs8rFRyV2kA/nWTFqM28pFCQGPHzdaNR6HQ2d5JDiGCPYF6knJapZbl5EZQcO3GTWTBN9oyTOqSL1UHmti3ESWe6QbpPzoBma1l5kTK+F9HIz+VTxwssRCAEr0pbu6VU3hTt9DWY+tu8vlwoCF+8TQxE80dwilJjwwyDnpVKGB0cbn3L/sjk1ZgjlnDFiwHck/pSssrzAJ+4UcfJyWoAupBbx2zJIzCVz8pXjaKryWgtxkBSG5OTzUVzHdRx5BbaT1PWs13mSUGRy6Dkc0aoNDchUQ5EYXp6VNFeLaSqyzGTs8WawxJdXEi5bbFnoO9Xo0gXAVc85NIZ19reJcRq8YKjuDVvEbKW4OK5S1mCoziYLt/h9a04tQSWLCA+aeooGaP23KEIOPSsPXtLl1ZUZZXXYDhR3q9G3kvvC4B7VL9pbqifjTFY4i60XW4VTyg6qeCEODj3psWmalFcqjsxlGCG3bh+Jr0TLywAvleOaqNbqG3KPmosgK0S7bdN3Mir85Hc0qsJCUkwqn1qVbaaRGZsIR+tVBE3mH7zY9aALDRFGXYw/wAaintoW4aIFvUjmriBAv7yREH+0cUSra/Iv2xWc/dBPWhMLGKNJt3feF8tx3HFTlRAwwd2O5q+0JjB3YYegpmyOVMKBkn8qAIVcyMw69+DT2GACDgCmpGokyX27evHNVZ9ZsreXyTLumJwI1G5j+FMDQ8iIHeOD9aguo4LqAxMmNvIYnGKyZ7jWbpmSC1WzBHyyTDP44pLfRZ3lVr/AFCS8KdAyhVz9BQrgMs9QnikMM/7zYcAgk4rXDFT5gGN36VYjSCFQEiG7sAKc8Zy3AI9qegFdZF8oHb75Peo3Jdgc5U96fMd6gKpyDx6UyO2lkcEk4HbtSsBA2wHng/SitNbUMufLB+tFArnKhCRyaiKcmnu7A/KtNSQKfmyfWuA6BPK5zjNRNC3YcVYaVM8GmiQntgUxlOSHB5AqpcQK64A+tarqGHynkVC0PFIR2/gnXPtdoum3DYlhUCPP8S10d7ZrcxNFIo2MK8lhd7eVZImKyKcgjsa9C0TxbbXyJbX7CG4PAZj8rn+hrpp1OjMpR7GXc2t1psxTYzWpOA/92lkCFVZXyCOD6GuzltVeM9CrD61zeoaPJbv5tpl4/44QOfqK1sRc5fUbe25fYd+OT/WqkN2IwECfKOhNa0kS3CEnKjpgjkVl6gqIxWIAKKAJJVkuIGKy7D2OaoQajcb3huGBReFk5warm+kjDRhCVIzWjDELyxKiMLMOSfUUW7jMBIxDfvc2czO5BBx0NdXpVysgQtEFkAwzZrPtobKGQfacI+ep4FQahOqzl9OY5Xng9TSaGdI1wgmO4lsdsVYl1BYo/lU8jrXKf2rK4TZEUYjL7uuamiknkw8x8xR/D0oRLN4zloijICD3FV5o7e0AnWBZLgrhQ3O01FYyOUJIwp4GasuS+RgEgU0BQthMLwyX0ihAPlUnjn0pYs3F6I1gA9BjtSR2C3U4adWUIchPU1u28PlurbRgfxH/GiwFA6BE0m5o2VvVGxVj7BOqCNFVUHRi3NaUl0FGwLuB/iqpdXsVvCDJIpLHhR1pgYd3Fh33uxK1nR20juSsZwe/rWw17FLKHYAIOuaSTUYgmIEyF74xRcLGcjyRSmORipY4Ga1bdI1TLNnHSqc9/BcxgALz94MORUc10r26xQgRyNxk9KQyxd6tbRTpbzuUD8Bz0pBpYfc6fMffpWUmjm4t2N6C2DlTmtO1un0+LDozRHgZOKBbmZdTLZuEkkVXPQE1NDcwTW42yZf2NN1zTU1JfN2kkDPy9hWfZaU8OW84YU4I7mhrqC7ElxFcLLlt6dwfWtPTFmjUOSR7k0FkSJWZgxB6HrU0VyrDGCFPBpNIep1EBh8kSsdzH+HNRnU0FykMaBQT3rnjJL/AMsn+QcZpfOSF1cSZf6c0Bc6e51e2gTa0heQdkGay5NaluJ0EbCNAcnjkCsZ7wyBmSIsc/eqk4WSX5t3JzgdKAudtJrVmBty0vHVeKzLvUZbkEhxGvTGeTWMrbh5QP5mtGDTxKw33aKNv3RyaEPczzcDzdrzHPYE9a1bKz+0t5hG3b0NW49Is9pLRByOjE0omnwIiQkajACinoATTvJKEQ429ff61aR0EfygBgOgrPVQ8w2HBzz71cijVGBY/MexosBFKnnIY5F3pJw23gj3rJtbKLQ7tpHKSQnoxHzrXRQqGchk2nqMVDdQwAl7jDIfWmIsRXkF5bAqQy+pqMyRK2zgH0rh7u+Sz1DGnuzxs2HiTJxXTWs7XUY3HpwC3WlZoehdCqspzkA9DR5uxMICSe1Rx/u22sC59u1SFJvlZIypHdqYhyWzmMsxXB5FEPmYIQHB6k1diXfGSV5xyKcDEo3LgjFK4FVWwoBLcUU0sSxKhQM96KYjlGGCOR9KhdN33T3p7APyMkimlgg6HFcB0jPJx7mhgTgFeKnRyCMAYNLISGAJzTApkeUxPY+tL5q7eRk1JIFYZqMwjYTnHtSAjMqqCSKrPNnoxU+oqfyy3DMKikgIBYdKNRHR+HPGl5pzrbXhNxbdBuPzL9D3r0eCe31GzS5tXDxOMgivDxEG61r+GvFEvhy6MRQyWUjfvEHb3FbU6jWjInC+x3WseHmuYzNbMFnA+Zez/wD1644QE7xICJFOGVhyK9Qs7y31K1S5tJBJE3cVk67oSXw86Ehblf8Ax6uncx2PO3sfLfzGG4D7qj1qlcG8DqIwyZ4OOMV1ItGaUKykFD8yt2qO7tJmDMiqxHIxTXmMxo7SKS1Au2DbuuTk1n3DyWMnlwrkEcZHatR7MyAyTsFK8hV5qOTHlKDFscjI39SKAFt9JuprNbphg4yef51LHKoUK2AwrIn+078SziOHII+Y4P4Uy+uLa0szIZwxIxhTyaQzpba+hZCo7eg4p6ybw5iyS3TFc14f1SJoxEUO3PDDkV1kaYT92VTvxSQMjLy253yoX9l61Gby9u5dsRMcXcNUT65ZwXSQtMryE445xUn+jyybheAFjxGp5/KmIuy3KWtqDOrMwHG0965+8vjL87qEjHTd3qzd3McSGHzmJ77h1rDuFLrtAZgPU9KYC3d6kUiqrlt/Ydq0re2eW3MrPtXHQ96yLeNVmRXwQDke1a8ksqqrqVKKeVz2qRkLSwwsUUHP8TkU0zLMw8sHGetVpZxO7BhjP61PbWo8sEFhmm0BqW7M8xTeSFA/Gq1/qVpFIYrh1O3kA9c+lXbK2lQFo4wccccmn+fAkm2W3jUk4ywwSaSQM5ew12X7YyXeYonb92UXJwfaugk0qfZuWbjr0qYWEZuPPeFAfpVs3hGFVSzdsCns9BanMXExtpAHUs2cDI4q5FdC4j2sgjdT067q1rrymhzcRqkg7YrOaECRQi8Hkmh2BFqC5jCbdhB7mo5ntcgsCAeQTUO/LYwBj071E9qbpjzuzwM9APSkBOkiGTy4jlTzxUf/AC32uwx7d6nstNNtIXkZeeiqe1WWgSdyQADnGaSAjt9HlumADiOMDJZjit2z0a3iQxtF5h6hmOSD9ahsdHVQZJLkkE8IpyK2TL5a4UhcDp3oGitPB5Kglwq/WqUwZVBC5Gemau4Fy3ChiOQWoFtgnzWwB0xQgKIZF+dhyO/pTX1KNZAu3LAdetW9RsraW3WJCyyZyuKgt7CKOULMpDdQfWqC5UkGoXU6i2IjH8TseR9KV9EQKHvbi4mI5Id+D+FbyoUOEHH0phgkkfc6/d9aYilDa2cVput7CNJ+2VwuPXHrUUVi27dlc+g71pIVkYhhjHYUskqKnTCg+lADYoliUylVBA6nvUwuYZk2BgGxyM81zmqS28khl3uXT7pycflXNXH9ozzZQPt/vbiDSswudVrWpfYoGRbtVl749Pes6w1uWRBEFyT1JNYEmiTzLumJJPIGSTmug021wUhIUZXGB1OKHEVyRmu52Lhto6elFa6WAEagIx465ooHqcwvC07aDjNFFcB0iSfKQBxUch+X8KKKYDbdzt7H61IVDdaKKSENZFCgAdT1prqOFxx6UUUwIJkXaDjHNVWiXyycUUUAaHhDWb3T9fhtoJj5EzYeNuQff617NIoCbgOTRRXRRejMqm5lavZwvb+bgrIvIZeCfrWFaPuaRCq4xnpRRW0iEZmoQIIZXXKleRiuUvpHx5hYlsdTRRVIRVVRdRFZckHHTir2leHdLu5Q81qrNz36/Wiin0A1dRsbS0smS3t44guMFFwaqWN7MQ6EghcYyKKKzKMS8jEd95i5DF+fzrpLe3iWRZgo8wDGaKKbJRV1EBrhM+tZqMWlfPRs8UUVQynGN+pNu5wMCtBYl85BzjPSiihiHW0ayXWWHQ1uWkSSTlSowOgFFFTIaNK2/wBHKhO7Ec+lZ+vRI9sXKjcp4I60UULcTK2ks0sEiuxIUEip5mMRDIcGiihDZUaV55IRIc7jg+9S3Q8tG2k0UUCZlNbJKq7mfh+zVbybcAR8Amiikxly3zIMsTnFPjZmk25IGe1FFSxksV1LHctGG+XPet22+eXDc8d6KKpAXnjVHBXjIqIoFuAvJB55oopoCysCNnI6Gi4tIWXJT5gMhgeaKKaExY5CbcHjPrikVyYyPWiipKZTkO3cy8Gs43cr3ZhONgX060UU0IdDZwwzSTqvz9OenNOe3ikUEoBludvGaKKoklit4HbmFOPasPxLbLa27X8DvHPEVK7TwKKKaEU7LxTqUtojOYicddv/ANeiiipKP//Z"
              alt="Marlo the orange-and-white kitten"
              className="h-28 w-28 rounded-[2.2rem] border-4 border-white object-cover shadow-lg sm:h-32 sm:w-32"
            />
            <span className="absolute -bottom-2 -right-2 grid h-10 w-10 place-items-center rounded-full border-4 border-white bg-[#FDE68A] text-lg shadow">
              🐾
            </span>
          </div>

          <div className="min-w-0 flex-1 text-center sm:text-left">
            <p className="font-display text-sm font-extrabold uppercase tracking-[0.2em] text-[#E58F3C]">
              <Sparkles className="mr-1 inline h-4 w-4 -translate-y-px" aria-hidden="true" />
              Kitten feeding HQ
            </p>
            <h1 className="font-display text-4xl font-extrabold leading-tight sm:text-5xl" style={{ textWrap: "balance" }}>
              Marlo’s Feeding Week
            </h1>
            <p className="mt-1 font-bold text-[var(--sub)]">
              {WEEK[todayIdx].name}, {fmt(dates[todayIdx])} · {todayBanner}
            </p>
          </div>

          <button
            onClick={handleReset}
            className={`group inline-flex shrink-0 items-center gap-2 rounded-full border-2 px-5 py-2.5 font-display text-sm font-extrabold shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BE3D7F] active:translate-y-0 ${
              resetArmed
                ? "border-[#E5484D] bg-[#FFE5E5] text-[#C4373C]"
                : "border-[var(--line)] bg-[var(--card)] text-[var(--sub)] hover:text-[#BE3D7F]"
            }`}
          >
            <RotateCcw className={`h-4 w-4 transition-transform duration-300 ${resetArmed ? "" : "group-hover:-rotate-180"}`} aria-hidden="true" />
            {resetArmed ? "Tap again to confirm" : "Reset Week"}
          </button>
        </header>

        {/* ---------- weekly progress + team ---------- */}
        <section
          aria-label="Weekly progress"
          className="mt-6 rounded-3xl border-2 border-[var(--line)] bg-[var(--card)] p-4 shadow-[var(--shadow)] sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="font-display font-extrabold">
              {doneCount === TOTAL_MEALS ? (
                <span className="inline-flex items-center gap-1.5">
                  <PartyPopper className="h-5 w-5 text-[#E58F3C]" aria-hidden="true" />
                  Perfect week — Marlo says thank mew!
                </span>
              ) : (
                <>
                  {doneCount}
                  <span className="text-[var(--sub)]"> / {TOTAL_MEALS} meals served</span>
                </>
              )}
            </p>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border-2 px-2.5 py-1 text-[11px] font-bold ${cloudBadge.cls}`}
              role="status"
            >
              <cloudBadge.Icon className={`h-3.5 w-3.5 ${cloudBadge.spin ? "marlo-spin" : ""}`} aria-hidden="true" />
              {cloudBadge.label}
            </span>
          </div>

          <div className="mt-3 h-4 overflow-hidden rounded-full bg-[var(--line)]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#F48FBE] via-[#FDD26E] to-[#8CD9AF] transition-all duration-500 ease-out"
              style={{ width: `${Math.max(pct, doneCount > 0 ? 4 : 0)}%` }}
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-bold text-[var(--sub)]">Tap your name so checkmarks are signed:</span>
            {Object.keys(FEEDERS).map((id) => (
              <FeederChip key={id} id={id} size="sm" selected={me === id} onClick={() => pickMe(id)} />
            ))}
          </div>

          {cloud === "synced" && (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border-2 border-dashed border-[#A4E0BE] bg-[#EFFAF3] px-3 py-2 text-xs font-bold text-[#2E8F60]">
              <span>🔗 One link for the whole crew — send it to Ashley &amp; Liv so everyone’s taps land in the same tracker.</span>
              <button
                onClick={copyLink}
                className="inline-flex items-center gap-1 rounded-full border-2 border-[#A4E0BE] bg-white px-2.5 py-1 font-extrabold transition-transform hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2E8F60]"
              >
                {copied ? <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                {copied ? "Copied!" : "Copy link"}
              </button>
            </div>
          )}

          {cloud === "expired" && (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border-2 border-dashed border-[#F5C6C6] bg-[#FFF5F5] px-3 py-2 text-xs font-bold text-[#C4373C]">
              <span>The shared room went to sleep (30 days unused). Start a fresh one and re-share the link:</span>
              <button
                onClick={createRoom}
                className="inline-flex items-center gap-1 rounded-full border-2 border-[#F5C6C6] bg-white px-2.5 py-1 font-extrabold transition-transform hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4373C]"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> New shared room
              </button>
            </div>
          )}
        </section>

        {/* ---------- main grid ---------- */}
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_290px]">
          <main>
            {/* week-at-a-glance strip */}
            <div className="grid grid-cols-4 gap-2 sm:gap-3 md:grid-cols-7" role="tablist" aria-label="Days of the week">
              {WEEK.map((d, i) => {
                const done = dayDone(i);
                const isOpen = openDay === i;
                const isToday = todayIdx === i;
                const complete = done === SLOTS.length;
                return (
                  <button
                    key={d.name}
                    role="tab"
                    aria-selected={isOpen}
                    onClick={() => setOpenDay(i)}
                    className={`relative flex flex-col items-center gap-1.5 rounded-2xl border-2 px-1 pb-2.5 pt-3 transition-all duration-200 hover:-translate-y-1 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BE3D7F] ${
                      isOpen
                        ? "border-[#F48FBE] bg-[var(--card)] shadow-[var(--shadow)]"
                        : "border-[var(--line)] bg-[var(--card)]"
                    }`}
                  >
                    {isToday && (
                      <span className="absolute -top-2.5 rounded-full border-2 border-white bg-[#FDE68A] px-2 text-[10px] font-extrabold uppercase tracking-wide text-[#8A6210] shadow-sm">
                        Today
                      </span>
                    )}
                    <span className="font-display text-sm font-extrabold">{d.short}</span>
                    <span className="text-[11px] font-bold text-[var(--sub)]">{fmt(dates[i])}</span>
                    {d.split ? (
                      <span className="flex -space-x-1" aria-label="Ashley and Liv split this day">
                        <span className={`h-3.5 w-3.5 rounded-full border-2 border-[var(--card)] ${FEEDERS.ashley.dot}`} />
                        <span className={`h-3.5 w-3.5 rounded-full border-2 border-[var(--card)] ${FEEDERS.liv.dot}`} />
                      </span>
                    ) : (
                      <span
                        className={`h-3.5 w-3.5 rounded-full border-2 border-[var(--card)] ${FEEDERS[d.slots.morning].dot}`}
                        aria-label={`${FEEDERS[d.slots.morning].name}'s day`}
                      />
                    )}
                    {complete ? (
                      <span className="text-xs" aria-label="All four meals done">😻</span>
                    ) : (
                      <PawDots done={done} />
                    )}
                  </button>
                );
              })}
            </div>

            {/* detail card for the selected day */}
            <section
              key={openDay}
              aria-label={`${day.name} feeding checklist`}
              className="animate-marlo-pop mt-4 origin-top rounded-3xl border-2 border-[var(--line)] bg-[var(--card)] p-5 shadow-[var(--shadow)] sm:p-6"
              style={{ animationDuration: ".3s" }}
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-2xl font-extrabold">
                  {day.name}
                  <span className="ml-2 text-base font-bold text-[var(--sub)]">{fmt(dates[openDay])}</span>
                </h2>
                {day.split ? (
                  <div className="flex items-center gap-1.5">
                    <FeederChip id="ashley" suffix="· AM" />
                    <FeederChip id="liv" suffix="· PM" />
                  </div>
                ) : (
                  <FeederChip id={day.slots.morning} suffix="· all day" />
                )}
              </div>

              {day.split && (
                <p className="mb-4 rounded-2xl border-2 border-dashed border-[#F2AECF] bg-[#FDEFF6] px-4 py-2 text-sm font-bold text-[#BE3D7F]">
                  ✂️ Split shift! Ashley covers Morning &amp; Midday, Liv covers Evening &amp; Night.
                </p>
              )}

              <ul className="grid gap-3 sm:grid-cols-2">
                {SLOTS.map(({ id, label, time, Icon }) => {
                  const key = `${openDay}-${id}`;
                  const entry = checks[key];
                  const checked = !!(entry && entry.on);
                  const fedBy = checked && entry.by && FEEDERS[entry.by] ? FEEDERS[entry.by] : null;
                  const feeder = FEEDERS[day.slots[id]];
                  return (
                    <li key={id}>
                      <button
                        onClick={() => toggle(openDay, id)}
                        aria-pressed={checked}
                        className={`group flex w-full items-center gap-3 rounded-2xl border-2 p-3.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BE3D7F] ${
                          checked
                            ? `border-transparent ${feeder.fill}`
                            : "border-[var(--line)] bg-[var(--card)]"
                        }`}
                      >
                        <span
                          className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl border-2 transition-colors ${
                            checked
                              ? "border-[#8CD9AF] bg-[#DFF5E7] text-[#2E8F60]"
                              : "border-[var(--line)] text-[var(--sub)] group-hover:border-[#F2AECF] group-hover:text-[#BE3D7F]"
                          }`}
                          aria-hidden="true"
                        >
                          {checked ? (
                            <Check
                              key={justPopped === key ? "pop" : "still"}
                              className={`h-6 w-6 ${justPopped === key ? "animate-marlo-pop" : ""}`}
                              strokeWidth={3.5}
                            />
                          ) : (
                            <Icon className="h-6 w-6" />
                          )}
                        </span>
                        <span className={`min-w-0 flex-1 ${checked ? "text-[#4A2B3A]" : ""}`}>
                          <span className={`font-display block font-extrabold leading-tight ${checked ? "opacity-60" : ""}`}>
                            {label}
                            {checked && (fedBy ? ` · fed by ${fedBy.name} ${fedBy.emoji}` : " · fed! 🐟")}
                          </span>
                          <span className={`block text-sm font-bold text-[var(--sub)] ${checked ? "line-through opacity-60" : ""}`}>
                            {time}
                          </span>
                        </span>
                        <span
                          className={`hidden shrink-0 sm:inline-flex items-center gap-1 rounded-full border-2 px-2 py-0.5 text-[11px] font-bold ${feeder.chip}`}
                        >
                          {feeder.emoji} {feeder.name}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              {dayDone(openDay) === SLOTS.length && (
                <p className="animate-marlo-pop mt-4 rounded-2xl bg-gradient-to-r from-[#FCE1EE] via-[#FFF3C9] to-[#DFF5E7] px-4 py-3 text-center font-display font-extrabold text-[#BE3D7F]">
                  All 4 meals done — {day.name} is purr-fect! 🎉😻
                </p>
              )}
            </section>
          </main>

          {/* ---------- reminders side panel ---------- */}
          <aside
            aria-label="Feeding reminders"
            className="h-fit rounded-3xl border-2 border-[#F5DE8C] bg-[#FFF9E3] p-5 text-[#5C4713] shadow-[var(--shadow)] lg:sticky lg:top-6"
          >
            <h2 className="font-display flex items-center gap-2 text-xl font-extrabold">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-[#FDE68A]" aria-hidden="true">📌</span>
              Reminders
            </h2>
            <ul className="mt-4 space-y-4 text-sm font-bold leading-relaxed">
              <li className="flex gap-3">
                <DoorClosed className="mt-0.5 h-5 w-5 shrink-0 text-[#B98A1D]" aria-hidden="true" />
                <span>
                  Feed Marlo in a <strong>separate room</strong> (the bathroom works great) with the{" "}
                  <strong>door shut</strong> so Tootsie &amp; the older cats can’t swoop in on the kitten food.
                </span>
              </li>
              <li className="flex gap-3">
                <Timer className="mt-0.5 h-5 w-5 shrink-0 text-[#B98A1D]" aria-hidden="true" />
                <span>
                  Give him <strong>15–20 minutes</strong> to eat in peace before opening the door.
                </span>
              </li>
              <li className="flex gap-3">
                <UtensilsCrossed className="mt-0.5 h-5 w-5 shrink-0 text-[#B98A1D]" aria-hidden="true" />
                <span>
                  <strong>Put leftovers away</strong> before letting Marlo back out — no snack raids, Tootsie!
                </span>
              </li>
            </ul>
            <div className="mt-5 flex items-center gap-2 rounded-2xl border-2 border-dashed border-[#F5DE8C] bg-white/60 px-3 py-2 text-xs font-bold text-[#8A6210] dark:bg-white/10">
              <Cat className="h-4 w-4 shrink-0" aria-hidden="true" />
              Growing kittens eat 4x a day — every checkmark counts!
            </div>
          </aside>
        </div>

        <footer className="mt-10 text-center text-sm font-bold text-[var(--sub)]">
          Made with <Heart className="inline h-4 w-4 -translate-y-px text-[#F48FBE]" aria-hidden="true" fill="currentColor" /> for
          Marlo · one shared link keeps the whole crew in sync
        </footer>
      </div>
    </div>
  );
}
