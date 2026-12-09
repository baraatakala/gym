import { useState, type KeyboardEvent } from 'react';
import { useWidth } from '@/hooks/useWidth';
import { axisFormatter, niceTicks } from '@/lib/scale';
import { ChartTooltip } from './ChartFrame';

export interface Column {
  key: string;
  /** Short axis label, e.g. "3 Nov". */
  label: string;
  /** Full label for the readout, e.g. "Week of 3 Nov 2026". */
  title: string;
  value: number;
}

interface ColumnChartProps {
  data: readonly Column[];
  formatValue: (value: number) => string;
  /** Accessible name: what is plotted. */
  label: string;
  height?: number;
}

const CHAR = 6.6; // average width of a 12px axis character, for collision estimates

/** Path for a column: 4px rounded data-end at the top, square at the baseline. */
function columnPath(x: number, top: number, width: number, base: number): string {
  const h = base - top;
  const r = Math.min(4, width / 2, h);
  return `M${x},${base}V${top + r}A${r},${r} 0 0 1 ${x + r},${top}H${x + width - r}A${r},${r} 0 0 1 ${x + width},${top + r}V${base}Z`;
}

/** One series of columns over time. Every column is its own hover/focus target. */
export function ColumnChart({ data, formatValue, label, height = 240 }: ColumnChartProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const max = Math.max(0, ...data.map((d) => d.value));
  const ticks = max > 0 ? niceTicks(0, max, 4) : [0];
  const top = ticks[ticks.length - 1] || 1;
  const tick = axisFormatter(ticks);
  const m = { top: 24, right: 6, bottom: 28, left: Math.max(...ticks.map((t) => tick(t).length)) * CHAR + 12 };
  const plotW = Math.max(0, width - m.left - m.right);
  const plotH = height - m.top - m.bottom;
  const base = m.top + plotH;
  const slot = data.length ? plotW / data.length : 0;
  const barW = Math.max(1, Math.min(24, slot - 2));
  const y = (v: number) => base - (v / top) * plotH;
  const cx = (i: number) => m.left + slot * i + slot / 2;

  // Axis labels: every nth period, then a right-to-left pass that drops any label that would
  // collide or leave the chart. The newest period always keeps its label.
  const labelW = Math.max(0, ...data.map((d) => d.label.length)) * CHAR + 10;
  const every = slot > 0 ? Math.max(1, Math.ceil(labelW / slot)) : 1;
  const axisLabels: Array<{ i: number; x: number; anchor: 'start' | 'middle' | 'end' }> = [];
  let leftEdge = Infinity;
  for (let i = data.length - 1; i >= 0; i -= every) {
    const w = data[i]!.label.length * CHAR;
    let x = cx(i);
    let anchor: 'start' | 'middle' | 'end' = 'middle';
    if (x + w / 2 > width) [x, anchor] = [width, 'end'];
    else if (x - w / 2 < 0) [x, anchor] = [0, 'start'];
    const left = anchor === 'end' ? x - w : anchor === 'start' ? x : x - w / 2;
    const right = left + w;
    if (right + 8 > leftEdge) continue;
    axisLabels.push({ i, x, anchor });
    leftEdge = left;
  }

  // Direct labels, sparingly: the highest column and the newest one.
  const maxIndex = data.reduce((best, d, i) => (d.value > (data[best]?.value ?? -1) ? i : best), 0);
  const lastIndex = data.length - 1;
  const capLabels = new Set<number>();
  if (max > 0) capLabels.add(maxIndex);
  if (lastIndex >= 0 && (data[lastIndex]?.value ?? 0) > 0 && lastIndex !== maxIndex) {
    const room = Math.abs(cx(lastIndex) - cx(maxIndex));
    const need = (formatValue(data[lastIndex]!.value).length + formatValue(max).length) * CHAR * 0.5 + 12;
    if (room > need) capLabels.add(lastIndex);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (data.length === 0) return;
    const current = active ?? lastIndex;
    const next = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: lastIndex }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(Math.min(lastIndex, Math.max(0, next)));
  }

  const activeDatum = active !== null ? data[active] : undefined;

  return (
    <div ref={ref} className="relative w-full select-none" style={{ height }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`${label}. Use the arrow keys to read each period, or Show table for every value.`}
          tabIndex={0}
          className="block overflow-visible rounded-md"
          onKeyDown={onKeyDown}
          onFocus={() => setActive((a) => a ?? lastIndex)}
          onBlur={() => setActive(null)}
          onPointerLeave={() => setActive(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={m.left} x2={width - m.right} y1={y(t)} y2={y(t)} stroke="var(--grid)" strokeWidth={1} shapeRendering="crispEdges" />
              <text x={m.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-ink-2 text-[12px] [font-variant-numeric:tabular-nums]">
                {tick(t)}
              </text>
            </g>
          ))}
          {active !== null && <rect x={m.left + slot * active} y={m.top} width={slot} height={plotH} fill="var(--sunken)" />}
          {data.map((d, i) =>
            d.value > 0 ? <path key={d.key} d={columnPath(cx(i) - barW / 2, y(d.value), barW, base)} fill="var(--series-1)" /> : null,
          )}
          <line x1={m.left} x2={width - m.right} y1={base} y2={base} stroke="var(--axis)" strokeWidth={1} shapeRendering="crispEdges" />
          {axisLabels.map(({ i, x, anchor }) => (
            <text key={`x-${data[i]!.key}`} x={x} y={base + 18} textAnchor={anchor} className="fill-ink-2 text-[12px]">
              {data[i]!.label}
            </text>
          ))}
          {[...capLabels].map((i) => {
            const d = data[i]!;
            const text = formatValue(d.value);
            const w = text.length * CHAR;
            const anchor = cx(i) - w / 2 < m.left ? 'start' : cx(i) + w / 2 > width ? 'end' : 'middle';
            const x = anchor === 'start' ? cx(i) - barW / 2 : anchor === 'end' ? cx(i) + barW / 2 : cx(i);
            return (
              <text key={`cap-${d.key}`} x={x} y={y(d.value) - 7} textAnchor={anchor} className="fill-ink text-[12px] font-semibold">
                {text}
              </text>
            );
          })}
          {/* Hit targets: the whole slot, plot and axis band, not just the painted column. */}
          {data.map((d, i) => (
            <rect
              key={`hit-${d.key}`}
              x={m.left + slot * i}
              y={0}
              width={slot}
              height={height}
              fill="transparent"
              onPointerEnter={() => setActive(i)}
              onPointerDown={() => setActive(i)}
            />
          ))}
        </svg>
      )}
      {activeDatum && active !== null && (
        <ChartTooltip x={cx(active)} width={width}>
          <p className="text-[16px] font-bold">{formatValue(activeDatum.value)}</p>
          <p className="text-[13px] text-ink-2">{activeDatum.title}</p>
        </ChartTooltip>
      )}
    </div>
  );
}
