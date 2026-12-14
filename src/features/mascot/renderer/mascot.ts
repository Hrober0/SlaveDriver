// The mascot window. It draws the mascot at rest or carried, and its badges. It changes pointer
// input into press/release/menu messages. The main process moves the window.
import { BODY_COLOR, drawCritter, restingLook, CRITTER_H, CRITTER_W, LEFT_ARM, PX, type CritterLook, type Eyes } from '../../../shared/critter';
import type { SdBridge } from '../../../shared/ipc';
import { MASCOT_HURT_MS, MASCOT_JUMP_MS } from '../../../shared/mascot-timing';
import {
  MASCOT_CH, type BadgesMsg, type DragMsg, type MascotLayout, type MascotModelMsg, type MotionMsg,
  type ReactMsg,
} from '../protocol';
import { FPS, IDLE, MASCOT_DEFAULTS, REACTION, SLEEP, WORKING, type MascotConfig } from '../behavior';

declare global {
  interface Window {
    sd: SdBridge;
  }
}

const sd = window.sd;
const canvas = document.getElementById('c') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

/** Extra px around the sprite that also count as "on the mascot". */
const HIT_MARGIN = 5;
const SHAKE_WINDOW_MS = 1200;
const SHAKES_FOR_DIZZY = 4;

let layout: MascotLayout = { anchor: { x: 75, y: 80 }, width: 150, height: 140 };
let model: MascotModelMsg | null = null;
let badges: BadgesMsg = { waiting: 0, done: 0, working: 0 };
let dragging = false;
let vel = { vx: 0, vy: 0 };
/** Eased speed while carried. The eyes change with it, so they do not flicker between two faces. */
let carrySpeed = 0;
let hover = false;

// Pendulum for the swing while the mascot is carried or thrown.
let tilt = 0;
let tiltVel = 0;

// One-time reactions (performance.now() timestamps).
let landAt = -1e9;
let landImpact = 0;
let bumpAt = -1e9;
let bumpSide: 'x' | 'y' = 'y';
let cheerAt = -1e9;
let alarmAt = -1e9;
let dizzyUntil = 0;
let settings: MascotConfig = MASCOT_DEFAULTS;

// Calm idle state (RULES.md "Mascot behaviour").
const rand = (min: number, max: number) => min + Math.random() * (max - min);
let nextBlink = performance.now() + rand(IDLE.blinkGapMinMs, IDLE.blinkGapMaxMs);
let blinks: number[] = [];                 // start times of the current blink (or double blink)
let nextGlance = performance.now() + rand(IDLE.glanceGapMinMs, IDLE.glanceGapMaxMs);
let glanceAt = -1e9;
let glanceDir = 1;
/** The last time the user touched the mascot or an agent event arrived. The mascot stays awake near these times. */
let lastActivity = performance.now();
// Working: the next hammer strike (start time of the swing).
let hammerAt = -1e9;
let nextHammer = performance.now() + 800;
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

// ---- messages from the main process -------------------------------------------------------------

sd.on<MascotLayout>(MASCOT_CH.layout, (l) => {
  layout = l;
  resize();
});
sd.on<MascotModelMsg>(MASCOT_CH.model, (m) => { model = m; });
sd.on<BadgesMsg>(MASCOT_CH.badges, (b) => {
  if (b.waiting && !badges.waiting) { waitingSince = performance.now(); reminders = 0; }
  // Each change wakes the mascot, also when an agent starts or finishes work. The mascot sleeps
  // only sleepAfterSeconds after the last agent finished (M4).
  if (b.waiting !== badges.waiting || b.done !== badges.done || b.working !== badges.working) wake();
  badges = b;
});
sd.on<MascotConfig>(MASCOT_CH.settings, (c) => { settings = { ...MASCOT_DEFAULTS, ...c }; });
sd.on<MotionMsg>(MASCOT_CH.motion, (m) => {
  vel = m;
  // Count the hard direction changes. After enough shakes, the mascot is dizzy.
  const sign = Math.abs(m.vx) > 900 ? Math.sign(m.vx) : 0;
  if (sign && lastVxSign && sign !== lastVxSign) reversals.push(performance.now());
  if (sign) lastVxSign = sign;
});
sd.on<DragMsg>(MASCOT_CH.drag, (d) => {
  dragging = d.active;
  carrySpeed = 0;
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

/** True if the pointer is on the sprite (its box plus HIT_MARGIN), not only somewhere in the window. */
const nearMascot = (e: PointerEvent | MouseEvent) =>
  Math.abs(e.clientX - layout.anchor.x) <= CRITTER_W / 2 + HIT_MARGIN
  && Math.abs(e.clientY - layout.anchor.y) <= CRITTER_H / 2 + HIT_MARGIN;

/** Tells the main process when the pointer enters or leaves the mascot. Then the rest of the window lets clicks through. */
let reportedHit = false;
function reportHit(over: boolean): void {
  if (over === reportedHit) return;
  reportedHit = over;
  sd.send(MASCOT_CH.hit, over);
}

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
  reportHit(hover || canvas.hasPointerCapture(e.pointerId));
  if (hover) wake();
  canvas.style.cursor = dragging ? 'grabbing' : hover ? 'grab' : 'default';
});
canvas.addEventListener('pointerleave', () => { hover = false; reportHit(false); });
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

