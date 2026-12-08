// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between four screens: title, play, paused and full time. A goal pauses the match for a
// celebration, then kicks off again; the clock ending is full time. One-shot presses (shoot,
// pass) are queued by the input module and taken by the next world step, so a press between
// two frames is never lost and never counted twice.
//
// ?seed=N fixes the match. ?shot=start|play|end (with &seed=N) stages that scene instead of
// running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { CANVAS, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_END, EVENT_GOAL_BLUE, EVENT_GOAL_RED } from './world.js';
import { ACTION_CONFIRM, ACTION_PASS, ACTION_PAUSE, ACTION_RESTART, ACTION_SHOOT, createInput } from './input.js';
import { createRenderer, SCREEN_END, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

/** Convert a client (mouse) point to playfield coordinates, or null when outside the field. */
function toField(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const scale = Math.min(rect.width / CANVAS.width, rect.height / CANVAS.height);
  const x = (clientX - rect.left - (rect.width - CANVAS.width * scale) / 2) / scale;
  const y = (clientY - rect.top - (rect.height - CANVAS.height * scale) / 2) / scale;
  if (x < 0 || y < 0 || x > CANVAS.width || y > CANVAS.height) return null;
  return { x, y };
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, toField);
  let screen = SCREEN_TITLE;
  let accumulator = 0;
  let last = performance.now();
  // One-shot intents queued by the frame handler and taken by the next world step.
  let pendingShoot = false;
  let pendingPass = false;
  let pendingAim = null;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each goal.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    world.state.phase = 'play';
    accumulator = 0;
    pendingShoot = false;
    pendingPass = false;
    pendingAim = null;
    screen = SCREEN_PLAY;
    audio.unlock();
    audio.whistle(false);
    announce('Playing. Azure FC versus Crimson FC, two minutes on the clock.');
  }

  function handleEvents(events) {
    if (events & EVENT_GOAL_BLUE) {
      audio.cheer();
      announce(`Goal for Azure FC. ${world.state.scoreBlue} to ${world.state.scoreRed}.`);
    } else if (events & EVENT_GOAL_RED) {
      audio.cheer();
      announce(`Goal for Crimson FC. ${world.state.scoreBlue} to ${world.state.scoreRed}.`);
    } else if (events & EVENT_END) {
      screen = SCREEN_END;
      audio.whistle(true);
      const s = world.state;
      announce(`Full time. Azure FC ${s.scoreBlue}, Crimson FC ${s.scoreRed}.`);
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    const click = input.takeClick();
    if (actions & ACTION_SHOOT) pendingShoot = true;
    if (actions & ACTION_PASS) pendingPass = true;
    if (click !== null) {
      // A click is a pass toward that spot: aim the carrier's pass there.
      const c = world.state.controlled;
      const dx = click.x - c.x, dy = click.y - c.y;
      const d = Math.hypot(dx, dy) || 1;
      pendingPass = true;
      pendingAim = { aimX: dx / d, aimY: dy / d };
    }
    if (screen === SCREEN_TITLE && (actions & ACTION_CONFIRM)) startGame();
    else if (screen === SCREEN_END && (actions & (ACTION_CONFIRM | ACTION_RESTART))) startGame();
    else if (screen === SCREEN_PLAY && (actions & ACTION_PAUSE)) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (screen === SCREEN_PAUSED && (actions & (ACTION_PAUSE | ACTION_CONFIRM))) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { mx: 0, my: 0, sprint: false, shoot: false, pass: false, aimX: 1, aimY: 0 }, true);
      return;
    }
    const move = input.move();
    const ctrl = {
      mx: move.x, my: move.y,
      sprint: input.sprinting(),
      shoot: pendingShoot, pass: pendingPass,
      aimX: pendingAim ? pendingAim.aimX : move.x || 1,
      aimY: pendingAim ? pendingAim.aimY : move.y || 0,
    };
    pendingShoot = false;
    pendingPass = false;
    pendingAim = null;
    handleEvents(world.step(STEP, ctrl, false));
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Pocket Derby Soccer. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
