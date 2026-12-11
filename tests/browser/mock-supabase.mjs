/**
 * A stand-in for the Supabase project, served from Playwright's network layer, for the browser smoke check
 * (tests/browser/smoke.mjs). Nothing reaches a real project. It emulates just enough of PostgREST (filters,
 * ordering, paging, single-object responses), the lifecycle RPCs the screens call, and the auth endpoints, over
 * twelve weeks of generated training data. The rules it imitates live in the database; this file is not a
 * specification of them.
 */
const DAY = 86_400_000;
const MIN = 60_000;
const DUBAI = 4 * 3600_000;
/** supabase-js keeps the session under sb-<project ref>-auth-token. */
export const storageKeyFor = (projectUrl) => `sb-${new URL(projectUrl).hostname.split('.')[0]}-auth-token`;

const dubaiDate = (ms) => new Date(ms + DUBAI).toISOString().slice(0, 10);
const iso = (ms) => new Date(ms).toISOString();
const r2 = (v) => Math.round(v * 100) / 100;

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
export function fakeSession(now) {
  const exp = Math.floor(now / 1000) + 24 * 3600;
  const user = {
    id: '00000000-0000-4000-8000-000000000001',
    aud: 'authenticated',
    role: 'authenticated',
    email: 'owner@example.test',
    app_metadata: {},
    user_metadata: {},
    created_at: iso(now - 30 * DAY),
  };
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, role: 'authenticated', exp, email: user.email, aud: 'authenticated' })}.sig`;
  return { access_token: token, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: 'fake-refresh', user };
}

export function createState(now) {
  const exercises = [
    { id: 1, name: 'Lat Pulldown', primary_muscle: 'Back', equipment: 'Cable machine', is_bodyweight: false, base: 55, inc: 2.5, reps: [10, 9, 8] },
    { id: 2, name: 'Seated Cable Row', primary_muscle: 'Back', equipment: 'Cable machine', is_bodyweight: false, base: 50, inc: 2.5, reps: [12, 10, 9] },
    {
      id: 3,
      name: 'Chest-Supported Horizontal Row Machine',
      primary_muscle: 'Back',
      equipment: 'Machine',
      is_bodyweight: false,
      base: 40,
      inc: 5,
      reps: [12, 10, 10],
    },
    {
      id: 4,
      name: '45-Degree Back Extension (Roman Chair)',
      primary_muscle: 'Lower back',
      equipment: 'Roman chair',
      is_bodyweight: true,
      base: 0,
      inc: 0,
      reps: [15, 14, 12],
    },
    { id: 5, name: 'Barbell Curl', primary_muscle: 'Biceps', equipment: 'Barbell', is_bodyweight: false, base: 25, inc: 2.5, reps: [10, 9, 8] },
    { id: 6, name: 'Seated Biceps Curl', primary_muscle: 'Biceps', equipment: 'Dumbbells', is_bodyweight: false, base: 12, inc: 1, reps: [12, 10, 9] },
  ].map((e) => ({ ...e, kind: 'strength' }));
  const run = { id: 8, name: 'Treadmill Run', primary_muscle: 'Full body', equipment: 'Treadmill', is_bodyweight: false, kind: 'cardio' };
  const plank = { id: 9, name: 'Plank', primary_muscle: 'Core', equipment: null, is_bodyweight: false, kind: 'timed' };
  const exerciseRef = (e) => ({
    id: e.id,
    name: e.name,
    primary_muscle: e.primary_muscle,
    equipment: e.equipment,
    is_bodyweight: e.is_bodyweight,
    kind: e.kind,
  });
  const noTime = { duration_seconds: null, distance_km: null, speed_kmh: null, incline_percent: null };
  // A plan sets cardio by time, speed and incline (UI-26); other exercises have no target.
  const noTarget = { target_duration_seconds: null, target_speed_kmh: null, target_incline_percent: null };
  const coolDown = { target_duration_seconds: 600, target_speed_kmh: 8, target_incline_percent: 1 };
  const plans = [
    {
      id: 1,
      name: 'Back + Biceps',
      notes: 'Pull day. Slow lowering on every rep.',
      is_active: true,
      created_at: iso(now - 100 * DAY),
      items: [
        ...exercises.map((e, i) => ({ exercise_id: e.id, planned_sets: 3, notes: i === 0 ? 'Seat pad on 4' : null, position: i + 1, ...noTarget })),
        { exercise_id: run.id, planned_sets: 1, notes: null, position: exercises.length + 1, ...coolDown },
      ],
    },
    {
      id: 2,
      name: 'Upper body light',
      notes: null,
      is_active: true,
      created_at: iso(now - 20 * DAY),
      items: [1, 5].map((id, i) => ({ exercise_id: id, planned_sets: 2, notes: null, position: i + 1, ...noTarget })),
    },
    {
      id: 3,
      name: 'Old split',
      notes: null,
      is_active: false,
      created_at: iso(now - 200 * DAY),
      items: [2].map((id, i) => ({ exercise_id: id, planned_sets: 4, notes: null, position: i + 1, ...noTarget })),
    },
  ];

  const sessions = [];
  const wex = []; // workout exercises with nested sets
  let sid = 100;
  let weid = 1000;
  let setId = 5000;
  let n = 0;
  const today = dubaiDate(now);
  const todayStart = Date.parse(`${today}T00:00:00+04:00`);

  function addSession({ startMs, status, demo = false, partial = false, skipSome = false, title = 'Back + Biceps', planId = 1 }) {
    const id = sid++;
    let t = startMs;
    const level = Math.floor(n / 3);
    n++;
    const list = [];
    exercises.forEach((e, ei) => {
      if (partial && ei > 2) return;
      const we = {
        id: weid++,
        session_id: id,
        position: ei + 1,
        planned_sets: 3,
        status: 'pending',
        notes: null,
        ...noTarget,
        exercise: exerciseRef(e),
        sets: [],
      };
      e.reps.forEach((reps, si) => {
        t += 2.5 * MIN;
        const skip = skipSome && ei === 5 && si === 2;
        const done = status !== 'cancelled' || ei === 0;
        const w = e.is_bodyweight ? (level > 2 && si === 0 ? 5 : 0) : r2(e.base + e.inc * level - (si === 2 ? e.inc : 0));
        const repsDone = reps + (level % 2 === 0 ? 0 : 1);
        we.sets.push(
          skip || !done
            ? { id: setId++, set_number: si + 1, status: skip ? 'skipped' : 'planned', weight_kg: null, reps: null, ...noTime, performed_at: null }
            : { id: setId++, set_number: si + 1, status: 'completed', weight_kg: w, reps: repsDone, ...noTime, performed_at: iso(t) },
        );
      });
      list.push(we);
    });
    const ended = status === 'expired' ? t + 60 * MIN : t + 3 * MIN;
    sessions.push({
      id,
      title,
      status,
      workout_plan_id: planId,
      is_demo: demo,
      notes: n % 5 === 0 ? 'Felt strong, slept well.' : null,
      started_at: iso(startMs),
      ended_at: iso(ended),
      last_activity_at: iso(t),
      paused_at: null,
      accumulated_pause_seconds: 0,
      expiry_reason: status === 'expired' ? 'inactivity' : null,
    });
    wex.push(...list);
    if (status === 'cancelled') sessions.at(-1).ended_at = iso(startMs + 12 * MIN);
    return id;
  }

  // 12 weeks of training, 2–3 sessions a week, one week off, one time-limited and one cancelled workout.
  for (let w = 12; w >= 1; w--) {
    if (w === 6) continue;
    for (const dayOffset of w % 3 === 0 ? [0, 3] : [0, 2, 4]) {
      const date = todayStart - (w * 7 - dayOffset) * DAY;
      const status = w === 4 && dayOffset === 2 ? 'expired' : w === 9 && dayOffset === 3 ? 'cancelled' : 'completed';
      addSession({ startMs: date + 18 * 3600_000, status, partial: status === 'expired', skipSome: w % 4 === 1 });
    }
  }
  // A run on four Saturdays, a little farther each time; the last one ends with a plank, the plank's only workout.
  for (let w = 4; w >= 1; w--) {
    const startMs = todayStart - (w * 7 - 1) * DAY + 6 * 3600_000;
    const id = sid++;
    const minutes = 24 + (4 - w);
    const item = (e, position, sets) => ({
      id: weid++,
      session_id: id,
      position,
      planned_sets: sets.length,
      status: 'pending',
      notes: null,
      ...noTarget,
      exercise: exerciseRef(e),
      sets,
    });
    const timed = (n, seconds, km, atMs, inclinePercent = null) => ({
      id: setId++,
      set_number: n,
      status: 'completed',
      weight_kg: null,
      reps: null,
      duration_seconds: seconds,
      distance_km: km,
      speed_kmh: null,
      incline_percent: inclinePercent,
      performed_at: iso(atMs),
    });
    const endMs = startMs + (minutes + (w === 1 ? 5 : 1)) * MIN;
    wex.push(item(run, 1, [timed(1, minutes * 60, r2(4 + (4 - w) * 0.25), startMs + minutes * MIN, 1)]));
    if (w === 1) wex.push(item(plank, 2, [timed(1, 75, null, endMs - 3 * MIN), timed(2, 60, null, endMs - MIN)]));
    sessions.push({
      id,
      title: 'Easy run',
      status: 'completed',
      workout_plan_id: null,
      is_demo: false,
      notes: null,
      started_at: iso(startMs),
      ended_at: iso(endMs),
      last_activity_at: iso(endMs),
      paused_at: null,
      accumulated_pause_seconds: 0,
      expiry_reason: null,
    });
  }

  // One workout without a plan, and one demo workout.
  addSession({ startMs: todayStart - 3 * DAY + 7 * 3600_000, status: 'completed', partial: true, title: 'Quick pull session', planId: null });
  addSession({ startMs: todayStart - 2 * DAY + 9 * 3600_000, status: 'completed', demo: true, title: 'Back + Biceps (sample)' });

  // The open workout: started 25 minutes ago, first exercise done, second under way.
  const activeStart = now - 25 * MIN;
  const activeId = sid++;
  sessions.push({
    id: activeId,
    title: 'Back + Biceps',
    status: 'in_progress',
    workout_plan_id: 1,
    is_demo: false,
    notes: null,
    started_at: iso(activeStart),
    ended_at: null,
    last_activity_at: iso(now - 4 * MIN),
    paused_at: null,
    accumulated_pause_seconds: 0,
    expiry_reason: null,
  });
  exercises.forEach((e, ei) => {
    const we = {
      id: weid++,
      session_id: activeId,
      position: ei + 1,
      planned_sets: 3,
      status: 'pending',
      notes: null,
      ...noTarget,
      exercise: exerciseRef(e),
      sets: [],
    };
    e.reps.forEach((reps, si) => {
      const done = ei === 0 || (ei === 1 && si === 0);
      we.sets.push(
        done
          ? {
              id: setId++,
              set_number: si + 1,
              status: 'completed',
              weight_kg: r2(e.base + 10),
              reps,
              ...noTime,
              performed_at: iso(activeStart + (ei * 3 + si + 1) * 3 * MIN),
            }
          : { id: setId++, set_number: si + 1, status: 'planned', weight_kg: null, reps: null, ...noTime, performed_at: null },
      );
    });
    wex.push(we);
  });
  // The plan's cool-down run at the end of the open workout, not started yet, with the plan's time, speed and incline.
  wex.push({
    id: weid++,
    session_id: activeId,
    position: exercises.length + 1,
    planned_sets: 1,
    status: 'pending',
    notes: null,
    ...coolDown,
    exercise: exerciseRef(run),
    sets: [{ id: setId++, set_number: 1, status: 'planned', weight_kg: null, reps: null, ...noTime, performed_at: null }],
  });

  // Body weight: a reading every 2–3 days, drifting down with noise.
  const weights = [];
  let wid = 1;
  for (let d = 84; d >= 0; d -= d % 2 === 0 ? 3 : 2) {
    const kg = 81.2 - (84 - d) * 0.03 + Math.sin(d * 1.7) * 0.45;
    weights.push({
      id: wid++,
      measured_at: iso(todayStart - d * DAY + 7 * 3600_000),
      weight_kg: r2(kg),
      notes: d === 42 ? 'After a rest week' : null,
      is_demo: false,
    });
  }
  weights.push({ id: wid, measured_at: iso(now - 5 * DAY), weight_kg: 90, notes: null, is_demo: true });

  const settings = { id: true, timezone: 'Asia/Dubai', time_format: '24h', max_session_minutes: 180, inactivity_timeout_minutes: 60, max_pause_minutes: 30 };
  return { exercises: [...exercises, run, plank], plans, sessions, wex, weights, settings, activeId, setId: () => setId++, savedPlans: [], loggedWorkouts: [] };
}

function exerciseStatus(sets) {
  const done = sets.filter((s) => s.status === 'completed').length;
  const planned = sets.filter((s) => s.status === 'planned').length;
  if (planned === sets.length) return 'pending';
  if (planned > 0) return done > 0 ? 'in_progress' : 'in_progress';
  return done > 0 ? 'completed' : 'skipped';
}

const isCardio = (x) => x.we.exercise.kind === 'cardio';

function views(state, now) {
  for (const we of state.wex) we.status = exerciseStatus(we.sets);
  const byId = new Map(state.exercises.map((e) => [e.id, e]));
  const setLog = [];
  const overview = state.sessions.map((s) => {
    const list = state.wex.filter((w) => w.session_id === s.id);
    const sets = list.flatMap((w) => w.sets.map((x) => ({ ...x, we: w })));
    const done = sets.filter((x) => x.status === 'completed');
    for (const x of sets) {
      const e = byId.get(x.we.exercise.id);
      const vol = x.status === 'completed' && e.kind === 'strength' && !e.is_bodyweight ? r2(x.weight_kg * x.reps) : null;
      const e1 =
        x.status !== 'completed' || e.kind !== 'strength' || e.is_bodyweight || x.weight_kg <= 0 || x.reps > 12
          ? null
          : x.reps === 1
            ? x.weight_kg
            : Math.round(x.weight_kg * (1 + x.reps / 30) * 10) / 10;
      setLog.push({
        set_id: x.id,
        session_id: s.id,
        session_title: s.title,
        session_status: s.status,
        session_date: dubaiDate(Date.parse(s.started_at)),
        session_started_at: s.started_at,
        workout_plan_id: s.workout_plan_id,
        workout_exercise_id: x.we.id,
        exercise_id: e.id,
        exercise_name: e.name,
        primary_muscle: e.primary_muscle,
        equipment: e.equipment,
        is_bodyweight: e.is_bodyweight,
        exercise_kind: e.kind,
        exercise_position: x.we.position,
        exercise_status: x.we.status,
        set_number: x.set_number,
        status: x.status,
        weight_kg: x.weight_kg,
        reps: x.reps,
        duration_seconds: x.duration_seconds,
        distance_km: x.distance_km,
        performed_at: x.performed_at,
        notes: null,
        volume_kg: vol,
        estimated_1rm_kg: e1,
        // The speed entered, or else the distance divided by the time; only for a done set.
        speed_kmh:
          x.status !== 'completed'
            ? null
            : (x.speed_kmh ?? (x.duration_seconds > 0 && x.distance_km > 0 ? Math.round(((x.distance_km * 3600) / x.duration_seconds) * 10) / 10 : null)),
        incline_percent: x.incline_percent,
        entered_speed_kmh: x.speed_kmh,
        is_demo: s.is_demo,
      });
    }
    const open = s.status === 'in_progress' || s.status === 'paused';
    const start = Date.parse(s.started_at);
    const end = open ? now : Date.parse(s.ended_at);
    const pausedNow = s.status === 'paused' ? (now - Date.parse(s.paused_at)) / 1000 : 0;
    let expires_at = null;
    let expiry_reason = s.expiry_reason;
    if (open) {
      const midnight = Date.parse(`${dubaiDate(start)}T00:00:00+04:00`) + DAY;
      const options =
        s.status === 'paused'
          ? [
              [Date.parse(s.paused_at) + 30 * MIN, 'pause'],
              [start + 180 * MIN, 'max_duration'],
              [midnight, 'midnight'],
            ]
          : [
              [Date.parse(s.last_activity_at) + 60 * MIN, 'inactivity'],
              [start + 180 * MIN, 'max_duration'],
              [midnight, 'midnight'],
            ];
      options.sort((a, b) => a[0] - b[0]);
      [expires_at, expiry_reason] = [iso(options[0][0]), options[0][1]];
    }
    return {
      id: s.id,
      title: s.title,
      status: s.status,
      workout_plan_id: s.workout_plan_id,
      is_demo: s.is_demo,
      notes: s.notes,
      started_at: s.started_at,
      started_on: dubaiDate(start),
      ended_at: open ? null : s.ended_at,
      last_activity_at: s.last_activity_at,
      paused_at: s.paused_at,
      accumulated_pause_seconds: s.accumulated_pause_seconds,
      active_seconds: Math.max(0, Math.round((end - start) / 1000 - s.accumulated_pause_seconds - pausedNow)),
      expires_at,
      expiry_reason,
      server_now: iso(now),
      exercise_count: list.length,
      completed_exercises: list.filter((w) => w.status === 'completed').length,
      skipped_exercises: list.filter((w) => w.status === 'skipped').length,
      // A block of cardio is not a set: it has counts of its own (UI-28).
      completed_sets: done.filter((x) => !isCardio(x)).length,
      skipped_sets: sets.filter((x) => x.status === 'skipped' && !isCardio(x)).length,
      remaining_sets: sets.filter((x) => x.status === 'planned' && !isCardio(x)).length,
      total_reps: done.reduce((t, x) => t + (x.reps ?? 0), 0),
      volume_kg: r2(done.filter((x) => x.we.exercise.kind === 'strength' && !x.we.exercise.is_bodyweight).reduce((t, x) => t + x.weight_kg * x.reps, 0)),
      timed_seconds: done.reduce((t, x) => t + (x.duration_seconds ?? 0), 0),
      distance_km: Math.round(done.reduce((t, x) => t + (x.distance_km ?? 0), 0) * 1000) / 1000,
      completed_cardio: done.filter(isCardio).length,
      skipped_cardio: sets.filter((x) => x.status === 'skipped' && isCardio(x)).length,
      remaining_cardio: sets.filter((x) => x.status === 'planned' && isCardio(x)).length,
      logged_afterwards: s.logged_afterwards ?? false,
    };
  });
  const real = overview.filter((o) => !o.is_demo);
  const planOverview = state.plans.map((p) => {
    const ss = real.filter((o) => o.workout_plan_id === p.id);
    const cardio = p.items.filter((i) => byId.get(i.exercise_id)?.kind === 'cardio');
    return {
      id: p.id,
      name: p.name,
      notes: p.notes,
      is_active: p.is_active,
      created_at: p.created_at,
      exercise_count: p.items.length,
      // Cardio is counted by its time, not as sets.
      planned_set_count: p.items.filter((i) => !cardio.includes(i)).reduce((t, i) => t + i.planned_sets, 0),
      cardio_count: cardio.length,
      planned_cardio_seconds: cardio.reduce((t, i) => t + (i.target_duration_seconds ?? 0), 0),
      session_count: ss.length,
      last_started_at:
        ss
          .map((o) => o.started_at)
          .sort()
          .at(-1) ?? null,
      has_history: ss.length > 0,
    };
  });
  const catalog = state.exercises.map((e) => {
    const logs = setLog.filter((l) => l.exercise_id === e.id && l.status === 'completed' && !l.is_demo);
    return {
      id: e.id,
      name: e.name,
      primary_muscle: e.primary_muscle,
      equipment: e.equipment,
      notes: null,
      is_active: true,
      is_bodyweight: e.is_bodyweight,
      kind: e.kind,
      created_at: iso(now - 100 * DAY),
      plan_count: state.plans.filter((p) => p.items.some((i) => i.exercise_id === e.id)).length,
      history_count: new Set(logs.map((l) => l.session_id)).size,
      last_performed_at:
        logs
          .map((l) => l.performed_at)
          .sort()
          .at(-1) ?? null,
    };
  });
  catalog.push({
    id: 7,
    name: 'Face Pull',
    primary_muscle: 'Rear delts',
    equipment: 'Cable machine',
    notes: null,
    is_active: false,
    is_bodyweight: false,
    kind: 'strength',
    created_at: iso(now - 90 * DAY),
    plan_count: 0,
    history_count: 0,
    last_performed_at: null,
  });
  // Each plan's exercises in order, with the exercise embedded as PostgREST would (exercise:exercises(...)).
  const planItems = state.plans.flatMap((p) =>
    p.items.map((i) => {
      const e = byId.get(i.exercise_id);
      return {
        workout_plan_id: p.id,
        position: i.position,
        planned_sets: i.planned_sets,
        target_duration_seconds: i.target_duration_seconds ?? null,
        target_speed_kmh: i.target_speed_kmh ?? null,
        target_incline_percent: i.target_incline_percent ?? null,
        exercise: e ? { id: e.id, name: e.name, kind: e.kind, primary_muscle: e.primary_muscle } : null,
      };
    }),
  );
  return {
    workout_session_overview: overview,
    workout_set_log: setLog,
    workout_plan_overview: planOverview,
    workout_plan_exercises: planItems,
    exercise_catalog: catalog,
    workout_exercises: state.wex,
    workout_plans: state.plans,
    body_weight: state.weights,
    tracker_settings: [state.settings],
  };
}

function parseValue(v) {
  if (v === 'null') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return v;
}
const cmp = (a, b) => (typeof a === 'number' && !Number.isNaN(Number(b)) ? a - Number(b) : String(a).localeCompare(String(b)));

function applyQuery(rows, params) {
  let out = rows;
  for (const [key, raw] of params) {
    if (['select', 'order', 'limit', 'offset'].includes(key)) continue;
    const dot = raw.indexOf('.');
    const op = raw.slice(0, dot);
    const val = raw.slice(dot + 1);
    out = out.filter((r) => {
      const v = r[key];
      switch (op) {
        case 'eq':
          return String(v) === String(parseValue(val)) || v === parseValue(val);
        case 'neq':
          return String(v) !== String(parseValue(val));
        case 'is':
          return val === 'null' ? v === null || v === undefined : v === parseValue(val);
        case 'in':
          return val
            .replace(/^\(|\)$/g, '')
            .split(',')
            .map((x) => x.replace(/^"|"$/g, ''))
            .includes(String(v));
        case 'gte':
          return v !== null && cmp(v, val) >= 0;
        case 'lte':
          return v !== null && cmp(v, val) <= 0;
        case 'gt':
          return v !== null && cmp(v, val) > 0;
        case 'lt':
          return v !== null && cmp(v, val) < 0;
        default:
          return true;
      }
    });
  }
  const order = params.get('order');
  if (order) {
    const keys = order.split(',').map((o) => o.split('.'));
    out = [...out].sort((a, b) => {
      for (const [k, dir] of keys) {
        if (a[k] === b[k]) continue;
        const c = a[k] === null ? 1 : b[k] === null ? -1 : cmp(a[k], b[k]);
        return dir === 'desc' ? -c : c;
      }
      return 0;
    });
  }
  const offset = Number(params.get('offset') ?? 0);
  const limit = params.get('limit');
  return out.slice(offset, limit ? offset + Number(limit) : undefined);
}

/** Installs the mock on a Playwright context. Returns the state, for tests that mutate it. */
export async function installMock(context, { project, now = Date.now(), state = createState(now) }) {
  await context.route(`${new URL(project).origin}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const json = (body, status = 200, headers = {}) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*', ...headers },
        body: body === undefined ? '' : JSON.stringify(body),
      });
    if (req.method() === 'OPTIONS')
      return route.fulfill({
        status: 204,
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
      });
    const t = Date.now();
    if (path.startsWith('/auth/v1/')) {
      if (path.endsWith('/user')) return json(fakeSession(t).user);
      if (path.endsWith('/logout')) return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      return json({ error: 'not mocked' }, 400);
    }
    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/').pop();
      const body = req.postDataJSON() ?? {};
      const s = state.sessions.find((x) => x.id === body.p_session_id);
      if (fn === 'is_tracker_owner') return json(true);
      if (fn === 'expire_stale_workout_sessions') return json(0);
      if (fn === 'pause_workout_session' && s) Object.assign(s, { status: 'paused', paused_at: new Date(t).toISOString() });
      if (fn === 'resume_workout_session' && s)
        Object.assign(s, {
          status: 'in_progress',
          accumulated_pause_seconds: s.accumulated_pause_seconds + Math.round((t - Date.parse(s.paused_at)) / 1000),
          paused_at: null,
          last_activity_at: new Date(t).toISOString(),
        });
      if (fn === 'complete_workout_session' && s) {
        for (const we of state.wex.filter((w) => w.session_id === s.id)) for (const x of we.sets) if (x.status === 'planned') x.status = 'skipped';
        Object.assign(s, { status: 'completed', ended_at: new Date(t).toISOString() });
      }
      if (fn === 'log_past_workout') {
        // The database's rules for time are not imitated, except that a logged workout has ended.
        if (Date.parse(body.p_ended_at) > t) return json({ code: 'P0001', message: 'Only a workout that has already ended can be logged' }, 400);
        state.loggedWorkouts.push(body);
        const id = Math.max(...state.sessions.map((x) => x.id)) + 1;
        const plan = state.plans.find((p) => p.id === body.p_plan_id);
        state.sessions.push({
          id,
          title: body.p_title?.trim() || plan?.name || 'Workout',
          status: 'completed',
          workout_plan_id: body.p_plan_id ?? null,
          is_demo: false,
          notes: body.p_notes?.trim() || null,
          started_at: new Date(body.p_started_at).toISOString(),
          ended_at: new Date(body.p_ended_at).toISOString(),
          last_activity_at: new Date(body.p_ended_at).toISOString(),
          paused_at: null,
          accumulated_pause_seconds: 0,
          expiry_reason: null,
          logged_afterwards: true,
        });
        let weId = Math.max(...state.wex.map((w) => w.id));
        body.p_exercises.forEach((item, i) => {
          const e = state.exercises.find((x) => x.id === item.exercise_id);
          state.wex.push({
            id: ++weId,
            session_id: id,
            position: i + 1,
            planned_sets: item.sets.length,
            status: 'pending',
            notes: null,
            target_duration_seconds: null,
            target_speed_kmh: null,
            target_incline_percent: null,
            exercise: { id: e.id, name: e.name, primary_muscle: e.primary_muscle, equipment: e.equipment, is_bodyweight: e.is_bodyweight, kind: e.kind },
            sets: item.sets.map((v, j) => ({
              id: state.setId(),
              set_number: j + 1,
              status: 'completed',
              weight_kg: v.weight_kg ?? null,
              reps: v.reps ?? null,
              duration_seconds: v.duration_seconds ?? null,
              distance_km: v.distance_km ?? null,
              speed_kmh: v.speed_kmh ?? null,
              incline_percent: v.incline_percent ?? null,
              performed_at: new Date(body.p_ended_at).toISOString(),
            })),
          });
        });
        return json(id);
      }
      if (fn === 'save_workout_plan') {
        // Kept as sent, for checks to read; the plan list then shows the saved plan.
        state.savedPlans.push(body);
        const plan = state.plans.find((p) => p.id === body.p_plan_id);
        const items = body.p_exercises.map((e, i) => ({ ...e, notes: e.notes || null, position: i + 1 }));
        if (plan) Object.assign(plan, { name: body.p_name, notes: body.p_notes || null, items });
        return json(plan?.id ?? null);
      }
      return json(null);
    }
    const table = path.replace('/rest/v1/', '');
    const v = views(state, t);
    if (req.method() === 'PATCH' && table === 'workout_sets') {
      const id = Number(url.searchParams.get('id')?.replace('eq.', ''));
      const patch = req.postDataJSON();
      for (const we of state.wex) {
        const x = we.sets.find((y) => y.id === id);
        if (!x) continue;
        Object.assign(x, patch);
        if (patch.status === 'completed') x.performed_at = new Date(t).toISOString();
        if (patch.status === 'planned' || patch.status === 'skipped')
          Object.assign(x, {
            weight_kg: null,
            reps: null,
            duration_seconds: null,
            distance_km: null,
            speed_kmh: null,
            incline_percent: null,
            performed_at: null,
          });
        const s = state.sessions.find((y) => y.id === we.session_id);
        s.last_activity_at = new Date(t).toISOString();
      }
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    }
    if (req.method() !== 'GET') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    const rows = v[table];
    if (!rows) return json({ message: `mock: unknown table ${table}` }, 404);
    const result = applyQuery(rows, url.searchParams);
    if ((req.headers()['accept'] ?? '').includes('vnd.pgrst.object')) {
      return result.length === 1 ? json(result[0]) : json({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }, 406);
    }
    return json(result, 200, { 'content-range': `0-${Math.max(0, result.length - 1)}/*` });
  });
  return state;
}
