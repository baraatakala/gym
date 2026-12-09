import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useWidth } from '@/hooks/useWidth';
import { axisFormatter, niceTicks } from '@/lib/scale';
import { ChartTooltip } from './ChartFrame';

export interface LinePoint {
  /** Time in ms: the x axis is a time scale, so gaps between sessions show as gaps. */
  x: number;
  /** Readout header, e.g. "Tue 8 Dec 2026". */
  title: string;
}

export interface LineSeries {
  key: string;
  name: string;
  /** CSS color for the mark only; text never wears it. */
  color: string;
  /** One value per point; null where the series has no value (the line breaks there). */
  values: ReadonlyArray<number | null>;
}

interface LineChartProps {
  points: readonly LinePoint[];
  series: readonly LineSeries[];
  formatValue: (value: number) => string;
  formatTick: (x: number) => string;
  label: string;
  /** Start the value axis at zero (amounts). Off for levels like body weight. */
  zeroBased?: boolean;
  height?: number;
}

const CHAR = 6.6;

export function LineChart({ points, series, formatValue, formatTick, label, zeroBased = false, height = 260 }: LineChartProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  let lo = all.length ? Math.min(...all) : 0;
  let hi = all.length ? Math.max(...all) : 1;
  if (zeroBased) lo = 0;
  if (hi === lo) [lo, hi] = [zeroBased ? 0 : lo - 1, hi + 1];
  const pad = (hi - lo) * 0.08;
  const ticks = niceTicks(zeroBased ? 0 : lo - pad, hi + pad, 4);
  const yMin = ticks[0] ?? 0;
  const yMax = ticks[ticks.length - 1] ?? 1;
  const tick = axisFormatter(ticks);

  // End labels: the last value of each series, dropped when two would collide.
  const lastOf = (s: LineSeries) => {
    for (let i = s.values.length - 1; i >= 0; i--) if (s.values[i] !== null && s.values[i] !== undefined) return { i, v: s.values[i]! };
    return null;
  };
  const ends = series.map((s) => ({ s, last: lastOf(s) })).filter((e) => e.last !== null) as Array<{ s: LineSeries; last: { i: number; v: number } }>;
  const endW = Math.max(0, ...ends.map((e) => formatValue(e.last.v).length)) * CHAR;

  const m = { top: 16, right: ends.length ? endW + 16 : 12, bottom: 28, left: Math.max(...ticks.map((t) => tick(t).length)) * CHAR + 12 };
  const plotW = Math.max(0, width - m.left - m.right);
  const plotH = height - m.top - m.bottom;
  const inset = 8; // keeps the first and last markers off the axis
  const xMin = points[0]?.x ?? 0;
  const xMax = points[points.length - 1]?.x ?? 0;
  const x = (t: number) => (xMax === xMin ? m.left + plotW / 2 : m.left + inset + ((t - xMin) / (xMax - xMin)) * (plotW - inset * 2));
  const y = (v: number) => m.top + plotH - ((v - yMin) / (yMax - yMin || 1)) * plotH;

  const labelled = new Set<string>();
  const endYs: number[] = [];
  for (const e of ends) {
    const ey = y(e.last.v);
    if (endYs.every((other) => Math.abs(other - ey) >= 15)) {
      labelled.add(e.s.key);
      endYs.push(ey);
    }
  }

  // Time ticks spaced evenly; first and last are pinned to the ends of the data.
  const tickCount = xMax === xMin ? 1 : Math.max(2, Math.min(6, Math.floor(plotW / 96)));
  const xTicks = Array.from({ length: tickCount }, (_, k) => (tickCount === 1 ? xMin : xMin + ((xMax - xMin) * k) / (tickCount - 1)));

  // A marker on every point only where they have room; otherwise just the end dot.
  const showMarkers = points.length > 0 && (plotW - inset * 2) / points.length >= 12;
  const lastIndex = points.length - 1;

  function nearest(px: number): number {
    let best = 0;
    for (let i = 1; i < points.length; i++) if (Math.abs(x(points[i]!.x) - px) < Math.abs(x(points[best]!.x) - px)) best = i;
    return best;
  }
  function onPointer(event: PointerEvent<SVGSVGElement>) {
    if (points.length === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setActive(nearest(event.clientX - rect.left));
  }
  function onKeyDown(event: KeyboardEvent) {
    if (points.length === 0) return;
    const current = active ?? lastIndex;
    const next = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: lastIndex }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(Math.min(lastIndex, Math.max(0, next)));
  }

  const activePoint = active !== null ? points[active] : undefined;

  return (
    <div>
      {series.length > 1 && (
        <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-[14px] text-ink-2" aria-label="Legend">
          {series.map((s) => (
            <li key={s.key} className="flex items-center gap-2">
              <svg width="18" height="8" aria-hidden>
                <line x1="1" x2="17" y1="4" y2="4" stroke={s.color} strokeWidth="2.5" strokeLinecap="round" />
                <circle cx="9" cy="4" r="3" fill={s.color} />
              </svg>
              {s.name}
            </li>
          ))}
        </ul>
      )}
      <div ref={ref} className="relative w-full select-none" style={{ height }}>
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`${label}. Use the arrow keys to read each point, or Show table for every value.`}
            tabIndex={0}
            className="block touch-pan-y overflow-visible rounded-md"
            onPointerMove={onPointer}
            onPointerDown={onPointer}
            onPointerLeave={() => setActive(null)}
            onKeyDown={onKeyDown}
            onFocus={() => setActive((a) => a ?? lastIndex)}
            onBlur={() => setActive(null)}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line x1={m.left} x2={m.left + plotW} y1={y(t)} y2={y(t)} stroke="var(--grid)" strokeWidth={1} shapeRendering="crispEdges" />
                <text x={m.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-ink-2 text-[12px] [font-variant-numeric:tabular-nums]">
                  {tick(t)}
                </text>
              </g>
            ))}
            {xTicks.map((t, k) => (
              <text
                key={k}
                x={x(t)}
                y={m.top + plotH + 19}
                textAnchor={tickCount === 1 ? 'middle' : k === 0 ? 'start' : k === tickCount - 1 ? 'end' : 'middle'}
                className="fill-ink-2 text-[12px]"
              >
                {formatTick(t)}
              </text>
            ))}
            {activePoint && (
              <line
                x1={x(activePoint.x)}
                x2={x(activePoint.x)}
                y1={m.top}
                y2={m.top + plotH}
                stroke="var(--axis)"
                strokeWidth={1}
                shapeRendering="crispEdges"
              />
            )}
            {series.map((s) => (
              <g key={s.key}>
                <path d={linePath(points, s.values, x, y)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                {s.values.map((v, i) => {
                  if (v === null) return null;
                  const isEnd = i === lastOf(s)?.i;
                  const isActive = i === active;
                  if (!showMarkers && !isEnd && !isActive) return null;
                  return (
                    <circle
                      key={i}
                      cx={x(points[i]!.x)}
                      cy={y(v)}
                      r={isActive ? 5.5 : 4}
                      fill={s.color}
                      stroke="var(--surface)"
                      strokeWidth={2}
                    />
                  );
                })}
              </g>
            ))}
            {ends
              .filter((e) => labelled.has(e.s.key))
              .map((e) => (
                <text
                  key={`end-${e.s.key}`}
                  x={x(points[e.last.i]!.x) + 10}
                  y={y(e.last.v)}
                  dy="0.32em"
                  className="fill-ink text-[12px] font-semibold"
                >
                  {formatValue(e.last.v)}
                </text>
              ))}
          </svg>
        )}
        {activePoint && active !== null && (
          <ChartTooltip x={x(activePoint.x)} width={width}>
            <ul className="flex flex-col gap-0.5">
              {series.map((s) => {
                const v = s.values[active];
                return (
                  <li key={s.key} className="flex items-center gap-2">
                    {series.length > 1 && (
                      <svg width="12" height="4" aria-hidden className="shrink-0">
                        <line x1="1" x2="11" y1="2" y2="2" stroke={s.color} strokeWidth="2.5" strokeLinecap="round" />
                      </svg>
                    )}
                    <span className="text-[16px] font-bold">{v === null || v === undefined ? '–' : formatValue(v)}</span>
                    {series.length > 1 && <span className="text-[13px] text-ink-2">{s.name}</span>}
                  </li>
                );
              })}
            </ul>
            <p className="mt-0.5 text-[13px] text-ink-2">{activePoint.title}</p>
          </ChartTooltip>
        )}
      </div>
    </div>
  );
}

/** Line segments through consecutive values; a null breaks the line. */
function linePath(points: readonly LinePoint[], values: ReadonlyArray<number | null>, x: (t: number) => number, y: (v: number) => number): string {
  let d = '';
  let pen = false;
  values.forEach((v, i) => {
    if (v === null || v === undefined) {
      pen = false;
      return;
    }
    d += `${pen ? 'L' : 'M'}${x(points[i]!.x).toFixed(1)},${y(v).toFixed(1)}`;
    pen = true;
  });
  return d;
}
