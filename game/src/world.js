// The match rules and state, with no drawing and no browser in it: two 5-a-side teams,
// the ball, goals, the clock and stamina. step() advances one fixed step and returns what
// happened as bit flags, so the caller can react (sound, banners) without the world knowing
// about screens or sound. Nothing here allocates after createWorld returns.
import { BALL, FORMATION, MATCH, PITCH, PLAYER, TEAMS } from './config.js';

export const EVENT_GOAL_BLUE = 1;
export const EVENT_GOAL_RED = 2;
export const EVENT_END = 4;
export const EVENT_SHOT = 8;
export const EVENT_PASS = 16;
export const EVENT_STEAL = 32;

const GOAL_TOP = PITCH.y + (PITCH.height - PITCH.goalHeight) / 2;
const GOAL_BOTTOM = GOAL_TOP + PITCH.goalHeight;
const CENTER_X = PITCH.x + PITCH.width / 2;
const CENTER_Y = PITCH.y + PITCH.height / 2;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Where a player stands at kickoff: their formation slot, mirrored for red. */
function kickoffSpot(team, slot) {
  const fx = team === 'blue' ? slot.x : 1 - slot.x;
  return { x: PITCH.x + fx * PITCH.width, y: PITCH.y + slot.y * PITCH.height };
}

