/**
 * Fails the build if Roster's barrel got pinned as a client reference, if
 * emitted client JS or the app's own CSS crossed its ceiling, or if Roster's
 * stylesheets moved off their pinned size.
 *
 * Ported from blakeb-dev, which took five defects to get right: three false
 * passes caught in review and two failed deploys. The comments below are kept
 * because each one is a bug somebody already paid for. Do not "simplify" them
 * back out.
 *
 * Roster 4.13.0 regressed a sibling app by 18.49% and nobody found out until
 * somebody measured by hand. Every gate this app has is blind to it: vitest is
 * scoped to the `src/lib` tree and never imports Roster or renders anything, eslint
 * reads source and never build output, and `tsc` cares about types. A build
 * that ships twice the JS is green four times over.
 *
 * Three assertions, because the failure has three shapes.
 *
 * SHAPE. If Roster's root barrel appears in a client reference manifest, its
 * whole namespace is a live root and every component ships whether the app
 * imports it or not. That is the 18.49%.
 *
 * Read the count in the success line before trusting that assertion here.
 * `clientModules` records server-to-client boundary crossings, and all nine of
 * this app's Roster importers are themselves `"use client"`, so Roster is
 * bundled INSIDE their chunks and never crosses a boundary. It appears in none
 * of the 13 manifests, and the healthy value for the component-pin count on
 * this app is therefore 0, not nine-ish.
 *
 * Two consequences, both worth knowing before reading a green line as proof:
 *
 *   - This assertion is a tripwire for a topology the app does not currently
 *     have. It fires the day a SERVER component imports Roster directly, which
 *     is the change that would cause the regression. Until then it can not fire
 *     whatever Roster does.
 *   - So in this app the size ceilings below are carrying the guard. A barrel
 *     regression arriving inside the client graph shows up as bytes, not shape.
 *
 * blakeb-dev, where this came from, does have Roster components pinned, so its
 * copy of this comment says the count is evidence the check is looking at
 * something. Here that evidence is absent by construction. Do not "fix" the 0.
 *
 * SIZE. Shape is the known mechanism, not the only one. The ceiling catches a
 * regression that arrives some other way, including from outside Roster.
 *
 * CSS. Added here, and not in blakeb-dev. Roster's stylesheet is 142,426 of
 * this app's 167,298 emitted CSS bytes, 85%, and none of it shakes: per-module
 * JS emission can not touch a single precompiled sheet. So the JS ceiling is
 * blind to the whole 85%, and the next queued Roster change is to that
 * stylesheet, across all six apps. A JS-only guard would watch the half that
 * already got fixed and miss the half that did not. Since 16 October 2026 the
 * CSS is two numbers, Roster's sheets, pinned, and the app's own, under a
 * ceiling (see the ceilings).
 *
 * Three things this gets right on purpose, each of which has been got wrong
 * once already:
 *
 * 1. The barrel path is DERIVED from the installed package, never hardcoded.
 *    It is `dist/roster.js` today and was `dist/roster.es.js` at 4.12.1. A
 *    check that hardcodes the current name fails OPEN against the old one:
 *    it reports zero pins and passes on a build full of them.
 *
 * 2. The manifests are PARSED, not grepped. Each one assigns an object to
 *    `globalThis.__RSC_MANIFEST`, so it is run in a vm context and walked as
 *    data. A regex over the text has already reported 0 on an app that had 99
 *    entries at the time.
 *
 * 3. A `name: "*"` entry against a COMPONENT module is correct and passes.
 *    It means that component is pinned whole, which is what a client component
 *    imported by a server component is supposed to be. Only the barrel matters.
 *
 * This reads build output, so it runs as `postbuild`, after `next build`.
 * `prebuild` would grade the previous build.
 */

import { readFileSync, existsSync, readdirSync, statSync, lstatSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative, resolve } from "node:path";
import { createContext, runInContext } from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PKG = "@blakesteve/roster";

