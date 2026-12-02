// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between five screens:
// title, countdown, play, paused and race over.
//
// ?seed=N fixes the scenery (always 20261202 in practice). ?shot=start|play|end
// (with &seed=N) stages that scene for a screenshot: start shows the title,
// play mid-race after the autopilot has driven, end the finish screen.

import { BEST_KEY, CAR, STEP } from './config.js';
import { createWorld, EVENT_CHECKPOINT, EVENT_FINISH, EVENT_LAP } from './world.js';
import {
  ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput,
} from './input.js';
import {
  SCREEN_COUNTDOWN, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, render,
} from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const audio = createAudio();
const input = createInput(canvas);
const world = createWorld();

let screen = SCREEN_TITLE;
let best = loadBest();
let isNewBest = false;
let statusText = '';
let skidSoundT = 0;

function loadBest() {
  try {
    const raw = window.localStorage.getItem(BEST_KEY);
    const v = raw === null ? null : Number(raw);
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Private mode or no storage: the record just does not persist.
  }
}

function setStatus(text) {
  if (text === statusText) return;
  statusText = text;
  statusEl.textContent = text;
}

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

world.reset();
if (shot !== null) {
  const staged = stageShot(shot, world);
  screen = staged.screen;
  best = staged.best ?? best;
  if (staged.screen === SCREEN_OVER) {
    isNewBest = false;
    if (world.state.finishTime !== null && (best === null || world.state.finishTime < best)) {
      best = world.state.finishTime;
      isNewBest = true;
    }
  }
  render(ctx, world.state, screen, best, isNewBest);
} else {
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    acc += dt;
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) audio.toggleMute();
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) restart();
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_CONFIRM) {
        audio.unlock();
        world.reset();
        screen = SCREEN_COUNTDOWN;
      }
      setStatus('Sunset Sprint. Press Space to race three laps.');
    } else if (screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY) {
      if (actions & ACTION_PAUSE) {
        screen = screen === SCREEN_PLAY ? SCREEN_PAUSED : SCREEN_PLAY;
      } else {
        let guard = 0;
        while (acc >= STEP && guard < 8) {
          acc -= STEP;
          guard += 1;
          const prevCountdown = world.state.countdown;
          const events = world.step(STEP, {
            throttle: screen === SCREEN_PLAY ? input.throttle() : 0,
            steer: screen === SCREEN_PLAY ? input.steer() : 0,
          });
          if (world.state.countdown !== prevCountdown) {
            audio.countBeep(world.state.countdown === 0);
          }
          if (events & EVENT_LAP || events & EVENT_CHECKPOINT) audio.lapChime();
          if (events & EVENT_FINISH) {
            audio.finish();
            screen = SCREEN_OVER;
            if (world.state.finishTime !== null && (best === null || world.state.finishTime < best)) {
              best = world.state.finishTime;
              isNewBest = true;
              saveBest(best);
            }
          }
          if (world.state.started && screen === SCREEN_COUNTDOWN) screen = SCREEN_PLAY;
        }
        if (guard >= 8) acc = 0;
      }
      const speedFrac = Math.min(1, Math.abs(world.state.car.speed) / CAR.maxSpeed);
      audio.engine(speedFrac, screen === SCREEN_PLAY && world.state.started);
      if (world.state.car.skidding) {
        skidSoundT -= dt;
        if (skidSoundT <= 0) {
          skidSoundT = 0.2;
          audio.skid();
        }
      }
      setStatus(screen === SCREEN_PLAY
        ? `Lap ${Math.min(world.state.lap, 3)} of 3, ${Math.round(Math.abs(world.state.car.speed) * CAR.kmh)} kilometres per hour.`
        : 'Race starting.');
    } else if (screen === SCREEN_PAUSED) {
      if (actions & ACTION_PAUSE) screen = SCREEN_PLAY;
      audio.engine(0, false);
      setStatus('Paused. Press P to resume.');
    } else if (screen === SCREEN_OVER) {
      if (actions & ACTION_CONFIRM) restart();
      audio.engine(0, false);
      setStatus('Race over. Press R to race again.');
    }
    render(ctx, world.state, screen, best, isNewBest);
  }
  requestAnimationFrame(frame);
}

function restart() {
  audio.unlock();
  world.reset();
  isNewBest = false;
  screen = SCREEN_COUNTDOWN;
}
