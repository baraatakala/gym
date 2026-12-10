-- =============================================================================
-- ROLLBACK of 20261210200256_tidy_exercise_names_and_muscles
-- Data only: restores the previous names and muscles of the exercises that still
-- have exactly the tidied ones, and removes the added Bench Press note if it is
-- unchanged. Exercises edited since are left as they are. No schema change.
-- =============================================================================
update public.exercises e
set name = v.old_name,
    primary_muscle = v.old_muscle,
    notes = case when e.notes = v.added_note then null else e.notes end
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
where e.name = v.new_name
  and e.primary_muscle = v.new_muscle;
