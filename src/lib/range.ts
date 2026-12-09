import { presetRange, type DateRange, type ISODate, type RangePreset } from './dates';

export type RangeChoice = RangePreset | 'custom';

/** What a date-range control holds: a preset, or custom bounds. */
export interface RangeState {
  choice: RangeChoice;
  customFrom: ISODate;
  customTo: ISODate;
}

/** Concrete dates for a range control (swapped custom bounds are put in order). */
export function resolveRange(state: RangeState, today: ISODate): DateRange {
  if (state.choice !== 'custom') return presetRange(state.choice, today);
  const [from, to] = state.customFrom <= state.customTo ? [state.customFrom, state.customTo] : [state.customTo, state.customFrom];
  return { from, to };
}

/** "Last 90 days", "All time", "3 Nov 2026 to 8 Dec 2026" — for report headers. */
export function describeRange(state: RangeState, range: DateRange, formatDate: (d: ISODate) => string, presetLabel: (p: RangePreset) => string): string {
  if (state.choice === 'all') return 'All time';
  if (state.choice !== 'custom') return `Last ${presetLabel(state.choice)}`;
  return `${formatDate(range.from ?? range.to)} to ${formatDate(range.to)}`;
}
