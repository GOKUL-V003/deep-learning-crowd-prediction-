import React, { useEffect, useMemo, useRef } from 'react';
import {
  Activity,
  AlertTriangle,
  Compass,
  Gauge,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
} from 'lucide-react';
import type { DetectionResult } from '../types/crowd';
import { analyzeMovementTelemetry } from '../lib/movementAnalyzer';

interface MovementViewProps {
  result: DetectionResult | null;
  onLoadSampleTelemetry: () => void;
  onGoToDetect: () => void;
}

export const MovementView: React.FC<MovementViewProps> = ({
  result,
  onLoadSampleTelemetry,
  onGoToDetect,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const summary = useMemo(
    () => analyzeMovementTelemetry(result?.frameTelemetry ?? []),
    [result],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !result) return;

    const w = 640;
    const h = Math.max(
      240,
      Math.round((result.metadata.height / Math.max(1, result.metadata.width)) * 640),
    );
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const drawFlow = (bgImg: HTMLImageElement | null) => {
      ctx.clearRect(0, 0, w, h);
      if (bgImg) {
        ctx.drawImage(bgImg, 0, 0, w, h);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.fillRect(0, 0, w, h);
      } else {
        ctx.fillStyle = '#EEF2F7';
        ctx.fillRect(0, 0, w, h);
      }

      // Draw motion vectors
      for (const vec of summary.vectors) {
        const x1 = vec.fromX * w;
        const y1 = vec.fromY * h;
        const x2 = vec.toX * w;
        const y2 = vec.toY * h;
        const isFast = vec.speedNormPerSec >= 0.08;

        ctx.strokeStyle = isFast ? '#EF4444' : '#0066CC';
        ctx.lineWidth = isFast ? 2.4 : 1.7;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        // Arrowhead
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const headLen = 6;
        ctx.fillStyle = isFast ? '#EF4444' : '#7C5DFA';
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
        ctx.closePath();
        ctx.fill();
      }
    };

    if (result.referenceFrameUrl) {
      const img = new Image();
      img.onload = () => drawFlow(img);
      img.onerror = () => drawFlow(null);
      img.src = result.referenceFrameUrl;
    } else {
      drawFlow(null);
    }
  }, [result, summary]);

  if (!result) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-[20px] font-semibold text-[#334155] tracking-tight">
            3. Movement Analysis &amp; Unsafe Behaviour
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            Frame-to-frame centroid flow vectors, crowd clustering, and rapid-surge anomaly flags.
          </p>
        </div>

        <div className="portal-card p-10 text-center max-w-xl mx-auto space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#F3F0FF] text-[#7C5DFA] flex items-center justify-center mx-auto">
            <Activity className="w-6 h-6" />
          </div>
          <h2 className="text-base font-semibold text-[#111827]">
            No frame telemetry loaded yet
          </h2>
          <p className="text-xs text-[#64748B] leading-relaxed">
            Analyze a video in <strong>1. Video Analyze &amp; Summary</strong> or load the sample concourse telemetry to inspect movement flow vectors and anomaly flags.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onLoadSampleTelemetry}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#7C5DFA] hover:bg-[#6948EB] text-white cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Load Sample Movement Telemetry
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
      <div>
        <h1 className="text-[20px] font-semibold text-[#334155] tracking-tight">
          3. Movement Analysis &amp; Unsafe Behaviour
        </h1>
        <p className="text-sm text-[#64748B] mt-0.5">
          Centroid flow tracking, spatial clustering, and anomaly screening for{' '}
          <span className="font-mono text-[#111827]">{result.settings.cameraId}</span>.
        </p>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="portal-card p-4">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Dominant Flow</span>
            <Compass className="w-4 h-4 text-[#7C5DFA]" />
          </div>
          <div className="text-lg font-bold text-[#111827] mt-1">
            {summary.dominantDirection}
          </div>
          <div className="text-[11px] font-mono text-[#64748B] mt-0.5">
            {summary.vectors.length} tracked vectors
          </div>
        </div>

        <div className="portal-card p-4">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Mean Crowd Speed</span>
            <Gauge className="w-4 h-4 text-[#0066CC]" />
          </div>
          <div className="text-lg font-bold font-mono text-[#0066CC] mt-1">
            {(summary.avgSpeedNormPerSec * 100).toFixed(2)}% / s
          </div>
          <div className="text-[11px] font-mono text-[#64748B] mt-0.5">
            Peak {(summary.peakSpeedNormPerSec * 100).toFixed(2)}% / s
          </div>
        </div>

        <div className="portal-card p-4">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Clustering Index</span>
            <Users className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-lg font-bold font-mono text-[#111827] mt-1">
            {summary.clusteringScore}%
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            {summary.clusteringScore >= 55 ? 'Tight bunching detected' : 'Normal spacing'}
          </div>
        </div>

        <div className="portal-card p-4">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Flow Turbulence</span>
            <Activity className="w-4 h-4 text-[#7C5DFA]" />
          </div>
          <div className="text-lg font-bold font-mono text-[#7C5DFA] mt-1">
            {summary.turbulenceIndex}%
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            {summary.turbulenceIndex >= 60 ? 'Multi-directional crossing' : 'Coherent stream'}
          </div>
        </div>
      </div>

      {/* Flow Map + Events Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 portal-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold text-[#111827]">
                Frame-to-Frame Flow Vector Overlay
              </h2>
              <p className="text-xs text-[#64748B]">
                Blue/violet arrows show standard pedestrian trajectories; red arrows highlight rapid movement spikes.
              </p>
            </div>
          </div>

          <div className="rounded-xl overflow-hidden border border-[#E5E9F2] bg-[#E8EDF5]">
            <canvas ref={canvasRef} className="w-full h-auto block" />
          </div>
        </div>

        <div className="lg:col-span-5 portal-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-[#111827] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              Unsafe Behaviour &amp; Anomaly Flags
            </h2>
            <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-full bg-[#F3F0FF] text-[#5B3FD9]">
              {summary.events.length} events
            </span>
          </div>

          {summary.events.length === 0 ? (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex items-start gap-3 text-xs text-emerald-800">
              <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
              <div>
                <div className="font-semibold">No abnormal crowding or rapid surges detected</div>
                <p className="mt-1 text-emerald-700">
                  Spatial clustering and displacement speeds remained within baseline thresholds throughout the sampled video.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
              {summary.events.map((ev) => (
                <div
                  key={ev.id}
                  className={`rounded-xl p-3.5 border text-xs ${
                    ev.severity === 'high'
                      ? 'bg-red-50/70 border-red-200'
                      : 'bg-amber-50/70 border-amber-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#111827]">{ev.type}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                        ev.severity === 'high'
                          ? 'bg-red-600 text-white'
                          : 'bg-amber-500 text-white'
                      }`}
                    >
                      {ev.severity}
                    </span>
                  </div>
                  <p className="text-[#475569] mt-1">{ev.description}</p>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono text-[#64748B]">
                    <span>t = {ev.videoTimeSec}s · {ev.datetime}</span>
                    <span>{ev.zoneLabel}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-lg bg-[#F8FAFC] border border-[#E5E9F2] p-3 text-[11px] text-[#475569] leading-relaxed">
            <strong className="text-[#111827]">Implementation Scope Note:</strong> These indicators detect dense spatial clustering, rapid crowd surges, and high-velocity scattering from box-centroid tracking. Supervised action recognition (e.g., falls/altercations) requires labelled behaviour training data (Section 8).
          </div>
        </div>
      </div>
    </div>
  );
};