/**
 * Ceilings on emitted client assets, in bytes: every .js and every .css
 * anywhere under the build's `static` directory, walked recursively.
 *
 * Recursive, and not the `static/chunks` subdirectory, because that name is not
 * guaranteed. Vercel's adapter relocates the client assets: a real deploy had a
 * `static` with no `chunks` in it, which failed this check twice on blakeb-dev.
 * Summing every emitted asset under `static` holds whatever the layout is, and
 * is also what the heading actually claims.
 *
 * It also matters locally, not only on Vercel. Summing `static/chunks` gives
 * 1,615,814 here and summing `static` gives 1,616,209: the 395-byte gap is the
 * build manifests, which sit in `static/<buildId>/` rather than in `chunks`.
 * Two methods that differ by a rounding error today will differ by more later.
 *
 * Measured 18 September 2026 on Roster 5.0.0, Next 16.2.10:
 *   JS  1,616,209 bytes across 22 files
 *   CSS   167,298 bytes across 1 file
 *
 * The JS ceiling allows 77,791 bytes of slack, 4.81%, matching blakeb-dev's
 * 4.8%. The CSS ceiling allows 7,702 bytes, 4.60%. Both are room for ordinary
 * drift between Roster bumps and far below the 18.49% class of regression this
 * exists to catch. Raise either in a commit that says what grew and why, rather
 * than to make a red build green.
 *
 * Raised 30 September 2026, JS 1,694,000 to 1,751,000. What grew: today's UI
 * ephemeris (src/lib/ephemeris/*.json) extended from 2026 to 2035 so reports keep
 * working past January 2027. The same JSON sits in several route chunks, so
 * client JS rose 55,538 bytes to 1,671,074 and left 22,926 of headroom. The
 * new ceiling restores 4.8% slack (79,926 bytes). The redesign deletes these
 * imports; re-baseline then, per spec 13.
 *
 * Re-baselined 2 October 2026, the redesign's one re-baseline (spec 13),
 * measured on a clean build of phase 3a (branch bb/ui-tonight over 06e4386):
 *   JS  1,588,671 bytes across 39 files (main at 06e4386: 1,664,232)
 *   CSS   176,905 bytes across 1 file   (main at 06e4386:   168,187)
 * JS fell 75,561: the report, its sweep, timeline, sky calendar, astrology
 * corner and configure panel are gone, and with them the window JSON and
 * astronomy-engine on `/`. The ceiling comes down to 1,665,000, 4.8% over.
 * CSS grew 8,718: Roster 5.1.0's stylesheet (Sheet, LiquidNav and the
 * accessibility fixes) is 3,890 of it, and the redesign's own utilities,
 * net of the deleted components', the rest. The ceiling goes to 185,000,
 * 4.6% over, the slack it was set with.
 *
 * Raised 3 October 2026, CSS 185,000 to 192,000, measured on a clean build of
 * bb/browser-tests over 5e5137c: CSS 183,362 bytes across 1 file (main at
 * 0ff831a: 177,441). What grew: the Tonight revision (#29), Roster 5.2.0's
 * Carousel and its own utilities, the motion keyframes, and Tonight's new
 * layout. At 99.1% of the old ceiling, the next feature would have tripped
 * it for ordinary growth. 192,000 restores 4.7% slack. JS stays: 1,601,883
 * bytes, 3.8% under its ceiling.
 *
 * Raised 3 October 2026, JS 1,665,000 to 1,804,000 and CSS 192,000 to
 * 201,000, measured on a clean build of bb/sky-view (the Sky view, phase 3c)
 * over fdefc24: JS 1,721,020 bytes (a build of 391e411, the same tree as
 * fdefc24: 1,553,169), CSS 192,151 (191,497). What grew, all of it new:
 * chunks no route loads first, 393,129 to 516,506 (+123,377): astronomy-
 * engine for the Sky view, 49,497, loaded after its first paint, and the
 * birth chart's sheet, which brings Roster's Select and its Headless UI and
 * floating-ui, 62,143; the Sky view's own chunk, 42,175; the rest is the
 * shell's third view and the chart sheet's wiring. Per route, Sky's first
 * load is 790,483 and Tonight's and Every night's grew 1,671 and 1,487
 * (spec 13 budgets the routes; this ceiling is the tripwire). CSS: the
 * Sky view's utilities and one keyframe. Both restore the slack they were
 * set with: 4.8% and 4.6%. The same branch's pass toward the Orrery's look
 * (its opening, stars and spiral) then measured JS 1,729,762 (+8,742, all
 * but 6 bytes in Sky's own chunk; Sky's first load 799,219) and CSS 193,140
 * (its keyframes, +989): 4.1% and 3.9% left. Over that commit (68063ed),
 * the architect's 4 Oct rulings and a planet sheet dated on a past night
 * measured JS 1,733,032 (+3,270; Sky's first load 801,057, Tonight's and
 * Every night's +553 each for the sheet value's parser) and CSS 193,163
 * (+23): 3.9% and 3.9% left. Over that (d282c84), dated planet links valid
 * across the sky data measured JS 1,733,273 (+241; Sky's first load
 * 801,117) and CSS 193,163.
 *
 * Lowered and raised 11 October 2026, JS 1,804,000 to 1,436,000 and CSS
 * 201,000 to 209,000, measured on clean builds of cf2a08d and of b/next-16-4
 * over it.
 * Next 16.4.0 alone took client JS from 1,581,946 to 1,368,869 (-213,077,
 * 13.5%): Turbopack's shared runtime chunk and export mangling. Left at
 * 1,804,000, the ceiling sat 31.8% over that build, wide enough to pass the
 * 18.49% class of regression this exists to catch. Roster 5.2.0 to 5.8.0
 * then added 1,007 bytes of JS and 6,653 of CSS, 6,482 of them Roster's own
 * stylesheet (148,466 to 154,948), which put CSS at 199,707, 99.4% of its
 * ceiling. Both now carry about the slack they were set with: 4.8% and 4.7%.
 *
 * Split 16 October 2026: the one CSS ceiling becomes two numbers, Roster's
 * stylesheets and the app's own CSS, measured on clean builds of main at
 * 5b9ec62 (Roster 5.8.0) and of bb/skeletons over it (5.11.0). Four times the
 * one ceiling went up to restore its slack, whichever part had grown:
 * Roster's sheet (3,890 bytes on 2 October, 2,150 on 3 October, 6,482 on 11
 * October) or the app's own (the redesign's views). One number couldn't say
 * which part was over, so a Roster bump spent the app's headroom and the next
 * raise gave it back. The two parts cost the app for different reasons, so
 * each has its own:
 *
 * ROSTER_CSS_BYTES is every Roster stylesheet the app's CSS imports (today
 * `style.css` and `tokens.css`), each found through the installed package's
 * `exports` and read off disk, pinned at exactly the installed release's
 * size (5.27.0's since 3 December). It is a dependency's fixed cost:
 * precompiled sheets the app takes whole. About a
 * third of 5.11.0's `style.css`, 50,722 bytes (31%), styles `rst:` classes
 * written nowhere in this app's client JS, so the app is unlikely ever to
 * render them. That's an estimate: it keeps a rule if any one of its
 * selectors could match, and a class Roster built at run time would lower
 * it. The lever for that is in Roster, not here. A pin, not a ceiling: the
 * sheets change only with a Roster bump or a change to which of them
 * globals.css imports, and either is a commit that should say what it costs,
 * so any change, up or down, fails until it is restated there with the
 * delta (5.8.0 to 5.11.0: 157,738 to 165,941, +8,203, all of it
 * `style.css`; 5.11.0 to 5.12.0: 166,491, +550, all `style.css`, 450 of it
 * `[data-key-focus]` added to 25 focus rings so Safari draws them for the
 * keyboard; 5.12.0 to 5.14.0: 167,283, +792, all `style.css`; 5.14.0 to
 * 5.15.0: 169,047, +1,764, all `style.css`, 1,084 of it eleven new rules for
 * the Tabs' underline and its colors; 5.15.0 to 5.23.0: 179,273, +10,226, all
 * `style.css`, 1,452 of it 5.22.0's and 1,545 5.23.0's, by Roster's notes;
 * 5.23.0 to 5.27.0: 205,061, +25,788, all `style.css`, 18,780 of it 5.24.0's
 * Button looks and 6,373 5.25.0's, by Roster's notes, and the other 635
 * 5.26.0's and 5.27.0's together, which their notes don't size).
 * A sheet that shrank and wasn't restated would leave slack nobody chose.
 *
 * APP_CSS_CEILING is the emitted CSS less those sheets: Tailwind's base and
 * theme, the utilities the markup uses (28,068 bytes) and the app's own
 * rules in globals.css (its palette over Roster's tokens, the cards, the
 * wheel, the Moon, the jar, the doors and their keyframes: about 8,400 in a
 * build without Roster's imports). It grew with the redesign and has held
 * since it finished: less `style.css` alone, as this guard measured it until
 * now, 44,697 on 4 October and 45,146 on main at 5b9ec62; less both sheets,
 * 42,356 on main and 41,982 on bb/skeletons, whose skeletons came to -374
 * net. Every surface the spec names is built, and what's left is fixes, which
 * cost tens to hundreds of bytes (+23 for the 4 October rulings, -374 for
 * this branch), and a pass on the Sky view's look cost 989 on 3 October. So
 * the app should cost what it does now plus room for about one change that
 * size: 43,000 leaves 1,018. A new surface raises it in its own commit,
 * saying what it adds.
 *
 * The subtraction puts on Roster's side what both sides declare. Tailwind
 * emits `@property` rules and a fallback layer for the utilities the app
 * uses, and 5.11.0's sheet carries the same ones, so the emitted CSS has them
 * once: a build with both of Roster's imports removed emits 47,381 bytes for
 * the app alone, 5,399 more than the subtraction, and Tailwind's own
 * `@property` rules and fallback layer are 5,394 of that. So a Roster release
 * that dropped those declarations would move about 5,400 bytes onto the
 * app's side with no change here; if the app's number jumps with a bump,
 * look there first.
 *
 * Tailwind reads every file it isn't told to skip, the e2e specs included,
 * so a scratch spec left in a copy changes these bytes (by 46 and 107 here):
 * measure a clean tree.
 *
 * On the wire, the 207,923 bytes are 31,241 gzipped at level 9 (Roster's
 * `style.css` alone 21,100), and the stylesheet blocks rendering on every
 * route.
 *
 * Raised 21 October 2026, JS 1,436,000 to 1,523,000, measured on clean
 * builds of f778fdf and of bb/quality over it: 1,389,108 to 1,453,012
 * (+63,904). What grew is the app's first error pages, `error.tsx` and
 * `global-error.tsx`, 63,361 of it: the same branch built without those two
 * files, and before `src/proxy.ts`, was 1,389,108 again. Next loads both
 * boundaries on every page, so every first load grew 7,059 bytes, their two
 * chunks (the landing's 673,873 to 680,932). Built first with Roster's
 * EmptyState and Button in both, every first load grew 64,807: a second
 * copy of the Button and Headless UI, which the landing's forms already
 * load in chunks of their own. So the error page's Try again, the Button,
 * loads only when that page draws, a 28,285-byte chunk no route loads
 * first. The rest is Next's own runtime, its bootstrap and error boundary,
 * split again around the new boundaries. The other 543 are the proxy's
 * matchers, which Next copies into the client's
 * `_clientMiddlewareManifest.js` (96 to 639 bytes). 1,523,000 restores 4.8%
 * slack.
 *
 * Raised 3 December 2026, APP_CSS_CEILING 44,000 to 46,500, with Roster
 * 5.23.0 to 5.27.0 and nothing of the app's grown: measured on clean builds of
 * cc7e794 and of bb/roster-5-27 over it, the app's side went 42,833 to 45,456
 * (+2,623), and outside Roster's layer the app's CSS shrank by 47 (the press
 * rule this branch drops). The rest is Roster's sheet as emitted, which the
 * subtraction puts on this side. 1,967 is Tailwind's fallback layer emitted
 * twice: 5.27.0 registers its first inherited property (`--rst-nav-tight`),
 * the app's Tailwind emits a `:root,:host` fallback of its own for it, and
 * that rule lands between Roster's fallback block and the app's, so the two
 * no longer merge (a build without that `@property` emits one block again).
 * 629 is how much more Roster's layer grew as emitted than its sheets did on
 * disk (26,417 against 25,788), and 74 its new `@property` rule. 46,500
 * leaves 1,044, the room the ceiling has been set with. This spends the
 * app's ceiling on a Roster bump, which the split above was made to stop;
 * grading the app on its CSS outside Roster's layer, the properties layer
 * and the `@property` rules (51,609 to 51,562 here) would not, and is the
 * better fix if this recurs.
 *
 * Raised 24 October 2026, APP_CSS_CEILING 43,000 to 44,000, measured on a
 * clean build of bb/wheels-focus over 9d0fb11 (main after #41): the app's
 * own CSS 42,978 to 43,001 (+23). What grew is the wheels' focus ring, put
 * on Roster's key-focus variant (`@custom-variant focus-visible` in
 * globals.css) so Safari draws it after a click: its rule went from 77 to
 * 99 bytes. With 22 bytes to spare, the 24 October ruling was to raise it
 * with the next CSS. 44,000 leaves 999, about one fix's room, as 43,000 was
 * set with.
 */