export function createWorld(random) {
  const players = [];
  for (const team of ['blue', 'red']) {
    for (const slot of FORMATION) {
      const spot = kickoffSpot(team, slot);
      players.push({
        team, role: slot.role, number: slot.number,
        x: spot.x, y: spot.y, homeX: spot.x, homeY: spot.y,
        vx: 0, vy: 0, faceX: team === 'blue' ? 1 : -1, faceY: 0,
        stamina: PLAYER.staminaMax, kickCd: 0, stealCd: 0,
        speed: slot.role === 'GK' ? 225 : slot.role === 'FWD' ? 272 : slot.role === 'MID' ? 258 : 242,
      });
    }
  }
  // The player controls blue's number 9 striker.
  const controlled = players[4];

  const ball = { x: CENTER_X, y: CENTER_Y, vx: 0, vy: 0, z: 0, vz: 0, owner: null };
  const state = {
    players, controlled, ball,
    scoreBlue: 0, scoreRed: 0,
    clock: MATCH.lengthSeconds, elapsed: 0,
    phase: 'title', // title | play | goal | end
    goalTimer: 0, cheer: 0, lastGoal: null,
    shotFlash: 0,
  };

  function kickoff(kickoffTeam) {
    for (const p of players) {
      const spot = kickoffSpot(p.team, FORMATION[p.number === 1 ? 0 : p.number === 2 ? 1 : p.number === 3 ? 2 : p.number === 8 ? 3 : 4]);
      p.x = spot.x; p.y = spot.y; p.homeX = spot.x; p.homeY = spot.y;
      p.vx = 0; p.vy = 0; p.faceX = p.team === 'blue' ? 1 : -1; p.faceY = 0;
      p.stamina = PLAYER.staminaMax; p.kickCd = 0; p.stealCd = 0;
    }
    ball.x = CENTER_X; ball.y = CENTER_Y; ball.vx = 0; ball.vy = 0; ball.z = 0; ball.vz = 0;
    ball.owner = kickoffTeam === 'blue' ? players[3] : players[8]; // midfielders take kickoff
    state.goalTimer = 0;
  }

  function reset() {
    state.scoreBlue = 0; state.scoreRed = 0;
    state.clock = MATCH.lengthSeconds; state.elapsed = 0;
    state.phase = 'title'; state.cheer = 0; state.lastGoal = null; state.shotFlash = 0;
    kickoff('blue');
  }

  function goalScored(team) {
    if (team === 'blue') state.scoreBlue += 1; else state.scoreRed += 1;
    state.lastGoal = team;
    state.cheer = 1;
    state.phase = 'goal';
    state.goalTimer = MATCH.goalPauseSeconds;
    ball.vx = 0; ball.vy = 0; ball.z = 0; ball.vz = 0; ball.owner = null;
    return team === 'blue' ? EVENT_GOAL_BLUE : EVENT_GOAL_RED;
  }

  /** Move a player toward (tx, ty) at `speed`, with simple separation from others. */
  function moveToward(p, tx, ty, speed, dt) {
    const dx = tx - p.x, dy = ty - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 2) { p.vx = 0; p.vy = 0; return; }
    p.vx = (dx / d) * speed; p.vy = (dy / d) * speed;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.faceX = dx / d; p.faceY = dy / d;
  }

  function clampToPitch(p) {
    p.x = clamp(p.x, PITCH.x + PLAYER.radius, PITCH.x + PITCH.width - PLAYER.radius);
    p.y = clamp(p.y, PITCH.y + PLAYER.radius, PITCH.y + PITCH.height - PLAYER.radius);
  }

  /** The best teammate to pass to: the one furthest upfield, biased toward the pass direction. */
  function bestPassTarget(carrier, aimX, aimY) {
    let best = null, bestScore = -Infinity;
    for (const p of players) {
      if (p.team !== carrier.team || p === carrier) continue;
      const dx = p.x - carrier.x, dy = p.y - carrier.y;
      const d = Math.hypot(dx, dy);
      if (d < 40) continue;
      const toward = (dx * aimX + dy * aimY) / (d || 1);
      const upfield = carrier.team === 'blue' ? p.x : PITCH.x + PITCH.width - p.x;
      const score = toward * 120 + upfield * 0.6 - d * 0.25;
      if (score > bestScore) { bestScore = score; best = p; }
    }
    return best;
  }

  function shoot(carrier) {
    const goalX = carrier.team === 'blue' ? PITCH.x + PITCH.width : PITCH.x;
    const goalY = CENTER_Y + (carrier.y > CENTER_Y ? -28 : 28);
    const dx = goalX - ball.x, dy = goalY - ball.y;
    const d = Math.hypot(dx, dy) || 1;
    ball.vx = (dx / d) * BALL.shootSpeed;
    ball.vy = (dy / d) * BALL.shootSpeed;
    ball.vz = 260; // the shot rises, then drops
    ball.owner = null;
    carrier.kickCd = PLAYER.kickCooldown;
    state.shotFlash = 0.25;
    return EVENT_SHOT;
  }

  function pass(carrier, aimX, aimY) {
    const target = bestPassTarget(carrier, aimX, aimY);
    if (target === null) return 0;
    const dx = target.x - ball.x, dy = target.y - ball.y;
    const d = Math.hypot(dx, dy) || 1;
    ball.vx = (dx / d) * BALL.passSpeed;
    ball.vy = (dy / d) * BALL.passSpeed;
    ball.owner = null;
    carrier.kickCd = PLAYER.kickCooldown;
    return EVENT_PASS;
  }

  /** One AI player's decision each step: chase, press, support or hold shape. */
  function aiTarget(p) {
    const b = ball;
    const ownGoalX = p.team === 'blue' ? PITCH.x : PITCH.x + PITCH.width;
    if (p.role === 'GK') {
      // Stay on the goal line, track the ball, rush out only when it is close.
      const distBall = distance(p.x, p.y, b.x, b.y);
      if (b.owner === null && distBall < 200) return { x: b.x, y: b.y, speed: p.speed };
      return { x: ownGoalX + (p.team === 'blue' ? 26 : -26), y: clamp(b.y, GOAL_TOP + 10, GOAL_BOTTOM - 10), speed: p.speed };
    }
    if (b.owner === p) return { x: p.x + p.faceX * 60, y: p.y + p.faceY * 60, speed: p.speed };
    if (b.owner !== null && b.owner.team === p.team) {
      // Teammate has it: push upfield into space, spread out from the carrier.
      const shift = (b.x - CENTER_X) * 0.25;
      return { x: clamp(p.homeX + shift, PITCH.x + 30, PITCH.x + PITCH.width - 30), y: p.homeY, speed: p.speed * 0.8 };
    }
    if (b.owner !== null) {
      // Opponent has it: the two nearest press, the rest hold a goal-side shape.
      const d = distance(p.x, p.y, b.owner.x, b.owner.y);
      const pressers = players.filter((q) => q.team === p.team && q.role !== 'GK')
        .sort((a, c) => distance(a.x, a.y, b.owner.x, b.owner.y) - distance(c.x, c.y, b.owner.x, b.owner.y));
      if (pressers[0] === p || pressers[1] === p) return { x: b.owner.x, y: b.owner.y, speed: p.speed };
      return { x: (p.homeX + ownGoalX) / 2, y: p.homeY, speed: p.speed * 0.7 };
    }
    // Loose ball: the nearest outfield player chases it.
    const chasers = players.filter((q) => q.team === p.team && q.role !== 'GK')
      .sort((a, c) => distance(a.x, a.y, b.x, b.y) - distance(c.x, c.y, b.x, b.y));
    if (chasers[0] === p) return { x: b.x, y: b.y, speed: p.speed };
    return { x: p.homeX + (b.x - CENTER_X) * 0.15, y: p.homeY, speed: p.speed * 0.75 };
  }

  /**
   * One fixed step. `ctrl` is the human input for the controlled striker:
   * { mx, my, sprint, shoot, pass, aimX, aimY }. With `harmless` set (the title
   * screen's backdrop) the match idles: players drift to formation, no goals count.
   */
  function step(dt, ctrl, harmless) {
    let events = 0;
    state.elapsed += dt;
    if (state.cheer > 0) state.cheer = Math.max(0, state.cheer - dt * 0.35);
    if (state.shotFlash > 0) state.shotFlash = Math.max(0, state.shotFlash - dt);

    if (state.phase === 'goal') {
      state.goalTimer -= dt;
      if (state.goalTimer <= 0) {
        state.phase = 'play';
        kickoff(state.lastGoal === 'blue' ? 'red' : 'blue');
      }
      return events;
    }
    if (state.phase === 'end') return events;
    if (harmless) {
      // Title backdrop: everyone holds formation, the ball sits at centre.
      for (const p of players) moveToward(p, p.homeX, p.homeY, p.speed * 0.4, dt);
      return events;
    }

    state.clock -= dt;
    if (state.clock <= 0) {
      state.clock = 0;
      state.phase = 'end';
      ball.owner = null;
      return EVENT_END;
    }

    // --- the controlled striker ---
    const c = controlled;
    const wantSprint = ctrl.sprint && c.stamina > 1 && (ctrl.mx !== 0 || ctrl.my !== 0);
    const speed = wantSprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    if (wantSprint) c.stamina = Math.max(0, c.stamina - PLAYER.staminaDrain * dt);
    else c.stamina = Math.min(PLAYER.staminaMax, c.stamina + PLAYER.staminaRegen * dt);
    const mag = Math.hypot(ctrl.mx, ctrl.my) || 1;
    c.x += (ctrl.mx / mag) * speed * dt * (ctrl.mx || ctrl.my ? 1 : 0);
    c.y += (ctrl.my / mag) * speed * dt * (ctrl.mx || ctrl.my ? 1 : 0);
    if (ctrl.mx || ctrl.my) { c.faceX = ctrl.mx / mag; c.faceY = ctrl.my / mag; }
    clampToPitch(c);

    // --- AI teammates and opponents ---
    for (const p of players) {
      if (p === c) continue;
      const t = aiTarget(p);
      moveToward(p, t.x, t.y, t.speed, dt);
      clampToPitch(p);
    }

    // --- separation: nobody stands inside anyone else ---
    for (let i = 0; i < players.length; i += 1) {
      for (let j = i + 1; j < players.length; j += 1) {
        const a = players[i], b = players[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d > 0 && d < PLAYER.radius * 2) {
          const push = (PLAYER.radius * 2 - d) / 2;
          const nx = dx / d, ny = dy / d;
          a.x -= nx * push; a.y -= ny * push;
          b.x += nx * push; b.y += ny * push;
        }
      }
    }

    for (const p of players) {
      if (p.kickCd > 0) p.kickCd -= dt;
      if (p.stealCd > 0) p.stealCd -= dt;
    }

    // --- the carrier's actions ---
    const carrier = ball.owner;
    if (carrier !== null) {
      if (carrier === c) {
        if (ctrl.shoot && c.kickCd <= 0) events |= shoot(c);
        else if (ctrl.pass && c.kickCd <= 0) events |= pass(c, ctrl.aimX, ctrl.aimY);
      } else if (carrier.kickCd <= 0) {
        // AI with the ball: shoot when in range, pass only when pressed, else dribble upfield.
        const goalX = carrier.team === 'blue' ? PITCH.x + PITCH.width : PITCH.x;
        const goalDist = Math.abs(goalX - carrier.x);
        const nearestFoe = Math.min(...players.filter((p) => p.team !== carrier.team)
          .map((p) => distance(p.x, p.y, carrier.x, carrier.y)));
        if (goalDist < 340 && random() < 0.8) events |= shoot(carrier);
        else if (nearestFoe < 34 && random() < 0.6) events |= pass(carrier, carrier.faceX, carrier.faceY);
      }
    }

    // --- steals: a pressing opponent gets one tackle attempt every half second ---
    // (Separation keeps players at least 32px apart, so the tackle radius must clear that.)
    if (ball.owner !== null) {
      const owner = ball.owner;
      for (const p of players) {
        if (p.team === owner.team || p.stealCd > 0) continue;
        if (distance(p.x, p.y, owner.x, owner.y) < 40) {
          p.stealCd = 0.5;
          if (random() < 0.45) {
            ball.owner = null;
            ball.vx = (owner.x - p.x) * 2; ball.vy = (owner.y - p.y) * 2;
            events |= EVENT_STEAL;
            break;
          }
        }
      }
    }

    // --- the ball ---
    if (ball.owner !== null) {
      const o = ball.owner;
      ball.x = o.x + o.faceX * BALL.dribbleDistance;
      ball.y = o.y + o.faceY * BALL.dribbleDistance;
      ball.vx = 0; ball.vy = 0;
      ball.z = 0;
    } else {
      const decay = Math.exp(-BALL.friction * dt);
      ball.vx *= decay; ball.vy *= decay;
      ball.x += ball.vx * dt; ball.y += ball.vy * dt;
      if (ball.z > 0 || ball.vz > 0) {
        ball.vz -= 900 * dt;
        ball.z += ball.vz * dt;
        if (ball.z <= 0) { ball.z = 0; ball.vz = 0; }
      }
      // Capture: a slow enough ball near a player is theirs.
      const speed = Math.hypot(ball.vx, ball.vy);
      if (speed < 430) {
        let best = null, bestD = BALL.captureRadius;
        for (const p of players) {
          const d = distance(p.x, p.y, ball.x, ball.y);
          if (d < bestD) { bestD = d; best = p; }
        }
        if (best !== null) { ball.owner = best; ball.vx = 0; ball.vy = 0; }
      } else {
        // A goalkeeper can still parry a hard shot that comes within reach: the ball
        // deflects away instead of flying through the keeper.
        for (const p of players) {
          if (p.role !== 'GK') continue;
          const towardOwnGoal = (p.team === 'blue' && ball.vx < 0) || (p.team === 'red' && ball.vx > 0);
          if (towardOwnGoal && distance(p.x, p.y, ball.x, ball.y) < 34) {
            ball.vx = -ball.vx * 0.45;
            ball.vy = (random() - 0.5) * 420;
            ball.vz = 120;
            break;
          }
        }
      }
      // Walls: bounce off top/bottom and behind the goals; a goal counts in the mouth.
      if (ball.y < PITCH.y + BALL.radius) { ball.y = PITCH.y + BALL.radius; ball.vy = Math.abs(ball.vy); }
      if (ball.y > PITCH.y + PITCH.height - BALL.radius) { ball.y = PITCH.y + PITCH.height - BALL.radius; ball.vy = -Math.abs(ball.vy); }
      if (ball.x < PITCH.x - PITCH.goalWidth) {
        if (ball.y > GOAL_TOP && ball.y < GOAL_BOTTOM) return goalScored('red');
        ball.x = PITCH.x - PITCH.goalWidth; ball.vx = Math.abs(ball.vx);
      }
      if (ball.x > PITCH.x + PITCH.width + PITCH.goalWidth) {
        if (ball.y > GOAL_TOP && ball.y < GOAL_BOTTOM) return goalScored('blue');
        ball.x = PITCH.x + PITCH.width + PITCH.goalWidth; ball.vx = -Math.abs(ball.vx);
      }
    }
    return events;
  }

  reset();
  return { state, reset, kickoff, step, TEAMS };
}
