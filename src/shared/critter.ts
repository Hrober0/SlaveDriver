// Pixel art of the mascot and its hit pose. The overlay and the mascot window both use this file.
import type { Point } from './geometry';
import { MASCOT_HURT_MS, MASCOT_JUMP_MS } from './mascot-timing';
import type { SharedMascot } from './types';

export const MASCOT_HIT_RADIUS = 34;
export const PX = 5;                 // size of one sprite pixel

// Original pixel art of the mascot. '#' is body, 'e' is eye.
const SPRITE = [
  '..##########..',
  '..#e######e#..',
  '..#e######e#..',
  '##############',
  '##############',
  '..##########..',
  '..##########..',
];
const LEGS = [
  ['..#.#....#.#..', '..#.#....#.#..'],
  ['...#.#..#.#...', '...#.#..#.#...'],
];
export const CRITTER_W = SPRITE[0].length * PX;
export const CRITTER_H = (SPRITE.length + 2) * PX;
export const BODY_COLOR = '#d97757';
const INK = '#2a1610';

export type Eyes = 'normal' | 'shut' | 'wide' | 'dizzy' | 'happy' | 'closed';

export interface CritterLook {
  /** Center of the sprite at rest. */
  x: number;
  y: number;
  /** Height above the ground. The shadow does not move. */
  lift?: number;
  sx?: number;
  sy?: number;
  /** Angle in radians, around the top of the head (while carried) or around the feet. */
  tilt?: number;
  tiltPivot?: 'head' | 'feet';
  shakeX?: number;
  eyes?: Eyes;
  /** Eye offset (-1..1). It makes the mascot look around. With 'wide' eyes, it moves the pupils. */
  look?: Point;
  flashWhite?: boolean;
  /** Leg animation frame. Any integer is valid. */
  legFrame?: number;
  shadow?: boolean;
  /** Time for the dizzy eyes. */
  now?: number;
  /** Do not draw the left arm. The caller draws it (for example, an arm that swings a hammer). */
  hideLeftArm?: boolean;
}

/** The left arm in sprite pixels: columns 0-1 of rows 3-4. */
export const LEFT_ARM = { cols: 2, rowTop: 3, rows: 2 } as const;

