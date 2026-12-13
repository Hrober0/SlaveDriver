// The mascot window: draws the resting/carried mascot and its badges, and turns
// pointer input into press/release/menu messages. Main does the actual moving.
import { drawCritter, restingLook, CRITTER_H, CRITTER_W, type CritterLook, type Eyes } from '../../../shared/critter';
import type { SdBridge } from '../../../shared/ipc';
import { MASCOT_HURT_MS, MASCOT_JUMP_MS } from '../../../shared/mascot-timing';
import {
  MASCOT_CH, type BadgesMsg, type DragMsg, type MascotLayout, type MascotModelMsg, type MotionMsg,
  type ReactMsg,
} from '../protocol';
import { FPS, IDLE, MASCOT_DEFAULTS, REACTION, SLEEP, type MascotConfig } from '../behavior';

declare global {
  interface Window {
    sd: SdBridge;
  }
}

const sd = window.sd;
const canvas = document.getElementById('c') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

const GRAB_RADIUS = 46;
const SHAKE_WINDOW_MS = 1200;
const SHAKES_FOR_DIZZY = 4;

let layout: MascotLayout = { anchor: { x: 75, y: 80 }, width: 150, height: 140 };
let model: MascotModelMsg | null = null;
let badges: BadgesMsg = { waiting: 0, done: 0, working: 0 };
let dragging = false;
let vel = { vx: 0, vy: 0 };
let hover = false;

// Pendulum for the dangle while carried / thrown.
let tilt = 0;
let tiltVel = 0;

// One-shot reactions (performance.now() timestamps).
let landAt = -1e9;
let landImpact = 0;
let bumpAt = -1e9;
let bumpSide: 'x' | 'y' = 'y';
let cheerAt = -1e9;
let alarmAt = -1e9;
let dizzyUntil = 0;
let settings: MascotConfig = MASCOT_DEFAULTS;

// Calm-idle state (RULES.md "Mascot behaviour").
const rand = (min: number, max: number) => min + Math.random() * (max - min);
let nextBlink = performance.now() + rand(IDLE.blinkGapMinMs, IDLE.blinkGapMaxMs);
let blinks: number[] = [];                 // start times of the current blink (or double blink)
let nextGlance = performance.now() + rand(IDLE.glanceGapMinMs, IDLE.glanceGapMaxMs);
let glanceAt = -1e9;
let glanceDir = 1;
/** Last time the user touched it or an agent had news: it stays awake around these. */
let lastActivity = performance.now();
// Reminders while an agent waits.
let waitingSince = 0;
let reminders = 0;

const osReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const reducedMotion = () => settings.reduceMotion === 'always' || (settings.reduceMotion === 'auto' && osReducedMotion.matches);
const wake = () => { lastActivity = performance.now(); };
const reversals: number[] = [];
let lastVxSign = 0;

interface Puff { x: number; y: number; vx: number; vy: number; t0: number }
let puffs: Puff[] = [];

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  if (canvas.width === w && canvas.height === h) return;
  canvas.width = w;
  canvas.height = h;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', resize);
resize();

// ---- messages from main -------------------------------------------------------------------------

sd.on<MascotLayout>(MASCOT_CH.layout, (l) => {
  layout = l;
  resize();
});
sd.on<MascotModelMsg>(MASCOT_CH.model, (m) => { model = m; });
sd.on<BadgesMsg>(MASCOT_CH.badges, (b) => {
  if (b.waiting && !badges.waiting) { waitingSince = performance.now(); reminders = 0; }
  if (b.waiting !== badges.waiting || b.done !== badges.done) wake();
  badges = b;
});
sd.on<MascotConfig>(MASCOT_CH.settings, (c) => { settings = { ...MASCOT_DEFAULTS, ...c }; });
sd.on<MotionMsg>(MASCOT_CH.motion, (m) => {
  vel = m;
  // Count hard direction changes: shake it enough and it gets dizzy.
  const sign = Math.abs(m.vx) > 900 ? Math.sign(m.vx) : 0;
  if (sign && lastVxSign && sign !== lastVxSign) reversals.push(performance.now());
  if (sign) lastVxSign = sign;
});
sd.on<DragMsg>(MASCOT_CH.drag, (d) => {
  dragging = d.active;
  wake();
  if (d.active) {
    reversals.length = 0;
    lastVxSign = 0;
  } else {
    vel = { vx: 0, vy: 0 };
    if (isShaken(performance.now())) dizzyUntil = performance.now() + 2600;
  }
});
sd.on<ReactMsg>(MASCOT_CH.react, (r) => {
  const now = performance.now();
  wake();
  switch (r.kind) {
    case 'land':
      landAt = now;
      landImpact = r.impact;
      tilt = 0;
      tiltVel = 0;
      if (r.impact > 0.15) addPuffs(now, r.impact);
      break;
    case 'bump': bumpAt = now; bumpSide = r.side; break;
    case 'cheer': cheerAt = now; break;
    case 'alarm': alarmAt = now; waitingSince = now; reminders = 0; break;
  }
});

