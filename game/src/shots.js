// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules forward
// from a fresh world for a fixed time, steered by a simple autopilot for the controlled
// striker (chase the ball, shoot when in range, dribble toward goal otherwise), so the frame
// is what a real match looks like and the same seed always gives the same frame.
import { PITCH } from './config.js';
import { EVENT_END, EVENT_GOAL_BLUE, EVENT_GOAL_RED } from './world.js';
import { SCREEN_END, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const STEP = 1 / 60;
const START_SECONDS = 4;
const PLAY_SECONDS = 38;

const GOAL_X_BLUE = PITCH.x + PITCH.width;
const GOAL_X_RED = PITCH.x;
const CENTER_Y = PITCH.y + PITCH.height / 2;

/** The autopilot's control for one step: chase, shoot in range, dribble upfield. */
function autopilot(state) {
  const c = state.controlled;
  const b = state.ball;
  const ctrl = { mx: 0, my: 0, sprint: false, shoot: false, pass: false, aimX: 1, aimY: 0 };
  if (b.owner === c) {
    const goalDist = Math.abs(GOAL_X_BLUE - c.x);
    if (goalDist < 380) { ctrl.shoot = true; return ctrl; }
    ctrl.mx = GOAL_X_BLUE > c.x ? 1 : -1;
    ctrl.my = c.y > CENTER_Y ? -1 : c.y < CENTER_Y ? 1 : 0;
    ctrl.sprint = goalDist > 200;
    return ctrl;
  }
  const tx = b.owner === null ? b.x : b.owner.x;
  const ty = b.owner === null ? b.y : b.owner.y;
  ctrl.mx = tx > c.x + 8 ? 1 : tx < c.x - 8 ? -1 : 0;
  ctrl.my = ty > c.y + 8 ? 1 : ty < c.y - 8 ? -1 : 0;
  // Sprint only on a long chase, so the stamina bar still reads in the screenshot.
  ctrl.sprint = Math.hypot(tx - c.x, ty - c.y) > 160;
  return ctrl;
}

function simulate(world, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    const events = world.step(STEP, autopilot(world.state), false);
    if (events & EVENT_END) break;
  }
}

/** Play forward until the first goal (or `seconds`, whichever comes first): the frame
 *  then shows the goal celebration — the scoreboard, the banner and the crowd. */
function simulateUntilGoal(world, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    const events = world.step(STEP, autopilot(world.state), false);
    if (events & (EVENT_GOAL_BLUE | EVENT_GOAL_RED)) return true;
    if (events & EVENT_END) return false;
  }
  return false;
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and return the
 * screen to draw over it.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      world.step(STEP, { mx: 0, my: 0, sprint: false, shoot: false, pass: false, aimX: 1, aimY: 0 }, true);
    }
    return { screen: SCREEN_TITLE };
  }
  world.state.phase = 'play';
  if (name === 'play') {
    // Prefer a frame just after a goal, so the play shot shows the celebration;
    // otherwise fall back to 38 seconds of open play.
    if (!simulateUntilGoal(world, 60)) simulate(world, PLAY_SECONDS);
    return { screen: SCREEN_PLAY };
  }
  // End: run the whole match through, whatever the score.
  simulate(world, 130);
  return { screen: SCREEN_END };
}
