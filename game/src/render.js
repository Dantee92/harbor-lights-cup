// Harbor Lights Cup — everything the eye sees: the harbor pitch under
// lights, the two goals, the crowd around it, the players, the ball and
// every screen of the match. It only reads the world; it never moves it.

import {
  CANVAS_W,
  CANVAS_H,
  PITCH,
  PITCH_CX,
  PITCH_CY,
  GOAL_TOP,
  GOAL_BOTTOM,
  GOAL_DEPTH,
  GOAL_HEIGHT,
  PLAYER_R,
  KEEPER_R,
  BALL_R,
  CROWD_COUNT,
} from './config.js';
import { makeRng } from './random.js';

// The crowd is placed once, from a fixed seed, so it never shuffles.
const crowdRng = makeRng(987654);
const CROWD = [];
for (let i = 0; i < CROWD_COUNT; i++) {
  const side = i % 4;
  let x;
  let y;
  if (side === 0) {
    x = 20 + crowdRng.range(0, CANVAS_W - 40);
    y = 8 + crowdRng.range(0, 52);
  } else if (side === 1) {
    x = 20 + crowdRng.range(0, CANVAS_W - 40);
    y = CANVAS_H - 60 + crowdRng.range(0, 52);
  } else if (side === 2) {
    x = 8 + crowdRng.range(0, 52);
    y = 90 + crowdRng.range(0, CANVAS_H - 180);
  } else {
    x = CANVAS_W - 60 + crowdRng.range(0, 52);
    y = 90 + crowdRng.range(0, CANVAS_H - 180);
  }
  CROWD.push({
    x,
    y,
    baseY: y,
    hue: crowdRng.pick(['#e8e8e8', '#ffd166', '#ef476f', '#8ecae6', '#f4a261', '#b5e48c']),
    phase: crowdRng.range(0, Math.PI * 2),
    size: crowdRng.range(2.2, 3.6),
  });
}

export function drawWorld(ctx, world) {
  drawArena(ctx, world);
  drawPitch(ctx);
  drawGoals(ctx);
  drawCrowd(ctx, world);
  drawPlayers(ctx, world);
  drawBall(ctx, world);
  drawHud(ctx, world);
  drawOverlays(ctx, world);
}