// ---- input --------------------------------------------------------------------------------------

const nearMascot = (e: PointerEvent | MouseEvent) =>
  Math.hypot(e.clientX - layout.anchor.x, e.clientY - layout.anchor.y) < GRAB_RADIUS;

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !nearMascot(e)) return;
  canvas.setPointerCapture(e.pointerId);
  sd.send(MASCOT_CH.press);
});
const release = (e: PointerEvent) => {
  if (!canvas.hasPointerCapture(e.pointerId)) return;
  canvas.releasePointerCapture(e.pointerId);
  sd.send(MASCOT_CH.release);
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('pointermove', (e) => {
  if (canvas.hasPointerCapture(e.pointerId)) sd.send(MASCOT_CH.pointer, { x: e.screenX, y: e.screenY });
  hover = nearMascot(e);
  if (hover) wake();
  canvas.style.cursor = dragging ? 'grabbing' : hover ? 'grab' : 'default';
});
canvas.addEventListener('pointerleave', () => { hover = false; });
addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (nearMascot(e)) sd.send(MASCOT_CH.menu);
});

// ---- animation ----------------------------------------------------------------------------------

function isShaken(now: number): boolean {
  while (reversals.length && now - reversals[0] > SHAKE_WINDOW_MS) reversals.shift();
  return reversals.length >= SHAKES_FOR_DIZZY;
}

function addPuffs(now: number, impact: number): void {
  const feet = { x: layout.anchor.x, y: layout.anchor.y + CRITTER_H / 2 };
  const n = Math.round(4 + impact * 8);
  for (let i = 0; i < n; i++) {
    const dir = i % 2 ? 1 : -1;
    puffs.push({ x: feet.x + dir * 10, y: feet.y, vx: dir * (30 + Math.random() * 90 * (0.5 + impact)), vy: -10 - Math.random() * 40, t0: now });
  }
}

/** Hop height for a burst of `n` hops of `ms` each starting at `t0`. */
function hops(now: number, t0: number, n: number, ms: number, height: number): number {
  const t = now - t0;
  if (t < 0 || t > n * ms) return 0;
  return Math.abs(Math.sin((t / ms) * Math.PI)) * height;
}

/** Is anything moving right now that needs full frame rate? */
function busy(now: number): boolean {
  const since = (t: number, ms: number) => now - t < ms + REACTION.activeTailMs;
  return dragging || puffs.length > 0 || Math.abs(tilt) > 0.01 || now < dizzyUntil
    || since(landAt, 400) || since(bumpAt, 180)
    || since(cheerAt, REACTION.cheer.hops * REACTION.cheer.hopMs)
    || since(alarmAt, Math.max(REACTION.alarm.hops * REACTION.alarm.hopMs, REACTION.markMs));
}

function asleep(now: number): boolean {
  return settings.sleepAfterSeconds > 0 && !badges.waiting && !hover && !dragging
    && now - lastActivity > settings.sleepAfterSeconds * 1000;
}

let lastDraw = 0;
function loop(): void {
  const now = performance.now();
  const fps = busy(now) ? FPS.active : asleep(now) ? FPS.asleep : FPS.calm;
  if (now - lastDraw >= 1000 / fps - 2) {
    lastDraw = now;
    frame(now);
  }
  // Calm: wake up rarely. Busy: every display frame.
  if (fps === FPS.active) requestAnimationFrame(loop);
  else setTimeout(() => requestAnimationFrame(loop), 1000 / fps);
}

