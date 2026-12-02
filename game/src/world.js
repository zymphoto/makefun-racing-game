// The game's rules and state, with no drawing and no browser in it: the
// circuit, the car, lap timing, checkpoints, skid marks and particles.
// step() advances one fixed step and returns what happened as bit flags, so
// the caller can react without the world knowing about screens or sound.
// Nothing here allocates after createWorld returns (pools are fixed).

import {
  CAR, CHECKPOINTS, COUNTDOWN, LAPS, STEP, TRACK_HALF_WIDTH, TRACK_POINTS, WORLD,
} from './config.js';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_CHECKPOINT = 4;
export const EVENT_OFFTRACK = 8;

const SAMPLES = 720;
const SKIDS_MAX = 240;
const PARTICLES_MAX = 120;

/** Catmull-Rom spline through the control points, closed loop, SAMPLES points. */
function buildCentreline() {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const per = Math.floor(SAMPLES / n);
    for (let j = 0; j < per; j += 1) {
      const t = j / per;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push({ x, y, angle: 0 });
    }
  }
  for (let i = 0; i < out.length; i += 1) {
    const a = out[i];
    const b = out[(i + 1) % out.length];
    a.angle = Math.atan2(b.y - a.y, b.x - a.x);
  }
  return out;
}

/** A rival car that follows the centreline at a steady pace, for company. */
function makeRival() {
  return {
    progress: 0.55, speed: 300, x: 0, y: 0, angle: 0,
  };
}

