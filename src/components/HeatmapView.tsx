import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Flame, Layers, Sliders, Sparkles, Video } from 'lucide-react';
import type { DetectionResult } from '../types/crowd';

interface HeatmapViewProps {
  result: DetectionResult | null;
  onLoadSampleTelemetry: () => void;
  onGoToDetect: () => void;
}

/**
 * Maps normalized intensity t in [0, 1] to RGBA matching the thermal/density
 * spectrum from the reference heatmap image:
 * transparent -> indigo/blue -> cyan -> emerald green -> yellow -> orange -> red
 */
function buildHeatmapPalette(): Uint8ClampedArray {
  const stops: Array<{ t: number; r: number; g: number; b: number; a: number }> = [
    { t: 0.0, r: 59, g: 76, b: 192, a: 0 },
    { t: 0.12, r: 68, g: 90, b: 220, a: 120 },
    { t: 0.28, r: 14, g: 165, b: 233, a: 175 },
    { t: 0.48, r: 34, g: 197, b: 94, a: 205 },
    { t: 0.68, r: 234, g: 179, b: 8, a: 225 },
    { t: 0.84, r: 249, g: 115, b: 22, a: 240 },
    { t: 1.0, r: 220, g: 38, b: 38, a: 250 },
  ];

  const lut = new Uint8ClampedArray(256 * 4);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let lo = stops[0];
    let hi = stops[stops.length - 1];
    for (let s = 0; s < stops.length - 1; s++) {
      if (t >= stops[s].t && t <= stops[s + 1].t) {
        lo = stops[s];
        hi = stops[s + 1];
        break;
      }
    }
    const span = Math.max(1e-6, hi.t - lo.t);
    const k = (t - lo.t) / span;
    lut[i * 4] = Math.round(lo.r + (hi.r - lo.r) * k);
    lut[i * 4 + 1] = Math.round(lo.g + (hi.g - lo.g) * k);
    lut[i * 4 + 2] = Math.round(lo.b + (hi.b - lo.b) * k);
    lut[i * 4 + 3] = Math.round(lo.a + (hi.a - lo.a) * k);
  }
  return lut;
}

const HEATMAP_LUT = buildHeatmapPalette();

