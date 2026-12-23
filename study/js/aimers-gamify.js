// Duolingo-style client gamification helpers for AIMERS previews & lessons.
// Tracks XP, daily goal, streak days, best combo, badges, floating "+XP" pops,
// and lightweight 2D confetti bursts (automatically disabled in reduced-motion/low-power).

import { playSfx } from "./aimers-sfx.js";

const KEY = "aimers_gamify_v1";
const DAILY_GOAL = 50;

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function yesterdayKey() {
  const d = new Date(Date.now() - 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function defaults() {
  return {
    xp: 0,
    todayXp: 0,
    lastDay: "",
    streakDays: 1,
    bestCombo: 0,
    lessonsDone: [],
    quizzesDone: 0,
    badges: [],
  };
}

export function loadGamify() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!raw || typeof raw !== "object") return defaults();
    const t = todayKey();
    const base = { ...defaults(), ...raw };
    if (base.lastDay && base.lastDay !== t) {
      base.todayXp = 0;
      if (base.lastDay !== yesterdayKey()) base.streakDays = 1;
    }
    if (!Array.isArray(base.lessonsDone)) base.lessonsDone = [];
    if (!Array.isArray(base.badges)) base.badges = [];
    return base;
  } catch {
    return defaults();
  }
}

function saveGamify(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ }
}

export function levelForXp(xp) {
  const total = Math.max(0, Number(xp) || 0);
  const level = Math.floor(total / 100) + 1;
  const into = total % 100;
  const titles = ["Explorer", "Spark", "Scholar", "Strategist", "Master", "Legend"];
  return { level, into, next: 100, title: titles[Math.min(titles.length - 1, level - 1)] };
}

export function awardXp(amount, meta = {}) {
  const pts = Math.max(0, Math.round(Number(amount) || 0));
  const st = loadGamify();
  const t = todayKey();
  if (!st.lastDay) st.streakDays = Math.max(1, st.streakDays || 1);
  else if (st.lastDay === yesterdayKey()) st.streakDays = (st.streakDays || 0) + 1;
  else if (st.lastDay !== t) st.streakDays = 1;
  st.lastDay = t;
  const prevGoalHit = st.todayXp >= DAILY_GOAL;
  st.xp += pts;
  st.todayXp += pts;
  const goalJustHit = !prevGoalHit && st.todayXp >= DAILY_GOAL;
  if (meta.combo && meta.combo > st.bestCombo) st.bestCombo = meta.combo;
  const newBadges = [];
  const grant = (id, label) => {
    if (!st.badges.includes(id)) { st.badges.push(id); newBadges.push({ id, label }); }
  };
  if (st.xp >= 10) grant("first_spark", "First Spark");
  if ((meta.combo || 0) >= 3) grant("combo_3", "On Fire 3×");
  if (goalJustHit) grant("daily_goal", "Daily Goal!");
  if (meta.lessonId && !st.lessonsDone.includes(meta.lessonId)) {
    st.lessonsDone.push(meta.lessonId);
    if (st.lessonsDone.length === 1) grant("first_lesson", "Lesson Finisher");
    if (st.lessonsDone.length >= 4) grant("all_samples", "Explorer All-Star");
  }
  if (meta.quizDone) {
    st.quizzesDone = (st.quizzesDone || 0) + 1;
    grant("quiz_ace", "Quiz Challenger");
  }
  saveGamify(st);
  return { state: st, awarded: pts, goalJustHit, newBadges, dailyGoal: DAILY_GOAL };
}

export function getDailyGoal() {
  return DAILY_GOAL;
}

export function spawnXpPop(container, text, opts = {}) {
  if (!container) return;
  const pop = document.createElement("div");
  pop.className = "p3-xp-pop" + (opts.combo >= 3 ? " is-combo" : "") + (opts.tone === "goal" ? " is-goal" : "");
  pop.setAttribute("aria-hidden", "true");
  pop.textContent = text;
  if (typeof opts.x === "number" && typeof opts.y === "number") {
    pop.style.left = `${Math.round(opts.x)}px`;
    pop.style.top = `${Math.round(opts.y)}px`;
  }
  container.append(pop);
  if (!opts.silent) playSfx(opts.combo >= 3 ? "combo" : "xp", { combo: opts.combo || 1 });
  setTimeout(() => pop.remove(), 1150);
}

export function launchConfetti(container, opts = {}) {
  if (!container || opts.reducedMotion) return;
  if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const canvas = document.createElement("canvas");
  canvas.className = "p3-confetti";
  canvas.setAttribute("aria-hidden", "true");
  const w = container.clientWidth || window.innerWidth;
  const h = container.clientHeight || window.innerHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(h * dpr));
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const g = canvas.getContext("2d");
  if (!g) return;
  g.scale(dpr, dpr);
  container.append(canvas);

  const colors = opts.colors || ["#58cc02", "#f2b35e", "#4fd1c5", "#7ec4f2", "#f07d6a", "#f3ead8"];
  const count = opts.count || 64;
  const cx = opts.x ?? w * 0.5;
  const cy = opts.y ?? h * 0.42;
  const parts = Array.from({ length: count }, (_, i) => {
    const ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
    const spd = 220 + Math.random() * 340;
    return {
      x: cx + (Math.random() - 0.5) * 32,
      y: cy + (Math.random() - 0.5) * 18,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 60,
      w: 5 + Math.random() * 6,
      h: 3 + Math.random() * 5,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 12,
      color: colors[i % colors.length],
      life: 0,
      max: 1.05 + Math.random() * 0.75,
    };
  });

  let prev = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    g.clearRect(0, 0, w, h);
    let alive = 0;
    for (const p of parts) {
      p.life += dt;
      if (p.life >= p.max) continue;
      alive++;
      p.vy += 680 * dt;
      p.vx *= 0.99;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      const alpha = Math.max(0, 1 - (p.life / p.max) ** 1.8);
      g.save();
      g.globalAlpha = alpha;
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      g.fillStyle = p.color;
      g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      g.restore();
    }
    if (alive > 0 && canvas.isConnected) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}

export const AimersGamify = Object.freeze({
  load: loadGamify,
  awardXp,
  levelForXp,
  getDailyGoal,
  spawnXpPop,
  launchConfetti,
});