const CLIENT_JS_CEILING = 1_523_000;
const ROSTER_CSS_BYTES = 205_061;
const APP_CSS_CEILING = 46_500;

const problems = [];

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function fail(message) {
  // Whatever was already found is said too, not lost to the exit.
  if (problems.length > 0) console.error(`[check-bundle-shape] found first:\n\n${problems.join("\n\n")}\n`);
  console.error(`[check-bundle-shape] ${message}`);
  process.exit(1);
}

/**
 * One level deeper than the failing directory's own listing.
 *
 * blakeb-dev's first deploy failure said `.next not found` and taught nothing.
 * The second listed `.next` and showed a `static` with no `chunks`, which cost
 * a third build to see inside. A diagnostic that stops one level short of the
 * answer is a diagnostic that buys another red deploy.
 */
function subdirInventory(dir) {
  const lines = [];
  for (const entry of readdirSync(dir).sort()) {
    const full = join(dir, entry);
    if (!lstatSync(full).isDirectory()) continue;
    lines.push(`    ${entry}/: ${readdirSync(full).sort().slice(0, 25).join(", ")}`);
  }
  return lines.length ? `\n  One level in:\n${lines.join("\n")}` : "";
}

/* Every unreadable input below is a hard exit rather than a skip. A guard that
   shrugs when it can not find its inputs is worse than no guard: it reports a
   pass nobody has any reason to doubt. */

