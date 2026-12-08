// Tuning for Pocket Derby Soccer: a 5-a-side arcade match on a 1280x720 canvas.
// All speeds are pixels per second, all times seconds. One match lasts 120 seconds.
export const CANVAS = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const PITCH = {
  x: 70, y: 96, width: 1140, height: 556,
  goalWidth: 14, goalHeight: 150, // goal mouth height, centred on the pitch
};

export const MATCH = { lengthSeconds: 120, goalPauseSeconds: 2.2 };

export const PLAYER = {
  radius: 16,
  walkSpeed: 250,
  sprintSpeed: 340,
  staminaMax: 100,
  staminaDrain: 32, // per second while sprinting
  staminaRegen: 14, // per second while not sprinting
  kickCooldown: 0.35,
  stealCooldown: 0.8,
};

export const BALL = {
  radius: 9,
  friction: 0.55, // velocity lost per second (exponential)
  dribbleDistance: 26,
  captureRadius: 26,
  shootSpeed: 780,
  passSpeed: 540,
};

export const TEAMS = {
  blue: { name: 'AZURE FC', short: 'AZU', color: '#2f7fe0', dark: '#1c4f96', kit: '#eaf3ff' },
  red: { name: 'CRIMSON FC', short: 'CRI', color: '#e04040', dark: '#8f1f1f', kit: '#ffe9e9' },
};

// Formation slots (fractions of the pitch), from each team's own goal outward.
// Blue attacks right, red attacks left; red slots are mirrored at kickoff.
export const FORMATION = [
  { role: 'GK', x: 0.04, y: 0.5, number: 1 },
  { role: 'DEF', x: 0.22, y: 0.28, number: 2 },
  { role: 'DEF', x: 0.22, y: 0.72, number: 3 },
  { role: 'MID', x: 0.45, y: 0.5, number: 8 },
  { role: 'FWD', x: 0.68, y: 0.5, number: 9 },
];

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
