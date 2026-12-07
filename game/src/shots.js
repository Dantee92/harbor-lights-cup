// Harbor Lights Cup — the four staged states the screenshot driver asks
// for with ?shot=start|play|goal|end. Each one sets the same world the
// live game runs on, then freezes the simulation, so the picture is a
// real render of the game's own code, held still for the camera.

import { PITCH, PITCH_CX, PITCH_CY, GOAL_DEPTH } from './config.js';

export const STAGED_SHOTS = {
  // The title screen over the kick-off formation.
  start(world) {
    world.resetKickoff(0);
    world.phase = 'title';
    world.timeLeft = 120;
    world.score = [0, 0];
    world.scorers = [];
    world.crowd = 0.3;
  },

  // Mid-match: Coral lead 1-0 at 00:48, Solano driving at the Ember box.
  play(world) {
    world.resetKickoff(0);
    world.phase = 'playing';
    world.timeLeft = 48;
    world.score = [1, 0];
    world.scorers = [{ name: 'D. Reef', team: 0, minute: 23 }];
    world.crowd = 0.4;
    const solano = world.teams[0].players[3];
    const reef = world.teams[0].players[4];
    solano.x = 930;
    solano.y = 330;
    solano.face = { x: 1, y: -0.2 };
    solano.stamina = 62;
    solano.vx = 60;
    reef.x = 1010;
    reef.y = 410;
    const emberBack = world.teams[1].players[1];
    emberBack.x = 990;
    emberBack.y = 300;
    const emberMid = world.teams[1].players[3];
    emberMid.x = 880;
    emberMid.y = 420;
    const emberKeeper = world.teams[1].players[0];
    emberKeeper.x = PITCH.x + PITCH.w - 30;
    emberKeeper.y = 330;
    world.ball.owner = solano;
    world.ball.x = solano.x + 16;
    world.ball.y = solano.y - 3;
    world.controlled.controlled = false;
    world.controlled = solano;
    solano.controlled = true;
  },

  // The GOAL! banner at 2-0, the ball in the net, the crowd on its feet.
  goal(world) {
    world.resetKickoff(0);
    world.phase = 'goal';
    world.timeLeft = 52;
    world.score = [2, 0];
    world.scorers = [
      { name: 'D. Reef', team: 0, minute: 23 },
      { name: 'R. Solano', team: 0, minute: 68 },
    ];
    world.crowd = 1;
    world.banner = {
      title: 'GOAL!',
      sub: 'Coral Bay United score — 2:0',
      t: 99, // held for the camera; the live game uses 2.6 s
    };
    const reef = world.teams[0].players[4];
    reef.x = 1060;
    reef.y = 350;
    reef.face = { x: 1, y: 0 };
    const solano = world.teams[0].players[3];
    solano.x = 980;
    solano.y = 300;
    world.ball.owner = null;
    world.ball.x = PITCH.x + PITCH.w + GOAL_DEPTH - 8;
    world.ball.y = 372;
    world.ball.z = 0;
    world.ball.vx = 0;
    world.ball.vy = 0;
    world.ball.vz = 0;
  },

  // Full time: Coral win it 3-1, with the four scorers on the board.
  end(world) {
    world.resetKickoff(0);
    world.phase = 'fulltime';
    world.timeLeft = 0;
    world.score = [3, 1];
    world.scorers = [
      { name: 'D. Reef', team: 0, minute: 23 },
      { name: 'R. Solano', team: 0, minute: 68 },
      { name: 'L. Blaze', team: 1, minute: 74 },
      { name: 'K. Marlin', team: 0, minute: 89 },
    ];
    world.result = 'Coral Bay United win it!';
    world.crowd = 0.85;
    world.banner = null;
    const marlin = world.teams[0].players[1];
    marlin.x = 700;
    marlin.y = 300;
    const reef = world.teams[0].players[4];
    reef.x = 640;
    reef.y = 420;
  },
};

// Apply one staged state by name and freeze the world. Returns true when
// the name is one of the four shots.
export function applyShot(world, name) {
  const shot = STAGED_SHOTS[name];
  if (!shot) return false;
  shot(world);
  world.frozen = true;
  return true;
}
