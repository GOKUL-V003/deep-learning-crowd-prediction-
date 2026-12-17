import React, { useState } from 'react';
import type { ForecastResult } from '../types/crowd';

interface ForecastChartProps {
  result: ForecastResult;
}

interface ChartHoverPoint {
  kind: 'observed' | 'forecast';
  x: number;
  y: number;
  timeLabel: string;
  value: number;
  lower?: number;
  upper?: number;
}

export const ForecastChart: React.FC<ForecastChartProps> = ({ result }) => {
  const [hovered, setHovered] = useState<ChartHoverPoint | null>(null);

  const obs = result.observedSeries;
  const fc = result.forecastPoints;
  if (obs.length === 0 || fc.length === 0) return null;

  const width = 860;
  const height = 310;
  const pad = { top: 24, right: 24, bottom: 44, left: 50 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const minTs = obs[0].timestampMs;
  const maxTs = Math.max(minTs + 1000, fc[fc.length - 1].timestampMs);

  const allVals = [
    ...obs.map((o) => o.value),
    ...fc.map((f) => f.rawUpper),
    ...fc.map((f) => f.rawPredicted),
  ];
  const maxVal = Math.max(5, ...allVals);
  const yMax = Math.ceil(maxVal * 1.12);

  const xForTs = (ms: number) => pad.left + ((ms - minTs) / (maxTs - minTs)) * plotW;
  const yForVal = (v: number) => pad.top + plotH - (v / yMax) * plotH;

  const obsCoords = obs.map((o) => ({
    x: xForTs(o.timestampMs),
    y: yForVal(o.value),
    point: o,
  }));

  const fcCoords = fc.map((f) => ({
    x: xForTs(f.timestampMs),
    y: yForVal(f.rawPredicted),
    yLow: yForVal(f.rawLower),
    yHigh: yForVal(f.rawUpper),
    point: f,
  }));

  const lastObs = obsCoords[obsCoords.length - 1];

  const obsPath = obsCoords
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  // Bridge forecast dashed line cleanly from last observed point
  const fcLineCoords = [{ x: lastObs.x, y: lastObs.y }, ...fcCoords];
  const fcPath = fcLineCoords
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  // Confidence band polygon
  const bandTop = fcCoords.map((p) => `${p.x.toFixed(1)},${p.yHigh.toFixed(1)}`).join(' ');
  const bandBottom = [...fcCoords]
    .reverse()
    .map((p) => `${p.x.toFixed(1)},${p.yLow.toFixed(1)}`)
    .join(' ');
  const bandPoints = `${bandTop} ${bandBottom}`;

  const yTicks = 5;
  const yTickVals = Array.from({ length: yTicks + 1 }, (_, i) => Math.round((yMax * i) / yTicks));

  // 6 evenly spaced time ticks across [minTs, maxTs]
  const xTickTimes = Array.from({ length: 6 }, (_, i) => {
    const ms = minTs + ((maxTs - minTs) * i) / 5;
    const d = new Date(ms);
    const label = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return { x: xForTs(ms), label };
  });

  return (
    <div className="space-y-3">
      {/* Legend strip */}
      <div className="flex flex-wrap items-center gap-5 text-xs text-[#475569]">
        <div className="flex items-center gap-2">
          <span className="w-5 h-0.5 bg-[#0066CC] inline-block rounded-full" />
          <span className="font-medium">Observed ({obs.length} pts)</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-5 h-0 border-t-2 border-dashed border-[#7C5DFA] inline-block" />
          <span className="font-medium">Damped Holt Forecast ({fc.length} steps)</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-4 h-3 rounded-xs bg-[#7C5DFA]/20 border border-[#7C5DFA]/40 inline-block" />
          <span className="font-medium">Approx. 95% Range (±{result.modelInfo.band})</span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto select-none overflow-visible"
        role="img"
        aria-label="Crowd count forecast chart"
      >
        {/* Grid */}
        {yTickVals.map((val, idx) => {
          const y = yForVal(val);
          return (
            <g key={`${val}-${idx}`}>
              <line
                x1={pad.left}
                y1={y}
                x2={width - pad.right}
                y2={y}
                stroke="#E5E9F2"
                strokeDasharray="3 3"
              />
              <text
                x={pad.left - 10}
                y={y + 4}
                textAnchor="end"
                className="fill-[#64748B] text-[11px] font-mono"
              >
                {val}
              </text>
            </g>
          );
        })}

        {/* X Axis ticks */}
        {xTickTimes.map((tk, idx) => (
          <g key={idx}>
            <line
              x1={tk.x}
              y1={pad.top + plotH}
              x2={tk.x}
              y2={pad.top + plotH + 5}
              stroke="#CBD5E1"
            />
            <text
              x={tk.x}
              y={pad.top + plotH + 20}
              textAnchor="middle"
              className="fill-[#64748B] text-[11px] font-mono"
            >
              {tk.label}
            </text>
          </g>
        ))}

        {/* Axis labels */}
        <text
          x={pad.left + plotW / 2}
          y={height - 4}
          textAnchor="middle"
          className="fill-[#475569] text-[11px] font-medium"
        >
          Clock Time
        </text>
        <text
          x={14}
          y={pad.top + plotH / 2}
          textAnchor="middle"
          transform={`rotate(-90 14 ${pad.top + plotH / 2})`}
          className="fill-[#475569] text-[11px] font-medium"
        >
          People
        </text>

        {/* Forecast horizon vertical divider */}
        <line
          x1={lastObs.x}
          y1={pad.top}
          x2={lastObs.x}
          y2={pad.top + plotH}
          stroke="#CBD5E1"
          strokeDasharray="4 4"
        />
        <text
          x={lastObs.x + 6}
          y={pad.top + 12}
          className="fill-[#7C5DFA] text-[10px] font-semibold uppercase tracking-wider"
        >
          Forecast Start
        </text>

        {/* Shaded confidence band */}
        <polygon points={bandPoints} fill="#7C5DFA" fillOpacity="0.16" />

        {/* Observed line */}
        <path
          d={obsPath}
          fill="none"
          stroke="#0066CC"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />

        {/* Forecast dashed line */}
        <path
          d={fcPath}
          fill="none"
          stroke="#7C5DFA"
          strokeWidth="2.5"
          strokeDasharray="6 4"
          strokeLinejoin="round"
        />

        {/* Observed hit targets */}
        {obsCoords.map((o, idx) => (
          <g key={`obs-${idx}`}>
            <circle
              cx={o.x}
              cy={o.y}
              r={obsCoords.length > 50 ? 2 : 3.2}
              fill="#FFFFFF"
              stroke="#0066CC"
              strokeWidth="1.8"
            />
            <circle
              cx={o.x}
              cy={o.y}
              r={11}
              fill="transparent"
              className="cursor-pointer"
              onMouseEnter={() =>
                setHovered({
                  kind: 'observed',
                  x: o.x,
                  y: o.y,
                  timeLabel: o.point.datetime,
                  value: o.point.value,
                })
              }
              onMouseLeave={() => setHovered(null)}
            />
          </g>
        ))}

        {/* Forecast hit targets */}
        {fcCoords.map((f, idx) => (
          <g key={`fc-${idx}`}>
            <circle
              cx={f.x}
              cy={f.y}
              r={fcCoords.length > 60 ? 2 : 3.2}
              fill="#7C5DFA"
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
            <circle
              cx={f.x}
              cy={f.y}
              r={11}
              fill="transparent"
              className="cursor-pointer"
              onMouseEnter={() =>
                setHovered({
                  kind: 'forecast',
                  x: f.x,
                  y: f.y,
                  timeLabel: f.point.datetime,
                  value: f.point.predicted_person_count,
                  lower: f.point.lower_estimate,
                  upper: f.point.upper_estimate,
                })
              }
              onMouseLeave={() => setHovered(null)}
            />
          </g>
        ))}

        {/* Tooltip */}
        {hovered && (
          <g
            transform={`translate(${
              hovered.x > width - 205 ? hovered.x - 190 : hovered.x + 12
            }, ${Math.max(pad.top, hovered.y - 54)})`}
          >
            <rect width="178" height={hovered.kind === 'forecast' ? 66 : 48} rx="8" fill="#1E2538" fillOpacity="0.96" />
            <text x="10" y="17" className="fill-[#CBD5E1] text-[10px] font-mono">
              {hovered.timeLabel}
            </text>
            <text x="10" y="36" className="fill-white text-[12px] font-semibold">
              {hovered.kind === 'observed' ? 'Observed: ' : 'Predicted: '}
              {hovered.value} people
            </text>
            {hovered.kind === 'forecast' && (
              <text x="10" y="54" className="fill-[#C4B5FD] text-[10px] font-mono">
                Range: {hovered.lower} – {hovered.upper}
              </text>
            )}
          </g>
        )}
      </svg>
    </div>
  );
};
