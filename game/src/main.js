// Harbor Lights Cup — boot and the frame loop. It wires the world, the
// input, the sound and the renderer together, owns the DOM buttons, and
// exposes a small read-only handle the play-test drives.

import { CANVAS_W, CANVAS_H, MATCH_SECONDS } from './config.js';
import { World } from './world.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { drawWorld } from './render.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(window.location.search);
const matchSeconds = Number(params.get('seconds')) || MATCH_SECONDS;

const world = new World({ seconds: matchSeconds });
world.audio = AudioEngine;
Input.attach(canvas);

const kickoffBtn = document.getElementById('kickoff-btn');
const againBtn = document.getElementById('again-btn');
const touchBar = document.getElementById('touch-bar');

function syncButtons() {
  if (kickoffBtn) kickoffBtn.hidden = world.phase !== 'title';
  if (againBtn) againBtn.hidden = world.phase !== 'fulltime';
  if (touchBar) {
    touchBar.classList.toggle(
      'touch-live',
      world.phase === 'playing' || world.phase === 'goal',
    );
  }
}

if (kickoffBtn) {
  kickoffBtn.addEventListener('click', () => {
    AudioEngine.unlock();
    AudioEngine.click();
    world.startMatch();
    syncButtons();
  });
}
if (againBtn) {
  againBtn.addEventListener('click', () => {
    AudioEngine.unlock();
    AudioEngine.click();
    world.restart();
    syncButtons();
  });
}
window.addEventListener('keydown', () => AudioEngine.unlock(), { once: true });
window.addEventListener('pointerdown', () => AudioEngine.unlock(), {
  once: true,
});

// A staged screenshot (?shot=start|play|goal|end) freezes the world.
const shotName = params.get('shot');
if (shotName) applyShot(world, shotName);

let last = performance.now();

function frame(now) {
  const dt = (now - last) / 1000;
  last = now;

  if (!world.frozen) {
    // Global keys, handled here so they work on every screen.
    if (Input.takeRestart() && world.phase !== 'title') {
      world.restart();
    } else if (Input.takeMute()) {
      AudioEngine.toggleMute();
    } else if (Input.takeStart() && world.phase === 'title') {
      AudioEngine.unlock();
      world.startMatch();
    } else if (Input.takeSwitch() && world.phase === 'playing') {
      world.switchPlayer();
    }
    world.update(dt, Input);
  }
  drawWorld(ctx, world);
  Input.endFrame();
  syncButtons();
  requestAnimationFrame(frame);
}

// Read-only handle for the play-test: state to assert on, nothing that
// plays the game for it.
window.__harbor = {
  world,
  snapshot() {
    return world.snapshot();
  },
};

syncButtons();
requestAnimationFrame(frame);
