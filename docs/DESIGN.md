# Design

"Chalk and iron": a cool, light page like a chalked gym floor, deep iron-blue ink, and one accent, plate yellow,
kept for "now": the set you are on and the workout that is running. Everything else stays quiet so numbers and the
next action stand out. The tokens live in `src/styles.css`; this page explains them.

## Principles

1. **The workout screen comes first.** It is used one-handed, between sets, often in bright light. Big targets
   (at least 44 px), big numbers, one obvious next action (Done).
2. **Yellow means now.** Only the current set, the running-workout bar and the Today panel use it.
3. **State is never colour alone.** Done, skipped, current and to-do sets each have an icon or shape and words
   ("Done at 18:02", "Skipped", "To do").
4. **No decoration that carries no information.** No gradients, no card grids, no motion except what answers a tap.
5. **Real data only.** No sample numbers in placeholders or empty states, no fabricated charts. Demo records are
   labelled wherever they appear.

## Colour tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `--page` | `#f4f6f8` | `#11161c` | Page background |
| `--surface` | `#ffffff` | `#1a2129` | Inputs, dialogs, raised areas |
| `--sunken` | `#e9edf1` | `#0d1116` | Segmented controls, chart hover band |
| `--ink` | `#17212b` | `#e7ecf1` | Text, primary buttons |
| `--ink-2` | `#4d5966` | `#a6b1bc` | Secondary text |
| `--ink-3` | `#5f6b77` | `#8d99a5` | Placeholders, tertiary text |
| `--line` / `--line-strong` | `#d9dfe5` / `#7c8894` | `#29323c` / `#6b7783` | Dividers / control borders |
| `--now` / `--now-soft` | `#ffc629` / `#fff4ce` | `#ffc629` / `#3b3216` | The current set, the running workout |
| `--done` / `--done-soft` | `#1b7a4b` / `#e3f3ea` | `#4cc38a` / `#15301f` | Completed sets |
| `--danger` / `--danger-soft` | `#b42f27` / `#fce6e4` | `#f26b61` / `#3b1b19` | Destructive actions, errors |
| `--warn` / `--warn-soft` | `#8a5600` / `#fff0d2` | `#f2b24c` / `#3a2c12` | Time running out, demo notices |
| `--series-1` / `--series-2` | `#257de0` / `#f47230` | `#338ced` / `#e76624` | Chart series, in this fixed order |
| `--grid` / `--axis` | `#e3e8ed` / `#aeb8c2` | `#242c35` / `#46515c` | Chart gridlines and axes |

Dark mode follows the operating system. Its values are chosen and checked separately, not inverted.

### Contrast (WCAG 2.2)

Every text and control pair was measured (light / dark):

| Pair | Ratio | Needed |
|---|---|---|
| ink on page | 15.04 / 15.29 | 4.5 |
| ink-2 on page | 6.60 / 8.34 | 4.5 |
| ink-3 on page | 5.03 / 6.26 | 4.5 |
| line-strong (control borders) on surface | 3.62 / 3.55 | 3 |
| now-ink on now | 10.37 / 10.37 | 4.5 |
| done on done-soft | 4.65 / 6.43 | 4.5 |
| danger on danger-soft | 5.21 / 5.20 | 4.5 |
| warn on warn-soft | 5.47 / 7.26 | 4.5 |
| series-1 on page | 3.81 / 5.29 | 3 |
| series-2 on page | **2.66** / 5.47 | 3 |

`--series-2` in light mode is below 3:1. The palette passes the colour-vision checks (blue and orange stay apart
for protanopia, deuteranopia and tritanopia), so the orange is kept, with relief: the line chart has a legend, a
direct label at the end of each line, a readout on hover or focus, and a table view. Do not use series colours for
text.

## Type

- **Archivo** (variable, self-hosted), one family for everything. Its width axis does the work:
  - `display` (width 68%, weight 800): page titles. The type is the decoration.
  - `num` (width 74%, weight 700, tabular figures): numbers people read mid-set: weights, reps, clocks.
  - Body text at width 100%, 15–16 px, line height 1.5.
- Sentence case everywhere. No all-caps labels.
- Numbers in tables use tabular figures so columns line up; a standalone stat uses proportional figures.

## Set states

| State | Mark | Words | Surface |
|---|---|---|---|
| Done | Green circle with a check | "60 kg × 12", "Done at 18:02" | Page |
| Skipped | Dashed circle with a slash | "Skipped" | Page, muted |
| Current | Yellow-bordered block with the inputs | "Set 2", "Filled from your last set", "Rest 1:30"; a stopwatch for a hold or a run | `--now-soft` |
| To do | Hollow numbered circle | "To do" | Page |

## Layout

- Phone first. Pages are capped at 64–72 rem wide (`max-w-5xl` / `max-w-6xl`), with a side navigation from the `lg`
  breakpoint and a bottom navigation below it.
- The live workout has no navigation chrome: a sticky header (back, title once scrolled, clock, Pause) and a sticky
  Finish bar.
- Filters sit in one row above the content they scope. On phones the secondary ones fold into "More filters (n)".

## Charts

Rules applied to every chart (`src/components/charts`):

- Columns at most 24 px wide with rounded data ends; lines 2 px; markers at least 8 px with a 2 px surface ring,
  drawn on every point only when points are at least 12 px apart.
- Hairline grid, one tick format per axis (0, 10K, 20K…). Bars start at zero; body weight does not.
- A legend only for two or more series; values are labelled selectively (the latest and the highest), never on
  every mark.
- Hover, touch and keyboard readouts: values first, then the period. Arrow keys move between points.
- Every chart has "Show table" with the same numbers. While new data loads, the previous chart dims instead of
  disappearing.

## Writing

- Plain verbs and the user's words: "Finish workout", "Skip set", "Keep training".
- An action keeps its name: the button "Log weight" leads to the toast "Logged 78.4 kg."
- Errors say what happened and what to do, without apologising: "Enter a weight between 20 and 400 kg."
- Empty states say what is missing and how to get it: "No active plans. Create a plan to start workouts with their
  exercises and sets ready."
