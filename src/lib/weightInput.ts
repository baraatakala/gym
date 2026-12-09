export type WeightCheck = { ok: true; weightKg: number } | { ok: false; field: 'weight' | 'when'; error: string };

/**
 * Checks a body-weight reading before it is sent. The database enforces the same
 * rules (20–400 kg, numeric(6,2), not in the future); this gives a clear message first.
 */
export function validateWeight(weightText: string, measuredAt: Date, now: number): WeightCheck {
  const text = weightText.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(text)) return { ok: false, field: 'weight', error: 'Enter your weight in kg, for example 78.4.' };
  const weightKg = Number(text);
  if (weightKg < 20 || weightKg > 400) return { ok: false, field: 'weight', error: 'Enter a weight between 20 and 400 kg.' };
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return { ok: false, field: 'weight', error: 'Use at most two decimals.' };
  if (Number.isNaN(measuredAt.getTime())) return { ok: false, field: 'when', error: 'Enter the date and time of the reading.' };
  // A minute of grace for clocks that disagree slightly; the database rejects anything later.
  if (measuredAt.getTime() > now + 60_000) return { ok: false, field: 'when', error: 'The time can’t be in the future.' };
  return { ok: true, weightKg };
}
