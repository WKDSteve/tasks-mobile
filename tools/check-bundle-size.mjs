// The size of what a phone loads at the start (the page, its script, its style), checked in the CI: the phone loads it
// over a tunnel, so growth is a decision, not an accident. The budget is the size measured on 2026-11-24 plus 10 % (what a build gave, not a guess);
// a change that outgrows it raises the numbers here on purpose (and says why in its commit), or cuts something.
//
//   node tools/check-bundle-size.mjs [dist-dir]      checks (exit 1 over the budget)
//   node tools/check-bundle-size.mjs --measure       prints the sizes, to set a new budget

import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

/**
 * Measured 2026-11-24 (`--measure`, with the service worker, which is also a script of the start): 256,938 B raw and
 * 77,211 B gzip, in html, css, the script of the page and `sw.js`. Plus 10 %, rounded up.
 *
 * Raised 2026-12-05 by 3 kB raw and 1 kB gzip for the notice of a milestone reached: its words in `sw.js` (always
 * loaded) and opening it from the address or the worker; its screen and texts load later (`import()`). Measured then:
 * 285,344 B raw, 85,335 B gzip.
 *
 * Raised 2026-12-06 by 5 kB raw and 1 kB gzip for the day of meetings as a grid: the way into it from the list of
 * meetings, its state and words, and what of the Svelte runtime the grid needs (shared, so in the start); the grid
 * itself loads later (`import()`).
 * Measured then: 290,023 B raw, 86,778 B gzip.
 *
 * Raised 2026-12-06 by 2 kB raw and 1 kB gzip for meetings with a zone in the phone's time (`zones.ts`): the list of
 * the start shows them already, so the reckoning is part of it. Measured then: 292,122 B raw, 87,603 B gzip.
 *
 * Raised 2026-12-13 by 400 B gzip (raw unchanged) for a next step on the page Lernen that needs a result: the engine's
 * field, the way to the sheet of its exercise and the notice when its path is not on the phone (decided by Stefan,
 * 2026-12-13). Measured before: 291,355 B raw, 87,772 B gzip; after: 292,312 B raw, 88,050 B gzip.
 *
 * Raised 2026-12-23 by 300 B gzip (raw unchanged) for the lists of the phone: the reading of a list and its entries,
 * the writes to a list and their notices stay in the start (the views and their texts are lazy, `Lists.svelte`,
 * `listsTexts.ts`); provisional, a decision of the session orch-w16-tdesk for the hub's list feature, to be confirmed.
 * Measured before: 291,828 B raw, 88,399 B gzip; after: 291,947 B raw, 88,436 B gzip.
 *
 * Raised 2026-12-24 by 3.5 kB raw and 1.2 kB gzip for writing to a list without the PC: the queue checks, restores and
 * sends an entry, a tick and a photo of an entry at the start already, tells a taken id and a list that is gone, keeps
 * what does not read back, holds the limit of the waiting files, and reads the kept titles of the lists. The view, its
 * writes, what is left of a refused write and their texts load later. Provisional (session orch-w16-tdesk), to be
 * confirmed by Stefan. Measured before: 291,947 B raw, 88,436 B gzip; after: 296,223 B raw, 89,856 B gzip.
 *
 * Raised 2026-12-30 by 1.5 kB raw and 600 B gzip for the way "Mirror" (`mirrorWay.ts`): the start holds one lazy
 * import for all its parts, the switch of the source, the state "sent" of a write beside "waiting", the time a copy was
 * read beside the time it is from, and the places where a part shows. Its reading, texts and views load later, and only
 * where a build has such a way. Measured before: 294,834 B raw, 89,362 B gzip; after: 297,492 B raw, 90,237 B gzip.
 *
 * Raised 2026-12-30 by 700 B raw and 200 B gzip for the recordings of the reports: the start holds the one request of
 * the player and what the runtime of Svelte needs for it (shared module); the reader of the parts, the player and
 * their texts load with the reports. Measured before: 297,492 B raw, 90,244 B gzip; after: 298,089 B raw, 90,385 B gzip.
 *
 * Raised 2027-01-01 by 1.4 kB raw and 400 B gzip for the files on the PC a text links to: the start reads their list in
 * a task and a path, holds the two places that show them (the task, the setting) and the addresses of three more files
 * loaded later; the question, the loading and their texts are in those. Provisional, to be confirmed by Stefan.
 * Measured before: 298,089 B raw, 90,385 B gzip; after: 299,501 B raw, 90,798 B gzip.
 */
