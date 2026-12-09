/** Axis helpers: clean tick values and one label style per axis. */

/** Rounds up to 1, 2, 2.5 or 5 × 10ⁿ so axis labels are clean numbers. */
export function niceCeiling(value: number): number {
  if (value <= 0) return 0;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) {
    if (value <= step * magnitude + 1e-9) return step * magnitude;
  }
  return 10 * magnitude;
}

/** Evenly spaced clean ticks covering [min, max] in about `count` intervals. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!(max > min)) return [min];
  const step = niceCeiling((max - min) / count);
  const start = Math.floor(min / step + 1e-9) * step;
  const ticks: number[] = [];
  for (let v = start; v < max + step - 1e-9; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return ticks;
}

const axisNumber = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

/** One style for the whole axis: full numbers, or compact (10K) once the axis reaches 10,000. */
export function axisFormatter(ticks: readonly number[]): (value: number) => string {
  const compact = ticks.some((t) => Math.abs(t) >= 10_000);
  return compact ? (v) => (v === 0 ? '0' : `${axisNumber.format(v / 1000)}K`) : (v) => axisNumber.format(v);
}
