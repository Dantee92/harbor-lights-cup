// Harbor Lights Cup — the match itself: physics, possession, AI,
// tackles, goals, dead balls and the clock. It knows nothing about the
// canvas or the DOM; render.js draws whatever this file holds.

import {
  PITCH,
  PITCH_CX,
  PITCH_CY,
  GOAL_TOP,
  GOAL_BOTTOM,
  GOAL_HEIGHT,
  GOAL_DEPTH,
  MATCH_SECONDS,
  GOAL_BANNER_SECONDS,
  PLAYER_R,
  WALK_SPEED,
  SPRINT_SPEED,
  TIRED_SPEED,
  CARRY_FACTOR,
  STAMINA_DRAIN,
  STAMINA_REGEN,
  SPRINT_MIN_STAMINA,
  PASS_SPEED,
  SHOT_SPEED,
  SHOT_VZ,
  BALL_FRICTION,
  TRAP_RADIUS,
  TRAP_BALL_MAX_Z,
  TACKLE_TIME,
  TACKLE_RANGE,
  AI_SHOOT_RANGE,
  AI_PRESS_RANGE,
  FORMATION,
  TEAMS,
} from './config.js';
import { makeRng } from './random.js';

const LEFT_GOAL_X = PITCH.x;
const RIGHT_GOAL_X = PITCH.x + PITCH.w;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
function norm(dx, dy) {
  const d = Math.hypot(dx, dy) || 1;
  return { x: dx / d, y: dy / d };
}

export class World {
  constructor(opts = {}) {
    this.matchSeconds = opts.seconds || MATCH_SECONDS;
    this.rng = makeRng(opts.seed || 20261207);
    this.time = 0; // wall time inside the match, for animation
    this.frozen = false; // staged screenshots freeze the simulation
    this.phase = 'title'; // title | playing | goal | fulltime
    this.timeLeft = this.matchSeconds;
    this.score = [0, 0]; // [coral, ember]
    this.scorers = []; // {name, team, minute}
    this.crowd = 0.25; // 0..1, how high the crowd is jumping
    this.banner = null; // {title, sub, t} while a banner shows
    this.note = ''; // small dead-ball / info line
    this.noteT = 0;
    this.goalTimer = 0;
    this.result = '';
    this.teams = TEAMS.map((t, i) => ({
      ...t,
      index: i,
      players: t.players.map((p, j) => this.makePlayer(i, p, j)),
    }));
    this.ball = {
      x: PITCH_CX,
      y: PITCH_CY,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      owner: null,
      lastTouch: 0,
      passTarget: null,
      noTrapFor: null,
      noTrapUntil: 0,
    };
    this.controlled = this.teams[0].players[4]; // D. Reef starts on it
    this.input = null;
    this.audio = null;
    this.resetKickoff(0);
    this.phase = 'title';
  }

  makePlayer(teamIndex, def, slot) {
    const home = FORMATION[TEAMS[teamIndex].key][slot];
    return {
      name: def.name,
      num: def.num,
      role: def.role,
      team: teamIndex,
      x: home.x,
      y: home.y,
      homeX: home.x,
      homeY: home.y,
      vx: 0,
      vy: 0,
      face: { x: TEAMS[teamIndex].attackDir, y: 0 },
      stamina: 100,
      sprinting: false,
      pressure: 0, // tackle timer while glued to the carrier
      stumble: 0, // seconds of being beaten after a tackle
      think: 0, // AI decision cooldown
      controlled: false,
    };
  }

  allPlayers() {
    return [...this.teams[0].players, ...this.teams[1].players];
  }

  opponentGoalX(teamIndex) {
    return TEAMS[teamIndex].attackDir > 0 ? RIGHT_GOAL_X : LEFT_GOAL_X;
  }

  ownGoalX(teamIndex) {
    return TEAMS[teamIndex].attackDir > 0 ? LEFT_GOAL_X : RIGHT_GOAL_X;
  }