function frame(now: number): void {
  const wall = Date.now();
  ctx.clearRect(0, 0, innerWidth, innerHeight);

  // While the whip overlay plays the hurt + hop, it draws the mascot; we stay empty.
  const m = model?.mascot;
  if (m && m.hitAt && wall - m.hitAt < MASCOT_HURT_MS + MASCOT_JUMP_MS) return;

  const calm = reducedMotion();
  const a = layout.anchor;
  let look: CritterLook = { x: a.x, y: a.y, legFrame: 0, now };   // legs still unless moving (M1)
  let eyes: Eyes = 'normal';
  const speed = Math.hypot(vel.vx, vel.vy);
  const dizzy = now < dizzyUntil || (dragging && isShaken(now));
  const sleeping = asleep(now);

  // Pendulum: swings against the motion while carried or flying.
  const target = dragging && !calm ? Math.max(-1, Math.min(1, -vel.vx / 2200)) : 0;
  tiltVel += ((target - tilt) * 90 - tiltVel * 7) / 60;
  tilt += tiltVel / 60;
  if (!dragging && Math.abs(tilt) < 0.01 && Math.abs(tiltVel) < 0.01) { tilt = 0; tiltVel = 0; }

  if (dragging) {
    // The user is moving it: it may react as much as it likes (M6).
    look = {
      ...look,
      tilt,
      tiltPivot: 'head',
      legFrame: calm ? 0 : Math.floor(now / (speed > 600 ? 70 : 140)),   // kicking
      sy: 1.08, sx: 0.94,
      shadow: false,
    };
    eyes = dizzy ? 'dizzy' : speed > 2200 ? 'shut' : 'wide';
  } else {
    const breath = calm ? { periodMs: 1, amount: 0 }
      : sleeping ? { periodMs: SLEEP.breathPeriodMs, amount: SLEEP.breathAmount }
        : { periodMs: IDLE.breathPeriodMs, amount: IDLE.breathAmount };
    const resting = restingLook(m?.hitAt ? m.hitAt + MASCOT_HURT_MS + MASCOT_JUMP_MS : 0, wall, breath);
    look = { ...look, ...resting, tilt: tilt || 0 };
    // Landing from a carry or throw: short drop, then squash.
    const sinceLand = now - landAt;
    if (!calm && sinceLand < 110) {
      look.lift = (1 - sinceLand / 110) * 16;
    } else if (!calm && sinceLand < 400) {
      const k = 1 - (sinceLand - 110) / 290;
      const s = 0.25 + landImpact * 0.35;
      look.sy = 1 - s * k;
      look.sx = 1 + s * 0.85 * k;
      look.lift = 0;
    }
    const sinceBump = now - bumpAt;
    if (!calm && sinceBump < 180) {
      const k = 1 - sinceBump / 180;
      if (bumpSide === 'x') look.sx = 1 - 0.3 * k; else look.sy = 1 - 0.3 * k;
    }
    // Agent news: one short reaction, then calm again (M5). Reduced motion: eyes only.
    const c = REACTION.cheer, al = REACTION.alarm;
    const cheering = now - cheerAt < c.hops * c.hopMs;
    const alarmed = now - alarmAt < al.hops * al.hopMs;
    if (!calm) look.lift = (look.lift ?? 0) + hops(now, cheerAt, c.hops, c.hopMs, c.height) + hops(now, alarmAt, al.hops, al.hopMs, al.height);
    if (cheering) eyes = 'happy';
    else if (alarmed) eyes = 'wide';

    // Waiting agent: no looping motion, just an occasional reminder hop, a few times at most (M5).
    if (badges.waiting && settings.remindEveryMinutes > 0 && reminders < settings.maxReminders
      && now - waitingSince > settings.remindEveryMinutes * 60_000) {
      reminders++;
      waitingSince = now;
      alarmAt = now;
    }

    if (sleeping) {
      eyes = 'closed';
    } else if (eyes === 'normal') {
      if (hover) {
        look.look = { x: 0, y: -1 };
      } else if (!calm) {
        // Rare glance to one side (M3).
        if (now > nextGlance) {
          glanceAt = now;
          glanceDir = Math.random() < 0.5 ? -1 : 1;
          nextGlance = now + rand(IDLE.glanceGapMinMs, IDLE.glanceGapMaxMs);
        }
        if (now - glanceAt < IDLE.glanceMs) look.look = { x: glanceDir, y: 0 };
      }
      // Blinks at random gaps, sometimes a double blink (M3).
      if (now > nextBlink) {
        blinks = Math.random() < IDLE.doubleBlinkChance ? [now, now + IDLE.blinkMs * 2.2] : [now];
        nextBlink = now + rand(IDLE.blinkGapMinMs, IDLE.blinkGapMaxMs);
      }
      if (blinks.some((t) => now >= t && now - t < IDLE.blinkMs)) eyes = 'closed';
    }
    if (dizzy) {
      eyes = 'dizzy';
      if (!calm) look.tilt = Math.sin(now / 140) * 0.18;
    }
  }
  look.eyes = eyes;

  drawPuffs(now);
  drawCritter(ctx, look);
  const headY = a.y - CRITTER_H / 2 - (look.lift ?? 0);
  if (dizzy) drawStars(a.x, headY - 6, calm ? 0 : now);
  if (dragging && speed > 1400 && !calm) drawSweat(a.x, headY + 6, now);
  if (!dragging && now - alarmAt < REACTION.markMs) drawMark('!', a.x, headY - 14, '#ffd43b');
  if (sleeping) drawZ(a.x + CRITTER_W / 2 - 6, headY, now, calm);
  drawBadges(a.x + CRITTER_W / 2 - 2, headY + 2);
}