export const BUDGET = { rawBytes: 300_100, gzipBytes: 91_100 };

const START = new Set(['.html', '.js', '.css']);

/** What `index.html` loads: its module scripts, its style sheets and its module preloads (relative addresses). */
const HTML_REF = /<(?:script|link)\b[^>]*?\b(?:src|href)="(\.\/[^"]+\.(?:js|css))"/g;
/** A static import of a script (`import{a}from"./x.js"`, `import"./x.js"`); never `import("./x.js")`, loaded later. */
const STATIC_IMPORT = /\bimport\s*(?:[\w\${},*\s]+?\s*from\s*)?["'](\.\.?\/[^"']+\.js)["']/g;

/**
 * The files of `dir` that a phone loads at the start, with their raw and gzip sizes: `index.html`, what it names, the
 * scripts those import statically, and `sw.js` (also a script of the start). A part of the page loaded only when its
 * screen opens (`import()`) is not the start.
 * @param {string} dir
 * @returns {{ path: string, raw: number, gzip: number }[]}
 */
export function measure(dir) {
  /** @type {{ path: string, raw: number, gzip: number }[]} */
  const files = [];
  /** @type {Set<string>} */
  const seen = new Set();
  /** @param {string} rel */
  const take = (rel) => {
    const path = join(dir, rel);
    if (seen.has(path) || !START.has(extname(rel)) || !existsSync(path) || !statSync(path).isFile()) return;
    seen.add(path);
    const bytes = readFileSync(path);
    files.push({ path: relative(dir, path), raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length });
    if (extname(rel) === '.html') {
      for (const m of bytes.toString('utf8').matchAll(HTML_REF)) take(join(dirname(rel), m[1] ?? ''));
    } else if (extname(rel) === '.js') {
      for (const m of bytes.toString('utf8').matchAll(STATIC_IMPORT)) take(join(dirname(rel), m[1] ?? ''));
    }
  };
  take('index.html');
  take('sw.js');
  return files;
}

/**
 * The totals, and whether they are within `budget`.
 * @param {{ path: string, raw: number, gzip: number }[]} files
 * @param {{ rawBytes: number, gzipBytes: number }} [budget]
 */
export function judge(files, budget = BUDGET) {
  const raw = files.reduce((n, f) => n + f.raw, 0);
  const gzip = files.reduce((n, f) => n + f.gzip, 0);
  return { raw, gzip, ok: raw <= budget.rawBytes && gzip <= budget.gzipBytes };
}

if (process.argv[1]?.endsWith('check-bundle-size.mjs')) {
  const args = process.argv.slice(2);
  const dir = args.find((a) => !a.startsWith('--')) ?? 'dist';
  const files = measure(dir);
  if (files.length === 0) {
    console.error(`no start files in ${dir}: build first (pnpm build)`);
    process.exit(2);
  }
  const total = judge(files);
  for (const f of files) console.log(`${f.path.padEnd(32)} ${String(f.raw).padStart(8)} B  ${String(f.gzip).padStart(7)} B gzip`);
  console.log(`${'total'.padEnd(32)} ${String(total.raw).padStart(8)} B  ${String(total.gzip).padStart(7)} B gzip   budget ${BUDGET.rawBytes} / ${BUDGET.gzipBytes}`);
  if (!args.includes('--measure') && !total.ok) {
    console.error('over the budget: cut something, or raise BUDGET in tools/check-bundle-size.mjs and say why');
    process.exit(1);
  }
}
