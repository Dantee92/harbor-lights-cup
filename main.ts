// Harbor Lights Cup — the entrypoint (revised). It hands the game in:
// it copies game/ and screenshots/ from this repository to the output
// directory and writes /output/dossier.json with buildDossier from the
// kit's vendor/makefun-game.ts. Outside the grader, MAKEFUN_OUTPUT_DIR
// stands in for /output. Run it with: node main.ts
//
// The two runs the grader does must write the same bytes, so nothing
// here depends on the clock, the environment or the order the disk
// happens to list files in: every listing is sorted before it is used.

import { buildDossier } from './vendor/makefun-game.ts';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// The caps the competition's gate grades against: a 160 KiB dossier
// text, at most 4 screenshots of 256 KiB, a game of at most 993 files
// and 48 MiB, every path within 1,000 bytes.
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

const DOSSIER_MAX_BYTES = 3 * 512 * 1024; // 1.5 MiB, the gate's cap

function fail(message: string): never {
  throw new Error(`Harbor Lights Cup: ${message}`);
}

function mustExist(path: string, what: string): void {
  if (!existsSync(path)) fail(`no ${what} at ${path}`);
}

// Count files and bytes under a directory, in sorted order.
function treeSize(dir: string): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  const walk = (d: string): void => {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else if (st.isFile()) {
        files += 1;
        bytes += st.size;
      }
    }
  };
  walk(dir);
  return { files, bytes };
}

// Screenshot files, by name, skipping dotfiles the gate skips too.
function shotFiles(dir: string): string[] {
  return readdirSync(dir)
    .filter((n) => !n.startsWith('.'))
    .sort();
}

const gameDir = join(repoRoot, 'game');
const shotsDir = join(repoRoot, 'screenshots');
mustExist(join(gameDir, 'index.html'), 'game/index.html');
mustExist(shotsDir, 'screenshots/');

const shots = shotFiles(shotsDir);
if (shots.length < 3 || shots.length > 4) {
  fail(`screenshots/ holds ${shots.length} images, the gate wants 3 or 4`);
}
for (const name of shots) {
  const size = statSync(join(shotsDir, name)).size;
  if (size > 262144) fail(`screenshots/${name} is ${size} bytes, over 256 KiB`);
}

const game = treeSize(gameDir);

mkdirSync(outDir, { recursive: true });
cpSync(gameDir, join(outDir, 'game'), { recursive: true });
cpSync(shotsDir, join(outDir, 'screenshots'), { recursive: true });

const dossier = buildDossier(repoRoot, caps);
if (dossier.length > DOSSIER_MAX_BYTES) {
  fail(`dossier.json is ${dossier.length} bytes, over the 1.5 MiB cap`);
}
writeFileSync(join(outDir, 'dossier.json'), dossier);

console.log(
  `Harbor Lights Cup: ${game.files} game files (${game.bytes} bytes) and ` +
    `${shots.length} screenshots copied to ${outDir}`,
);
console.log(
  `Harbor Lights Cup: dossier.json written, ${dossier.length} bytes`,
);
