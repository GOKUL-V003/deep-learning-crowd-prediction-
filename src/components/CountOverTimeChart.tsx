import React, { useState } from 'react';
import type { CrowdCountRow } from '../types/crowd';

interface CountOverTimeChartProps {
  rows: CrowdCountRow[];
}

export const CountOverTimeChart: React.FC<CountOverTimeChartProps> = ({ rows }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (rows.length === 0) return null;

  const width = 820;
  const height = 270;
  const pad = { top: 20, right: 24, bottom: 42, left: 48 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxCount = Math.max(4, ...rows.map((r) => r.person_count));
  const yMax = Math.ceil(maxCount * 1.15);
  const minT = rows[0].video_time_sec;
  const maxT = Math.max(minT + 1, rows[rows.length - 1].video_time_sec);

  const xFor = (t: number, idx: number) =>
    rows.length === 1
      ? pad.left + plotW / 2
      : pad.left + ((t - minT) / (maxT - minT)) * plotW + (maxT === minT ? idx * 0 : 0);

  const yFor = (c: number) => pad.top + plotH - (c / yMax) * plotH;

  const points = rows.map((r, i) => ({
    x: xFor(r.video_time_sec, i),
    y: yFor(r.person_count),
    row: r,
  }));

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`
      : '';

  const yTicks = 5;
  const yTickValues = Array.from({ length: yTicks + 1 }, (_, i) =>
    Math.round((yMax * i) / yTicks),
  );

  const xTickCount = Math.min(6, rows.length);
  const xTickIndices = Array.from(
    new Set(
      Array.from({ length: xTickCount }, (_, i) =>
        xTickCount === 1 ? 0 : Math.round((i * (rows.length - 1)) / (xTickCount - 1)),
      ),
    ),
  );

  const activePoint = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto select-none overflow-visible"
        role="img"
        aria-label="Person count over time chart"
      >
        <defs>
          <linearGradient id="countAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0066CC" stopOpacity="0.20" />
            <stop offset="100%" stopColor="#0066CC" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines & Y ticks */}
        {yTickValues.map((val, idx) => {
          const y = yFor(val);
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

        {/* X axis ticks */}
        {xTickIndices.map((idx) => {
          const pt = points[idx];
          return (
            <g key={idx}>
              <line
                x1={pt.x}
                y1={pad.top + plotH}
                x2={pt.x}
                y2={pad.top + plotH + 5}
                stroke="#CBD5E1"
              />
              <text
                x={pt.x}
                y={pad.top + plotH + 20}
                textAnchor="middle"
                className="fill-[#64748B] text-[11px] font-mono"
              >
                {pt.row.video_time_sec}s
              </text>
            </g>
          );
        })}

        {/* Axis titles */}
        <text
          x={pad.left + plotW / 2}
          y={height - 4}
          textAnchor="middle"
          className="fill-[#475569] text-[11px] font-medium"
        >
          Video time (s)
        </text>
        <text
          x={14}
          y={pad.top + plotH / 2}
          textAnchor="middle"
          transform={`rotate(-90 14 ${pad.top + plotH / 2})`}
          className="fill-[#475569] text-[11px] font-medium"
        >
          People detected
        </text>

        {/* Area + Line */}
        {areaPath && <path d={areaPath} fill="url(#countAreaGrad)" />}
        <path
          d={linePath}
          fill="none"
          stroke="#0066CC"
          strokeWidth="2.4"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Vertical hover guide */}
        {activePoint && (
          <line
            x1={activePoint.x}
            y1={pad.top}
            x2={activePoint.x}
            y2={pad.top + plotH}
            stroke="#7C5DFA"
            strokeWidth="1.2"
            strokeDasharray="4 3"
          />
        )}

        {/* Data markers */}
        {points.map((p, idx) => {
          const isHovered = hoverIdx === idx;
          return (
            <g key={idx}>
              <circle
                cx={p.x}
                cy={p.y}
                r={isHovered ? 5.5 : rows.length > 45 ? 2.5 : 3.8}
                fill={isHovered ? '#7C5DFA' : '#FFFFFF'}
                stroke={isHovered ? '#FFFFFF' : '#0066CC'}
                strokeWidth="2"
              />
              {/* Wide invisible hit target */}
              <circle
                cx={p.x}
                cy={p.y}
                r={14}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            </g>
          );
        })}

        {/* Floating Tooltip inside SVG */}
        {activePoint && (
          <g
            transform={`translate(${
              activePoint.x > width - 190 ? activePoint.x - 168 : activePoint.x + 12
            }, ${Math.max(pad.top, activePoint.y - 46)})`}
          >
            <rect
              width="156"
              height="52"
              rx="8"
              fill="#1E2538"
              fillOpacity="0.95"
            />
            <text x="10" y="18" className="fill-[#CBD5E1] text-[10px] font-mono">
              t = {activePoint.row.video_time_sec}s · {activePoint.row.time}
            </text>
            <text x="10" y="38" className="fill-white text-[13px] font-semibold">
              {activePoint.row.person_count}{' '}
              {activePoint.row.person_count === 1 ? 'person' : 'people'}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
};
