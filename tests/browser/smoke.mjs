/**
 * Browser smoke check: every screen at phone and desktop size (light and dark), plus the interactions that matter
 * most, in real Chrome against the mocked Supabase in mock-supabase.mjs. Screenshots and exported PDFs are written to
 * tests/browser/.output/ for review.
 *
 *   npm run build && npm run test:browser          the build in dist/, served the way Vercel serves it
 *   npm run test:browser -- workout                only the checks whose name contains "workout"
 *   npm run test:browser -- https://example.app    a deployed copy (its own headers apply)
 *
 * No server is needed: the check answers requests for the build itself, with the rewrites and headers of
 * vercel.json, so every page runs under the production Content Security Policy. The build and this check must use
 * the same VITE_SUPABASE_URL (from the environment or .env.local). Needs Google Chrome (or CHROME_PATH pointing at a
 * Chromium build). Exits with 1 if any check fails or a page logs an error. See docs/TESTING.md.
 */
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fakeSession, installMock, storageKeyFor } from './mock-supabase.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DIST = fileURLToPath(new URL('../../dist/', import.meta.url));
const OUT = fileURLToPath(new URL('./.output/', import.meta.url));
/** Not a real server: requests to this origin are answered from dist/ (see serveBuild). */
const LOCAL = 'http://gym.localhost';
const args = process.argv.slice(2);
const BASE = args.find((a) => /^https?:\/\//.test(a))?.replace(/\/$/, '') ?? LOCAL;
const ONLY = args.find((a) => !/^https?:\/\//.test(a)) ?? '';
const PROJECT = projectUrl();
const STORAGE_KEY = storageKeyFor(PROJECT);
const VERCEL = JSON.parse(readFileSync(ROOT + 'vercel.json', 'utf8'));
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json',
};

function projectUrl() {
  if (process.env.VITE_SUPABASE_URL) return process.env.VITE_SUPABASE_URL;
  for (const name of ['.env.local', '.env']) {
    if (!existsSync(ROOT + name)) continue;
    const line = readFileSync(ROOT + name, 'utf8')
      .split(/\r?\n/)
      .find((l) => l.startsWith('VITE_SUPABASE_URL='));
    if (line) return line.slice('VITE_SUPABASE_URL='.length).trim();
  }
  throw new Error('Set VITE_SUPABASE_URL to the URL the build was made with.');
}

/** vercel.json's sources are regular expressions over the path, such as /assets/(.*). */
const matches = (source, pathname) => new RegExp(`^${source}$`).test(pathname);

function builtFile(pathname) {
  const file = join(DIST, decodeURIComponent(pathname));
  return file.startsWith(DIST) && existsSync(file) && statSync(file).isFile() ? file : null;
}

/** Serves dist/ the way Vercel does: a file if there is one, else the first matching rewrite, else 404. */
async function serveBuild(context) {
  await context.route(`${LOCAL}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    const rewrite = VERCEL.rewrites.find((r) => matches(r.source, pathname));
    const file = builtFile(pathname) ?? (rewrite ? builtFile(rewrite.destination) : null);
    const headers = Object.fromEntries(
      VERCEL.headers.filter((rule) => matches(rule.source, pathname)).flatMap((rule) => rule.headers.map((h) => [h.key.toLowerCase(), h.value])),
    );
    if (!file) return route.fulfill({ status: 404, headers, body: 'Not found' });
    return route.fulfill({
      status: 200,
      headers: { ...headers, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' },
      body: readFileSync(file),
    });
  });
}

if (BASE === LOCAL) {
  if (!existsSync(DIST + 'index.html')) throw new Error('No build in dist/. Run npm run build first.');
  console.log(`Checking the build in dist/ from ${statSync(DIST + 'index.html').mtime.toLocaleString()}.`);
} else {
  console.log(`Checking ${BASE}.`);
}
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
const results = [];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function open({ mobile = true, dark = false, signedIn = true } = {}) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
    colorScheme: dark ? 'dark' : 'light',
    timezoneId: 'Asia/Dubai',
    acceptDownloads: true,
  });
  if (signedIn) {
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(fakeSession(Date.now()))]);
  }
  if (BASE === LOCAL) await serveBuild(context);
  const state = await installMock(context, { project: PROJECT });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text().slice(0, 300)}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return { context, page, state, problems };
}

async function check(name, fn, options) {
  if (ONLY && !name.includes(ONLY)) return;
  const { context, page, state, problems } = await open(options);
  try {
    await fn(page, state);
    // A check that provokes an error on purpose names it in `expected`.
    const unexpected = problems.filter((p) => !options?.expected?.test(p));
    const errors = unexpected.filter((p) => !p.startsWith('warning'));
    results.push({ name, status: errors.length ? 'FAIL' : unexpected.length ? 'WARN' : 'ok', detail: [...new Set(unexpected)] });
  } catch (error) {
    results.push({ name, status: 'FAIL', detail: [error.message.split('\n')[0], ...new Set(problems)] });
    await page.screenshot({ path: `${OUT}${name}-FAILED.png` }).catch(() => {});
  } finally {
    await context.close();
  }
}

async function settle(page) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
}
async function go(page, path) {
  await page.goto(BASE + path);
  await settle(page);
}
const snap = (page, name, fullPage = false) => page.screenshot({ path: `${OUT}${name}.png`, fullPage });
const countedWorkouts = (state) => state.sessions.filter((s) => !s.is_demo && (s.status === 'completed' || s.status === 'expired')).length;
const runningBar = (page) => page.getByText(/In progress, \d+ of \d+ sets done/);

await check(
  'signed-out',
  async (page) => {
    await go(page, '/history');
    assert(new URL(page.url()).pathname === '/login', `expected a redirect to /login, got ${page.url()}`);
    await page.getByRole('button', { name: 'Sign in' }).waitFor();
    await snap(page, 'm-login');
  },
  { signedIn: false },
);

await check('today', async (page) => {
  await go(page, '/');
  await page.getByRole('link', { name: 'Return to workout' }).waitFor();
  assert((await runningBar(page).count()) === 0, 'Today shows the running-workout bar as well as the panel');
  // UI-28: the plan's run is counted apart from the 18 sets.
  await page.getByText('/ 18', { exact: true }).waitFor();
  await page.getByText('cardio done', { exact: true }).waitFor();
  await snap(page, 'm-today', true);
});

await check('today-up-next', async (page, state) => {
  // With no workout running, the plan done longest ago is up next, with its exercises.
  state.sessions = state.sessions.filter((s) => s.id !== state.activeId);
  state.wex = state.wex.filter((w) => w.session_id !== state.activeId);
  await go(page, '/');
  await page.getByRole('heading', { name: 'Up next' }).waitFor();
  await page.getByRole('button', { name: 'Start Upper body light' }).waitFor();
  await page.getByRole('list', { name: 'Other plans' }).getByText('Back + Biceps').waitFor();
  assert((await page.getByText('Old split').count()) === 0, 'an archived plan is offered on Today');
  await page.getByRole('link', { name: 'Log a past workout' }).waitFor();
  await snap(page, 'm-today-up-next', true);
});

await check('workout', async (page, state) => {
  await go(page, `/workout/${state.activeId}`);
  await snap(page, 'm-workout-top');
  const current = () => page.getByRole('listitem', { name: /current/ });
  const before = await current().getAttribute('aria-label');
  await current().getByRole('button', { name: 'Done', exact: true }).click();
  await page.waitForTimeout(500);
  await settle(page);
  const after = await current().getAttribute('aria-label');
  assert(before !== after, `the current set did not advance (${before})`);

  // A reload keeps the workout exactly where it was.
  await page.reload();
  await settle(page);
  assert((await current().getAttribute('aria-label')) === after, 'the current set changed after a reload');

  await page.mouse.wheel(0, 420);
  await page.waitForTimeout(400);
  await snap(page, 'm-workout-scrolled');
  await page.mouse.wheel(0, -2000);

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await settle(page);
  await page.getByText('Sets are locked until you resume.').waitFor();
  for (const button of await page.getByRole('button', { name: 'Done', exact: true }).all()) {
    assert(await button.isDisabled(), 'a Done button is enabled while paused');
  }
  await snap(page, 'm-workout-paused');
  await page.getByRole('button', { name: 'Resume workout' }).click();
  await settle(page);

  await page.getByRole('button', { name: 'Finish workout' }).click();
  await page.getByRole('dialog').waitFor();
  await snap(page, 'm-workout-finish');
  await page.getByRole('button', { name: 'Keep training' }).click();
});

/** Turns every set of a workout back into a planned set, as if nothing had been done in it. */
function undoAllSets(state, sessionId) {
  for (const we of state.wex.filter((x) => x.session_id === sessionId)) {
    for (const s of we.sets)
      Object.assign(s, {
        status: 'planned',
        weight_kg: null,
        reps: null,
        duration_seconds: null,
        distance_km: null,
        speed_kmh: null,
        incline_percent: null,
        performed_at: null,
      });
  }
}

await check('discard', async (page, state) => {
  // With no set done, leaving the workout deletes it instead of keeping it as cancelled (UI-18).
  undoAllSets(state, state.activeId);
  await go(page, `/workout/${state.activeId}`);
  await page.getByRole('button', { name: 'Workout options' }).click();
  await page.getByRole('button', { name: 'Discard workout', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Discard this workout?').waitFor();
  await snap(page, 'm-workout-discard');
  await dialog.getByRole('button', { name: 'Discard workout', exact: true }).click();
  await page.getByText('Workout discarded.').waitFor();

  // A closed workout with no set done can be deleted from its page; one with a done set cannot.
  const cancelled = state.sessions.find((s) => s.status === 'cancelled');
  undoAllSets(state, cancelled.id);
  await go(page, `/history/${cancelled.id}`);
  await page.getByRole('button', { name: 'Delete', exact: true }).waitFor();
  const completed = state.sessions.find((s) => s.status === 'completed' && !s.is_demo);
  await go(page, `/history/${completed.id}`);
  assert((await page.getByRole('button', { name: 'Delete', exact: true }).count()) === 0, 'a workout with done sets offers Delete');
  // UI-28: a run is not a set, but a workout with a done run has results all the same.
  const run = state.sessions.find((s) => s.title === 'Easy run');
  await go(page, `/history/${run.id}`);
  await page.getByRole('button', { name: 'Export PDF' }).waitFor();
  assert((await page.getByRole('button', { name: 'Delete', exact: true }).count()) === 0, 'a workout with a done run offers Delete');
});

await check(
  'security-headers',
  async (page) => {
    const response = await page.goto(BASE + '/');
    const policy = response.headers()['content-security-policy'] ?? '';
    assert(policy.includes("default-src 'self'"), 'the page is served without the Content Security Policy');
    await settle(page);
    // The policy is enforced: a script injected into the page does not run.
    const ran = await page.evaluate(() => {
      const script = document.createElement('script');
      script.textContent = 'window.cspProbe = true';
      document.head.append(script);
      return window.cspProbe === true;
    });
    assert(!ran, 'an injected inline script ran');
  },
  { expected: /Content Security Policy/ },
);

await check(
  'new-version',
  async (page) => {
    // After a deployment the previous build's files are gone. A screen loaded on demand then offers a reload.
    await go(page, '/');
    await page.route(/\/assets\/ProgressPage-[^/]+\.js$/, (route) => route.fulfill({ status: 404, body: 'Not found' }));
    await page.getByRole('link', { name: 'Progress' }).first().click();
    await page.getByRole('heading', { name: 'A new version is ready' }).waitFor();
    await page.getByRole('button', { name: 'Reload' }).waitFor();
    await snap(page, 'm-new-version');
  },
  { expected: /404|dynamically imported module|ProgressPage/ },
);

await check('expired-workout', async (page, state) => {
  const expired = state.sessions.find((s) => s.status === 'expired');
  await go(page, `/workout/${expired.id}`);
  await page.getByRole('heading', { name: 'This workout has ended' }).waitFor();
  assert((await page.getByRole('button', { name: 'Done', exact: true }).count()) === 0, 'an ended workout still offers set entry');
  await snap(page, 'm-workout-ended');
});

await check('second-workout', async (page) => {
  await go(page, '/plans');
  const starts = await page.getByRole('button', { name: 'Start', exact: true }).all();
  assert(starts.length > 0, 'no Start buttons on Plans');
  for (const button of starts) assert(await button.isDisabled(), 'Start is enabled while a workout is running');
  await snap(page, 'm-plans');
  await go(page, '/plans/1');
  await snap(page, 'm-plan-editor', true);
  await go(page, '/exercises');
  await snap(page, 'm-exercises');
});

await check('history', async (page, state) => {
  await go(page, '/history');
  assert((await page.getByText('(sample)').count()) === 0, 'demo workouts are shown although demo data is off');
  // The runs add their time and distance after the volume.
  const summary = new RegExp(`^${countedWorkouts(state)} workouts, .* volume, .+ timed and cardio, [\\d.]+ km, plus 1 cancelled \\(not counted\\)$`);
  assert((await page.getByText(summary).count()) === 1, 'the History totals do not match the counted workouts');
  assert((await runningBar(page).count()) === 1, 'the running-workout bar is missing on History');
  await snap(page, 'm-history');
  await page.getByRole('button', { name: /More filters/ }).click();
  await snap(page, 'm-history-filters');
});

await check('workout-detail', async (page, state) => {
  const id = state.sessions.find((s) => s.status === 'completed' && !s.is_demo).id;
  await go(page, `/history/${id}`);
  await page.getByRole('button', { name: 'Export PDF' }).waitFor();
  await snap(page, 'm-workout-detail', true);
  // A run with a plank: time and distance instead of reps and volume, and the speed of each run.
  const run = state.sessions.filter((s) => s.title === 'Easy run').at(-1).id;
  await go(page, `/history/${run}`);
  // UI-28: the run counts by its time, the plank's two holds as sets.
  await page.getByText('Cardio', { exact: true }).waitFor();
  await page.getByText('Timed holds', { exact: true }).waitFor();
  const setsDone = await page.locator(`xpath=//dt[starts-with(normalize-space(), 'Sets done')]/following-sibling::dd[1]`).textContent();
  assert(setsDone === '2', `the run is counted as a set: ${setsDone} sets done`);
  await page.getByText('4.75 km in 27:00').waitFor();
  assert((await page.getByText('Volume', { exact: true }).count()) === 0, 'a workout of only timed and cardio sets shows volume');
  await snap(page, 'm-workout-detail-run', true);
  await page.getByRole('link', { name: 'Treadmill Run' }).click();
  await page.waitForURL(/\/exercises\/8$/);
  await page.getByRole('heading', { name: 'Treadmill Run', level: 1 }).waitFor();
});

await check('progress', async (page, state) => {
  await go(page, '/progress');
  const workouts = await page.locator(`xpath=//dt[normalize-space()='Workouts']/following-sibling::dd[1]`).first().textContent();
  assert(workouts === String(countedWorkouts(state)), `Progress counts ${workouts} workouts, expected ${countedWorkouts(state)}`);
  // UI-25: the options of a segmented control are touch targets too, so at least 44 px tall.
  await page.getByRole('radio', { name: 'Weeks' }).waitFor({ state: 'attached' });
  const options = await page
    .locator('fieldset label:has(input[type="radio"])')
    .evaluateAll((labels) => labels.filter((l) => l.offsetParent !== null).map((l) => l.getBoundingClientRect().height));
  assert(options.length >= 5 && options.every((h) => h >= 44), `segmented options are ${options.join(', ')} px tall, below 44`);
  // UI-28: four runs of 24 to 27 minutes are cardio time, not sets.
  const cardio = await page.locator(`xpath=//dt[normalize-space()='Cardio']/following-sibling::dd[1]`).first().textContent();
  assert(cardio === '1 h 42 min', `Progress shows ${cardio} of cardio, expected 1 h 42 min`);
  await snap(page, 'm-progress', true);
  // Each exercise's trend, the most trained first; one opens the exercise's own page.
  const trends = page.getByRole('region', { name: 'Exercises', exact: true });
  const runRow = trends.getByRole('link', { name: /Treadmill Run/ });
  await runRow.getByText('Up 0.75 km (+19%)').waitFor();
  await trends.getByRole('link', { name: /Plank/ }).getByText('No trend yet').waitFor();
  await page.getByRole('button', { name: /More filters/ }).click();
  await snap(page, 'm-progress-filters');
  await page.keyboard.press('Escape');
  await runRow.click();
  await page.waitForURL(/\/exercises\/8$/);
  await page.getByText('Distance per workout, in km.').waitFor();
  await page.getByText('4 workouts, 1 h 42 min in all, 17.5 km.', { exact: false }).waitFor();
  await snap(page, 'm-exercise-run', true);
});

await check('exercise-page', async (page) => {
  // A strength exercise: its trend in words, its chart and records, every workout with it, and the plans it is in.
  await go(page, '/exercises');
  await page.getByRole('link', { name: /^Lat Pulldown/ }).click();
  await page.waitForURL(/\/exercises\/1$/);
  await page.getByRole('heading', { name: 'Lat Pulldown', level: 1 }).waitFor();
  await page.getByText(/^Best est\. 1RM: [\d.]+ kg in the latest workout, up [\d.]+ kg since/).waitFor();
  await page.getByRole('region', { name: 'In plans' }).getByText('Back + Biceps').waitFor();
  await page.getByRole('region', { name: 'In plans' }).getByText('Upper body light').waitFor();
  assert((await page.getByText('(sample)').count()) === 0, "a demo workout is listed among the exercise's workouts");
  await page.getByRole('button', { name: /^Show all \d+$/ }).waitFor();
  await snap(page, 'm-exercise', true);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('dialog').getByText('Edit exercise').waitFor();
  await page.getByRole('button', { name: 'Cancel' }).click();
  // A timed exercise done once has no trend yet (UI-22).
  await go(page, '/exercises/9');
  await page.getByText('No trend yet').waitFor();
  await snap(page, 'm-exercise-one-workout', true);
  await go(page, '/exercises/999');
  await page.getByRole('heading', { name: 'Exercise not found' }).waitFor();
});

await check(
  'log-past-workout',
  async (page, state) => {
    // UI-24: a workout done without the app is logged afterwards, from History, as a finished workout.
    await go(page, '/history');
    await page.getByRole('link', { name: 'Log a past workout' }).click();
    await page.waitForURL(/\/history\/log$/);
    await page.getByRole('button', { name: 'Save workout' }).click();
    await page.getByRole('alert').getByText('Enter the time it started.').waitFor();
    const yesterday = new Date(Date.now() + 4 * 3600_000 - 86_400_000).toISOString().slice(0, 10);
    await page.getByLabel('Date', { exact: true }).fill(yesterday);
    await page.getByLabel('Started at', { exact: true }).fill('07:30');
    await page.getByLabel('Minutes', { exact: true }).fill('50');
    await page.getByLabel('Plan', { exact: true }).selectOption({ label: 'Upper body light' });
    await page.getByRole('button', { name: 'Save workout' }).click();
    await page.getByRole('alert').getByText('Fill in at least one set.').waitFor();

    const lat = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Lat Pulldown' }) });
    for (const [set, kg, reps] of [
      ['Set 1', '60', '10'],
      ['Set 2', '60', '8'],
    ]) {
      const group = lat.getByRole('group', { name: set });
      await group.getByLabel('Weight, kg in kilograms', { exact: true }).fill(kg);
      await group.getByLabel('Reps', { exact: true }).fill(reps);
    }
    // A run added to it: one block of time and distance, no sets.
    await page.getByRole('button', { name: 'Add exercise', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('radio', { name: /^Treadmill Run/ }).check();
    await dialog.getByRole('button', { name: 'Add exercise', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    const run = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: /Treadmill Run/ }) });
    assert((await run.getByText(/^Set \d/).count()) === 0, 'a logged run is called a set');
    await run.getByLabel('Minutes', { exact: true }).fill('20');
    await run.getByLabel('Distance, km (optional) in kilometres', { exact: true }).fill('3.5');
    await snap(page, 'm-log-workout', true);
    await page.getByRole('button', { name: 'Save workout' }).click();
    await page.getByText('Workout logged.').waitFor();
    await page.waitForURL(/\/history\/\d+$/);

    const sent = state.loggedWorkouts.at(-1);
    assert(
      sent.p_plan_id === 2 &&
        sent.p_started_at === `${yesterday}T03:30:00.000Z` &&
        Date.parse(sent.p_ended_at) - Date.parse(sent.p_started_at) === 50 * 60_000 &&
        JSON.stringify(sent.p_exercises) ===
          JSON.stringify([
            {
              exercise_id: 1,
              sets: [
                { weight_kg: 60, reps: 10 },
                { weight_kg: 60, reps: 8 },
              ],
            },
            { exercise_id: 8, sets: [{ duration_seconds: 1200, distance_km: 3.5 }] },
          ]),
      `the workout was logged as ${JSON.stringify(sent)}`,
    );
    await page.getByText('Logged afterwards', { exact: true }).waitFor();
    await page.getByText('This workout was logged after it was done.', { exact: false }).waitFor();
    await page.getByRole('button', { name: 'Delete', exact: true }).waitFor();
    assert((await page.getByText('Done at', { exact: true }).count()) === 0, 'a logged workout shows a time for each set');
    await snap(page, 'm-logged-workout', true);

    // The database refuses a workout that has not ended yet; the form says why, in place.
    await go(page, '/history/log');
    // An hour from now on the tracker's clock (Dubai, UTC+4).
    const later = new Date(Date.now() + 5 * 3600_000).toISOString();
    await page.getByLabel('Date', { exact: true }).fill(later.slice(0, 10));
    await page.getByLabel('Started at', { exact: true }).fill(later.slice(11, 16));
    await page.getByLabel('Minutes', { exact: true }).fill('30');
    await page.getByLabel('Plan', { exact: true }).selectOption({ label: 'Upper body light' });
    const first = page.getByRole('group', { name: 'Set 1' }).first();
    await first.getByLabel('Weight, kg in kilograms', { exact: true }).fill('50');
    await first.getByLabel('Reps', { exact: true }).fill('10');
    await page.getByRole('button', { name: 'Save workout' }).click();
    await page.getByRole('alert').getByText('Only a workout that has already ended can be logged.').waitFor();
  },
  { expected: /status of 400/ },
);

await check('timed-and-cardio', async (page, state) => {
  // UI-26: cardio is one block of time, not sets. It comes filled in from the plan (time, speed, incline), asks for no
  // weight or reps, and reads back as "4.2 km in 25:30 at 10 km/h, 1.5% incline".
  await go(page, `/workout/${state.activeId}`);
  const run = page.getByRole('region', { name: 'Treadmill Run' });
  await run.getByText('Plan: 10 min at 8 km/h, 1% incline').waitFor();
  await run.getByRole('button', { name: /Treadmill Run/ }).click();
  const current = run.getByRole('listitem', { name: 'Treadmill Run, current' });
  await current.getByText('Filled from your plan').waitFor();
  assert((await current.getByLabel('Reps').count()) === 0, 'a cardio set asks for reps');
  assert((await run.getByText(/^Set \d/).count()) === 0, 'one block of cardio is called a set');
  const field = (label) => current.getByLabel(label, { exact: true });
  const speed = 'Speed, km/h (optional) in kilometres per hour';
  const incline = 'Incline, % (optional) in percent';
  const filled = [await field('Minutes').inputValue(), await field(speed).inputValue(), await field(incline).inputValue()];
  assert(filled.join() === '10,8,1', `the plan's time, speed and incline are not filled in: ${filled.join(', ')}`);
  await field('Minutes').fill('25');
  await field('Seconds').fill('30');
  await field(speed).fill('10');
  await field(incline).fill('1.5');
  await field('Distance, km (optional) in kilometres').fill('4.2');
  await snap(page, 'm-workout-cardio');
  // UI-28: the run is not counted among the sets left.
  await page.getByText('14 sets and the cardio left').waitFor();
  await current.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByText('14 sets left', { exact: true }).waitFor();
  // Done, so the page moves on to the next exercise with sets left; open the run again to read it.
  await run.getByLabel('1 of 1 done').waitFor();
  await run.getByRole('button', { name: /Treadmill Run/, expanded: false }).click();
  await run.getByText('4.2 km in 25:30 at 10 km/h, 1.5% incline').waitFor();
  const saved = state.wex.find((w) => w.session_id === state.activeId && w.exercise.name === 'Treadmill Run').sets[0];
  assert(
    saved.duration_seconds === 1530 && saved.distance_km === 4.2 && saved.speed_kmh === 10 && saved.incline_percent === 1.5,
    `the run was saved as ${JSON.stringify(saved)}`,
  );

  // A new exercise is saved tidied, and only strength exercises can be bodyweight (UI-23).
  await go(page, '/exercises');
  await page.getByText('Cardio', { exact: true }).first().waitFor();
  await page.getByRole('button', { name: 'New exercise' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name', { exact: true }).fill('wall sit.');
  await dialog.getByText('Saved as “Wall Sit”.').waitFor();
  await dialog.getByText('Timed', { exact: true }).click();
  await dialog.getByText('A hold for time, such as a plank or a wall sit.').waitFor();
  assert(await dialog.getByRole('radio', { name: 'Timed' }).isChecked(), 'Timed is not selected');
  assert((await dialog.getByLabel('Bodyweight exercise').count()) === 0, 'a timed exercise offers Bodyweight');
  await dialog.getByLabel('Main muscle group', { exact: true }).fill('abs');
  await dialog.getByText('Saved as “Core”.').waitFor();
  await settle(page);
  await snap(page, 'm-exercise-timed');

  // The run's page: its records are cardio's (farthest, fastest, longest), with no sets.
  await go(page, '/exercises/8');
  // A record's label shares its element with the record's note and date.
  await page.locator('dt', { hasText: /^Farthest/ }).waitFor();
  await page.locator('dt', { hasText: /^Fastest/ }).waitFor();
  const summary = await page.getByText(/^4 workouts, /).textContent();
  assert(!/\bsets?\b/.test(summary), `the run is counted in sets on its page: ${summary}`);
  await snap(page, 'm-exercise-cardio', true);
});

await check('plan-cardio', async (page, state) => {
  // UI-26: adding cardio to a plan asks for its time, speed and incline, not for sets, and the plan saves them.
  await go(page, '/plans/2');
  await page.getByRole('button', { name: 'Add exercise' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: /^Seated Cable Row/ }).check();
  await dialog.getByLabel('Sets', { exact: true }).waitFor();
  await dialog.getByRole('radio', { name: /^Treadmill Run/ }).check();
  await dialog.getByText('Plan the cardio').waitFor();
  assert((await dialog.getByLabel('Sets', { exact: true }).count()) === 0, 'cardio is planned in sets');
  await dialog.getByLabel('Time, min in minutes', { exact: true }).fill('30');
  await dialog.getByLabel('Speed, km/h in kilometres per hour', { exact: true }).fill('10');
  await dialog.getByLabel('Incline, % in percent', { exact: true }).fill('60');
  await dialog.getByText('Incline must be 40 % or less.').waitFor();
  assert(await dialog.getByRole('button', { name: 'Add to plan' }).isDisabled(), 'a plan takes an incline over 40 %');
  await dialog.getByLabel('Incline, % in percent', { exact: true }).fill('2');
  await snap(page, 'm-plan-add-cardio');
  await dialog.getByRole('button', { name: 'Add to plan' }).click();
  await dialog.waitFor({ state: 'hidden' });

  // In the plan: the run keeps its time, speed and incline, and the plan counts it by time.
  const item = page.getByRole('listitem').filter({ hasText: 'Treadmill Run' });
  assert((await item.getByLabel('Time, min in minutes', { exact: true }).inputValue()) === '30', 'the time did not reach the plan');
  assert((await item.getByLabel('Sets', { exact: true }).count()) === 0, 'the plan asks the run for sets');
  await page.getByText('3 exercises, 4 sets and 30 min of cardio').waitFor();
  await settle(page);
  await snap(page, 'm-plan-cardio', true);
  await page.getByRole('button', { name: 'Save plan' }).click();
  await page.getByText('Plan saved.').waitFor();
  const sent = state.savedPlans.at(-1)?.p_exercises.find((e) => e.exercise_id === 8);
  assert(
    sent?.planned_sets === 1 && sent.target_duration_seconds === 1800 && sent.target_speed_kmh === 10 && sent.target_incline_percent === 2,
    `the plan saved the run as ${JSON.stringify(sent)}`,
  );
  await page.getByText('3 exercises, 4 sets and 30 min of cardio.').waitFor();
});

await check('body-weight', async (page, state) => {
  await go(page, '/body-weight');
  const demoKg = state.weights.find((w) => w.is_demo).weight_kg;
  assert((await page.getByText(`${demoKg} kg`, { exact: true }).count()) === 0, 'a demo reading is shown among real readings');
  await page.getByRole('button', { name: /^Show all \d+$/ }).waitFor();
  await snap(page, 'm-body-weight', true);
});

await check('settings', async (page) => {
  await go(page, '/settings');
  await snap(page, 'm-settings', true);
});

await check(
  'desktop',
  async (page) => {
    await go(page, '/');
    await snap(page, 'd-today');
    // A plan with cardio: its time, speed and incline sit where other exercises have sets (UI-26).
    await go(page, '/plans/1');
    await page.getByText('7 exercises, 18 sets and 10 min of cardio').waitFor();
    await snap(page, 'd-plan-editor', true);
    await go(page, '/progress');
    await snap(page, 'd-progress', true);
    const charts = page.locator('svg[role="img"]');
    const column = await charts.nth(0).boundingBox();
    await page.mouse.move(column.x + column.width * 0.75, column.y + column.height * 0.5);
    await page.waitForTimeout(150);
    await charts.nth(0).screenshot({ path: `${OUT}d-progress-column-hover.png` });
    await page.getByRole('button', { name: 'Show table' }).first().click();
    await page
      .getByRole('button', { name: /Volume \(kg\)/ })
      .first()
      .click();
    const section = await page.locator('section').nth(0).boundingBox();
    await page.screenshot({ path: `${OUT}d-progress-table.png`, clip: { x: section.x - 24, y: section.y, width: section.width + 48, height: 320 } });
    await go(page, '/exercises/1');
    await snap(page, 'd-exercise', true);
    const line = await page.locator('svg[role="img"]').first().boundingBox();
    await page.mouse.move(line.x + line.width * 0.5, line.y + line.height * 0.5);
    await page.waitForTimeout(150);
    await page.screenshot({
      path: `${OUT}d-exercise-line-hover.png`,
      clip: { x: line.x - 10, y: line.y - 40, width: line.width + 20, height: line.height + 60 },
    });
    await go(page, '/history/log');
    await page.getByLabel('Plan', { exact: true }).selectOption({ label: 'Back + Biceps' });
    await snap(page, 'd-log-workout', true);
    await go(page, '/plans');
    await snap(page, 'd-plans', true);
  },
  { mobile: false },
);

await check(
  'dark',
  async (page, state) => {
    await go(page, `/workout/${state.activeId}`);
    await snap(page, 'm-workout-dark');
    const run = page.getByRole('region', { name: 'Treadmill Run' });
    await run.getByRole('button', { name: /Treadmill Run/ }).click();
    await run.getByText('Filled from your plan').scrollIntoViewIfNeeded();
    await settle(page);
    await snap(page, 'm-workout-cardio-dark');
    await go(page, '/plans/1');
    await snap(page, 'm-plan-editor-dark', true);
    await go(page, '/progress');
    await snap(page, 'm-progress-dark');
    await go(page, '/exercises/8');
    await snap(page, 'm-exercise-dark', true);
    await go(page, '/history/log');
    await snap(page, 'm-log-workout-dark');
  },
  { dark: true },
);

await check(
  'pdf-export',
  async (page, state) => {
    for (const [path, name] of [
      ['/history', 'history'],
      ['/progress', 'progress'],
      ['/history/:run', 'workout-run'],
    ]) {
      await go(page, path === '/history/:run' ? `/history/${state.sessions.find((s) => s.title === 'Easy run').id}` : path);
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Export PDF' }).click();
      const file = `${OUT}${name}.pdf`;
      await (await download).saveAs(file);
      const bytes = readFileSync(file);
      assert(bytes.subarray(0, 5).toString() === '%PDF-' && bytes.length > 5000, `${name}.pdf is not a complete PDF`);
    }
  },
  { mobile: false },
);

await browser.close();
const report = results.map((r) => `${r.status.padEnd(4)} ${r.name}${r.detail.length ? `\n       ${r.detail.join('\n       ')}` : ''}`).join('\n');
writeFileSync(`${OUT}report.txt`, `${report}\n`);
console.log(report);
console.log(`\nScreenshots and PDFs: ${OUT}`);
process.exitCode = results.some((r) => r.status === 'FAIL') ? 1 : 0;