/**
 * Find the build output, by marker rather than by name.
 *
 * `.next` is the default and is not a promise. An adapter can move it: Next
 * calls `modifyConfig` on any command that loads the config, the adapter
 * returns a whole `NextConfigComplete`, and `distDir` is one of the fields it
 * may change. Vercel supplies such an adapter through `config.adapterPath`,
 * and it ships in their build image rather than in `node_modules`, so what it
 * sets `distDir` to can not be read from here.
 *
 * Next exposes no environment variable naming the dist directory. There is no
 * `NEXT_DIST_DIR`, and `__NEXT_DIST_DIR` is a build-time DefinePlugin token
 * substituted into dev client bundles, never a variable in this process's
 * environment. An earlier version of this check read both and was inert for it.
 * So the override below is ours, and it is the lever to reach for once a deploy
 * log names the real path.
 *
 * Each candidate is confirmed by the `BUILD_ID` file Next writes into the dist
 * directory, rather than assumed from the directory name. That marker means
 * "a build finished here once", not "this build", so the success line reports
 * the build's age: a stale directory graded by accident should be visible
 * rather than silent.
 */
function resolveDistDir() {
  const candidates = [process.env.BUNDLE_GUARD_DIST_DIR, ".next"].filter(Boolean);

  for (const candidate of candidates) {
    /* resolve, not join. `join(root, "/abs/path")` concatenates rather than
       honoring the absolute path, so an absolute override would silently miss
       and fall through to a stale `.next`, which is a pass on the wrong build.
       A deploy log hands you an absolute path, so that is the likely input. */
    const dir = resolve(root, candidate);
    if (existsSync(join(dir, "BUILD_ID"))) return dir;
  }
  return null;
}

