// Harbor Lights Cup — shared constants: pitch, teams, players, tuning.
// Every number the match runs on lives here, so the other files read
// plain values instead of hiding magic numbers in the simulation.

export const CANVAS_W = 1280;
export const CANVAS_H = 720;

// The pitch, in canvas pixels. Goals sit on the left and right edges.
export const PITCH = { x: 100, y: 80, w: 1080, h: 560 };
export const PITCH_CX = PITCH.x + PITCH.w / 2; // 640
export const PITCH_CY = PITCH.y + PITCH.h / 2; // 360
export const GOAL_MOUTH = 150; // goal mouth height, centred on PITCH_CY
export const GOAL_TOP = PITCH_CY - GOAL_MOUTH / 2; // 285
export const GOAL_BOTTOM = PITCH_CY + GOAL_MOUTH / 2; // 435
export const GOAL_DEPTH = 26; // how far the net sticks out past the line
export const GOAL_HEIGHT = 60; // a shot must be below this to count

export const MATCH_SECONDS = 120; // a two-minute match
export const GOAL_BANNER_SECONDS = 2.6; // how long GOAL! stays up
export const PLAYER_R = 13;
export const KEEPER_R = 14;
export const BALL_R = 7;

// Movement and stamina.
export const WALK_SPEED = 175; // units per second
export const SPRINT_SPEED = 255;
export const TIRED_SPEED = 130; // below 25 stamina you cannot run
export const CARRY_FACTOR = 0.92; // dribbling is a touch slower
export const STAMINA_DRAIN = 38; // per second while sprinting
export const STAMINA_REGEN = 22; // per second while resting
export const SPRINT_MIN_STAMINA = 8; // need this much to start a sprint

// Ball.
export const PASS_SPEED = 600; // firm passes, hard to pick off mid-flight
export const SHOT_SPEED = 540;
export const SHOT_VZ = 210; // shots rise; the bar is GOAL_HEIGHT
export const BALL_FRICTION = 1.55; // exponential damping per second
export const TRAP_RADIUS = 17; // how close a player must be to trap
export const TRAP_BALL_MAX_Z = 26; // a ball above this cannot be trapped

// Tackling: a defender glued to the carrier for this long wins the ball.
export const TACKLE_TIME = 0.45;
export const TACKLE_RANGE = 30;

// Shooting and passing ranges for the AI.
export const AI_SHOOT_RANGE = 250;
export const AI_PRESS_RANGE = 42; // pass when a defender is this close

// Crowd.
export const CROWD_COUNT = 240;

export const TEAMS = [
  {
    key: 'coral',
    name: 'Coral Bay United',
    short: 'COR',
    color: '#12b5a5',
    dark: '#0a7d72',
    light: '#7fe7db',
    attackDir: 1, // attacks the right-hand goal
    players: [
      { name: 'M. Anchor', num: 1, role: 'GK' },
      { name: 'K. Marlin', num: 4, role: 'DF' },
      { name: 'J. Tide', num: 5, role: 'DF' },
      { name: 'R. Solano', num: 8, role: 'MF' },
      { name: 'D. Reef', num: 9, role: 'FW' },
    ],
  },
  {
    key: 'ember',
    name: 'Ember Rovers',
    short: 'EMB',
    color: '#f58220',
    dark: '#c25e0d',
    light: '#ffc27a',
    attackDir: -1, // attacks the left-hand goal
    players: [
      { name: 'O. Slate', num: 1, role: 'GK' },
      { name: 'T. Flint', num: 3, role: 'DF' },
      { name: 'V. Cinder', num: 4, role: 'DF' },
      { name: 'S. Ashford', num: 6, role: 'MF' },
      { name: 'L. Blaze', num: 10, role: 'FW' },
    ],
  },
];

// Kick-off formation spots, in absolute pitch coordinates. Coral defends
// the left goal and attacks right; Ember is the mirror image.
export const FORMATION = {
  coral: [
    { x: 128, y: 360 }, // GK M. Anchor
    { x: 300, y: 210 }, // DF K. Marlin
    { x: 300, y: 510 }, // DF J. Tide
    { x: 520, y: 430 }, // MF R. Solano
    { x: 596, y: 360 }, // FW D. Reef (kick-off taker)
  ],
  ember: [
    { x: 1152, y: 360 }, // GK O. Slate
    { x: 980, y: 210 }, // DF T. Flint
    { x: 980, y: 510 }, // DF V. Cinder
    { x: 760, y: 290 }, // MF S. Ashford
    { x: 684, y: 360 }, // FW L. Blaze
  ],
};

// The four staged states the screenshot driver asks for, in file order.
export const SHOT_NAMES = ['start', 'play', 'goal', 'end'];
