// The screenshot scenes behind ?shot=start|play|end|finish. Each one plays
// the real rules forward from a fresh world for a fixed number of steps,
// steered by a pure-pursuit autopilot (aim at a point ahead on the
// centreline, brake for sharp turns), so the frame is what a short game
// really looks like and the same seed always gives the same frame.
import { STEP } from './config.js';
import { EVENT_FINISH } from './world.js';
import {
  SCREEN_COUNTDOWN, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE,
} from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 11;
const MID_SECONDS = 19;
const END_LIMIT_SECONDS = 240;
const SAMPLE = STEP;
const LOOK_AHEAD = 260;
const BRAKE_ANGLE = 0.55;

/** Pure pursuit: steer toward a centreline point ahead of the car. */
function autopilot(state) {
  const car = state.car;
  const cl = state.centreline;
  const near = nearestIndex(state, car.x, car.y);
  // Find the sample LOOK_AHEAD px ahead along the loop.
  let dist = 0;
  let i = near;
  let target = cl[i];
  while (dist < LOOK_AHEAD) {
    const a = cl[i];
    const b = cl[(i + 1) % cl.length];
    dist += Math.hypot(b.x - a.x, b.y - a.y);
    i = (i + 1) % cl.length;
    target = b;
  }
  const want = Math.atan2(target.y - car.y, target.x - car.x);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = diff > 0.12 ? 1 : diff < -0.12 ? -1 : 0;
  const throttle = Math.abs(diff) > BRAKE_ANGLE && Math.abs(car.speed) > 220 ? -0.6 : 1;
  return { throttle, steer };
}

function nearestIndex(state, x, y) {
  const cl = state.centreline;
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < cl.length; i += 4) {
    const dx = cl[i].x - x;
    const dy = cl[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/**
 * Set `world` to the named scene (start, play, end/finish; any other name is
 * start) and return the screen to draw over it and the best time to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'mid' && name !== 'end' && name !== 'finish') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) world.step(STEP, { throttle: 0, steer: 0 });
    return { screen: SCREEN_TITLE, best: null };
  }
  if (name === 'play' || name === 'mid') {
    const seconds = name === 'mid' ? MID_SECONDS : PLAY_SECONDS;
    for (let index = 0; index < seconds / STEP; index += 1) {
      world.step(STEP, autopilot(world.state));
    }
    return { screen: SCREEN_PLAY, best: world.state.bestLap };
  }
  // end / finish: drive until the race ends, or the time limit.
  for (let index = 0; index < END_LIMIT_SECONDS / STEP; index += 1) {
    if (world.step(STEP, autopilot(world.state)) & EVENT_FINISH) break;
  }
  const over = world.state.finished;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.finishTime };
}
