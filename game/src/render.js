// Drawing only: the world's state and the current screen in, pixels out.
// The 1280x720 playfield is scaled to fit the window and centred. The
// camera follows the car; a prerendered backdrop holds the grass, track,
// curbs and scenery so a frame draws the backdrop, skid marks, cars and HUD.

import {
  CAR, FIELD, FONT, LAPS, PALETTE, TRACK_HALF_WIDTH, CURB_WIDTH, WORLD,
} from './config.js';
import { formatTime } from './world.js';

export const SCREEN_TITLE = 0;
export const SCREEN_COUNTDOWN = 1;
export const SCREEN_PLAY = 2;
export const SCREEN_PAUSED = 3;
export const SCREEN_OVER = 4;

const MINIMAP = { x: 1052, y: 16, w: 212, h: 142 };

let backdrop = null;

/** Deterministic scenery: trees and bushes placed with a fixed seed. */
function scenery(rng) {
  const items = [];
  for (let i = 0; i < 90; i += 1) {
    items.push({
      x: 60 + rng() * (WORLD.width - 120),
      y: 60 + rng() * (WORLD.height - 120),
      r: 14 + rng() * 16,
      kind: rng() < 0.75 ? 'tree' : 'bush',
    });
  }
  return items;
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Distance from a point to the centreline, in px (nearest sample). */
function distToTrack(x, y, centreline) {
  let best = Infinity;
  for (let i = 0; i < centreline.length; i += 8) {
    const p = centreline[i];
    const dx = p.x - x;
    const dy = p.y - y;
    const d = dx * dx + dy * dy;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

function buildBackdrop(centreline) {
  const cv = document.createElement('canvas');
  cv.width = WORLD.width;
  cv.height = WORLD.height;
  const g = cv.getContext('2d');

  // Sunset grass with mown stripes.
  g.fillStyle = PALETTE.grassA;
  g.fillRect(0, 0, WORLD.width, WORLD.height);
  g.fillStyle = PALETTE.grassB;
  for (let y = 0; y < WORLD.height; y += 160) {
    if ((y / 160) % 2 === 0) g.fillRect(0, y, WORLD.width, 80);
  }
  // A lake in the infield's north-west and a sand trap by the south bend.
  g.fillStyle = PALETTE.water;
  g.beginPath(); g.ellipse(760, 620, 150, 90, 0.3, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.beginPath(); g.ellipse(730, 600, 90, 45, 0.3, 0, Math.PI * 2); g.fill();
  g.fillStyle = PALETTE.sand;
  g.beginPath(); g.ellipse(1740, 1080, 120, 70, -0.4, 0, Math.PI * 2); g.fill();

  // Track: outer curb, asphalt, inner edge, centre dashes.
  const drawBand = (width, style) => {
    g.strokeStyle = style;
    g.lineWidth = width;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(centreline[0].x, centreline[0].y);
    for (let i = 1; i < centreline.length; i += 1) g.lineTo(centreline[i].x, centreline[i].y);
    g.closePath();
    g.stroke();
  };
  // Red/white curbs: draw alternating segments along the loop.
  const segLen = 46;
  for (let i = 0; i < centreline.length; i += 1) {
    const a = centreline[i];
    const b = centreline[(i + 1) % centreline.length];
    const seg = Math.floor(i / (segLen / 4));
    g.strokeStyle = seg % 2 === 0 ? PALETTE.curbRed : PALETTE.curbWhite;
    g.lineWidth = TRACK_HALF_WIDTH * 2 + CURB_WIDTH * 2;
    g.lineCap = 'butt';
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.stroke();
  }
  drawBand(TRACK_HALF_WIDTH * 2, PALETTE.asphalt);
  drawBand(TRACK_HALF_WIDTH * 2 - 10, PALETTE.asphaltEdge);
  drawBand(TRACK_HALF_WIDTH * 2 - 16, PALETTE.asphalt);
  // Centre dashes.
  g.strokeStyle = PALETTE.lineYellow;
  g.lineWidth = 4;
  g.setLineDash([26, 34]);
  g.beginPath();
  g.moveTo(centreline[0].x, centreline[0].y);
  for (let i = 1; i < centreline.length; i += 1) g.lineTo(centreline[i].x, centreline[i].y);
  g.closePath();
  g.stroke();
  g.setLineDash([]);

  // Start/finish: checkered band across the track at sample 0.
  const p0 = centreline[0];
  const p1 = centreline[1];
  const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
  const nx = -Math.sin(ang);
  const ny = Math.cos(ang);
  const rows = 2;
  const cols = 8;
  const cell = (TRACK_HALF_WIDTH * 2) / cols;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      g.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f2e8';
      const cx = p0.x - Math.cos(ang) * 14 + Math.cos(ang) * r * 14 + nx * (-TRACK_HALF_WIDTH + c * cell);
      const cy = p0.y - Math.sin(ang) * 14 + Math.sin(ang) * r * 14 + ny * (-TRACK_HALF_WIDTH + c * cell);
      g.save();
      g.translate(cx, cy);
      g.rotate(ang);
      g.fillRect(-7, -cell / 2, 14, cell);
      g.restore();
    }
  }

  // Grandstand beside the start straight.
  const gx = 560;
  const gy = 990;
  g.save();
  g.translate(gx, gy);
  g.rotate(-0.12);
  g.fillStyle = PALETTE.grandstand;
  g.fillRect(-130, -46, 260, 92);
  g.fillStyle = '#a887d6';
  for (let r = 0; r < 4; r += 1) g.fillRect(-120, -40 + r * 22, 240, 12);
  g.fillStyle = '#f5f2e8';
  g.font = 'bold 26px ' + FONT;
  g.textAlign = 'center';
  g.fillText('SUNSET SPRINT', 0, 8);
  g.restore();

  // Trees and bushes, kept off the track.
  const rng = mulberry(20261202);
  for (const t of scenery(rng)) {
    if (distToTrack(t.x, t.y, centreline) < TRACK_HALF_WIDTH + 90) continue;
    if (t.kind === 'tree') {
      g.fillStyle = PALETTE.tree;
      g.beginPath(); g.arc(t.x, t.y, t.r, 0, Math.PI * 2); g.fill();
      g.fillStyle = PALETTE.treeLight;
      g.beginPath(); g.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.55, 0, Math.PI * 2); g.fill();
    } else {
      g.fillStyle = PALETTE.grassDark;
      g.beginPath(); g.arc(t.x, t.y, t.r * 0.7, 0, Math.PI * 2); g.fill();
    }
  }
  return cv;
}

function drawCar(g, x, y, angle, body, dark, glass, accent) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  // Shadow.
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.beginPath(); g.ellipse(2, 4, CAR.length / 2 + 2, CAR.width / 2 + 3, 0, 0, Math.PI * 2); g.fill();
  // Body.
  g.fillStyle = body;
  roundRect(g, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 8);
  g.fill();
  // Nose stripe.
  g.fillStyle = accent;
  g.fillRect(CAR.length / 2 - 12, -CAR.width / 2 + 3, 6, CAR.width - 6);
  // Cockpit + glass.
  g.fillStyle = dark;
  roundRect(g, -6, -CAR.width / 2 + 4, 18, CAR.width - 8, 5);
  g.fill();
  g.fillStyle = glass;
  roundRect(g, -2, -CAR.width / 2 + 6, 10, CAR.width - 12, 4);
  g.fill();
  // Rear wing.
  g.fillStyle = dark;
  g.fillRect(-CAR.length / 2 - 2, -CAR.width / 2 - 2, 5, CAR.width + 4);
  // Wheels.
  g.fillStyle = '#141414';
  g.fillRect(-CAR.length / 2 + 6, -CAR.width / 2 - 3, 10, 5);
  g.fillRect(-CAR.length / 2 + 6, CAR.width / 2 - 2, 10, 5);
  g.fillRect(CAR.length / 2 - 16, -CAR.width / 2 - 3, 10, 5);
  g.fillRect(CAR.length / 2 - 16, CAR.width / 2 - 2, 10, 5);
  g.restore();
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawMinimap(g, state) {
  const m = MINIMAP;
  g.save();
  g.fillStyle = 'rgba(20,16,31,0.82)';
  roundRect(g, m.x, m.y, m.w, m.h, 10);
  g.fill();
  g.strokeStyle = PALETTE.panelEdge;
  g.lineWidth = 1.5;
  g.stroke();
  const sx = m.w / WORLD.width;
  const sy = m.h / WORLD.height;
  const s = Math.min(sx, sy);
  const ox = m.x + (m.w - WORLD.width * s) / 2;
  const oy = m.y + (m.h - WORLD.height * s) / 2;
  g.strokeStyle = PALETTE.line;
  g.lineWidth = 5;
  g.lineJoin = 'round';
  g.beginPath();
  const cl = state.centreline;
  g.moveTo(ox + cl[0].x * s, oy + cl[0].y * s);
  for (let i = 1; i < cl.length; i += 1) g.lineTo(ox + cl[i].x * s, oy + cl[i].y * s);
  g.closePath();
  g.stroke();
  // Rival dot.
  g.fillStyle = PALETTE.rival;
  g.beginPath(); g.arc(ox + state.rival.x * s, oy + state.rival.y * s, 4, 0, Math.PI * 2); g.fill();
  // Player dot.
  g.fillStyle = PALETTE.gold;
  g.beginPath(); g.arc(ox + state.car.x * s, oy + state.car.y * s, 5, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#111';
  g.lineWidth = 1.5;
  g.stroke();
  g.restore();
}

function drawHud(g, state, best) {
  const car = state.car;
  const speedKmh = Math.round(Math.abs(car.speed) * CAR.kmh);
  g.save();
  // Top-left: lap + times.
  g.fillStyle = 'rgba(20,16,31,0.82)';
  roundRect(g, 16, 16, 300, 108, 12);
  g.fill();
  g.strokeStyle = PALETTE.panelEdge;
  g.lineWidth = 1.5;
  g.stroke();
  g.fillStyle = PALETTE.text;
  g.font = 'bold 30px ' + FONT;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillText(`LAP ${Math.min(state.lap, LAPS)} / ${LAPS}`, 32, 54);
  g.font = '22px ' + FONT;
  g.fillStyle = PALETTE.muted;
  g.fillText(`TIME  ${formatTime(state.raceTime)}`, 32, 86);
  g.fillText(`BEST  ${formatTime(state.bestLap ?? best)}`, 32, 112);

  // Speed readout, bottom-right.
  g.fillStyle = 'rgba(20,16,31,0.82)';
  roundRect(g, 1052, 592, 212, 112, 12);
  g.fill();
  g.strokeStyle = PALETTE.panelEdge;
  g.stroke();
  g.fillStyle = PALETTE.text;
  g.font = 'bold 52px ' + FONT;
  g.textAlign = 'right';
  g.fillText(String(speedKmh), 1196, 654);
  g.font = '18px ' + FONT;
  g.fillStyle = PALETTE.muted;
  g.textAlign = 'left';
  g.fillText('km/h', 1206, 654);
  // Speed bar.
  const frac = Math.min(1, Math.abs(car.speed) / CAR.maxSpeed);
  g.fillStyle = '#2c2440';
  roundRect(g, 1068, 672, 180, 8, 4);
  g.fill();
  g.fillStyle = frac > 0.85 ? PALETTE.red : PALETTE.gold;
  roundRect(g, 1068, 672, 180 * frac, 8, 4);
  g.fill();

  // Off-track warning.
  if (car.offTrack && state.started && !state.finished) {
    g.fillStyle = PALETTE.red;
    g.font = 'bold 24px ' + FONT;
    g.textAlign = 'center';
    g.fillText('OFF TRACK — SLOWING DOWN', FIELD.width / 2, 44);
  }
  // Last lap time flash.
  if (state.lastLap !== null && state.raceTime - state.lapStart < 3) {
    g.fillStyle = PALETTE.green;
    g.font = 'bold 24px ' + FONT;
    g.textAlign = 'center';
    g.fillText(`LAP ${state.lapTimes.length}  ${formatTime(state.lastLap)}`, FIELD.width / 2, 76);
  }
  drawMinimap(g, state);
  g.restore();
}

function panel(g, x, y, w, h) {
  g.fillStyle = 'rgba(20,16,31,0.88)';
  roundRect(g, x, y, w, h, 16);
  g.fill();
  g.strokeStyle = PALETTE.panelEdge;
  g.lineWidth = 2;
  g.stroke();
}

function drawTitle(g, state, best) {
  g.save();
  // Sunset band behind the title.
  const grad = g.createLinearGradient(0, 0, 0, FIELD.height);
  grad.addColorStop(0, '#2b1055');
  grad.addColorStop(0.55, '#c94b6d');
  grad.addColorStop(1, '#ff9a3c');
  g.fillStyle = grad;
  g.fillRect(0, 0, FIELD.width, FIELD.height);
  // Sun.
  g.fillStyle = '#ffd23c';
  g.beginPath(); g.arc(FIELD.width / 2, 300, 74, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,210,60,0.25)';
  g.beginPath(); g.arc(FIELD.width / 2, 300, 108, 0, Math.PI * 2); g.fill();
  // Silhouette track.
  g.strokeStyle = 'rgba(20,16,31,0.85)';
  g.lineWidth = 26;
  g.lineJoin = 'round';
  g.beginPath();
  const cl = state.centreline;
  for (let i = 0; i < cl.length; i += 1) {
    const x = 140 + (cl[i].x / WORLD.width) * 1000;
    const y = 470 + (cl[i].y / WORLD.height) * 190;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath();
  g.stroke();
  g.strokeStyle = PALETTE.lineYellow;
  g.lineWidth = 3;
  g.setLineDash([16, 22]);
  g.stroke();
  g.setLineDash([]);

  g.textAlign = 'center';
  g.fillStyle = PALETTE.text;
  g.font = 'bold 84px ' + FONT;
  g.fillText('SUNSET SPRINT', FIELD.width / 2, 180);
  g.font = '26px ' + FONT;
  g.fillStyle = PALETTE.muted;
  g.fillText('Three laps around the bay circuit — beat your best time.', FIELD.width / 2, 224);
  panel(g, 340, 420, 600, 150);
  g.fillStyle = PALETTE.text;
  g.font = 'bold 24px ' + FONT;
  g.fillText('↑ / W  accelerate      ↓ / S  brake & reverse', FIELD.width / 2, 468);
  g.fillText('← → / A D  steer      P  pause      M  mute', FIELD.width / 2, 504);
  g.fillStyle = PALETTE.gold;
  g.font = 'bold 28px ' + FONT;
  g.fillText('Press SPACE or click to race', FIELD.width / 2, 548);
  if (best !== null) {
    g.fillStyle = PALETTE.muted;
    g.font = '22px ' + FONT;
    g.fillText(`Best race: ${formatTime(best)}`, FIELD.width / 2, 610);
  }
  g.restore();
}

function drawCountdown(g, state) {
  const n = state.countdown;
  g.save();
  g.textAlign = 'center';
  g.fillStyle = 'rgba(20,16,31,0.45)';
  g.fillRect(0, 0, FIELD.width, FIELD.height);
  g.fillStyle = n === 0 ? PALETTE.green : PALETTE.gold;
  g.font = 'bold 150px ' + FONT;
  g.fillText(n === 0 ? 'GO!' : String(n), FIELD.width / 2, FIELD.height / 2 + 50);
  g.fillStyle = PALETTE.text;
  g.font = '26px ' + FONT;
  g.fillText('Get ready…', FIELD.width / 2, FIELD.height / 2 + 110);
  g.restore();
}

function drawPaused(g) {
  g.save();
  g.fillStyle = 'rgba(20,16,31,0.6)';
  g.fillRect(0, 0, FIELD.width, FIELD.height);
  panel(g, 440, 250, 400, 190);
  g.textAlign = 'center';
  g.fillStyle = PALETTE.text;
  g.font = 'bold 44px ' + FONT;
  g.fillText('PAUSED', FIELD.width / 2, 320);
  g.font = '22px ' + FONT;
  g.fillStyle = PALETTE.muted;
  g.fillText('P to resume · R to restart', FIELD.width / 2, 372);
  g.restore();
}

function drawOver(g, state, best, isNewBest) {
  g.save();
  g.fillStyle = 'rgba(20,16,31,0.55)';
  g.fillRect(0, 0, FIELD.width, FIELD.height);
  panel(g, 330, 150, 620, 420);
  g.textAlign = 'center';
  g.fillStyle = PALETTE.gold;
  g.font = 'bold 52px ' + FONT;
  g.fillText('FINISH!', FIELD.width / 2, 228);
  g.fillStyle = PALETTE.text;
  g.font = 'bold 30px ' + FONT;
  g.fillText(`Race time  ${formatTime(state.finishTime)}`, FIELD.width / 2, 288);
  g.font = '24px ' + FONT;
  g.fillStyle = PALETTE.muted;
  state.lapTimes.forEach((t, i) => {
    g.fillText(`Lap ${i + 1}   ${formatTime(t)}${state.bestLap === t ? '  ★ best' : ''}`, FIELD.width / 2, 332 + i * 34);
  });
  if (isNewBest) {
    g.fillStyle = PALETTE.green;
    g.font = 'bold 26px ' + FONT;
    g.fillText('★ New best race time!', FIELD.width / 2, 332 + state.lapTimes.length * 34 + 8);
  }
  g.fillStyle = PALETTE.text;
  g.font = 'bold 26px ' + FONT;
  g.fillText('Press R or click to race again', FIELD.width / 2, 520);
  g.restore();
}

/**
 * Draw the frame. `screen` is one of the SCREEN_* constants; `best` is the
 * stored best race time (or null); `isNewBest` flags a fresh record.
 * The camera follows the car with a look-ahead.
 */
export function render(ctx, state, screen, best, isNewBest) {
  const g = ctx;
  if (backdrop === null) backdrop = buildBackdrop(state.centreline);
  const scale = Math.min(FIELD.width / 1280, FIELD.height / 720);
  // Camera: follow the car, clamped to the world.
  const car = state.car;
  const lookX = Math.cos(car.angle) * 60;
  const lookY = Math.sin(car.angle) * 60;
  const viewW = FIELD.width / 0.92;
  const viewH = FIELD.height / 0.92;
  let camX = car.x + lookX - viewW / 2;
  let camY = car.y + lookY - viewH / 2;
  camX = Math.max(0, Math.min(WORLD.width - viewW, camX));
  camY = Math.max(0, Math.min(WORLD.height - viewH, camY));

  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  // Letterbox the 1280x720 playfield into the window.
  const cw = g.canvas.width;
  const ch = g.canvas.height;
  const s = Math.min(cw / FIELD.width, ch / FIELD.height);
  const ox = (cw - FIELD.width * s) / 2;
  const oy = (ch - FIELD.height * s) / 2;
  g.translate(ox, oy);
  g.scale(s, s);

  if (screen === SCREEN_TITLE) {
    drawTitle(g, state, best);
    g.restore();
    return;
  }

  // World view.
  g.save();
  g.scale(0.92, 0.92);
  g.translate(-camX, -camY);
  g.drawImage(backdrop, 0, 0);
  // Skid marks.
  for (const sk of state.skids) {
    if (sk.life <= 0) continue;
    g.save();
    g.translate(sk.x, sk.y);
    g.rotate(sk.angle);
    g.fillStyle = `rgba(20,20,24,${0.5 * sk.life})`;
    g.fillRect(-14, -3, 28, 6);
    g.restore();
  }
  // Dust particles.
  for (const p of state.particles) {
    if (p.life <= 0) continue;
    g.fillStyle = `rgba(214,196,150,${0.55 * (p.life / 0.7)})`;
    g.beginPath(); g.arc(p.x, p.y, p.size, 0, Math.PI * 2); g.fill();
  }
  // Rival car.
  drawCar(g, state.rival.x, state.rival.y, state.rival.angle, PALETTE.rival, '#1c5c8a', PALETTE.carGlass, '#ffffff');
  // Player car.
  drawCar(g, car.x, car.y, car.angle, PALETTE.car, PALETTE.carDark, PALETTE.carGlass, PALETTE.carAccent);
  g.restore();

  drawHud(g, state, best);
  if (screen === SCREEN_COUNTDOWN) drawCountdown(g, state);
  if (screen === SCREEN_PAUSED) drawPaused(g);
  if (screen === SCREEN_OVER) drawOver(g, state, best, isNewBest);
  g.restore();
}