/** A faint "z" drifting up now and then while asleep (M4). */
function drawZ(x: number, y: number, now: number, still: boolean): void {
  const t = still ? 0.5 : (now % SLEEP.zEveryMs) / SLEEP.zRiseMs;
  if (t > 1) return;
  ctx.save();
  ctx.globalAlpha = 0.55 * Math.sin(Math.PI * t);
  ctx.fillStyle = '#e9ecef';
  ctx.font = `700 ${10 + t * 4}px system-ui, sans-serif`;
  ctx.fillText('z', x + t * 8, y - 4 - t * 18);
  ctx.restore();
}

function drawPuffs(now: number): void {
  puffs = puffs.filter((p) => now - p.t0 < 450);
  for (const p of puffs) {
    const t = (now - p.t0) / 1000;
    ctx.fillStyle = `rgba(220, 210, 200, ${0.7 * (1 - (now - p.t0) / 450)})`;
    ctx.beginPath();
    ctx.arc(p.x + p.vx * t, p.y + p.vy * t, 3 + t * 14, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawStars(x: number, y: number, now: number): void {
  ctx.save();
  ctx.fillStyle = '#ffd43b';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let i = 0; i < 3; i++) {
    const a = now / 300 + (i * Math.PI * 2) / 3;
    ctx.fillText('★', x + Math.cos(a) * 26, y + Math.sin(a) * 7);
  }
  ctx.restore();
}

function drawSweat(x: number, y: number, now: number): void {
  ctx.save();
  ctx.fillStyle = 'rgba(120, 190, 255, 0.9)';
  for (let i = 0; i < 2; i++) {
    const t = ((now / 400 + i * 0.5) % 1);
    const side = i ? 1 : -1;
    ctx.beginPath();
    ctx.arc(x + side * (CRITTER_W / 2 + 4 + t * 10), y - 4 + t * 12, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawMark(text: string, x: number, y: number, color: string): void {
  ctx.save();
  ctx.font = '900 20px Impact, "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(0,0,0,0.8)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Badges sit still: state is shown, not animated (M5). */
function drawBadges(x: number, y: number): void {
  const items: Array<[string, string]> = [];
  if (badges.waiting) items.push([badges.waiting > 1 ? `?${badges.waiting}` : '?', '#fab005']);
  if (badges.done) items.push([badges.done > 1 ? `✓${badges.done}` : '✓', '#40c057']);
  items.forEach(([label, color], i) => {
    const cx = x + i * 8, cy = y - 4 - i * 20;
    ctx.save();
    ctx.font = '800 12px system-ui, sans-serif';
    const w = Math.max(18, ctx.measureText(label).width + 10);
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, cy - 9, w, 18, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1a1a1a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + 0.5);
    ctx.restore();
  });
}

requestAnimationFrame(loop);
sd.send(MASCOT_CH.ready);
