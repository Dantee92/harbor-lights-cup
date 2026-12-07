// Harbor Lights Cup — headless-Chrome play-test and screenshot driver.
// It serves game/ with serve.ts, drives the game with real keyboard,
// mouse and touch events over CDP, and asserts the match behaves.
//
//   node playtest.mjs           run the 25 live checks
//   node playtest.mjs --shots   re-take the 4 screenshots in shots.json
//
// No dependencies: Node's own fetch and WebSocket talk to the browser.

import { spawn } from 'node:child_process';
import { writeFileSync, readFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = dirname(fileURLToPath(import.meta.url));
const CHROME =
  process.env.CHROME ||
  `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const PORT = Number(process.env.PORT) || 8080;
const CDP_PORT = 9222;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, timeoutMs, label) {
  const start = Date.now();
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() - start > timeoutMs) throw new Error(`timeout: ${label}`);
    await sleep(150);
  }
}

const KEYMAP = {
  KeyW: { key: 'w', vk: 87 },
  KeyA: { key: 'a', vk: 65 },
  KeyS: { key: 's', vk: 83 },
  KeyD: { key: 'd', vk: 68 },
  KeyX: { key: 'x', vk: 88 },
  KeyQ: { key: 'q', vk: 81 },
  KeyR: { key: 'r', vk: 82 },
  KeyM: { key: 'm', vk: 77 },
  ArrowUp: { key: 'ArrowUp', vk: 38 },
  ArrowDown: { key: 'ArrowDown', vk: 40 },
  ArrowLeft: { key: 'ArrowLeft', vk: 37 },
  ArrowRight: { key: 'ArrowRight', vk: 39 },
  Space: { key: ' ', vk: 32 },
  ShiftLeft: { key: 'Shift', vk: 16 },
  Enter: { key: 'Enter', vk: 13 },
};

// One CDP page: a WebSocket plus the console/page errors it collected.
class Page {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.errors = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = reject;
    });
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.errors.push(`exception: ${msg.params.exceptionDetails.text} ${msg.params.exceptionDetails.exception?.description || ''}`);
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        this.errors.push(`console.error: ${msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
      } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
        this.errors.push(`log: ${msg.params.entry.text} ${msg.params.entry.url || ''}`);
      }
    };
  }

  async send(method, params = {}) {
    await this.ready;
    const id = this.nextId++;
    const p = new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
    this.ws.send(JSON.stringify({ id, method, params }));
    return p;
  }

  async eval(expression) {
    const r = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) {
      throw new Error(`evaluate failed: ${r.exceptionDetails.text} ${r.exceptionDetails.exception?.description || ''}`);
    }
    return r.result.value;
  }

  async key(code, type) {
    const m = KEYMAP[code];
    if (!m) throw new Error(`no key mapping for ${code}`);
    const params = { type, code, key: m.key, windowsVirtualKeyCode: m.vk, nativeVirtualKeyCode: m.vk };
    if (type === 'keyDown' && m.key.length === 1) params.text = m.key;
    if (type === 'keyDown' && code === 'Space') params.text = ' ';
    await this.send('Input.dispatchKeyEvent', params);
  }

  async tapKey(code, holdMs = 90) {
    await this.key(code, 'keyDown');
    await sleep(holdMs);
    await this.key(code, 'keyUp');
  }

  async holdKeys(codes, ms) {
    for (const c of codes) await this.key(c, 'keyDown');
    await sleep(ms);
    for (const c of codes) await this.key(c, 'keyUp');
  }

  async mouseClick(x, y) {
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await sleep(60);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  async touchTap(x, y) {
    await this.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    await sleep(60);
    await this.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }

  async shot(path) {
    const r = await this.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
    writeFileSync(path, Buffer.from(r.data, 'base64'));
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

async function openPage(url, width, height, mobile = false) {
  const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' });
  if (!res.ok) throw new Error(`/json/new failed: ${res.status}`);
  const target = await res.json();
  const page = new Page(target.webSocketDebuggerUrl);
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Log.enable');
  if (mobile) {
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  } else {
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  }
  await page.send('Page.navigate', { url });
  await waitFor(async () => {
    const ok = await page.eval(`!!window.__harbor`).catch(() => false);
    return ok || null;
  }, 15000, `page ${url} to boot`);
  await sleep(400);
  return page;
}

function snapshot(page) {
  return page.eval(`window.__harbor.snapshot()`);
}

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function main() {
  const shotsOnly = process.argv.includes('--shots');
  const server = spawn('node', ['serve.ts'], {
    cwd: repo,
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  server.stdout.on('data', (d) => (serverLog += d));
  server.stderr.on('data', (d) => (serverLog += d));
  const profile = `/tmp/harbor-playtest-${process.pid}`;
  const chrome = spawn(CHROME, [
    `--remote-debugging-port=${CDP_PORT}`,
    '--no-sandbox',
    '--disable-gpu',
    `--user-data-dir=${profile}`,
    '--window-size=1280,720',
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  let chromeLog = '';
  chrome.stdout.on('data', (d) => (chromeLog += d));
  chrome.stderr.on('data', (d) => (chromeLog += d));

  try {
    await waitFor(async () => {
      const r = await fetch(`http://127.0.0.1:${PORT}/`);
      return r.ok || null;
    }, 15000, 'serve.ts to listen');
    await waitFor(async () => {
      const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`);
      return r.ok || null;
    }, 20000, 'chrome DevTools to listen');

    if (shotsOnly) {
      await runShots();
    } else {
      await runLiveChecks();
    }
  } finally {
    try { chrome.kill('SIGKILL'); } catch {}
    try { server.kill('SIGKILL'); } catch {}
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed, ${failed.length} failed`);
  if (serverLog.trim()) console.log(`[serve] ${serverLog.trim().slice(0, 500)}`);
  if (failed.length) process.exit(1);

  async function runShots() {
    const shots = JSON.parse(readFileSync(join(repo, 'shots.json'), 'utf8')).shots;
    mkdirSync(join(repo, 'screenshots'), { recursive: true });
    const expected = { start: 'title', play: 'playing', goal: 'goal', end: 'fulltime' };
    for (const s of shots) {
      const page = await openPage(`http://127.0.0.1:${PORT}/?shot=${s.shot}`, 1280, 720);
      try {
        const snap = await snapshot(page);
        check(`shot ${s.file} phase is ${expected[s.shot]}`, snap.phase === expected[s.shot], `phase=${snap.phase} score=${snap.score} clock=${snap.clock}`);
        await page.shot(join(repo, 'screenshots', s.file));
        const size = statSync(join(repo, 'screenshots', s.file)).size;
        check(`shot ${s.file} under 256 KiB`, size <= 262144, `${size} bytes`);
        check(`shot ${s.file} non-trivial`, size > 20000, `${size} bytes`);
        page.errors.forEach((e) => check(`shot ${s.file} error: ${e}`, false));
      } finally {
        page.close();
      }
    }
  }

  async function runLiveChecks() {
    const allErrors = [];
    // ---- desktop run -------------------------------------------------
    const page = await openPage(`http://127.0.0.1:${PORT}/`, 1280, 720);
    try {
      let snap = await snapshot(page);
      check('title screen shown', snap.phase === 'title', `phase=${snap.phase}`);

      await page.eval(`document.getElementById('kickoff-btn').click()`);
      await sleep(300);
      snap = await snapshot(page);
      check('Kick off starts play', snap.phase === 'playing', `phase=${snap.phase}`);

      const x0 = snap.controlled.x;
      await page.holdKeys(['KeyD'], 700);
      snap = await snapshot(page);
      check('D runs the player right', snap.controlled.x > x0 + 40, `x ${x0} -> ${snap.controlled.x}`);

      await page.holdKeys(['ShiftLeft', 'KeyD'], 1000);
      snap = await snapshot(page);
      check('sprint drains stamina', snap.controlled.stamina < 95, `stamina=${snap.controlled.stamina}`);

      const t0 = snap.timeLeft;
      await sleep(1200);
      snap = await snapshot(page);
      check('clock runs', snap.timeLeft < t0, `${t0} -> ${snap.timeLeft}`);

      // Key-state helper, shared by the pass check and the goal
      // autopilot below (it must be declared before either uses it).
      const held = new Set();
      const setHeld = async (want) => {
        for (const c of [...held]) if (!want.has(c)) { await page.key(c, 'keyUp'); held.delete(c); }
        for (const c of [...want]) if (!held.has(c)) { await page.key(c, 'keyDown'); held.add(c); }
      };

      // Wait until the controlled player actually has the ball: a press
      // can steal it mid-check, and Space with no ball does nothing.
      // Chase the ball (switching to the nearest shirt when far) rather
      // than standing still waiting — the controlled player is often
      // nowhere near the ball after the sprint check. Retry the whole
      // wait-and-pass up to three times.
      let passed = null;
      for (let attempt = 0; attempt < 3 && !passed; attempt++) {
        const owned = await (async () => {
          const deadline = Date.now() + 10000;
          while (Date.now() < deadline) {
            const s = await snapshot(page);
            if (s.ball.ownerTeam === 0 && s.ball.owner === s.controlled.name) {
              return s;
            }
            const want = new Set();
            const dx = s.ball.x - s.controlled.x;
            const dy = s.ball.y - s.controlled.y;
            if (Math.hypot(dx, dy) > 350 && s.ball.ownerTeam === 1) {
              await setHeld(new Set());
              await page.tapKey('KeyQ');
              await sleep(150);
              continue;
            }
            if (dx > 20) want.add('KeyD');
            if (dx < -20) want.add('KeyA');
            if (dy > 20) want.add('KeyS');
            if (dy < -20) want.add('KeyW');
            await setHeld(want);
            await sleep(120);
          }
          await setHeld(new Set());
          return null;
        })();
        if (!owned) break;
        const passer = owned.controlled.name;
        await setHeld(new Set());
        // Face the goal before passing so the ball goes forward to a
        // teammate, not back the way the carrier was chasing.
        await page.holdKeys(['KeyD'], 250);
        await page.tapKey('Space');
        passed = await waitFor(async () => {
          const s = await snapshot(page);
          return s.ball.owner && s.ball.owner !== passer && s.ball.ownerTeam === 0 ? s : null;
        }, 2500, 'pass to reach a teammate').catch(() => null);
      }
      check('pass reaches a Coral teammate', !!passed, passed ? `to ${passed.ball.owner}` : 'no teammate took it');

      // ---- the goal: steer the controlled player at goal and shoot ---
      let scored = false;
      let crowdAtGoal = 0;
      let attempts = 0;
      let passes = 0;
      let possessSince = 0;
      let lastPassAt = 0;
      let lastOwner = null;
      let weaveSign = 1;
      let weaveAt = 0;
      const goalStart = Date.now();
      while (Date.now() - goalStart < 100000) {
        snap = await snapshot(page);
        if (snap.phase === 'goal' && snap.score[0] >= 1) {
          scored = true;
          crowdAtGoal = snap.crowd;
          break;
        }
        if (snap.phase === 'fulltime') break;
        if (snap.phase !== 'playing') { await sleep(150); continue; }
        const me = snap.controlled;
        const ball = snap.ball;
        const want = new Set();
        if (ball.ownerTeam === 0 && ball.owner === me.name) {
          // We have it: drive at the Ember goal, pass when pressed or
          // stalled, shoot in range.
          if (lastOwner !== me.name) {
            possessSince = Date.now();
            lastOwner = me.name;
          }
          const dx = 1180 - me.x;
          const dy = 360 - me.y;
          const dGoal = Math.hypot(dx, dy);
          // Shoot in range, like the AI does: the keeper now moves at a
          // keeper's pace to a shot, so a placed shot from 250 beats him
          // when it is angled across him at the far post.
          if (dGoal < 250) {
            await setHeld(new Set());
            attempts++;
            await page.tapKey('KeyX');
            await sleep(1400);
            continue;
          }
          // Pass only when the tackle is genuinely imminent — a defender
          // inside 28 for 0.4 s, the tackle lands at 0.45 s — or the
          // carrier is stuck. Passing at the first sign of pressure
          // just circulates the ball: the carrier passes, the receiver
          // is pressed at once and passes again, and nobody ever reaches
          // the box. A human dribbles past the presser and shoots. But
          // first steer straight at the goal for a tick: the human pass
          // goes where the carrier is MOVING, and a sidestep makes it go
          // sideways to nobody, while the AI carrier passes straight
          // forward (attackDir). Steering goal-ward first turns the pass
          // forward to the best teammate ahead.
          const pressed = snap.foeDist !== null && snap.foeDist < 28;
          const heldBall = Date.now() - possessSince > 400;
          const stalled = Date.now() - possessSince > 3000;
          const stuckNearGoal = Date.now() - possessSince > 5000;
          const cooledDown = Date.now() - lastPassAt > 1200;
          // Never pass on pressure near the goal: a carrier at dGoal<300
          // is one sidestep from a shot, and a pass there just hands the
          // ball to a teammate who is pressed at once and passes again,
          // so nobody ever shoots. Near the goal the carrier dribbles
          // and shoots even under pressure; only a long stall releases it.
          const nearGoal = dGoal < 300;
          if (
            (((pressed && heldBall) || stalled) && cooledDown && !nearGoal) ||
            (stuckNearGoal && cooledDown)
          ) {
            // Straighten up, then release.
            const straight = new Set();
            if (1180 - me.x > 30) straight.add('KeyD');
            if (360 - me.y > 30) straight.add('KeyS');
            if (360 - me.y < -30) straight.add('KeyW');
            await setHeld(straight);
            await sleep(150);
            await setHeld(new Set());
            passes++;
            await page.tapKey('Space');
            lastPassAt = Date.now();
            possessSince = Date.now();
            await sleep(500);
            continue;
          }
          // Beat the presser, then sprint. The tackle fires after 0.45 s
          // glued and the carrier only outruns the presser by 11/s, so
          // a straight sprint into the roadblock never reaches the box.
          // When a defender is close, step hard to the open side — away
          // from where he stands, which the snapshot now reports — at
          // walking pace, so the turn is sharp and stamina is saved for
          // the burst. When the gap opens, sprint straight at goal.
          // This is the same sidestep the AI carrier uses.
          const pressedClose = snap.foeDist !== null && snap.foeDist < 60;
          let aimX = 1180;
          let aimY = 360;
          if (pressedClose && snap.foeY !== null) {
            // Step to the side the defender is NOT on — but mostly
            // forward, like the AI carrier's sidestep (a 0.7-weighted
            // perpendicular blend, ~35° off the goal direction). A step
            // that is mostly sideways (120 forward, 260 across) barely
            // advances the ball and the carrier never reaches the box.
            const side = me.y < snap.foeY ? -1 : 1;
            aimX = me.x + 300;
            aimY = Math.min(660, Math.max(60, me.y + side * 200));
          } else {
            // Drive at the goal from a shooting lane, not dead centre:
            // a shot from y=360 aims at 360±40 and the keeper is already
            // there, while a shot from the edge of the corridor
            // (y≈250 or 470) aims across him at the far post and he
            // cannot cover it in time. Keep the y the sidestep earned.
            aimY = Math.min(470, Math.max(250, me.y));
          }
          const ax = aimX - me.x;
          const ay = aimY - me.y;
          if (ax > 30) want.add('KeyD');
          if (ax < -30) want.add('KeyA');
          if (ay > 30) want.add('KeyS');
          if (ay < -30) want.add('KeyW');
          // Sprint only with a gap to run into: sprinting into a glued
          // presser burns the stamina the burst needs, and a tired
          // carrier (0.55x walk) is a sitting duck for the tackle.
          if (!pressedClose) want.add('ShiftLeft');
        } else {
          lastOwner = null;
          // Off the ball: if Coral have it, get ahead of the ball into
          // a support position instead of chasing the carrier — the AI
          // carrier then has a forward outlet, and when the pass comes
          // the controlled player is already upfield near the box. If
          // Ember have it, chase the ball and press the carrier.
          // Switch to the nearest Coral shirt first when far away.
          let dx;
          let dy;
          if (ball.ownerTeam === 0) {
            dx = ball.x + 140 - me.x;
            dy = 360 - me.y;
            if (Math.hypot(dx, dy) > 350) {
              await setHeld(new Set());
              await page.tapKey('KeyQ');
              await sleep(150);
              continue;
            }
          } else {
            dx = ball.x - me.x;
            dy = ball.y - me.y;
            if (Math.hypot(dx, dy) > 350) {
              await setHeld(new Set());
              await page.tapKey('KeyQ');
              await sleep(150);
              continue;
            }
          }
          if (dx > 20) want.add('KeyD');
          if (dx < -20) want.add('KeyA');
          if (dy > 20) want.add('KeyS');
          if (dy < -20) want.add('KeyW');
          if (Math.hypot(dx, dy) > 300) want.add('ShiftLeft');
        }
        await setHeld(want);
        await sleep(150);
      }
      await setHeld(new Set());
      check('shot scores (0-0 -> 1-0)', scored, `attempts=${attempts} passes=${passes} score=${snap.score}`);
      check('goal celebration, crowd up', scored && crowdAtGoal > 0.8, `crowd=${crowdAtGoal}`);
      if (scored) {
        const resumed = await waitFor(async () => {
          const s = await snapshot(page);
          return s.phase === 'playing' ? s : null;
        }, 8000, 'kick-off to resume').catch(() => null);
        check('kick-off resumes after the goal', !!resumed && resumed.score[0] === 1, resumed ? `score=${resumed.score}` : 'never resumed');
      }

      // ---- the clock ends the match ----------------------------------
      const quick = await openPage(`http://127.0.0.1:${PORT}/?seconds=12`, 1280, 720);
      allErrors.push(...page.errors);
      page.close();
      try {
        await quick.eval(`document.getElementById('kickoff-btn').click()`);
        const ended = await waitFor(async () => {
          const s = await snapshot(quick);
          return s.phase === 'fulltime' ? s : null;
        }, 25000, '12-second match to end').catch(() => null);
        check('clock ends the match', !!ended, ended ? `result="${ended.result}" score=${ended.score}` : 'still playing');
        check('end screen names the result', !!ended && ended.result.length > 5, ended ? ended.result : '');

        await quick.tapKey('KeyR');
        await sleep(400);
        snap = await snapshot(quick);
        check('R restarts to playing, 0-0', snap.phase === 'playing' && snap.score[0] === 0 && snap.score[1] === 0, `phase=${snap.phase} score=${snap.score}`);

        // Mouse: tap ahead of the controlled player to pass there.
        // Wait for possession first, as above.
        await waitFor(async () => {
          const s = await snapshot(quick);
          return s.ball.ownerTeam === 0 && s.ball.owner === s.controlled.name ? s : null;
        }, 8000, 'controlled player to own the ball').catch(() => null);
        const before = await snapshot(quick);
        const rect = await quick.eval(`JSON.stringify(document.getElementById('game').getBoundingClientRect())`);
        const r = JSON.parse(rect);
        const scaleX = r.width / 1280;
        const scaleY = r.height / 720;
        await quick.mouseClick(r.left + 900 * scaleX, r.top + 300 * scaleY);
        const mousePassed = await waitFor(async () => {
          const s = await snapshot(quick);
          const moved = Math.hypot(s.ball.x - before.ball.x, s.ball.y - before.ball.y) > 50;
          const changed = s.ball.owner && s.ball.owner !== before.ball.owner;
          return moved || changed ? s : null;
        }, 3000, 'mouse tap to pass').catch(() => null);
        check('mouse click passes the ball', !!mousePassed, mousePassed ? `owner=${mousePassed.ball.owner}` : 'ball did not move');
      } finally {
        allErrors.push(...quick.errors);
        quick.close();
      }
    } finally {
      page.close();
    }

    // ---- touch run, 390x844 ------------------------------------------
    const mob = await openPage(`http://127.0.0.1:${PORT}/`, 390, 844, true);
    try {
      const btn = await mob.eval(`JSON.stringify(document.getElementById('kickoff-btn').getBoundingClientRect())`);
      const b = JSON.parse(btn);
      await mob.touchTap(b.left + b.width / 2, b.top + b.height / 2);
      await sleep(400);
      let snap = await snapshot(mob);
      check('touch: tap Kick off starts play', snap.phase === 'playing', `phase=${snap.phase}`);
      await waitFor(async () => {
        const s = await snapshot(mob);
        return s.ball.ownerTeam === 0 && s.ball.owner === s.controlled.name ? s : null;
      }, 8000, 'controlled player to own the ball').catch(() => null);
      const before = await snapshot(mob);
      const passBtn = await mob.eval(`JSON.stringify(document.getElementById('btn-pass').getBoundingClientRect())`);
      const pb = JSON.parse(passBtn);
      await mob.touchTap(pb.left + pb.width / 2, pb.top + pb.height / 2);
      const touchPassed = await waitFor(async () => {
        const s = await snapshot(mob);
        const moved = Math.hypot(s.ball.x - before.ball.x, s.ball.y - before.ball.y) > 40;
        const changed = s.ball.owner && s.ball.owner !== before.ball.owner;
        return moved || changed ? s : null;
      }, 3000, 'touch pass').catch(() => null);
      check('touch: tap Pass moves the ball', !!touchPassed, touchPassed ? `owner=${touchPassed.ball.owner}` : 'ball did not move');
    } finally {
      allErrors.push(...mob.errors);
      mob.close();
    }

    check('0 console errors, 0 page errors', allErrors.length === 0, allErrors.slice(0, 3).join(' | ') || 'clean');
  }
}

main().catch((err) => {
  console.error(`playtest crashed: ${err.message}`);
  process.exit(2);
});
