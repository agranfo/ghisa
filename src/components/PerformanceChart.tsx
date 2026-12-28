import { useState } from 'react';
import type { PerformanceChartPoint } from '../utils/charts';
import { formatDateIT } from '../utils/dates';
import { formatKg } from '../utils/weights';

interface PerformanceChartProps {
  points: PerformanceChartPoint[];
  unit?: string;
  height?: number;
  emptyText?: string;
  ariaLabel: string;
}

export function PerformanceChart({
  points,
  unit = 'kg',
  height = 148,
  emptyText = 'Inserisci almeno 2 rilevazioni per vedere il grafico.',
  ariaLabel,
}: PerformanceChartProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  if (points.length < 2) {
    return (
      <div className="rounded-lg border border-dashed border-[var(--border)] px-3 py-4 text-center text-xs text-[var(--fg-muted)]">
        {emptyText}
      </div>
    );
  }

  const activeIdx =
    selectedIdx !== null && selectedIdx < points.length ? selectedIdx : null;
  const activePoint = activeIdx !== null ? points[activeIdx] : null;

  const values = points.map((p) => p.value);
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const delta = rawMax - rawMin;
  const pad = delta === 0 ? Math.max(2.5, rawMax * 0.05) : delta * 0.18;
  const yMin = Math.max(0, rawMin - pad);
  const yMax = rawMax + pad;
  const yRange = yMax - yMin || 1;

  const width = 320;
  const margin = { top: 12, right: 12, bottom: 20, left: 12 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const coords = points.map((p, i) => {
    const x = margin.left + (i / (points.length - 1)) * plotW;
    const y = margin.top + (1 - (p.value - yMin) / yRange) * plotH;
    return { x, y, point: p };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  const first = points[0];
  const last = points[points.length - 1];
  const diff = last.value - first.value;
  const diffLabel =
    diff === 0
      ? `= 0 ${unit}`
      : `${diff > 0 ? '+' : ''}${formatKg(diff)} ${unit}`;

  const gridYs = [margin.top, margin.top + plotH / 2, margin.top + plotH];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-[var(--fg-muted)] tabular-nums">
        {activePoint ? (
          <span className="font-medium text-[var(--fg)]">
            {formatDateIT(activePoint.date)} ·{' '}
            <strong className="font-semibold text-[var(--accent)]">
              {formatKg(activePoint.value)} {unit}
            </strong>
            {activePoint.label ? ` · ${activePoint.label}` : ''}
          </span>
        ) : (
          <span>
            Da <strong className="font-semibold text-[var(--fg)]">{formatKg(first.value)}</strong> a{' '}
            <strong className="font-semibold text-[var(--fg)]">{formatKg(last.value)} {unit}</strong>
          </span>
        )}
        <span
          className={`font-mono-num font-semibold ${
            diff > 0 ? 'text-[var(--done)]' : 'text-[var(--fg-muted)]'
          }`}
        >
          {diffLabel} · max {formatKg(rawMax)} {unit}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        role="img"
        aria-label={ariaLabel}
      >
        {gridYs.map((gy, idx) => (
          <line
            key={idx}
            x1={margin.left}
            x2={width - margin.right}
            y1={gy}
            y2={gy}
            stroke="var(--border)"
            strokeWidth={1}
            strokeDasharray={idx === 1 ? '3 3' : undefined}
          />
        ))}

        <path
          d={linePath}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {coords.map((c, i) => {
          const isSelected = activeIdx === i;
          const isLast = i === coords.length - 1;
          return (
            <g
              key={`${c.point.date}-${i}`}
              className="cursor-pointer"
              onClick={() => setSelectedIdx((prev) => (prev === i ? null : i))}
            >
              {/* Area touch ampia per smartphone */}
              <circle cx={c.x} cy={c.y} r={14} fill="transparent" />
              <circle
                cx={c.x}
                cy={c.y}
                r={isSelected ? 5.5 : isLast ? 4 : 3}
                fill={isSelected || isLast ? 'var(--accent)' : 'var(--surface)'}
                stroke="var(--accent)"
                strokeWidth={2}
              >
                <title>
                  {`${formatDateIT(c.point.date)}: ${formatKg(c.point.value)} ${unit}${
                    c.point.label ? ` (${c.point.label})` : ''
                  }`}
                </title>
              </circle>
            </g>
          );
        })}

        <text
          x={margin.left}
          y={height - 4}
          fill="var(--fg-subtle)"
          fontSize="10"
          className="tabular-nums"
        >
          {formatDateIT(first.date)}
        </text>
        <text
          x={width - margin.right}
          y={height - 4}
          textAnchor="end"
          fill="var(--fg-subtle)"
          fontSize="10"
          className="tabular-nums"
        >
          {formatDateIT(last.date)}
        </text>
      </svg>
    </div>
  );
}
