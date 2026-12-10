-- =============================================================================
-- 20261210200256_tidy_exercise_names_and_muscles
-- -----------------------------------------------------------------------------
-- Data only (UI-23), approved by the owner on 2026-12-10. No schema change.
-- The exercise library had names typed in a hurry ("hack squat", "Seated Calf
-- Raise Machine.") and free-text muscles that split one group into several
-- ("quads" and "quadriceps", "Shoulder", "tricep"), so Progress → "Sets by
-- muscle" counted the same muscle in different rows. This migration:
--   * capitalises 6 names and removes a final full stop;
--   * maps every muscle to one standard group (the list the exercise form now
--     suggests: src/lib/exerciseText.ts);
--   * keeps the detail of "chest , front shoulders,and triceps" as a note on
--     Bench Press, which had none.
-- Only the exercises table changes. Sets and workouts keep their exercise ids,
-- so history shows the new names. Each row is matched by its exact current name
-- and muscle: a renamed or edited exercise, or any other database, is untouched.
-- Rollback: supabase/rollbacks/20261210200256_tidy_exercise_names_and_muscles.down.sql
-- =============================================================================
update public.exercises e
set name = v.new_name,
    primary_muscle = v.new_muscle,
    notes = coalesce(e.notes, v.added_note)
from (values
  ('Lat Pulldown', 'Latissimus dorsi', 'Lat Pulldown', 'Back', null),
  ('Seated Cable Row', 'Upper back', 'Seated Cable Row', 'Back', null),
  ('Chest-Supported Horizontal Row Machine', 'Upper back', 'Chest-Supported Horizontal Row Machine', 'Back', null),
  ('45-Degree Back Extension (Roman Chair)', 'Erector spinae', '45-Degree Back Extension (Roman Chair)', 'Lower back', null),
  ('Barbell Curl', 'Biceps brachii', 'Barbell Curl', 'Biceps', null),
  ('Seated Biceps Curl', 'Biceps brachii', 'Seated Biceps Curl', 'Biceps', null),
  ('Leg Extension', 'quads', 'Leg Extension', 'Quadriceps', null),
  ('hack squat', 'quadriceps', 'Hack Squat', 'Quadriceps', null),
  ('Hamstring Curl', 'Hamstring', 'Hamstring Curl', 'Hamstrings', null),
  ('Seated Calf Raise Machine.', 'calf', 'Seated Calf Raise Machine', 'Calves', null),
  ('bench press', 'chest , front shoulders,and triceps', 'Bench Press', 'Chest', 'Also works the front shoulders and triceps.'),
  ('Pec Deck', 'pectoralis major', 'Pec Deck', 'Chest', null),
  ('incline bench press', 'upper chest', 'Incline Bench Press', 'Chest', null),
  ('Dumbbell Tricep Extension', 'tricep', 'Dumbbell Tricep Extension', 'Triceps', null),
  ('Cable Rope Pushdowns', 'tricep', 'Cable Rope Pushdowns', 'Triceps', null),
  ('Chest Press', 'chest', 'Chest Press', 'Chest', null),
  ('horizontal grip Machine Shoulder Press', 'Shoulder', 'Horizontal Grip Machine Shoulder Press', 'Shoulders', null),
  ('vertical grip Machine Shoulder Press', 'Shoulder', 'Vertical Grip Machine Shoulder Press', 'Shoulders', null),
  ('Dumbbell Lateral Raise', 'Shoulder', 'Dumbbell Lateral Raise', 'Shoulders', null),
  ('Dumbbell Front Raise', 'Shoulder', 'Dumbbell Front Raise', 'Shoulders', null),
  ('Reverse Pec Deck Fly', 'Shoulder', 'Reverse Pec Deck Fly', 'Shoulders', null),
  ('Dumbbell Shrugs', 'Shoulder', 'Dumbbell Shrugs', 'Shoulders', null)
) as v(old_name, old_muscle, new_name, new_muscle, added_note)
where e.name = v.old_name
  and e.primary_muscle = v.old_muscle;