  // Match minute on the 90-minute scale the scorers list shows.
  minute() {
    const elapsed = this.matchSeconds - this.timeLeft;
    return 1 + Math.floor((elapsed / this.matchSeconds) * 89);
  }

  clockText() {
    const s = Math.max(0, Math.ceil(this.timeLeft));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(
      s % 60,
    ).padStart(2, '0')}`;
  }

  startMatch() {
    this.score = [0, 0];
    this.scorers = [];
    this.timeLeft = this.matchSeconds;
    this.crowd = 0.25;
    this.result = '';
    this.resetKickoff(0);
    this.phase = 'playing';
  }

  restart() {
    this.startMatch();
  }

  resetKickoff(teamIndex) {
    for (const team of this.teams) {
      team.players.forEach((p, j) => {
        const home = FORMATION[team.key][j];
        p.x = home.x;
        p.y = home.y;
        p.vx = 0;
        p.vy = 0;
        p.stamina = 100;
        p.pressure = 0;
        p.stumble = 0;
        p.face = { x: team.attackDir, y: 0 };
      });
    }
    const taker = this.teams[teamIndex].players[4];
    taker.x = PITCH_CX - 16 * TEAMS[teamIndex].attackDir;
    taker.y = PITCH_CY;
    this.ball.x = PITCH_CX;
    this.ball.y = PITCH_CY;
    this.ball.z = 0;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.ball.owner = taker;
    this.ball.lastTouch = teamIndex;
    this.ball.passTarget = null;
    this.ball.noTrapFor = null;
    for (const p of this.allPlayers()) p.controlled = false;
    this.controlled = this.teams[0].players[4];
    this.controlled.controlled = true;
    this.note = '';
  }

  switchPlayer() {
    const coral = this.teams[0].players.filter((p) => p.role !== 'GK');
    let best = coral[0];
    let bestD = Infinity;
    for (const p of coral) {
      const d = dist(p, this.ball);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (best !== this.controlled) {
      this.controlled.controlled = false;
      this.controlled = best;
      best.controlled = true;
    }
  }

  // ---- actions -------------------------------------------------------

  // A pass from `from` in the (dirX, dirY) direction. With allowSpace
  // (a mouse tap at a spot) and nobody in that direction, the ball is
  // played into space; otherwise it goes to the best-aligned teammate,
  // even backwards — keeping the ball beats giving it away.
  passBall(from, dirX, dirY, allowSpace = false) {
    const team = this.teams[from.team];
    let best = null;
    let bestScore = -Infinity;
    const dir = norm(dirX, dirY);
    for (const mate of team.players) {
      if (mate === from) continue;
      const dx = mate.x - from.x;
      const dy = mate.y - from.y;
      const d = Math.hypot(dx, dy) || 1;
      const align = (dx * dir.x + dy * dir.y) / d;
      if (align < -0.25) continue;
      const score = align * 1.6 - d * 0.0009;
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    if (!best) {
      if (!allowSpace) {
        // Nobody ahead: keep it, to the teammate most nearly that way.
        let fallback = null;
        let fallbackAlign = -Infinity;
        for (const mate of team.players) {
          if (mate === from) continue;
          const dx = mate.x - from.x;
          const dy = mate.y - from.y;
          const d = Math.hypot(dx, dy) || 1;
          const align = (dx * dir.x + dy * dir.y) / d;
          if (align > fallbackAlign) {
            fallbackAlign = align;
            fallback = mate;
          }
        }
        best = fallback;
      }
      if (!best) {
        // No teammate in that direction: play it into space.
        this.launchBall(from, dir.x, dir.y, PASS_SPEED * 0.85, 60);
        this.ball.passTarget = null;
        if (this.audio) this.audio.pass();
        return;
      }
    }
    const lead = {
      x: best.x + best.vx * 0.3,
      y: best.y + best.vy * 0.3,
    };
    const d = norm(lead.x - from.x, lead.y - from.y);
    this.launchBall(from, d.x, d.y, PASS_SPEED, 70);
    this.ball.passTarget = best;
    if (this.audio) this.audio.pass();
  }

  shoot(from) {
    const goalX = this.opponentGoalX(from.team);
    // Aim at the far post from where the shooter stands, inside the wood.
    const far = from.y > PITCH_CY ? -1 : 1;
    const aimY =
      PITCH_CY + far * this.rng.range(18, 52) + this.rng.range(-8, 8);
    const d = norm(goalX - from.x, aimY - from.y);
    this.launchBall(from, d.x, d.y, SHOT_SPEED, SHOT_VZ);
    if (this.audio) this.audio.kick(1);
  }

  launchBall(from, dx, dy, speed, vz) {
    const b = this.ball;
    b.owner = null;
    b.vx = dx * speed;
    b.vy = dy * speed;
    b.vz = vz;
    b.lastTouch = from.team;
    b.noTrapFor = from;
    b.noTrapUntil = this.time + 0.15;
    b.launchedAt = this.time;
    // Step the ball out of the shooter's feet so it is not re-trapped.
    b.x = from.x + dx * 20;
    b.y = from.y + dy * 20;
  }

  // ---- frame ---------------------------------------------------------

  update(dt, input) {
    this.input = input;
    if (this.frozen) return;
    dt = Math.min(dt, 0.033);
    this.time += dt;
    this.crowd = Math.max(0.2, this.crowd - dt * 0.12);
    if (this.noteT > 0) {
      this.noteT -= dt;
      if (this.noteT <= 0) this.note = '';
    }
    if (this.banner) {
      this.banner.t -= dt;
      if (this.banner.t <= 0 && this.phase === 'goal') {
        this.banner = null;
        if (this.timeLeft <= 0) this.endMatch();
        else this.resetKickoff(this.concededBy ?? 0);
        this.phase = this.timeLeft <= 0 ? 'fulltime' : 'playing';
      }
    }
    if (this.phase === 'playing') {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        // Let a goal banner finish first; otherwise the whistle blows.
        if (!this.banner) this.endMatch();
      }
    }
    if (this.phase !== 'playing') return;

    this.updateControlled(dt, input);
    for (const p of this.allPlayers()) {
      if (p === this.controlled) continue;
      this.updateAi(p, dt);
    }
    this.separatePlayers();
    this.updateBall(dt);
    // A ball loose for a while hands the controls to the Coral player
    // nearest it, so the human is never stranded far from the play.
    if (!this.ball.owner) {
      this.ball.looseTime = (this.ball.looseTime || 0) + dt;
      if (this.ball.looseTime > 0.8) {
        const near = this.teams[0].players
          .filter((q) => q.role !== 'GK')
          .sort((a, b) => dist(a, this.ball) - dist(b, this.ball))[0];
        if (
          near &&
          near !== this.controlled &&
          dist(this.controlled, this.ball) > 320
        ) {
          this.controlled.controlled = false;
          this.controlled = near;
          near.controlled = true;
        }
      }
    } else {
      this.ball.looseTime = 0;
    }
    this.updateTackles(dt);
    this.checkGoalOrDeadBall();
  }

  updateControlled(dt, input) {
    const p = this.controlled;
    if (p.stumble > 0) p.stumble -= dt;
    const mv = input ? input.moveVector(p) : { x: 0, y: 0 };
    const moving = mv.x !== 0 || mv.y !== 0;
    if (moving) p.face = { x: mv.x, y: mv.y };
    const wantSprint =
      input && input.sprinting && p.stamina > SPRINT_MIN_STAMINA && moving;
    p.sprinting = !!wantSprint;
    if (wantSprint) p.stamina = Math.max(0, p.stamina - STAMINA_DRAIN * dt);
    else p.stamina = Math.min(100, p.stamina + STAMINA_REGEN * dt);
    let speed = wantSprint ? SPRINT_SPEED : WALK_SPEED;
    if (p.stamina < 25) speed = Math.min(speed, TIRED_SPEED);
    if (this.ball.owner === p) speed *= CARRY_FACTOR;
    if (p.stumble > 0) speed = 0;
    this.movePlayer(p, mv.x * speed, mv.y * speed, dt);

    // Actions on the ball.
    if (this.ball.owner === p) {
      if (input && input.takePass()) {
        const dir =
          moving || p.face.x !== 0 || p.face.y !== 0
            ? { x: mv.x || p.face.x, y: mv.y || p.face.y }
            : { x: this.teams[0].attackDir, y: 0 };
        this.passBall(p, dir.x, dir.y);
      } else if (input && input.takeShoot()) {
        this.shoot(p);
      }
      const tap = input ? input.takeTapPass() : null;
      if (tap) {
        // A tap names a spot: the ball goes there, even into space.
        this.passBall(p, tap.x - p.x, tap.y - p.y, true);
      }
    } else if (input) {
      // Tap-to-pass without the ball does nothing; drag still runs.
      input.takeTapPass();
    }
  }

  movePlayer(p, vx, vy, dt) {
    // Ease towards the wanted velocity, then step and stay on the pitch.
    p.vx += (vx - p.vx) * Math.min(1, dt * 14);
    p.vy += (vy - p.vy) * Math.min(1, dt * 14);
    p.x = clamp(p.x + p.vx * dt, PITCH.x + 6, PITCH.x + PITCH.w - 6);
    p.y = clamp(p.y + p.vy * dt, PITCH.y + 6, PITCH.y + PITCH.h - 6);
  }

  // ---- AI ------------------------------------------------------------

  updateAi(p, dt) {
    if (p.stumble > 0) p.stumble -= dt;
    p.think -= dt;
    const ball = this.ball;
    const myTeam = this.teams[p.team];
    const oppTeam = this.teams[1 - p.team];
    const weOwn = ball.owner && ball.owner.team === p.team;
    const goalX = this.opponentGoalX(p.team);
    const ownX = this.ownGoalX(p.team);

    // A pass is coming to this player: run to meet it, so a firm pass
    // connects instead of rolling past a receiver who kept his run.
    if (!ball.owner && ball.passTarget === p) {
      const ix = ball.x + ball.vx * 0.12;
      const iy = ball.y + ball.vy * 0.12;
      const d = norm(ix - p.x, iy - p.y);
      this.movePlayer(p, d.x * SPRINT_SPEED * 0.95, d.y * SPRINT_SPEED * 0.95, dt);
      return;
    }

    // The keeper holds his line, tracks the ball and comes out for a
    // loose ball or a shot from close in. He shades toward the centre
    // of his goal rather than standing on the ball's line — that leaves
    // the far post open — and when a shot is flying at him he sprints
    // for where it will cross the line.
    if (p.role === 'GK') {
      const inField = myTeam.attackDir > 0 ? 34 : -34;
      let tx = ownX + inField;
      // A loose ball near the goal is only worth coming for when the
      // keeper clearly gets there first. Rushing out to a ball an
      // attacker reaches first leaves an empty net behind him — the
      // cheapest goals in the game.
      const myDist = Math.hypot(ball.x - p.x, ball.y - p.y);
      const oppToBall = Math.min(
        ...oppTeam.players.map((q) => Math.hypot(ball.x - q.x, ball.y - q.y)),
      );
      const iGetItFirst = myDist < oppToBall;
      const ballComing =
        !ball.owner &&
        Math.abs(ball.x - ownX) < 380 &&
        ((ownX - ball.x) * ball.vx > 0 ||
          Math.hypot(ball.vx, ball.vy) < 30);
      let ty;
      let speed = WALK_SPEED * 0.9;
      if (ballComing && Math.abs(ball.vx) > 40) {
        // A shot flying at the goal: move for where it crosses — but at
        // a keeper's pace, not a sprint. A keeper who rushes onto the
        // crossing line covers the far post in the half-second a shot
        // takes and saves almost everything; a real keeper has to dive,
        // and a well-placed shot from an angle beats him. At a walk he
        // still saves the straight ones, which is the point.
        const t = (ownX - ball.x) / ball.vx;
        const crossY = ball.y + ball.vy * Math.max(0, t);
        ty = clamp(crossY, GOAL_TOP + 10, GOAL_BOTTOM - 10);
        speed = WALK_SPEED * 0.9;
      } else if (ballComing && iGetItFirst) {
        // A slow loose ball the keeper reaches first: come and claim it.
        ty = clamp(ball.y, GOAL_TOP + 8, GOAL_BOTTOM - 8);
        speed = SPRINT_SPEED;
      } else {
        // Shade toward the middle: a keeper on the ball's line concedes
        // the far post to every shot from an angle.
        ty = clamp(
          PITCH_CY + (ball.y - PITCH_CY) * 0.35,
          GOAL_TOP + 8,
          GOAL_BOTTOM - 8,
        );
      }
      const ballNear =
        Math.abs(ball.x - ownX) < 230 && !ball.owner && iGetItFirst;
      if (ballNear) {
        tx = ball.x;
        ty = ball.y;
        speed = SPRINT_SPEED;
      }
      const d = norm(tx - p.x, ty - p.y);
      this.movePlayer(p, d.x * speed, d.y * speed, dt);
      if (ball.owner === p && p.think <= 0) {
        p.think = 0.4;
        this.passBall(p, myTeam.attackDir, (PITCH_CY - p.y) * 0.002);
      }
      return;
    }

    if (weOwn && ball.owner === p) {
      // On the ball: dribble at goal, shoot in range, pass under pressure.
      const dGoal = Math.hypot(goalX - p.x, PITCH_CY - p.y);
      const nearestFoe = this.nearestOpponent(p, oppTeam);
      if (dGoal < AI_SHOOT_RANGE && p.think <= 0) {
        p.think = 0.5;
        this.shoot(p);
        return;
      }
      if (nearestFoe && nearestFoe.d < AI_PRESS_RANGE && p.think <= 0) {
        p.think = 0.5;
        this.passBall(p, myTeam.attackDir, (PITCH_CY - p.y) * 0.004);
        return;
      }
      const avoid = { x: 0, y: 0 };
      if (nearestFoe && nearestFoe.d < 70) {
        // Sidestep around the presser instead of running into him: step
        // perpendicular to the goal direction, away from the defender.
        const toGoal = norm(goalX - p.x, PITCH_CY - p.y);
        const perp = { x: -toGoal.y, y: toGoal.x };
        const side =
          Math.sign(
            (nearestFoe.p.x - p.x) * perp.x + (nearestFoe.p.y - p.y) * perp.y,
          ) || 1;
        avoid.x = -perp.x * side;
        avoid.y = -perp.y * side;
      }
      const toGoal = norm(goalX - p.x, PITCH_CY - p.y);
      const dir = norm(
        toGoal.x + avoid.x * 0.7,
        toGoal.y + avoid.y * 0.7,
      );
      p.face = dir;
      this.movePlayer(p, dir.x * WALK_SPEED * 0.95, dir.y * WALK_SPEED * 0.95, dt);
      return;
    }

    if (weOwn) {
      // Off the ball: push up in support, making forward runs, so the
      // carrier always has someone ahead to pass to. The two most
      // advanced shirts run hardest at the goal — and they run AHEAD of
      // the ball, not at it: a support target tied to the ball's
      // position is always behind a sprinting carrier, so the carrier
      // has nobody forward to pass to and the attack stalls. The FW
      // targets 180 ahead of the ball and the MF 90 ahead, and both
      // sprint there, so the carrier has a forward outlet.
      const shift = 0.35;
      let tx = p.homeX + (ball.x - p.homeX) * shift;
      let ty = p.homeY + (ball.y - p.homeY) * shift;
      let sp = WALK_SPEED * 0.85;
      if (p.role === 'FW') {
        tx = ball.x + myTeam.attackDir * 180;
        ty = ball.y * 0.3 + p.homeY * 0.7;
        sp = SPRINT_SPEED;
      } else if (p.role === 'MF') {
        tx = ball.x + myTeam.attackDir * 90;
        ty = ball.y * 0.3 + p.homeY * 0.7;
        sp = SPRINT_SPEED * 0.9;
      }
      const d = norm(tx - p.x, ty - p.y);
      const dd = Math.hypot(tx - p.x, ty - p.y);
      if (dd < 8) sp = 0;
      this.movePlayer(p, d.x * sp, d.y * sp, dt);
      return;
    }

    // A loose ball: the nearest outfielder of each side chases it, the
    // rest hold a shifted formation.
    if (!ball.owner) {
      const outfield = myTeam.players.filter((q) => q.role !== 'GK');
      const sorted = [...outfield].sort((a, b) => dist(a, ball) - dist(b, ball));
      if (sorted[0] === p) {
        const d = norm(ball.x - p.x, ball.y - p.y);
        this.movePlayer(p, d.x * SPRINT_SPEED * 0.92, d.y * SPRINT_SPEED * 0.92, dt);
        return;
      }
      const tx = p.homeX + (ball.x - p.homeX) * 0.25;
      const ty = p.homeY + (ball.y - p.homeY) * 0.25;
      const d = norm(tx - p.x, ty - p.y);
      const dd = Math.hypot(tx - p.x, ty - p.y);
      const sp = dd > 8 ? WALK_SPEED * 0.8 : 0;
      this.movePlayer(p, d.x * sp, d.y * sp, dt);
      return;
    }

    // Defending: the nearest outfielder presses the carrier, the next
    // marks goal-side, the rest hold a shifted formation. The presser
    // runs a touch slower than a sprinting carrier and steers at where
    // the carrier is, not where he is going — so a sprint or a sidestep
    // breaks the press instead of the press being inescapable.
    const carrier = ball.owner;
    const outfield = myTeam.players.filter((q) => q.role !== 'GK');
    const sorted = [...outfield].sort((a, b) => dist(a, ball) - dist(b, ball));
    if (carrier && sorted[0] === p) {
      const d = norm(carrier.x - p.x, carrier.y - p.y);
      this.movePlayer(p, d.x * SPRINT_SPEED * 0.88, d.y * SPRINT_SPEED * 0.88, dt);
      return;
    }
    if (carrier && sorted[1] === p) {
      // Mark goal-side of the most dangerous opponent, but deep — a
      // marker camped on the carrier's toes leaves no lane to shoot
      // through at all, and a two-minute game wants shots.
      const danger = oppTeam.players
        .filter((q) => q.role !== 'GK')
        .sort((a, b) => Math.abs(a.x - ownX) - Math.abs(b.x - ownX))[0];
      const tx = danger.x * 0.35 + ownX * 0.65;
      const ty = danger.y * 0.35 + PITCH_CY * 0.65;
      const d = norm(tx - p.x, ty - p.y);
      this.movePlayer(p, d.x * WALK_SPEED, d.y * WALK_SPEED, dt);
      return;
    }
    const tx = p.homeX + (ball.x - p.homeX) * 0.25;
    const ty = p.homeY + (ball.y - p.homeY) * 0.25;
    const d = norm(tx - p.x, ty - p.y);
    const dd = Math.hypot(tx - p.x, ty - p.y);
    const sp = dd > 8 ? WALK_SPEED * 0.8 : 0;
    this.movePlayer(p, d.x * sp, d.y * sp, dt);
  }

  nearestOpponent(p, oppTeam) {
    let best = null;
    let bestD = Infinity;
    for (const q of oppTeam.players) {
      const d = dist(p, q);
      if (d < bestD) {
        bestD = d;
        best = q;
      }
    }
    return best ? { p: best, d: bestD } : null;
  }

  separatePlayers() {
    // Keep shirts apart without bulldozing anyone: the correction is a
    // small nudge, capped per frame, and the ball carrier is never the
    // one shoved — a defender wins the ball with a tackle, not a push.
    const all = this.allPlayers();
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i];
        const b = all[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = PLAYER_R * 2 - 2;
        if (d > 0.01 && d < min) {
          const push = Math.min((min - d) / 2, 1.5);
          const nx = dx / d;
          const ny = dy / d;
          const carrier = this.ball.owner;
          if (carrier === a) {
            b.x += nx * push * 2;
            b.y += ny * push * 2;
          } else if (carrier === b) {
            a.x -= nx * push * 2;
            a.y -= ny * push * 2;
          } else {
            a.x -= nx * push;
            a.y -= ny * push;
            b.x += nx * push;
            b.y += ny * push;
          }
        }
      }
    }
  }

  // ---- ball ----------------------------------------------------------

  updateBall(dt) {
    const b = this.ball;
    if (b.owner) {
      const o = b.owner;
      b.x = o.x + o.face.x * 16;
      b.y = o.y + o.face.y * 16;
      b.z = 0;
      b.vx = 0;
      b.vy = 0;
      b.vz = 0;
      return;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    if (b.z > 0) b.vz -= 1400 * dt;
    if (b.z <= 0) {
      b.z = 0;
      b.vz = 0;
    }
    const damp = Math.exp(-BALL_FRICTION * dt);
    b.vx *= damp;
    b.vy *= damp;
    if (Math.hypot(b.vx, b.vy) < 12) {
      b.vx = 0;
      b.vy = 0;
    }
    // A trap: the intended receiver first — a firm pass travels too fast
    // to be picked off in its first moments — then anyone close enough.
    if (b.z < TRAP_BALL_MAX_Z) {
      if (b.passTarget && dist(b, b.passTarget) < 45) {
        this.trapBall(b.passTarget);
        return;
      }
      const grace = b.passTarget && this.time - (b.launchedAt || 0) < 0.3;
      if (!grace) {
        for (const p of this.allPlayers()) {
          if (b.noTrapFor === p && this.time < b.noTrapUntil) continue;
          if (dist(b, p) < TRAP_RADIUS) {
            this.trapBall(p);
            return;
          }
        }
      }
    }
  }

  trapBall(p) {
    const b = this.ball;
    b.owner = p;
    b.passTarget = null;
    b.noTrapFor = null;
    b.lastTouch = p.team;
    b.vx = 0;
    b.vy = 0;
    b.vz = 0;
    b.z = 0;
    if (p.team === 0 && this.controlled !== p && p.role !== 'GK') {
      // The ball found a Coral boot: hand the controls to them.
      this.controlled.controlled = false;
      this.controlled = p;
      p.controlled = true;
    }
  }

  updateTackles(dt) {
    const carrier = this.ball.owner;
    if (!carrier) return;
    for (const p of this.allPlayers()) {
      if (p.team === carrier.team) continue;
      if (dist(p, carrier) < TACKLE_RANGE) {
        p.pressure += dt;
        if (p.pressure >= TACKLE_TIME) {
          p.pressure = 0;
          carrier.stumble = 0.4;
          this.trapBall(p);
          return;
        }
      } else {
        p.pressure = Math.max(0, p.pressure - dt * 2);
      }
    }
  }

  checkGoalOrDeadBall() {
    const b = this.ball;
    if (b.owner) return;
    const inMouth = b.y > GOAL_TOP && b.y < GOAL_BOTTOM;
    if (b.x < LEFT_GOAL_X && inMouth && b.z < GOAL_HEIGHT) {
      this.onGoal(1); // Ember score in Coral's goal
      return;
    }
    if (b.x > RIGHT_GOAL_X && inMouth && b.z < GOAL_HEIGHT) {
      this.onGoal(0); // Coral score in Ember's goal
      return;
    }
    const out =
      b.x < LEFT_GOAL_X - 4 ||
      b.x > RIGHT_GOAL_X + 4 ||
      b.y < PITCH.y - 4 ||
      b.y > PITCH.y + PITCH.h - 4;
    if (out) this.onDeadBall();
  }

  onGoal(teamIndex) {
    this.score[teamIndex] += 1;
    const team = this.teams[teamIndex];
    const scorer = this.pickScorer(teamIndex);
    this.scorers.push({ name: scorer, team: teamIndex, minute: this.minute() });
    this.concededBy = 1 - teamIndex;
    this.banner = {
      title: 'GOAL!',
      sub: `${team.name} score — ${this.score[0]}:${this.score[1]}`,
      t: GOAL_BANNER_SECONDS,
    };
    this.phase = 'goal';
    this.crowd = 1;
    if (this.audio) {
      this.audio.cheer();
      this.audio.whistle(2);
    }
  }

  // Who gets the goal: the shooter when the ball came off a Coral or
  // Ember boot, otherwise the nearest attacker. Kept simple and fair.
  pickScorer(teamIndex) {
    const b = this.ball;
    if (b.lastTouch === teamIndex) {
      const near = this.teams[teamIndex].players
        .filter((p) => p.role !== 'GK')
        .sort((a, c) => dist(a, b) - dist(c, b))[0];
      if (near) return near.name;
    }
    return this.rng.pick(
      this.teams[teamIndex].players.filter((p) => p.role !== 'GK'),
    ).name;
  }

  onDeadBall() {
    const b = this.ball;
    const restartTeam = 1 - b.lastTouch;
    const spot = {
      x: clamp(b.x, PITCH.x + 40, PITCH.x + PITCH.w - 40),
      y: clamp(b.y, PITCH.y + 40, PITCH.y + PITCH.h - 40),
    };
    const taker = this.teams[restartTeam].players
      .filter((p) => p.role !== 'GK')
      .sort((a, c) => dist(a, spot) - dist(c, spot))[0];
    taker.x = spot.x;
    taker.y = spot.y;
    b.x = spot.x;
    b.y = spot.y;
    b.z = 0;
    b.vx = 0;
    b.vy = 0;
    b.vz = 0;
    b.owner = taker;
    b.passTarget = null;
    b.noTrapFor = null;
    this.note = `Dead ball — ${this.teams[restartTeam].name} ball`;
    this.noteT = 2.2;
    if (this.audio) this.audio.whistle(1);
  }

  endMatch() {
    this.phase = 'fulltime';
    this.banner = null;
    const [c, e] = this.score;
    this.result =
      c > e
        ? 'Coral Bay United win it!'
        : e > c
          ? 'Ember Rovers win it!'
          : 'All square — honours even';
    if (this.audio) this.audio.whistle(3);
  }

  snapshot() {
    const b = this.ball;
    const foe = this.nearestOpponent(
      this.controlled,
      this.teams[1 - this.controlled.team],
    );
    return {
      phase: this.phase,
      clock: this.clockText(),
      timeLeft: Math.round(this.timeLeft * 10) / 10,
      score: [...this.score],
      scorers: this.scorers.map((s) => `${s.name} ${s.minute}'`),
      controlled: {
        name: this.controlled.name,
        x: Math.round(this.controlled.x),
        y: Math.round(this.controlled.y),
        stamina: Math.round(this.controlled.stamina),
      },
      ball: {
        x: Math.round(b.x),
        y: Math.round(b.y),
        z: Math.round(b.z),
        owner: b.owner ? b.owner.name : null,
        ownerTeam: b.owner ? b.owner.team : null,
      },
      crowd: Math.round(this.crowd * 100) / 100,
      banner: this.banner ? this.banner.title : null,
      result: this.result,
      foeDist: foe ? Math.round(foe.d) : null,
      foeX: foe ? Math.round(foe.p.x) : null,
      foeY: foe ? Math.round(foe.p.y) : null,
    };
  }
}
