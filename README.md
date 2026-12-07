# Harbor Lights Cup

[![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/Dantee92/harbor-lights-cup/rank.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/Dantee92/harbor-lights-cup/reward.svg)](https://make.fun/c/best-soccer-game-20261207-1600)

A two-minute, five-a-side soccer match under the harbor lights: **Coral Bay United** (teal) vs **Ember Rovers** (orange), played top-down on a striped pitch with a crowd that jumps when the ball crosses the line. Built for the [make.fun best soccer game bounty](https://make.fun/c/best-soccer-game-20261207-1600) — $100, top 50 paid.

## Play it

```sh
node serve.ts
```

Then open http://localhost:8080/ in desktop Chrome. No build step, no network requests: the game is plain files under `game/`, and every sound is generated with WebAudio.

## The match

- 5v5: a keeper, two defenders, a midfielder and a forward per side.
- 2:00 on the clock, kick-off after every goal, a full-time screen with the result and the scorers.
- Passing picks the best teammate in your facing direction and travels to a lead position; shots rise and aim inside the posts; the keeper holds his line, tracks the ball and comes out for close shots.
- Outfield AI presses the carrier, marks goal-side, makes forward runs, passes under pressure and shoots in range. Tackles win the ball after 0.45 s of pressure. Dead balls restart to the team that did not touch last.
- Sprinting drains stamina and low stamina slows you down. The crowd dots around the pitch jump and cheer on every goal.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrows | Move |
| Space | Pass |
| X | Shoot |
| Shift (hold) | Sprint |
| Q | Switch player |
| R | Restart |
| M | Mute |
| Mouse: tap | Pass towards that spot |
| Mouse: drag | Run there |
| Touch buttons | Pass / Shoot / Sprint (hold) / Switch |

## The teams

- **Coral Bay United** — M. Anchor, K. Marlin, J. Tide, R. Solano, D. Reef
- **Ember Rovers** — O. Slate, T. Flint, V. Cinder, S. Ashford, L. Blaze

## Files

- `game/index.html` — the page, the canvas, the touch buttons
- `game/src/config.js` — pitch, teams, players, tuning
- `game/src/random.js` — seeded RNG
- `game/src/input.js` — keyboard, mouse and touch
- `game/src/audio.js` — generated WebAudio sounds
- `game/src/world.js` — match, physics, AI, goals, clock
- `game/src/render.js` — pitch, goals, crowd, players, ball, banners
- `game/src/shots.js` — the four staged states for screenshots
- `game/src/main.js` — boot and the frame loop
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to `/output` and writes `/output/dossier.json`
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged
- `screenshots/` — four real renders of the game's own code
- `shots.json` — what each screenshot shows
- `serve.ts` — the static server for local play
- `playtest.mjs` — the headless-Chrome play-test (real input, 25 checks)

## Handing it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
node kit/cli/makefun.mjs check --kit kit --repo . --worktree
```

MIT licensed. All clubs, player names, art and sounds are original to this game.