export const HeatmapView: React.FC<HeatmapViewProps> = ({
  result,
  onLoadSampleTelemetry,
  onGoToDetect,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [radiusPx, setRadiusPx] = useState<number>(48);
  const [opacity, setOpacity] = useState<number>(0.78);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [frameIndex, setFrameIndex] = useState<number>(-1); // -1 = cumulative across all frames

  const telemetry = result?.frameTelemetry ?? [];

  const activeBoxes = useMemo(() => {
    if (telemetry.length === 0) return [];
    if (frameIndex >= 0 && frameIndex < telemetry.length) {
      return telemetry[frameIndex].boxes;
    }
    return telemetry.flatMap((f) => f.boxes);
  }, [telemetry, frameIndex]);

  // 3x3 spatial sector density counts
  const sectorStats = useMemo(() => {
    const grid = Array.from({ length: 9 }, () => 0);
    for (const b of activeBoxes) {
      const col = Math.min(2, Math.floor(b.fx * 3));
      const row = Math.min(2, Math.floor(b.fy * 3));
      grid[row * 3 + col]++;
    }
    const total = Math.max(1, activeBoxes.length);
    const labels = [
      'North-West',
      'North-Center',
      'North-East',
      'Mid-West',
      'Center Plaza',
      'Mid-East',
      'South-West',
      'South-Center',
      'South-East',
    ];
    return grid.map((count, idx) => ({
      label: labels[idx],
      count,
      pct: Math.round((count / total) * 100),
    }));
  }, [activeBoxes]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !result) return;

    const w = 640;
    const h = Math.max(240, Math.round((result.metadata.height / Math.max(1, result.metadata.width)) * 640));
    canvas.width = w;
    canvas.height = h;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const renderScene = (bgImg: HTMLImageElement | null) => {
      ctx.clearRect(0, 0, w, h);

      if (bgImg) {
        ctx.drawImage(bgImg, 0, 0, w, h);
      } else {
        ctx.fillStyle = '#EEF2F7';
        ctx.fillRect(0, 0, w, h);
      }

      // 1. Accumulate grayscale Gaussian kernel weights on offscreen canvas
      const heatCanvas = document.createElement('canvas');
      heatCanvas.width = w;
      heatCanvas.height = h;
      const hctx = heatCanvas.getContext('2d');
      if (hctx && activeBoxes.length > 0) {
        const pointAlpha = frameIndex >= 0 ? 0.42 : Math.max(0.08, Math.min(0.32, 2.8 / Math.sqrt(activeBoxes.length)));
        for (const box of activeBoxes) {
          const px = box.fx * w;
          const py = box.fy * h;
          const grad = hctx.createRadialGradient(px, py, 2, px, py, radiusPx);
          grad.addColorStop(0, `rgba(0, 0, 0, ${pointAlpha})`);
          grad.addColorStop(0.5, `rgba(0, 0, 0, ${pointAlpha * 0.45})`);
          grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          hctx.fillStyle = grad;
          hctx.beginPath();
          hctx.arc(px, py, radiusPx, 0, Math.PI * 2);
          hctx.fill();
        }

        const imgData = hctx.getImageData(0, 0, w, h);
        const data = imgData.data;

        // Normalize to max alpha present so hotspots stay vivid
        let maxAlpha = 1;
        for (let p = 3; p < data.length; p += 4) {
          if (data[p] > maxAlpha) maxAlpha = data[p];
        }

        for (let p = 0; p < data.length; p += 4) {
          const rawA = data[p + 3];
          if (rawA === 0) continue;
          const idx = Math.min(255, Math.round((rawA / maxAlpha) * 255));
          data[p] = HEATMAP_LUT[idx * 4];
          data[p + 1] = HEATMAP_LUT[idx * 4 + 1];
          data[p + 2] = HEATMAP_LUT[idx * 4 + 2];
          data[p + 3] = Math.round(HEATMAP_LUT[idx * 4 + 3] * opacity);
        }
        hctx.putImageData(imgData, 0, 0);
        ctx.drawImage(heatCanvas, 0, 0);
      }

      // 2. Optional 3x3 sector overlay grid
      if (showGrid) {
        ctx.strokeStyle = 'rgba(30, 37, 56, 0.25)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        for (let c = 1; c < 3; c++) {
          ctx.beginPath();
          ctx.moveTo((w * c) / 3, 0);
          ctx.lineTo((w * c) / 3, h);
          ctx.stroke();
        }
        for (let r = 1; r < 3; r++) {
          ctx.beginPath();
          ctx.moveTo(0, (h * r) / 3);
          ctx.lineTo(w, (h * r) / 3);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }
    };

    if (result.referenceFrameUrl) {
      const img = new Image();
      img.onload = () => renderScene(img);
      img.onerror = () => renderScene(null);
      img.src = result.referenceFrameUrl;
    } else {
      renderScene(null);
    }
  }, [result, activeBoxes, radiusPx, opacity, showGrid, frameIndex]);

  const handleDownloadHeatmap = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `crowd_heatmap_${result?.settings.cameraId || 'cam_01'}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  if (!result) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-[20px] font-semibold text-[#334155] tracking-tight">
            2. Crowd Density Heat Map
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            Spatial kernel-density crowd heat map and zone occupancy visualization.
          </p>
        </div>

        <div className="portal-card p-10 text-center max-w-xl mx-auto space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#F3F0FF] text-[#7C5DFA] flex items-center justify-center mx-auto">
            <Flame className="w-6 h-6" />
          </div>
          <h2 className="text-base font-semibold text-[#111827]">
            No analyzed video telemetry yet
          </h2>
          <p className="text-xs text-[#64748B] leading-relaxed">
            Run video analysis in <strong>1. Video Analyze &amp; Summary</strong> first, or load sample concourse detection telemetry to inspect the analyzed graph and spatial heat map right away.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onLoadSampleTelemetry}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#7C5DFA] hover:bg-[#6948EB] text-white cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Load Sample Heat Map Telemetry
            </button>
            <button
              type="button"
              onClick={onGoToDetect}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold border border-[#D5DCE8] bg-white hover:bg-[#F8FAFC] text-[#111827] cursor-pointer"
            >
              <Video className="w-3.5 h-3.5 text-[#0066CC]" />
              Go to Video Analyze
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-[#334155] tracking-tight">
            2. Crowd Density Heat Map
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            Spatial density hotspot visualization for{' '}
            <span className="font-mono text-[#111827]">{result.settings.cameraId}</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadHeatmap}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#7C5DFA] hover:bg-[#6948EB] text-white cursor-pointer self-start"
        >
          <Download className="w-3.5 h-3.5" />
          Export Heat Map PNG
        </button>
      </div>

      {/* Spatial Heat Map + Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 portal-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-semibold text-[#111827] flex items-center gap-2">
                <Flame className="w-4 h-4 text-[#EF4444]" />
                Spatial Crowd Density Heat Map
              </h2>
              <p className="text-xs text-[#64748B]">
                {frameIndex === -1
                  ? `Cumulative density across all ${telemetry.length} analyzed frames (${activeBoxes.length} person detections)`
                  : `Frame t = ${telemetry[frameIndex]?.videoTimeSec}s (${activeBoxes.length} people detected)`}
              </p>
            </div>

            {/* Color scale legend bar */}
            <div className="flex items-center gap-2 text-[11px] text-[#64748B]">
              <span>Low</span>
              <div
                className="w-28 h-2.5 rounded-full border border-[#E5E9F2]"
                style={{
                  background:
                    'linear-gradient(90deg, #3B4CC0 0%, #0EA5E9 28%, #22C55E 50%, #EAB308 72%, #F97316 86%, #DC2626 100%)',
                }}
              />
              <span className="font-semibold text-[#DC2626]">Hotspot</span>
            </div>
          </div>

          <div className="rounded-xl overflow-hidden border border-[#E5E9F2] bg-[#E8EDF5]">
            <canvas ref={canvasRef} className="w-full h-auto block" />
          </div>

          {/* Time Scrubber */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setFrameIndex(-1)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer shrink-0 ${
                frameIndex === -1
                  ? 'bg-[#7C5DFA] text-white border-[#7C5DFA]'
                  : 'bg-white text-[#475569] border-[#D5DCE8]'
              }`}
            >
              Cumulative View
            </button>
            <div className="flex-1 flex items-center gap-3">
              <span className="text-xs text-[#64748B] shrink-0">Frame Scrubber:</span>
              <input
                type="range"
                min={0}
                max={Math.max(0, telemetry.length - 1)}
                value={frameIndex === -1 ? 0 : frameIndex}
                onChange={(e) => setFrameIndex(Number(e.target.value))}
                className="w-full accent-[#7C5DFA] cursor-pointer"
              />
              <span className="text-xs font-mono text-[#111827] w-16 text-right shrink-0">
                {frameIndex === -1
                  ? 'ALL'
                  : `${telemetry[frameIndex]?.videoTimeSec ?? 0}s`}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Controls & Zone Density Breakdown */}
        <div className="lg:col-span-4 space-y-5">
          <div className="portal-card p-5 space-y-4">
            <h3 className="text-[14px] font-semibold text-[#111827] flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#7C5DFA]" />
              Heat Map Controls
            </h3>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[#475569]">Kernel Radius</span>
                <span className="font-mono font-semibold text-[#7C5DFA]">{radiusPx}px</span>
              </div>
              <input
                type="range"
                min={20}
                max={85}
                value={radiusPx}
                onChange={(e) => setRadiusPx(Number(e.target.value))}
                className="w-full accent-[#7C5DFA] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[#475569]">Thermal Opacity</span>
                <span className="font-mono font-semibold text-[#7C5DFA]">
                  {Math.round(opacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.25}
                max={1}
                step={0.05}
                value={opacity}
                onChange={(e) => setOpacity(Number(e.target.value))}
                className="w-full accent-[#7C5DFA] cursor-pointer"
              />
            </div>

            <label className="flex items-center justify-between text-xs text-[#334155] pt-1 cursor-pointer">
              <span>Show 3×3 Sector Grid</span>
              <input
                type="checkbox"
                checked={showGrid}
                onChange={(e) => setShowGrid(e.target.checked)}
                className="accent-[#7C5DFA] w-4 h-4"
              />
            </label>
          </div>

          <div className="portal-card p-5 space-y-3">
            <h3 className="text-[14px] font-semibold text-[#111827] flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#0066CC]" />
              Zone Occupancy Distribution
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {sectorStats.map((sec) => (
                <div
                  key={sec.label}
                  className={`rounded-lg p-2.5 border text-center ${
                    sec.pct >= 25
                      ? 'bg-red-50 border-red-200'
                      : sec.pct >= 12
                      ? 'bg-amber-50 border-amber-200'
                      : 'bg-[#F8FAFC] border-[#E5E9F2]'
                  }`}
                >
                  <div className="text-[10px] font-medium text-[#64748B] truncate">
                    {sec.label}
                  </div>
                  <div className="text-sm font-bold font-mono text-[#111827] mt-0.5">
                    {sec.pct}%
                  </div>
                  <div className="text-[10px] font-mono text-[#475569]">{sec.count} hits</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