/** Draws the mascot. The feet are at y + CRITTER_H/2. */
export function drawCritter(ctx: CanvasRenderingContext2D, o: CritterLook): void {
  const W = CRITTER_W, H = CRITTER_H;
  const lift = o.lift ?? 0;
  const feetY = o.y + H / 2;

  if (o.shadow !== false) {
    ctx.save();
    ctx.fillStyle = `rgba(0,0,0,${0.3 - Math.min(0.2, lift / 600)})`;
    ctx.beginPath();
    ctx.ellipse(o.x, feetY + 2, Math.max(4, (W / 2) * (1 - lift / 300)), 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  if (o.tiltPivot === 'head') {
    ctx.translate(o.x + (o.shakeX ?? 0), feetY - H - lift);
    ctx.rotate(o.tilt ?? 0);
    ctx.translate(0, H);
  } else {
    ctx.translate(o.x + (o.shakeX ?? 0), feetY - lift);  // origin at the feet
    ctx.rotate(o.tilt ?? 0);
  }
  ctx.scale(o.sx ?? 1, o.sy ?? 1);
  ctx.translate(-W / 2, -H);
  const body = o.flashWhite ? '#ffffff' : BODY_COLOR;
  const eyes = o.eyes ?? 'normal';
  const rows = [...SPRITE, ...LEGS[Math.abs(o.legFrame ?? 0) % 2]];
  const armPixel = (x: number, y: number) =>
    !!o.hideLeftArm && x < LEFT_ARM.cols && y >= LEFT_ARM.rowTop && y < LEFT_ARM.rowTop + LEFT_ARM.rows;
  const eachPixel = (fn: (x: number, y: number, ch: string) => void) =>
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.' && !armPixel(x, y)) fn(x, y, ch); }));
  // light outline for dark backgrounds
  ctx.fillStyle = 'rgba(255, 240, 220, 0.5)';
  eachPixel((x, y) => ctx.fillRect(x * PX - 1, y * PX - 1, PX + 2, PX + 2));
  eachPixel((x, y, ch) => {
    ctx.fillStyle = ch === 'e' && eyes === 'normal' ? INK : body;
    ctx.fillRect(x * PX, y * PX, PX, PX);
  });
  if (eyes === 'normal' && o.look && (o.look.x || o.look.y)) {
    // Paint the eyes again with a small offset. The mascot looks around.
    ctx.fillStyle = body;
    for (const ex of [3, 10]) ctx.fillRect(ex * PX, PX, PX, 2 * PX);
    ctx.fillStyle = INK;
    const dx = Math.max(-1, Math.min(1, o.look.x)) * 2, dy = Math.max(-1, Math.min(1, o.look.y)) * 2;
    for (const ex of [3, 10]) ctx.fillRect(ex * PX + dx, PX + dy, PX, 2 * PX);
  }
  drawEyes(ctx, eyes, o.now ?? 0, o.look);
  ctx.restore();
}

function drawEyes(ctx: CanvasRenderingContext2D, eyes: Eyes, now: number, look?: Point): void {
  if (eyes === 'normal') return;
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineWidth = 2;
  for (const [cx, dir] of [[3.5, 1], [10.5, -1]] as const) {
    const x = cx * PX, y = 2 * PX;
    ctx.beginPath();
    switch (eyes) {
      case 'shut':      // shut tightly: > <
        ctx.moveTo(x - dir * 4, y - 4);
        ctx.lineTo(x + dir * 3, y);
        ctx.lineTo(x - dir * 4, y + 4);
        ctx.stroke();
        break;
      case 'wide': {    // round eyes: big dark pupils with a highlight, so surprised but not scary
        const lx = Math.max(-1, Math.min(1, look?.x ?? 0)) * 1.5, ly = Math.max(-1, Math.min(1, look?.y ?? 0)) * 1.5;
        ctx.fillStyle = '#fff';
        ctx.arc(x, y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.arc(x + lx, y + ly, 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(x + lx - 1.2, y + ly - 1.3, 1.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2;
        break;
      }
      case 'dizzy': {   // spirals
        const spin = now / 90 * dir;
        for (let a = 0; a < Math.PI * 4; a += 0.3) {
          const r = a * 0.45;
          const px = x + Math.cos(a + spin) * r, py = y + Math.sin(a + spin) * r;
          if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
        break;
      }
      case 'happy':     // ^ ^
        ctx.moveTo(x - 4, y + 2);
        ctx.lineTo(x, y - 3);
        ctx.lineTo(x + 4, y + 2);
        ctx.stroke();
        break;
      case 'closed':    // blink: - -
        ctx.moveTo(x - 4, y);
        ctx.lineTo(x + 4, y);
        ctx.stroke();
        break;
    }
  }
}

/** Current position of the mascot in this window. Each frame calculates it from the shared state. */
export type MascotPose =
  | (Point & { state: 'hurt'; t0: number })
  | (Point & { state: 'jump'; t0: number })
  | (Point & { state: 'idle'; landedAt: number });

// Easing that goes a little too far and then comes back. It looks like a hop with a small skid.
const easeOutBack = (t: number) => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2);
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * The mascot state is in main (one mascot for all displays). This function calculates its pose in this window.
 * `now` is Date.now(), so every window calculates the same phase.
 */
export function mascotPose(m: SharedMascot | null, origin: Point, now: number): MascotPose | null {
  if (!m) return null;
  const from = { x: m.from.x - origin.x, y: m.from.y - origin.y };
  const to = { x: m.to.x - origin.x, y: m.to.y - origin.y };
  const since = now - m.hitAt;
  if (since < MASCOT_HURT_MS) return { ...from, state: 'hurt', t0: m.hitAt };
  if (since < MASCOT_HURT_MS + MASCOT_JUMP_MS) {
    const t0 = m.hitAt + MASCOT_HURT_MS;
    const t = (now - t0) / MASCOT_JUMP_MS;
    return {
      x: from.x + (to.x - from.x) * easeOutBack(t),
      y: from.y + (to.y - from.y) * easeInOutCubic(t),
      state: 'jump',
      t0,
    };
  }
  return { ...to, state: 'idle', landedAt: m.hitAt ? m.hitAt + MASCOT_HURT_MS + MASCOT_JUMP_MS : now - 1000 };
}

/**
 * Landing squash, then calm breathing (a slow, very small squash; no bob: RULES.md M2). The overlay
 * and the mascot window share this function, so they show the same pose just after a hop.
 */
export function restingLook(
  landedAt: number, now: number, breath = { periodMs: 4200, amount: 0.018 },
): Pick<CritterLook, 'sx' | 'sy' | 'lift'> {
  const since = now - landedAt;
  if (since < 220) {
    const k = 1 - since / 220;
    return { sy: 1 - 0.3 * k, sx: 1 + 0.25 * k, lift: 0 };
  }
  const b = breath.amount ? Math.sin((now / breath.periodMs) * Math.PI * 2) * breath.amount : 0;
  return { sx: 1 - b * 0.5, sy: 1 + b, lift: 0 };
}

/** Draws the hit pose (hurt flash, hop, landing, idle). `now` must be Date.now(). */
export function drawMascot(ctx: CanvasRenderingContext2D, m: MascotPose, now: number): void {
  // The legs move only while the mascot moves (RULES.md M1).
  let look: CritterLook = { x: m.x, y: m.y, legFrame: 0, now };
  if (m.state === 'jump') {
    const t = (now - m.t0) / MASCOT_JUMP_MS;
    look = { ...look, lift: Math.sin(Math.PI * Math.min(1, t)) * 110, sy: 1.12, sx: 0.9, legFrame: Math.floor(now / 120) };
  } else if (m.state === 'idle') {
    look = { ...look, ...restingLook(m.landedAt, now) };
  } else {
    look = {
      ...look,
      shakeX: Math.sin(now / 18) * 4,
      eyes: 'shut',
      flashWhite: Math.floor((now - m.t0) / 60) % 2 === 0,
    };
  }
  drawCritter(ctx, look);
}
