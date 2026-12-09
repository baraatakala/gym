-- =============================================================================
-- 20261208182143_data_model_hardening
-- -----------------------------------------------------------------------------
-- Additive data-model fixes from the 2026-12-08 audit (docs/AUDIT_LEDGER.md):
--   AUD-16  explicit is_demo flag instead of free-text notes
--   AUD-15  session title snapshot (renaming a plan must not rewrite history)
--   AUD-17  plausibility limits for set weight/reps and body weight
--   AUD-11  plans referenced by history can no longer be deleted
--   AUD-18  bodyweight exercises flagged so their volume is not computed as tonnage
--   AUD-19  12h / 24h time display preference stored server-side (synced devices)
-- No data is deleted. Back-fills only touch rows already marked as demo data.
-- Rollback: supabase/rollbacks/20261208182143_data_model_hardening.down.sql
-- =============================================================================

-- 1. Demonstration-data flag (AUD-16) -----------------------------------------
alter table public.workout_sessions add column is_demo boolean not null default false;
alter table public.body_weight add column is_demo boolean not null default false;

comment on column public.workout_sessions.is_demo is
  'Illustrative demonstration workout. Never mixed into personal statistics; cannot be set by the app.';
comment on column public.body_weight.is_demo is
  'Illustrative demonstration reading. Excluded from personal statistics by default.';

-- The demo rows created on 2026-12-08 were marked only in their notes.
update public.workout_sessions set is_demo = true where notes like 'DEMO DATA ONLY%';
update public.body_weight set is_demo = true where notes like 'DEMO DATA ONLY%';

-- 2. Title snapshot (AUD-15) ---------------------------------------------------
alter table public.workout_sessions add column title text not null default 'Workout';
update public.workout_sessions s
set title = p.name
from public.workout_plans p
where p.id = s.workout_plan_id;
alter table public.workout_sessions
  add constraint workout_sessions_title_not_blank check (length(btrim(title)) > 0);

comment on column public.workout_sessions.title is
  'Workout name captured when the session started (plan name or a custom title).';

-- 3. Bodyweight exercises (AUD-18) -----------------------------------------------
alter table public.exercises add column is_bodyweight boolean not null default false;
comment on column public.exercises.is_bodyweight is
  'Bodyweight movement. workout_sets.weight_kg then means ADDED external load (0 = bodyweight only) and the set is excluded from tonnage/volume.';
update public.exercises
set is_bodyweight = true
where lower(btrim(name)) = lower('45-Degree Back Extension (Roman Chair)');

-- 4. Time display preference (AUD-19) --------------------------------------------
alter table public.tracker_settings
  add column time_format text not null default '24h'
  constraint tracker_settings_time_format_check check (time_format in ('12h', '24h'));
comment on column public.tracker_settings.time_format is
  'Display preference only. Timestamps are always stored as timestamptz.';

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;
revoke execute on function public.touch_updated_at() from public, anon;

create trigger tracker_settings_touch_updated_at
  before update on public.tracker_settings
  for each row execute function public.touch_updated_at();

-- 5. Plausibility limits (AUD-17) ------------------------------------------------
alter table public.workout_sets
  add constraint workout_sets_weight_max check (weight_kg is null or weight_kg <= 1000);
alter table public.workout_sets
  add constraint workout_sets_reps_max check (reps is null or reps <= 1000);
alter table public.body_weight
  add constraint body_weight_weight_range check (weight_kg >= 20 and weight_kg <= 400);

-- 6. Keep history linked to its plan (AUD-11) -------------------------------------
alter table public.workout_sessions drop constraint workout_sessions_workout_plan_id_fkey;
alter table public.workout_sessions
  add constraint workout_sessions_workout_plan_id_fkey
  foreign key (workout_plan_id) references public.workout_plans (id) on delete restrict;