function drawArena(ctx, world) {
  const g = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
  g.addColorStop(0, '#0b1526');
  g.addColorStop(1, '#101d33');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  // Floodlight glow over the pitch.
  const glow = ctx.createRadialGradient(
    PITCH_CX, PITCH_CY, 80, PITCH_CX, PITCH_CY, 720,
  );
  glow.addColorStop(0, 'rgba(190, 230, 255, 0.10)');
  glow.addColorStop(1, 'rgba(190, 230, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  void world;
}

function drawPitch(ctx) {
  const { x, y, w, h } = PITCH;
  // Mown stripes.
  const stripes = 11;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2f8a4c' : '#2a7d44';
    ctx.fillRect(x + (w / stripes) * i, y, w / stripes + 1, h);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
  // Halfway line and centre circle.
  ctx.beginPath();
  ctx.moveTo(PITCH_CX, y);
  ctx.lineTo(PITCH_CX, y + h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH_CX, PITCH_CY, 78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(PITCH_CX, PITCH_CY, 4, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes.
  ctx.strokeRect(x, PITCH_CY - 130, 130, 260);
  ctx.strokeRect(x + w - 130, PITCH_CY - 130, 130, 260);
  ctx.strokeRect(x, PITCH_CY - 70, 52, 140);
  ctx.strokeRect(x + w - 52, PITCH_CY - 70, 52, 140);
  // Penalty spots.
  ctx.beginPath();
  ctx.arc(x + 96, PITCH_CY, 3.5, 0, Math.PI * 2);
  ctx.arc(x + w - 96, PITCH_CY, 3.5, 0, Math.PI * 2);
  ctx.fill();
  // Corner arcs.
  for (const [cx, cy, a0] of [
    [x, y, 0],
    [x + w, y, Math.PI / 2],
    [x + w, y + h, Math.PI],
    [x, y + h, -Math.PI / 2],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 16, a0, a0 + Math.PI / 2);
    ctx.stroke();
  }
}

function drawGoals(ctx) {
  for (const [gx, dir] of [
    [PITCH.x, -1],
    [PITCH.x + PITCH.w, 1],
  ]) {
    // Net.
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(
      dir < 0 ? gx - GOAL_DEPTH : gx,
      GOAL_TOP,
      GOAL_DEPTH,
      GOAL_BOTTOM - GOAL_TOP,
    );
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    for (let yy = GOAL_TOP; yy <= GOAL_BOTTOM; yy += 15) {
      ctx.beginPath();
      ctx.moveTo(dir < 0 ? gx - GOAL_DEPTH : gx, yy);
      ctx.lineTo(dir < 0 ? gx : gx + GOAL_DEPTH, yy);
      ctx.stroke();
    }
    // Posts and crossbar.
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(gx - 3, GOAL_TOP - 4, 6, 8);
    ctx.fillRect(gx - 3, GOAL_BOTTOM - 4, 6, 8);
    ctx.fillRect(gx - 3, GOAL_TOP - 4, 6, GOAL_BOTTOM - GOAL_TOP + 8);
  }
}

function drawCrowd(ctx, world) {
  for (const dot of CROWD) {
    const jump =
      Math.abs(Math.sin(world.time * 9 + dot.phase)) * world.crowd * 9;
    ctx.fillStyle = dot.hue;
    ctx.globalAlpha = 0.55 + world.crowd * 0.45;
    ctx.beginPath();
    ctx.arc(dot.x, dot.baseY - jump, dot.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPlayers(ctx, world) {
  for (const team of world.teams) {
    for (const p of team.players) {
      const r = p.role === 'GK' ? KEEPER_R : PLAYER_R;
      // Shadow.
      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + r * 0.8, r, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      // Shirt.
      ctx.fillStyle = team.color;
      ctx.strokeStyle = team.dark;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Facing tick.
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + p.face.x * (r + 5), p.y + p.face.y * (r + 5));
      ctx.stroke();
      // Number.
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(p.num), p.x, p.y + 0.5);
      // The controlled player gets a ring, a name tag and a stamina bar.
      if (p.controlled) {
        ctx.strokeStyle = '#ffe66d';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.fillStyle = '#ffe66d';
        ctx.fillText(p.name, p.x, p.y - r - 22);
        const bw = 46;
        const bx = p.x - bw / 2;
        const by = p.y - r - 14;
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(bx - 1, by - 1, bw + 2, 7);
        ctx.fillStyle = p.stamina < 25 ? '#ef476f' : '#7ee787';
        ctx.fillRect(bx, by, bw * (p.stamina / 100), 5);
      }
      // A tackler closing in flashes a pressure arc.
      if (p.pressure > 0.1 && world.ball.owner && world.ball.owner.team !== p.team) {
        ctx.strokeStyle = `rgba(255, 80, 80, ${0.4 + p.pressure})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (p.pressure / 0.45));
        ctx.stroke();
      }
    }
  }
}

function drawBall(ctx, world) {
  const b = world.ball;
  const speed = Math.hypot(b.vx, b.vy);
  // Shadow stays on the grass; the ball rises above it.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(b.x, b.y + 4, BALL_R + b.z * 0.02, (BALL_R + b.z * 0.02) * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();
  const lift = b.z * 0.55;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(b.x, b.y - lift, BALL_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#1f2937';
  ctx.beginPath();
  ctx.arc(b.x - 2, b.y - lift - 1, 2, 0, Math.PI * 2);
  ctx.fill();
  // A moving ball gets a short trail.
  if (speed > 200) {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y - lift);
    ctx.lineTo(b.x - (b.vx / speed) * 22, b.y - lift - (b.vy / speed) * 22);
    ctx.stroke();
  }
}

function drawHud(ctx, world) {
  // Scoreboard.
  ctx.fillStyle = 'rgba(6, 12, 24, 0.82)';
  roundRect(ctx, PITCH_CX - 250, 14, 500, 46, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#7fe7db';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText('CORAL BAY UNITED', PITCH_CX - 168, 37);
  ctx.fillStyle = '#ffc27a';
  ctx.fillText('EMBER ROVERS', PITCH_CX + 168, 37);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(`${world.score[0]} : ${world.score[1]}`, PITCH_CX, 38);
  // Small clock under the score, centred.
  ctx.fillStyle = 'rgba(6, 12, 24, 0.82)';
  roundRect(ctx, PITCH_CX - 34, 60, 68, 22, 8);
  ctx.fill();
  ctx.fillStyle = '#ffe66d';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText(world.clockText(), PITCH_CX, 71);
  // Title tag, top left.
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('HARBOR LIGHTS CUP', 20, 30);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('5-a-side · 2:00', 20, 48);
  // Mute tag, top right.
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('M mute · R restart · Q switch', CANVAS_W - 20, 30);
  // Dead-ball note.
  if (world.note) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe66d';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText(world.note, PITCH_CX, PITCH.y + PITCH.h + 34);
  }
}

function drawOverlays(ctx, world) {
  if (world.phase === 'title') {
    ctx.fillStyle = 'rgba(4, 10, 22, 0.62)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText('HARBOR LIGHTS CUP', PITCH_CX, 240);
    ctx.fillStyle = '#7fe7db';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('Coral Bay United  vs  Ember Rovers', PITCH_CX, 288);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText('Five-a-side soccer under the harbor lights — two minutes, one cup.', PITCH_CX, 326);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText('WASD / arrows move · Space pass · X shoot · Shift sprint · Q switch player', PITCH_CX, 356);
    ctx.fillText('Mouse: tap to pass, drag to run · Touch: buttons below', PITCH_CX, 380);
    return;
  }
  if (world.phase === 'goal' && world.banner) {
    const pop = 1 + Math.min(0.12, world.banner.t * 0.02);
    ctx.save();
    ctx.translate(PITCH_CX, 300);
    ctx.scale(pop, pop);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe66d';
    ctx.font = 'bold 72px system-ui, sans-serif';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 18;
    ctx.fillText(world.banner.title, 0, 0);
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText(world.banner.sub, PITCH_CX, 348);
    return;
  }
  if (world.phase === 'fulltime') {
    ctx.fillStyle = 'rgba(4, 10, 22, 0.66)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText('FULL TIME', PITCH_CX, 210);
    ctx.fillStyle = '#ffe66d';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillText(world.result, PITCH_CX, 268);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(
      `Coral Bay United ${world.score[0]} — ${world.score[1]} Ember Rovers`,
      PITCH_CX,
      322,
    );
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '18px system-ui, sans-serif';
    const line = world.scorers.length
      ? 'Scorers: ' +
        world.scorers
          .map((s) => `${s.name} ${s.minute}'`)
          .join('  ·  ')
      : 'No goals — a goalless harbor derby.';
    ctx.fillText(line, PITCH_CX, 362);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText('Press R or tap Play again for another two minutes.', PITCH_CX, 402);
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
