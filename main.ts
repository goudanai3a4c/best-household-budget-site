// Ledgerly — hand-in program for the make.fun household budget bounty.
//
// The site itself is the static app/ folder next to this file: plain HTML,
// CSS and JavaScript that a browser opens directly, with no build step and
// no network calls. This program is only the courier. It copies app/ and
// screenshots/ into the output directory and asks the vendored make.fun
// library to write dossier.json there — the summary (screenshots, first
// load, source outline) that the judge reads.
//
// Run it the way the grader does, or locally with an override:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-frontend.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The dossier library reads the site back out of the output folder, so the
// copies have to land first, in the layout the library expects.
mkdirSync(outputDir, { recursive: true });
cpSync(join(repoRoot, 'app'), join(outputDir, 'app'), { recursive: true });

const shotsFrom = join(repoRoot, 'screenshots');
if (existsSync(shotsFrom)) {
  cpSync(shotsFrom, join(outputDir, 'screenshots'), { recursive: true });
}

// Caps mirror the scorer's gate: at most 4 screenshots of 256 KiB each,
// at most 993 app files / 16 MiB, and the dossier text capped at 160 KiB.
const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  app_max_files: 993,
  app_max_bytes: 16777216,
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);

const bytes = Buffer.byteLength(dossier);
console.log(`Ledgerly handed in: app/, screenshots/ and dossier.json (${bytes} bytes) -> ${outputDir}`);