export function createWorld() {
  const centreline = buildCentreline();
  const state = {
    centreline,
    car: {
      x: 0, y: 0, angle: 0, speed: 0, vx: 0, vy: 0,
      offTrack: false, skidding: false,
    },
    rival: makeRival(),
    lap: 1,
    lapStart: 0,
    time: 0,
    raceTime: 0,
    lastLap: null,
    bestLap: null,
    lapTimes: [],
    nextCheckpoint: 0,
    countdown: COUNTDOWN,
    countdownT: 0,
    started: false,
    finished: false,
    finishTime: null,
    progress: 0,
    skids: [],
    particles: [],
    dustT: 0,
  };
  for (let i = 0; i < SKIDS_MAX; i += 1) state.skids.push({ x: 0, y: 0, angle: 0, life: 0 });
  for (let i = 0; i < PARTICLES_MAX; i += 1) state.particles.push({ x: 0, y: 0, vx: 0, vy: 0, life: 0, size: 0 });
  return { state, reset, step, nearestSample, trackPoint, startPosition };

  function startPosition() {
    const p = centreline[0];
    const behind = centreline[SAMPLES - 6];
    return { x: p.x, y: p.y, angle: p.angle, behindX: behind.x, behindY: behind.y };
  }

  function reset() {
    const sp = startPosition();
    const car = state.car;
    car.x = sp.x;
    car.y = sp.y;
    car.angle = sp.angle;
    car.speed = 0;
    car.vx = 0;
    car.vy = 0;
    car.offTrack = false;
    car.skidding = false;
    const rival = state.rival;
    rival.progress = 0.55;
    rival.speed = 300;
    state.lap = 1;
    state.lapStart = 0;
    state.time = 0;
    state.raceTime = 0;
    state.lastLap = null;
    state.bestLap = null;
    state.lapTimes = [];
    state.nextCheckpoint = 0;
    state.countdown = COUNTDOWN;
    state.countdownT = 0;
    state.started = false;
    state.finished = false;
    state.finishTime = null;
    state.progress = 0;
    for (let i = 0; i < SKIDS_MAX; i += 1) state.skids[i].life = 0;
    for (let i = 0; i < PARTICLES_MAX; i += 1) state.particles[i].life = 0;
  }

  /** Nearest centreline sample to (x, y); searches near the last known index. */
  function nearestSample(x, y, hint) {
    let best = hint;
    let bestD = Infinity;
    for (let k = -40; k <= 40; k += 1) {
      const i = (hint + k + SAMPLES) % SAMPLES;
      const p = centreline[i];
      const dx = p.x - x;
      const dy = p.y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
    // If the hint was far off (teleport/reset), fall back to a full scan.
    if (bestD > 400 * 400) {
      for (let i = 0; i < SAMPLES; i += 1) {
        const p = centreline[i];
        const dx = p.x - x;
        const dy = p.y - y;
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = i; }
      }
    }
    return { index: best, dist: Math.sqrt(bestD) };
  }

  function trackPoint(frac) {
    const i = Math.floor(((frac % 1) + 1) % 1 * SAMPLES) % SAMPLES;
    return centreline[i];
  }

  function addSkid(x, y, angle) {
    for (let i = 0; i < SKIDS_MAX; i += 1) {
      if (state.skids[i].life <= 0) {
        const s = state.skids[i];
        s.x = x; s.y = y; s.angle = angle; s.life = 1;
        return;
      }
    }
  }

  function addParticle(x, y, vx, vy, size) {
    for (let i = 0; i < PARTICLES_MAX; i += 1) {
      if (state.particles[i].life <= 0) {
        const p = state.particles[i];
        p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = 0.7; p.size = size;
        return;
      }
    }
  }

  /**
   * One fixed step. `input` is { throttle: -1..1, steer: -1..1 }.
   * Returns EVENT_* flags. Before the countdown ends the car holds still.
   */
  function step(dt, input) {
    const car = state.car;
    let events = 0;
    state.time += dt;

    // Countdown: 3, 2, 1, GO. The car cannot move until it ends.
    if (!state.started) {
      state.countdownT += dt;
      const n = COUNTDOWN - Math.floor(state.countdownT);
      if (n !== state.countdown) state.countdown = n;
      if (state.countdownT >= COUNTDOWN) {
        state.started = true;
        state.raceTime = 0;
        state.lapStart = 0;
      }
    }

    // Rival: steady cruise around the loop.
    const rival = state.rival;
    rival.progress = (rival.progress + (rival.speed * dt) / trackLength()) % 1;
    const rp = trackPoint(rival.progress);
    rival.x = rp.x;
    rival.y = rp.y;
    rival.angle = rp.angle;

    if (!state.started || state.finished) {
      decay(dt);
      return events;
    }
    state.raceTime += dt;

    // --- car physics ---
    const near = nearestSample(car.x, car.y, Math.floor(state.progress * SAMPLES));
    const wasOff = car.offTrack;
    car.offTrack = near.dist > TRACK_HALF_WIDTH;
    if (car.offTrack && !wasOff) events |= EVENT_OFFTRACK;
    const maxSpeed = car.offTrack ? CAR.offTrackMaxSpeed : CAR.maxSpeed;
    const grip = car.offTrack ? CAR.offTrackGrip : CAR.grip;

    if (input.throttle > 0) car.speed += CAR.accel * input.throttle * dt * (car.offTrack ? 0.45 : 1);
    else if (input.throttle < 0) {
      if (car.speed > 20) car.speed -= CAR.brake * dt;
      else car.speed -= CAR.accel * 0.5 * dt; // reverse
    }
    car.speed -= car.speed * CAR.drag * dt;
    if (car.speed > maxSpeed) car.speed = maxSpeed;
    if (car.speed < -CAR.reverseMax) car.speed = -CAR.reverseMax;
    if (input.throttle === 0 && Math.abs(car.speed) < 8) car.speed = 0;

    const steerAuthority = Math.min(1, Math.abs(car.speed) / 140);
    const dir = car.speed >= 0 ? 1 : -1;
    car.angle += input.steer * CAR.steerRate * steerAuthority * dir * dt;

    const hx = Math.cos(car.angle);
    const hy = Math.sin(car.angle);
    // Velocity eases toward the heading (grip); sideways slide is the drift.
    const tx = hx * car.speed;
    const ty = hy * car.speed;
    const k = Math.min(1, grip * dt);
    const oldVx = car.vx;
    const oldVy = car.vy;
    car.vx += (tx - car.vx) * k;
    car.vy += (ty - car.vy) * k;
    const slide = Math.hypot(car.vx - tx, car.vy - ty);
    car.skidding = slide > 90 && Math.abs(car.speed) > 240;
    car.x += car.vx * dt;
    car.y += car.vy * dt;
    // Keep the car inside the world.
    car.x = Math.max(40, Math.min(WORLD.width - 40, car.x));
    car.y = Math.max(40, Math.min(WORLD.height - 40, car.y));

    // Skid marks + dust.
    if (car.skidding) {
      const px = -hy;
      const py = hx;
      addSkid(car.x + px * 9 - hx * 14, car.y + py * 9 - hy * 14, car.angle);
      addSkid(car.x - px * 9 - hx * 14, car.y - py * 9 - hy * 14, car.angle);
    }
    if (car.offTrack && Math.abs(car.speed) > 60) {
      state.dustT -= dt;
      if (state.dustT <= 0) {
        state.dustT = 0.05;
        addParticle(car.x - hx * 20, car.y - hy * 20, -car.vx * 0.1 + (Math.random() - 0.5) * 40, -car.vy * 0.1 + (Math.random() - 0.5) * 40, 5 + Math.random() * 5);
      }
    }
    void oldVx; void oldVy;

    // --- progress, checkpoints, laps ---
    const now = nearestSample(car.x, car.y, near.index);
    let frac = now.index / SAMPLES;
    // Unwrap progress across the start line: track the signed delta.
    let delta = frac - state.progress;
    if (delta > 0.5) delta -= 1;
    if (delta < -0.5) delta += 1;
    state.progress += delta;
    if (state.progress < 0) state.progress += 1;
    if (state.progress >= 1) {
      // Crossed the finish line.
      state.progress -= 1;
      const need = CHECKPOINTS[state.nextCheckpoint];
      if (state.nextCheckpoint >= CHECKPOINTS.length || state.progress >= 0 || need === undefined) {
        // Only counts if every checkpoint was passed this lap.
        if (state.nextCheckpoint >= CHECKPOINTS.length) {
          const lapTime = state.raceTime - state.lapStart;
          state.lastLap = lapTime;
          state.lapTimes.push(lapTime);
          if (state.bestLap === null || lapTime < state.bestLap) state.bestLap = lapTime;
          state.lapStart = state.raceTime;
          state.nextCheckpoint = 0;
          if (state.lap >= LAPS) {
            state.finished = true;
            state.finishTime = state.raceTime;
            events |= EVENT_FINISH;
          } else {
            state.lap += 1;
            events |= EVENT_LAP;
          }
        } else {
          // Crossed early: lap does not count, keep waiting.
          state.nextCheckpoint = 0;
        }
      }
    }
    // Checkpoint passing (only forward progress counts).
    if (state.nextCheckpoint < CHECKPOINTS.length) {
      const cp = CHECKPOINTS[state.nextCheckpoint];
      if (state.progress >= cp && state.progress < cp + 0.2) {
        state.nextCheckpoint += 1;
        events |= EVENT_CHECKPOINT;
      }
    }

    decay(dt);
    return events;
  }

  function decay(dt) {
    for (let i = 0; i < SKIDS_MAX; i += 1) {
      if (state.skids[i].life > 0) state.skids[i].life -= dt * 0.12;
    }
    for (let i = 0; i < PARTICLES_MAX; i += 1) {
      const p = state.particles[i];
      if (p.life > 0) {
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    }
  }

  function trackLength() {
    let len = 0;
    for (let i = 0; i < SAMPLES; i += 1) {
      const a = centreline[i];
      const b = centreline[(i + 1) % SAMPLES];
      len += Math.hypot(b.x - a.x, b.y - a.y);
    }
    return len;
  }
}

/** Format seconds as M:SS.mmm. */
export function formatTime(t) {
  if (t === null || t === undefined) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export { STEP };