/** Returns the hop height for a series of `n` hops. Each hop takes `ms`. The series starts at `t0`. */
function hops(now: number, t0: number, n: number, ms: number, height: number): number {
  const t = now - t0;
  if (t < 0 || t > n * ms) return 0;
  return Math.abs(Math.sin((t / ms) * Math.PI)) * height;
}

/** True if something moves now and needs the full frame rate. */
function busy(now: number): boolean {
  const since = (t: number, ms: number) => now - t < ms + REACTION.activeTailMs;
  return dragging || puffs.length > 0 || Math.abs(tilt) > 0.01 || now < dizzyUntil
    || since(landAt, 400) || since(bumpAt, 180)
    || since(cheerAt, REACTION.cheer.hops * REACTION.cheer.hopMs)
    || since(alarmAt, Math.max(REACTION.alarm.hops * REACTION.alarm.hopMs, REACTION.markMs))
    || hammering(now);
}

const HAMMER_MS = WORKING.hammerRaiseMs + WORKING.hammerSmashMs + WORKING.hammerRestMs + WORKING.hammerReturnMs;

/** True during a hammer swing. The swing needs the full frame rate for about 0.9 s. */
function hammering(now: number): boolean {
  if (!badges.working || settings.workingAnimation !== 'hammer' || reducedMotion() || dragging) return false;
  if (now >= nextHammer) {
    hammerAt = now;
    nextHammer = now + HAMMER_MS + rand(WORKING.hammerGapMinMs, WORKING.hammerGapMaxMs);   // M3: random gaps
  }
  return now - hammerAt < HAMMER_MS;
}

function asleep(now: number): boolean {
  return settings.sleepAfterSeconds > 0 && !badges.waiting && !badges.working && !hover && !dragging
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
  // Calm: the loop runs rarely. Busy: the loop runs on each display frame.
  if (fps === FPS.active) requestAnimationFrame(loop);
  else setTimeout(() => requestAnimationFrame(loop), 1000 / fps);
}