const distDir = resolveDistDir();

/* Name what was looked for and what is actually present. The first version of
   this check failed its first real deploy with "not found" and no inventory,
   which cost a whole build to learn nothing. */
if (!distDir) {
  const inventory = readdirSync(root)
    .filter((entry) => entry !== "node_modules" && entry !== ".git")
    .sort()
    .join(", ");
  const dotNextPath = join(root, ".next");
  /* lstat, and only list it if it really is a directory. A `.next` that is a
     file makes readdirSync throw ENOTDIR, which would replace the whole
     diagnostic with a stack trace in the one build you get to learn from. */
  let dotNext = "(absent)";
  if (existsSync(dotNextPath)) {
    dotNext = lstatSync(dotNextPath).isDirectory()
      ? readdirSync(dotNextPath).sort().join(", ")
      : `(not a directory)`;
  }
  fail(
    `no Next build found under ${root}.\n` +
      `  Confirmed by looking for a BUILD_ID in BUNDLE_GUARD_DIST_DIR and .next\n` +
      `  BUNDLE_GUARD_DIST_DIR=${process.env.BUNDLE_GUARD_DIST_DIR ?? "(unset)"}\n` +
      `  Repo root holds: ${inventory}\n` +
      `  .next holds: ${dotNext}\n` +
      `  On a deploy this means the adapter moved the output. Set ` +
      `BUNDLE_GUARD_DIST_DIR to the path it moved it to; absolute is fine.`,
  );
}

const serverDir = join(distDir, "server");
const staticDir = join(distDir, "static");
for (const [label, dir] of [
  ["server", serverDir],
  ["static", staticDir],
]) {
  if (!existsSync(dir)) {
    fail(
      `found a build at ${relative(root, distDir) || distDir} but no ${label} ` +
        `directory in it.\n  It holds: ${readdirSync(distDir).sort().join(", ")}` +
        subdirInventory(distDir),
    );
  }
}

/* ---- 1. Derive the barrel from the installed package ---------------------
   `exports` does not expose `package.json`, so this reads the file off disk
   rather than resolving the module. */

const pkgPath = join(root, "node_modules", PKG, "package.json");
if (!existsSync(pkgPath)) fail(`${PKG} is not installed, ${pkgPath} is missing.`);

let pkg;
try {
  pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
} catch (error) {
  fail(`could not parse ${PKG}'s package.json: ${error.message}`);
}

/**
 * Every path the root entry point can resolve to.
 *
 * `exports["."]` is a string, or a condition map, or a condition map nested
 * inside a condition map, or an array of any of those. Rather than naming the
 * conditions, this walks the whole tree and takes every string it finds.
 *
 * Naming them is how this check failed its own review on blakeb-dev. An earlier
 * version read `import`, `require`, `default`, `node` and `browser` at one level
 * only. Given the ordinary modern shape:
 *
 *     "." : { "import": { "node": "...", "default": "./dist/roster.js" },
 *             "require": "./dist/roster.cjs" }
 *
 * it collected `dist/roster.cjs` alone, matched nothing against a real pin on
 * `dist/roster.js`, and reported that pin as a healthy component. The set was
 * not empty, so neither the fallback nor the exit below fired. That is the
 * hardcoded-filename bug moved up one level: still derived, derived wrongly,
 * and silent because a half-filled set looks exactly like a full one.
 *
 * `react-server` is the condition Next's server compiler actually resolves,
 * and it was not in that list either.
 *
 * So: collect everything, and take `module` and `main` as well rather than
 * only when nothing else turned up. Over-collecting costs nothing, because a
 * path the build never emits simply matches no manifest key. Under-collecting
 * is the whole failure mode. If the walk finds nothing at all, that is an exit
 * rather than an empty set to match against.
 */
