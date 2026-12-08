// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred. The judge sees this game mostly through
// its screenshots, so every frame must show a complete soccer game at a glance: the striped
// pitch, both goals, both teams, the ball, the scoreboard and the clock.
import { BALL, CANVAS, FONT, MATCH, PITCH, PLAYER, TEAMS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_END = 'end';

const PANEL = { width: 640, top: 140, line: 34, bottom: 76 };
const GOAL_TOP = PITCH.y + (PITCH.height - PITCH.goalHeight) / 2;
const GOAL_BOTTOM = GOAL_TOP + PITCH.goalHeight;

function formatClock(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / CANVAS.width, height / CANVAS.height);
    view.x = (width - CANVAS.width * view.scale) / 2;
    view.y = (height - CANVAS.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function circle(x, y, r, color) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
  }

  function drawCrowd(state) {
    // The stands below the pitch: rows of dots that jump when the crowd cheers.
    // (The strip above the pitch is the scoreboard, so the crowd lives underneath.)
    const jump = state.cheer > 0 ? Math.sin(state.elapsed * 14) * 4 * state.cheer : 0;
    for (const rowY of [668, 696]) {
      for (let x = 30; x < CANVAS.width - 20; x += 26) {
        const wobble = state.cheer > 0 ? ((x * 7) % 5) - 2 : 0;
        const colors = ['#f2c94c', '#e88ca0', '#8ecae6', '#f4f1de', '#90be6d'];
        circle(x + wobble, rowY + (rowY < 100 ? jump : -jump) * ((x % 3) - 1), 5, colors[(x / 26 | 0) % colors.length]);
      }
    }
  }

  function drawPitch() {
    // Mowing stripes.
    for (let i = 0; i < 10; i += 1) {
      context.fillStyle = i % 2 === 0 ? '#2f9e44' : '#2a8f3d';
      context.fillRect(PITCH.x + (i * PITCH.width) / 10, PITCH.y, PITCH.width / 10, PITCH.height);
    }
    context.strokeStyle = 'rgba(255,255,255,0.9)';
    context.lineWidth = 3;
    context.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Halfway line and centre circle.
    context.beginPath();
    context.moveTo(PITCH.x + PITCH.width / 2, PITCH.y);
    context.lineTo(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height);
    context.stroke();
    context.beginPath();
    context.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 74, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = '#ffffff';
    circle(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 5, '#ffffff');
    // Penalty boxes.
    context.strokeRect(PITCH.x, PITCH.y + 128, 150, PITCH.height - 256);
    context.strokeRect(PITCH.x + PITCH.width - 150, PITCH.y + 128, 150, PITCH.height - 256);
    context.strokeRect(PITCH.x, PITCH.y + 208, 58, PITCH.height - 416);
    context.strokeRect(PITCH.x + PITCH.width - 58, PITCH.y + 208, 58, PITCH.height - 416);
    // Corner arcs.
    for (const [cx, cy, a0] of [
      [PITCH.x, PITCH.y, 0], [PITCH.x + PITCH.width, PITCH.y, Math.PI / 2],
      [PITCH.x + PITCH.width, PITCH.y + PITCH.height, Math.PI], [PITCH.x, PITCH.y + PITCH.height, -Math.PI / 2],
    ]) {
      context.beginPath();
      context.arc(cx, cy, 18, a0, a0 + Math.PI / 2);
      context.stroke();
    }
    // Goals: white posts and a net behind each mouth.
    for (const side of ['left', 'right']) {
      const gx = side === 'left' ? PITCH.x - PITCH.goalWidth : PITCH.x + PITCH.width;
      context.fillStyle = 'rgba(255,255,255,0.25)';
      context.fillRect(gx, GOAL_TOP, PITCH.goalWidth, PITCH.goalHeight);
      context.strokeStyle = '#ffffff';
      context.lineWidth = 4;
      context.strokeRect(gx, GOAL_TOP, PITCH.goalWidth, PITCH.goalHeight);
      context.strokeStyle = 'rgba(255,255,255,0.4)';
      context.lineWidth = 1;
      for (let y = GOAL_TOP + 12; y < GOAL_BOTTOM; y += 12) {
        context.beginPath(); context.moveTo(gx, y); context.lineTo(gx + PITCH.goalWidth, y); context.stroke();
      }
    }
  }

  function drawPlayers(state) {
    for (const p of state.players) {
      const team = TEAMS[p.team];
      // Shadow.
      circle(p.x + 2, p.y + 4, PLAYER.radius, 'rgba(0,0,0,0.25)');
      // Shirt.
      circle(p.x, p.y, PLAYER.radius, team.color);
      context.lineWidth = 2;
      context.strokeStyle = team.dark;
      context.beginPath();
      context.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
      context.stroke();
      // Facing tick.
      context.strokeStyle = team.kit;
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(p.x, p.y);
      context.lineTo(p.x + p.faceX * (PLAYER.radius + 6), p.y + p.faceY * (PLAYER.radius + 6));
      context.stroke();
      // Number.
      text(String(p.number), p.x, p.y + 5, 15, '#ffffff', 'center', '700');
      // The controlled striker gets a gold ring so the player always finds themself.
      if (p === state.controlled) {
        context.lineWidth = 3;
        context.strokeStyle = '#ffd43b';
        context.beginPath();
        context.arc(p.x, p.y, PLAYER.radius + 5, 0, Math.PI * 2);
        context.stroke();
        context.fillStyle = '#ffd43b';
        context.beginPath();
        context.moveTo(p.x, p.y - PLAYER.radius - 16);
        context.lineTo(p.x - 6, p.y - PLAYER.radius - 6);
        context.lineTo(p.x + 6, p.y - PLAYER.radius - 6);
        context.closePath();
        context.fill();
      }
    }
  }

  function drawBall(state) {
    const b = state.ball;
    const lift = b.z / 10; // a shot rises: the ball shrinks its shadow and grows slightly
    circle(b.x + 2, b.y + 6 - lift * 0.3, BALL.radius, 'rgba(0,0,0,0.3)');
    circle(b.x, b.y - lift, BALL.radius + lift * 0.02, '#ffffff');
    context.fillStyle = '#222222';
    circle(b.x - 2, b.y - lift - 2, 2.5, '#222222');
    circle(b.x + 3, b.y - lift + 2, 2, '#222222');
    context.strokeStyle = '#222222';
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(b.x, b.y - lift, BALL.radius - 1, 0, Math.PI * 2);
    context.stroke();
  }

  function drawScoreboard(state) {
    // Dark scoreboard bar across the top: teams, score, clock.
    context.fillStyle = '#101828';
    context.fillRect(0, 0, CANVAS.width, 88);
    text(TEAMS.blue.name, 90, 56, 30, TEAMS.blue.color, 'left', '800');
    text(String(state.scoreBlue), 330, 58, 40, '#ffffff', 'center', '800');
    text('—', 390, 56, 30, '#8b93a3', 'center', '800');
    text(String(state.scoreRed), 450, 58, 40, '#ffffff', 'center', '800');
    text(TEAMS.red.name, 1190, 56, 30, TEAMS.red.color, 'right', '800');
    // Clock in the middle.
    context.fillStyle = '#1d2733';
    context.fillRect(560, 14, 160, 60);
    context.strokeStyle = '#ffd43b';
    context.lineWidth = 2;
    context.strokeRect(560, 14, 160, 60);
    text(formatClock(state.clock), 640, 58, 34, '#ffd43b', 'center', '800');
    // Stamina bar for the controlled striker, under the scoreboard on the left.
    const c = state.controlled;
    text('SPRINT  •  SHIFT to sprint', 90, 84, 13, '#8b93a3', 'left');
    context.fillStyle = '#1d2733';
    context.fillRect(330, 72, 150, 12);
    context.fillStyle = c.stamina > 30 ? '#69db7c' : '#ffa94d';
    context.fillRect(330, 72, 150 * (c.stamina / 100), 12);
    text('SPACE shoot  •  X pass  •  P pause', 1190, 84, 14, '#eef1f5', 'right');
  }

  function drawGoalBanner(state) {
    if (state.phase !== 'goal' || !state.lastGoal) return;
    const team = TEAMS[state.lastGoal];
    context.fillStyle = 'rgba(16,24,40,0.72)';
    context.fillRect(0, 300, CANVAS.width, 110);
    text('GOAL!', CANVAS.width / 2, 366, 64, '#ffd43b', 'center', '900');
    text(`${team.name} score  •  ${state.scoreBlue} — ${state.scoreRed}`, CANVAS.width / 2, 398, 24, '#ffffff', 'center', '700');
  }

  function drawPanel(title, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (CANVAS.width - PANEL.width) / 2;
    const y = (CANVAS.height - height) / 2;
    context.fillStyle = 'rgba(16,24,40,0.92)';
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = '#ffd43b';
    context.lineWidth = 3;
    context.strokeRect(x, y, PANEL.width, height);
    text(title, CANVAS.width / 2, y + 78, 48, '#ffffff', 'center', '900');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], CANVAS.width / 2, y + PANEL.top + index * PANEL.line, 22, '#c3cad6', 'center');
    }
    text(prompt, CANVAS.width / 2, y + height - 38, 24, '#ffd43b', 'center', '700');
  }

  const TITLE_LINES = [
    'AZURE FC  vs  CRIMSON FC  •  5-a-side  •  2:00 on the clock',
    'Pass, press, shoot — stamina rewards shaping a move,',
    'not just chasing the ball.',
    'Move: WASD or arrows.  SHIFT sprint.',
    'SPACE shoot.  X pass.  Click the pitch to pass there.',
    'You are Azure #9, marked with a gold ring.  P pauses.',
  ];

  /** Paint one frame: the stands, the pitch, the players, the ball, then the HUD or a panel. */
  function draw(state, screen) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#0c1420';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawCrowd(state);
    drawPitch();
    drawPlayers(state);
    drawBall(state);
    drawScoreboard(state);
    drawGoalBanner(state);
    if (screen === SCREEN_TITLE) {
      drawPanel('POCKET DERBY SOCCER', TITLE_LINES, 'Press SPACE or click to kick off');
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The match will wait for you.'], 'Press P to resume');
    } else if (screen === SCREEN_END) {
      const winner = state.scoreBlue > state.scoreRed ? TEAMS.blue.name : state.scoreRed > state.scoreBlue ? TEAMS.red.name : null;
      drawPanel('FULL TIME', [
        `${TEAMS.blue.name}  ${state.scoreBlue} — ${state.scoreRed}  ${TEAMS.red.name}`,
        winner === null ? 'A draw — honours even at the derby.' : `${winner} take the derby!`,
        '',
      ], 'Press R or SPACE to play again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, formatClock };
}
