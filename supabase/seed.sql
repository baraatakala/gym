-- =============================================================================
-- Seed for LOCAL / CI databases only (`supabase db reset`, PGlite tests).
-- Mirrors the real catalogue in production: 6 exercises + the Back + Biceps plan.
-- Demonstration workouts / body-weight readings are intentionally NOT seeded.
-- Idempotent: safe to run twice.
-- =============================================================================
insert into public.exercises (name, primary_muscle, equipment, notes, is_bodyweight) values
  ('Lat Pulldown', 'Latissimus dorsi', 'Cable machine', 'Vertical pulling movement; target the lats', false),
  ('Seated Cable Row', 'Upper back', 'Cable machine', 'Horizontal pulling movement; target the mid-back', false),
  ('Chest-Supported Horizontal Row Machine', 'Upper back', 'Chest-supported row machine', 'Horizontal row with chest support', false),
  ('45-Degree Back Extension (Roman Chair)', 'Erector spinae', '45-degree Roman chair', 'Hip-hinge/back extension movement; keep the movement controlled', true),
  ('Barbell Curl', 'Biceps brachii', 'Barbell', 'Standing barbell elbow flexion', false),
  ('Seated Biceps Curl', 'Biceps brachii', null, 'Equipment not specified; confirm whether this is a curl machine or seated dumbbell curl', false)
on conflict do nothing;

insert into public.workout_plans (name, notes) values
  ('Back + Biceps', 'Reusable back + biceps plan. Three planned sets per exercise. Workout weights and reps are entered when training.')
on conflict do nothing;

insert into public.workout_plan_exercises (workout_plan_id, exercise_id, "position", planned_sets)
select p.id, e.id, v.pos, 3
from (values
  ('Lat Pulldown', 1),
  ('Seated Cable Row', 2),
  ('Chest-Supported Horizontal Row Machine', 3),
  ('45-Degree Back Extension (Roman Chair)', 4),
  ('Barbell Curl', 5),
  ('Seated Biceps Curl', 6)
) as v(name, pos)
join public.exercises e on e.name = v.name
join public.workout_plans p on p.name = 'Back + Biceps'
on conflict do nothing;