function frame(now: number): void {
  const wall = Date.now();
  ctx.clearRect(0, 0, innerWidth, innerHeight);

  // During the hurt and hop, the overlay draws the mascot. This window stays empty.
  const m = model?.mascot;
  if (m && m.hitAt && wall - m.hitAt < MASCOT_HURT_MS + MASCOT_JUMP_MS) return;

  const calm = reducedMotion();
  const a = layout.anchor;
  let look: CritterLook = { x: a.x, y: a.y, legFrame: 0, now };   // legs do not move unless the mascot moves (M1)
  let eyes: Eyes = 'normal';
  const speed = Math.hypot(vel.vx, vel.vy);
  const dizzy = now < dizzyUntil || (dragging && isShaken(now));
  const sleeping = asleep(now);

  // Pendulum: the mascot swings against the motion while it is carried or flies.
  const tiltGoal = dragging && !calm ? Math.max(-1, Math.min(1, -vel.vx / 2200)) : 0;
  tiltVel += ((tiltGoal - tilt) * 90 - tiltVel * 7) / 60;
  tilt += tiltVel / 60;
  if (!dragging && Math.abs(tilt) < 0.01 && Math.abs(tiltVel) < 0.01) { tilt = 0; tiltVel = 0; }

  if (dragging) {
    // The user moves the mascot. Strong reactions are allowed now (M6).
    look = {
      ...look,
      tilt,
      tiltPivot: 'head',
      legFrame: calm ? 0 : Math.floor(now / (speed > 600 ? 70 : 140)),   // legs kick
      sy: 1.08, sx: 0.94,
      shadow: false,
    };
    // A slow carry is a happy ride. A fast carry gets round eyes that look where it goes. A very
    // fast carry makes it squeeze the eyes shut. Shaken: dizzy (M6).
    carrySpeed += (speed - carrySpeed) * 0.12;
    eyes = dizzy ? 'dizzy' : carrySpeed > 2200 ? 'shut' : carrySpeed > 700 ? 'wide' : 'happy';
    if (eyes === 'wide' && speed > 1) look.look = { x: vel.vx / speed, y: vel.vy / speed };
  } else {
    const breath = calm ? { periodMs: 1, amount: 0 }
      : sleeping ? { periodMs: SLEEP.breathPeriodMs, amount: SLEEP.breathAmount }
        : { periodMs: IDLE.breathPeriodMs, amount: IDLE.breathAmount };
    const resting = restingLook(m?.hitAt ? m.hitAt + MASCOT_HURT_MS + MASCOT_JUMP_MS : 0, wall, breath);
    look = { ...look, ...resting, tilt: tilt || 0 };
    // Landing after a carry or a throw: a short drop, then a squash.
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
    // Agent event: one short reaction, then calm again (M5). With reduced motion, only the eyes react.
    const c = REACTION.cheer, al = REACTION.alarm;
    const cheering = now - cheerAt < c.hops * c.hopMs;
    const alarmed = now - alarmAt < al.hops * al.hopMs;
    if (!calm) look.lift = (look.lift ?? 0) + hops(now, cheerAt, c.hops, c.hopMs, c.height) + hops(now, alarmAt, al.hops, al.hopMs, al.height);
    if (cheering) eyes = 'happy';
    else if (alarmed) eyes = 'wide';

    // Waiting agent: no loop motion. Only a reminder hop at intervals, a few times at most (M5).
    if (badges.waiting && settings.remindEveryMinutes > 0 && reminders < settings.maxReminders
      && now - waitingSince > settings.remindEveryMinutes * 60_000) {
      reminders++;
      waitingSince = now;
      alarmAt = now;
    }

    if (sleeping) {
      eyes = 'closed';
    } else if (eyes === 'normal') {
      if (badges.working && !hover) {
        look.look = { ...(settings.workingAnimation === 'hammer' ? WORKING.hammerLook : WORKING.look) };   // the eyes look at the work (M9)
      }
      if (hover) {
        look.look = { x: 0, y: -1 };
      } else if (!calm) {
        // A rare look to one side (M3).
        if (now > nextGlance) {
          glanceAt = now;
          glanceDir = Math.random() < 0.5 ? -1 : 1;
          nextGlance = now + rand(IDLE.glanceGapMinMs, IDLE.glanceGapMaxMs);
        }
        if (now - glanceAt < IDLE.glanceMs) look.look = { x: glanceDir, y: 0 };
      }
      // Blinks at random gaps. Some blinks are double blinks (M3).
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
  const showWork = !sleeping && !!badges.working && !dragging && now - alarmAt >= REACTION.markMs;
  // The left arm holds the hammer and moves with it. Thus drawHammer draws this arm, not the sprite.
  if (showWork && settings.workingAnimation === 'hammer') look.hideLeftArm = true;

  drawPuffs(now);
  drawCritter(ctx, look);
  const headY = a.y - CRITTER_H / 2 - (look.lift ?? 0);
  if (dizzy) drawStars(a.x, headY - 6, calm ? 0 : now);
  if (dragging && speed > 1400 && !calm) drawSweat(a.x, headY + 6, now);
  if (!dragging && now - alarmAt < REACTION.markMs) drawMark('!', a.x, headY - 14, '#ffd43b');
  if (sleeping) drawZ(a.x + CRITTER_W / 2 - 6, headY, now, calm);
  else if (showWork) drawWorking(a.x, headY, a.y + CRITTER_H / 2, now, calm);
  drawBadges(a.x + CRITTER_W / 2 - 2, headY + 2);
}

/** Shows that an agent works, in the configured style (M9). `headY` is the top of the sprite. */
function drawWorking(x: number, headY: number, groundY: number, now: number, still: boolean): void {
  switch (settings.workingAnimation) {
    case 'gears': drawGears(x, headY, still ? 0 : now); break;
    case 'hammer': drawHammer(x, headY, groundY, now, still); break;
    case 'dots': drawDots(x, headY - 9, now, still); break;
    case 'none': break;
  }
}

/** Draws one gear: `teeth` square teeth around a disc with a hole. */
function gear(cx: number, cy: number, r: number, teeth: number, angle: number, fill: string): void {
  const outer = r + 2.6;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const w = (Math.PI / teeth) * 0.55;          // half tooth width (angle)
    ctx.lineTo(Math.cos(a0 - w * 1.6) * r, Math.sin(a0 - w * 1.6) * r);
    ctx.lineTo(Math.cos(a0 - w) * outer, Math.sin(a0 - w) * outer);
    ctx.lineTo(Math.cos(a0 + w) * outer, Math.sin(a0 + w) * outer);
    ctx.lineTo(Math.cos(a0 + w * 1.6) * r, Math.sin(a0 + w * 1.6) * r);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 1.2;
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(30,30,30,0.85)';
  ctx.fill();
  ctx.restore();
}

/** Draws two meshed gears above the head. They turn slowly (the big gear turns one time per gearTurnMs). */
function drawGears(x: number, headY: number, now: number): void {
  const big = { r: 7.5, teeth: 8 }, small = { r: 5, teeth: 6 };
  const a = (now / WORKING.gearTurnMs) * Math.PI * 2;
  const b = { x: x - 7, y: headY - 17 };
  const dist = big.r + small.r + 2.8;
  const dir = 0.62;                               // radians: the small gear is down and to the right
  const s = { x: b.x + Math.cos(dir) * dist, y: b.y + Math.sin(dir) * dist };
  ctx.save();
  ctx.globalAlpha = 0.9;
  gear(b.x, b.y, big.r, big.teeth, a, '#ced4da');
  // The small gear turns in the opposite direction, faster by the tooth ratio. Its offset of half a
  // tooth makes the teeth mesh.
  gear(s.x, s.y, small.r, small.teeth, -a * (big.teeth / small.teeth) + Math.PI / small.teeth + dir * (1 + big.teeth / small.teeth), '#adb5bd');
  ctx.restore();
}

// Arm and hammer geometry, in px. The arm turns at the shoulder (body edge). The hammer handle is
// across the hand and points up at rest. Thus a down swing of the arm moves the hammer head down onto the anvil.
const ARM_LEN = LEFT_ARM.cols * PX;            // same length as the arm of the sprite
const ARM_W = LEFT_ARM.rows * PX;
const HANDLE = 15;
const HEAD = { w: 13, h: 6 };                  // across / along the handle
/** The position along the arm where the fist holds the handle. */
const HAND = ARM_LEN - 3;
// Radians, the angle of the arm down from horizontal. At `hit`, the arm points almost straight down.
// Then the handle is almost horizontal, and the face of the hammer head comes down level on the anvil.
const SWING = { rest: 0, raised: -0.55, hit: 1.35 };

/** Returns the arm angle for a swing that started `t` ms ago (see WORKING.hammer*). */
function swingAngle(t: number): number {
  const W = WORKING;
  const ease = (k: number) => 1 - (1 - k) * (1 - k);
  if (t < W.hammerRaiseMs) return SWING.rest + (SWING.raised - SWING.rest) * ease(t / W.hammerRaiseMs);
  if ((t -= W.hammerRaiseMs) < W.hammerSmashMs) return SWING.raised + (SWING.hit - SWING.raised) * (t / W.hammerSmashMs) ** 2;
  if ((t -= W.hammerSmashMs) < W.hammerRestMs) return SWING.hit;
  if ((t -= W.hammerRestMs) < W.hammerReturnMs) return SWING.hit + (SWING.rest - SWING.hit) * ease(t / W.hammerReturnMs);
  return SWING.rest;
}

/** Returns the local frame of the arm during the swing: origin at the shoulder, +x out along the arm, -y "up". */
function armFrame(shoulder: { x: number; y: number }, ang: number) {
  const dx = -Math.cos(ang), dy = Math.sin(ang);          // along the arm (to the left, turned down)
  const ux = -Math.sin(ang), uy = -Math.cos(ang);         // "up" of the arm (handle direction)
  return (along: number, up: number) => ({ x: shoulder.x + dx * along + ux * up, y: shoulder.y + dy * along + uy * up });
}

/** Draws the left arm. The arm swings a hammer onto a very small anvil, at random gaps (M9). */
function drawHammer(x: number, headY: number, groundY: number, now: number, still: boolean): void {
  const shoulder = { x: x - CRITTER_W / 2 + ARM_LEN, y: headY + (LEFT_ARM.rowTop + LEFT_ARM.rows / 2) * PX };
  const ang = still ? SWING.rest : swingAngle(now - hammerAt);
  const hitT = now - hammerAt - WORKING.hammerRaiseMs - WORKING.hammerSmashMs;

  // The anvil is below the lowest point of the hammer head at the strike. The anvil does not move.
  const hitAt = armFrame(shoulder, SWING.hit);
  const faceA = hitAt(HAND + HEAD.w / 2, HANDLE), faceB = hitAt(HAND + HEAD.w / 2, HANDLE + HEAD.h);
  const land = { x: (faceA.x + faceB.x) / 2, y: Math.max(faceA.y, faceB.y) + 1 };
  drawAnvil(land.x, land.y, groundY);

  const at = armFrame(shoulder, ang);
  const poly = (pts: Array<{ x: number; y: number }>, fill: string, stroke = 'rgba(255,240,220,0.5)') => {
    ctx.beginPath();
    pts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  };
  ctx.save();
  // The handle goes from the fist up to the hammer head. The hammer head is across the end of the handle.
  const hand = HAND;
  poly([at(hand - 1.5, 0), at(hand + 1.5, 0), at(hand + 1.5, HANDLE), at(hand - 1.5, HANDLE)], '#8d5a3b', 'rgba(0,0,0,0.45)');
  poly([at(hand - HEAD.w / 2, HANDLE), at(hand + HEAD.w / 2, HANDLE), at(hand + HEAD.w / 2, HANDLE + HEAD.h), at(hand - HEAD.w / 2, HANDLE + HEAD.h)],
    '#adb5bd', 'rgba(0,0,0,0.6)');
  // The arm, in body colour, over the end of the handle (the fist).
  poly([at(-1, -ARM_W / 2), at(ARM_LEN, -ARM_W / 2), at(ARM_LEN, ARM_W / 2), at(-1, ARM_W / 2)], BODY_COLOR);
  ctx.restore();

  // Some sparks at the strike.
  if (!still && hitT >= 0 && hitT < 220) {
    const k = hitT / 220;
    ctx.save();
    ctx.fillStyle = `rgba(255, 212, 59, ${1 - k})`;
    for (const [dx, dy] of [[-1, -1], [1, -1.3], [-0.3, -1.6]]) {
      ctx.fillRect(land.x + dx * (3 + k * 10), land.y + dy * (2 + k * 9), 2, 2);
    }
    ctx.restore();
  }
}

/** Draws a small anvil. Its face is at `topY` and its base is on `groundY`. */
function drawAnvil(cx: number, topY: number, groundY: number): void {
  ctx.save();
  ctx.fillStyle = '#495057';
  ctx.strokeStyle = 'rgba(255,240,220,0.35)';
  ctx.lineWidth = 1;
  const waist = Math.max(3, groundY - topY - 9);
  ctx.beginPath();
  ctx.moveTo(cx - 15, topY + 1);
  ctx.lineTo(cx - 8, topY);
  ctx.lineTo(cx + 9, topY);
  ctx.lineTo(cx + 9, topY + 5);
  ctx.lineTo(cx - 8, topY + 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  const rect = (rx: number, ry: number, rw: number, rh: number) => { ctx.fillRect(rx, ry, rw, rh); ctx.strokeRect(rx, ry, rw, rh); };
  rect(cx - 3, topY + 5, 7, waist);
  rect(cx - 7, topY + 5 + waist, 15, 4);
  ctx.restore();
}

/** Draws a quiet "…". One dot at a time is lit, and the lit dot changes slowly. */
function drawDots(x: number, y: number, now: number, still: boolean): void {
  const lit = still ? -1 : Math.floor(now / WORKING.dotStepMs) % 3;
  ctx.save();
  ctx.fillStyle = '#e9ecef';
  for (let i = 0; i < 3; i++) {
    ctx.globalAlpha = i === lit ? 0.75 : 0.3;
    ctx.beginPath();
    ctx.arc(x + (i - 1) * 7, y, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Draws a faint "z" that rises at intervals while the mascot sleeps (M4). */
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

/** Draws the badges. Badges do not move: they show a state and have no animation (M5). */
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