function barrelPaths(manifest) {
  const found = new Set();

  const collect = (value) => {
    if (typeof value === "string") found.add(value.replace(/^\.\//, ""));
    else if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === "object") Object.values(value).forEach(collect);
  };

  /* The WHOLE exports map, not `exports["."]`. blakeb-dev reads the root entry
     only, which leaves Roster's other two namespace re-export barrels underived:
     `./data-table` and `./utils`. Pinning `./data-table` pulls TanStack the same
     way pinning the root pulls everything, and an underived path is not merely
     missed, it is counted as a healthy COMPONENT pin. Same failure direction as
     the trap this function's comment is about, one key over.

     This also collects the three stylesheet subpaths, which never appear as
     client module keys and so match nothing. That is the over-collection the
     comment above calls free. */
  collect(manifest.exports);
  collect(manifest.module);
  collect(manifest.main);
  return found;
}

const barrels = barrelPaths(pkg);
if (barrels.size === 0) {
  fail(
    `could not derive ${PKG}'s root entry point from its package.json.\n` +
      `  Checked exports["."], module and main. Without it this check would ` +
      `pass on every build, so it stops instead.`,
  );
}

/* What a manifest key looks like: "[project]/node_modules/<pkg>/<path>". Match
   on that suffix rather than the whole key, which carries a build-root prefix.
 *
 * DIVERGENCE FROM blakeb-dev, deliberate, and blakeb-dev needs the same fix.
 *
 * A manifest key is a resolved path that may carry a DECORATION after it, and
 * `endsWith` against the raw key can not match any decorated form. Next 16.2
 * emitted every client module under two keys, the plain path and the same path
 * plus " <module evaluation>" (88 of this build's 176 entries on 16.2.10).
 * 16.4.0 emits the plain path alone, 88 entries with no decoration (11 October
 * 2026), so the cut below changes nothing today; it stays for the release
 * that brings one back. Turbopack also writes a bracketed layer form, " [postcss] (ecmascript)",
 * which appears elsewhere in this same build, and module ids can carry a "?"
 * query.
 *
 * blakeb-dev tests the raw key, so injecting a real two-key barrel pin there
 * reports "1 barrel pin(s)" for two pinned keys, and injecting only a decorated
 * form reports zero and PASSES. The miss is not neutral: it increments the
 * component-pin counter, so a missed barrel is reported as evidence of health.
 *
 * A real pin today emits the bare form too, so blakeb-dev is not currently
 * blind. It is one Next release away from being blind.
 *
 * Cutting at the first " [", " <" or "?" handles every decoration at once
 * rather than chasing them one release at a time. No path inside node_modules
 * contains any of those three, so nothing legitimate is truncated. */
const DECORATION = /[ ][[<]|\?/;
const normalizeKey = (key) => key.split(DECORATION)[0].trimEnd();
const barrelSuffixes = [...barrels].map((path) => `${PKG}/${path}`);
const isBarrel = (key) =>
  barrelSuffixes.some((suffix) => normalizeKey(key).endsWith(suffix));

/* ---- 2. Parse every client reference manifest ---------------------------- */

const manifestFiles = walk(serverDir).filter((file) =>
  file.includes("client-reference-manifest"),
);
if (manifestFiles.length === 0) {
  fail(
    `no client reference manifests found under ${relative(root, serverDir) || serverDir}.\n` +
      `  It holds: ${readdirSync(serverDir).sort().join(", ")}`,
  );
}

let routeCount = 0;
let entryCount = 0;
let componentPins = 0;
const barrelPins = [];

for (const file of manifestFiles) {
  /* One context per file so a parse failure names the file that caused it.
   *
   * `process.env` is in the sandbox because Vercel's manifests reference
   * `process` and an empty sandbox can not evaluate them. This failed a real
   * deploy with:
   *
   *     could not evaluate .next/server/app/_global-error/
   *     page_client-reference-manifest.js: process is not defined
   *
   * and it failed only there. None of the 13 manifests this app emits locally
   * touches `process`, so the guard was green on every local build and red on
   * the first deploy. Worth noting the guard behaved correctly: it hard-exited
   * rather than skipping the file, which is the whole point of every unreadable
   * input being an exit. It just exited for the wrong reason.
   *
   * Scoped to `env` rather than passing the whole `process`, deliberately. A
   * manifest needs environment values and nothing else. One that reaches for
   * `process.exit`, `process.cwd` or `process.argv` is doing something this
   * check has not accounted for, and it should fail loudly here rather than
   * work by accident and quietly grade something unexpected. */
  const context = createContext({ process: { env: process.env } });
  context.globalThis = context;
  try {
    runInContext(readFileSync(file, "utf8"), context);
  } catch (error) {
    fail(`could not evaluate ${relative(root, file)}: ${error.message}`);
  }

  const manifest = context.__RSC_MANIFEST;
  if (!manifest || typeof manifest !== "object") {
    fail(
      `${relative(root, file)} set no __RSC_MANIFEST.\n` +
        `  The manifest format changed and this check can no longer read it.`,
    );
  }

  for (const [route, entry] of Object.entries(manifest)) {
    routeCount += 1;
    /* Not `?? {}`. A route whose entry has no `clientModules` at all means the
       format moved, and defaulting to an empty object would walk nothing and
       call it clean. Every route in a real build has the key, empty or not. */
    if (!entry?.clientModules || typeof entry.clientModules !== "object") {
      fail(
        `${relative(root, file)} route ${route} has no clientModules object.\n` +
          `  The manifest format changed and this check can no longer read it.`,
      );
    }
    for (const [key, value] of Object.entries(entry.clientModules)) {
      entryCount += 1;
      if (!key.includes(`${PKG}/`)) continue;
      if (isBarrel(key)) {
        barrelPins.push({ route, key, name: value?.name, file });
      } else {
        /* A component module pinned whole. Correct, and counted so the success
           line can show the check was actually looking at something. */
        componentPins += 1;
      }
    }
  }
}

if (barrelPins.length > 0) {
  const lines = barrelPins.map(
    ({ route, key, name }) =>
      `  ${route}\n    ${key}\n    pinned as name: ${JSON.stringify(name)}`,
  );
  problems.push(
    `${barrelPins.length} barrel pin(s) in the client reference manifests.\n\n` +
      lines.join("\n\n") +
      `\n\n  The root barrel is a client reference, so its whole namespace is a ` +
      `live root\n  and every component ships whether the app imports it or not.\n` +
      `  This is the shape that cost a sibling app 18.49%.`,
  );
}

/* ---- 3. Size budgets ----------------------------------------------------- */

const emitted = walk(staticDir);
const totals = {};

for (const [label, extension, ceiling] of [
  ["JS", ".js", CLIENT_JS_CEILING],
  // CSS's two ceilings are below, once its floor holds.
  ["CSS", ".css", Infinity],
]) {
  const files = emitted.filter((file) => file.endsWith(extension));
  const totalBytes = files.reduce((sum, file) => sum + statSync(file).size, 0);
  totals[label] = totalBytes;

  /* A ceiling with no floor under it is satisfied by an empty build.
     Not hypothetical, and not a fresh worry: the comment on the ceilings
     records that Vercel's adapter has already relocated this app family's
     client assets once. Make it relocate them OUT of `static` rather than
     into a differently named subdirectory, or turn on `experimental.inlineCss`,
     which moves the whole stylesheet into the HTML, and both sums go to zero
     and every ceiling passes forever. Verified: emptying `static` of .js and
     .css reports "client JS 0 of 1,694,000 bytes" and exits 0.

     Zero is the only floor worth asserting. This app can not emit a build with
     no client JS or no stylesheet, so any zero means the assets are somewhere
     this check is not looking, which is the one thing a size guard must never
     report as a pass. A PARTIAL relocation would still slip through; Next has
     no behavior that produces one, so there is nothing better to assert. */
  if (totalBytes === 0) {
    fail(
      `found no client ${label} at all under ${relative(root, staticDir) || staticDir}.\n` +
        `  A build with zero ${label} bytes is not possible for this app, so the ` +
        `assets are\n  somewhere this check is not looking and the ceiling below ` +
        `is meaningless.\n` +
        `  static holds: ${readdirSync(staticDir).sort().join(", ")}` +
        subdirInventory(staticDir),
    );
  }

  if (totalBytes > ceiling) {
    const over = totalBytes - ceiling;
    const percent = ((totalBytes / ceiling - 1) * 100).toFixed(2);
    problems.push(
      `client ${label} is ${totalBytes.toLocaleString("en-US")} bytes, over the ` +
        `${ceiling.toLocaleString("en-US")} ceiling by ` +
        `${over.toLocaleString("en-US")} (${percent}%).\n\n` +
        `  Find what grew before raising the ceiling. If the growth is real and ` +
        `wanted,\n  raise it in a commit that says what grew.`,
    );
  }
}

/* CSS, in its two parts (the ceilings' comment says why). Roster's part is
   every Roster stylesheet the app's own CSS imports, each found through the
   installed package's `exports`, as the barrel is, never hardcoded: an entry
   is a string or a condition map. */
const rosterImport = new RegExp(String.raw`@import\s+(?:url\()?["']${PKG.replace(/[/.]/g, "\\$&")}/([^"')]+)["']`, "g");
const importedSheets = new Set();
for (const file of walk(join(root, "src")).filter((path) => path.endsWith(".css"))) {
  for (const [, subpath] of readFileSync(file, "utf8").matchAll(rosterImport)) importedSheets.add(subpath);
}
if (importedSheets.size === 0) {
  fail(
    `found no ${PKG} stylesheet import in src/'s CSS.\n` +
      `  The app imports Roster's sheets, so finding none means this scan is ` +
      `broken, and\n  without them the app's own CSS can not be told from Roster's.`,
  );
}
const sheetFiles = [];
for (const subpath of [...importedSheets].sort()) {
  const paths = new Set();
  const collect = (value) => {
    if (typeof value === "string") paths.add(value.replace(/^\.\//, ""));
    else if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === "object") Object.values(value).forEach(collect);
  };
  collect(pkg.exports?.[`./${subpath}`]);
  const css = [...paths].filter((path) => path.endsWith(".css"));
  if (css.length !== 1) {
    fail(
      `could not derive the file behind "${PKG}/${subpath}" from its exports ` +
        `(found ${css.length ? css.join(", ") : "none"}).\n` +
        `  Without it the app's own CSS can not be told from Roster's, so this ` +
        `stops.`,
    );
  }
  const file = join(root, "node_modules", PKG, css[0]);
  if (!existsSync(file)) fail(`${PKG}/${subpath} is missing: ${file}.`);
  sheetFiles.push({ subpath, bytes: statSync(file).size });
}
const rosterCss = sheetFiles.reduce((total, sheet) => total + sheet.bytes, 0);
const sheetList = sheetFiles.map((sheet) => `${sheet.subpath} ${sheet.bytes.toLocaleString("en-US")}`).join(", ");
const appCss = totals.CSS - rosterCss;

/* Each sheet is imported whole, so the emitted CSS is bigger than they are.
   Not bigger means they aren't in this build (an import gone, or the
   stylesheet moved somewhere this check is not looking), and the subtraction
   below would grade a number that means nothing. */
if (appCss <= 0) {
  fail(
    `the emitted CSS is ${totals.CSS.toLocaleString("en-US")} bytes, no more ` +
      `than ${PKG}'s stylesheets alone (${sheetList}).\n` +
      `  They are not in this build, so the app's own CSS can not be read.`,
  );
}

if (rosterCss !== ROSTER_CSS_BYTES) {
  const delta = rosterCss - ROSTER_CSS_BYTES;
  problems.push(
    `${PKG}'s stylesheets are ${rosterCss.toLocaleString("en-US")} bytes ` +
      `(${sheetList}; ${pkg.version}), ${delta > 0 ? "over" : "under"} the ` +
      `pinned ${ROSTER_CSS_BYTES.toLocaleString("en-US")} by ` +
      `${Math.abs(delta).toLocaleString("en-US")}.\n\n` +
      (delta > 0
        ? `  Only a Roster bump, or a change to which of its sheets globals.css ` +
          `imports, changes\n  them. Decide the app takes the growth, then ` +
          `restate ROSTER_CSS_BYTES in that\n  commit, with the delta.`
        : `  Lower ROSTER_CSS_BYTES to match in the commit that changed them, ` +
          `with the delta,\n  so the room doesn't become slack nobody chose.`),
  );
}

if (appCss > APP_CSS_CEILING) {
  const over = appCss - APP_CSS_CEILING;
  problems.push(
    `the app's own CSS is ${appCss.toLocaleString("en-US")} bytes (the emitted ` +
      `${totals.CSS.toLocaleString("en-US")} less ${PKG}'s ` +
      `${rosterCss.toLocaleString("en-US")}),\n  over its ` +
      `${APP_CSS_CEILING.toLocaleString("en-US")} ceiling by ` +
      `${over.toLocaleString("en-US")}.\n\n` +
      `  Find what grew. A new surface raises it in its own commit, saying what ` +
      `it adds.\n  If it grew with a Roster bump and nothing here changed, look ` +
      `first at the\n  declarations both sides make (the ceilings' comment).`,
  );
}

if (problems.length > 0) {
  console.error(`[check-bundle-shape] ${problems.length} problem(s).\n`);
  console.error(problems.join("\n\n"));
  process.exit(1);
}

/* Age of the graded build. BUILD_ID says a build finished here, not that it is
   this one, so a stale directory graded by accident shows up as a large number
   here rather than passing quietly. */
const ageSeconds = Math.round(
  (Date.now() - statSync(join(distDir, "BUILD_ID")).mtimeMs) / 1000,
);
const age = ageSeconds < 120 ? `${ageSeconds}s old` : `${Math.round(ageSeconds / 60)}m old`;

const sum = (extension) =>
  emitted
    .filter((file) => file.endsWith(extension))
    .reduce((total, file) => total + statSync(file).size, 0);

console.log(
  `✓ bundle shape: ${PKG} barrel unpinned across ${routeCount} routes ` +
    `(${entryCount} client modules, ${componentPins} Roster components pinned ` +
    `individually), client JS ${sum(".js").toLocaleString("en-US")} of ` +
    `${CLIENT_JS_CEILING.toLocaleString("en-US")} bytes, CSS ` +
    `${sum(".css").toLocaleString("en-US")} (Roster's stylesheets ` +
    `${rosterCss.toLocaleString("en-US")}, as pinned, the app's own ` +
    `${appCss.toLocaleString("en-US")} of ` +
    `${APP_CSS_CEILING.toLocaleString("en-US")}), ` +
    `build at ${relative(root, distDir) || distDir} ${age}`,
);
