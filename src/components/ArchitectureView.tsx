import React from 'react';
import {
  AlertTriangle,
  Cpu,
  Database,
  Layers,
  Rocket,
  Terminal,
} from 'lucide-react';
import type { PythonBackendHealth } from '../lib/videoDetector';

interface ArchitectureViewProps {
  backendHealth: PythonBackendHealth;
}

export const ArchitectureView: React.FC<ArchitectureViewProps> = ({ backendHealth }) => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[20px] font-semibold text-[#334155] tracking-tight">
          Implementation Plan &amp; Technical Specifications
        </h1>
        <p className="text-sm text-[#64748B] mt-0.5">
          Architecture, CSV schemas, known limitations, future roadmap, and optional Python YOLO11 API server.
        </p>
      </div>

      {/* Core Concept & CSV Schemas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="portal-card p-5 space-y-3">
          <h2 className="text-[15px] font-semibold text-[#111827] flex items-center gap-2">
            <Database className="w-4 h-4 text-[#7C5DFA]" />
            Part A CSV Schema (7 Fields)
          </h2>
          <p className="text-xs text-[#64748B]">
            Each sampled timestamp produces one structured row. No images are retained, preserving privacy and keeping files lightweight.
          </p>
          <div className="overflow-x-auto border border-[#E5E9F2] rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E5E9F2]">
                <tr>
                  <th className="px-3 py-2 font-mono">Field</th>
                  <th className="px-3 py-2">Purpose</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {[
                  ['date', 'Real calendar date of the frame (YYYY-MM-DD)'],
                  ['time', 'Real clock time of the frame (HH:MM:SS)'],
                  ['datetime', 'Combined date and time used for chronological ordering'],
                  ['camera_id', 'Camera or view label so angles stay separated'],
                  ['video_time_sec', 'Position inside the source video in seconds'],
                  ['sampling_interval_sec', 'Interval used so differently sampled logs stay distinguishable'],
                  ['person_count', 'The primary count signal (person class only)'],
                ].map(([field, desc]) => (
                  <tr key={field}>
                    <td className="px-3 py-2 font-mono font-semibold text-[#7C5DFA]">{field}</td>
                    <td className="px-3 py-2 text-[#475569]">{desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="portal-card p-5 space-y-3">
          <h2 className="text-[15px] font-semibold text-[#111827] flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#0066CC]" />
            Sampling Volume Reference
          </h2>
          <p className="text-xs text-[#64748B]">
            Sampling by seconds instead of frame index ensures consistent logs across 24, 30, and 60 FPS cameras.
          </p>
          <div className="overflow-x-auto border border-[#E5E9F2] rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E5E9F2]">
                <tr>
                  <th className="px-3 py-2">Video length</th>
                  <th className="px-3 py-2">Interval</th>
                  <th className="px-3 py-2 text-right">Approx. frames analysed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] font-mono">
                <tr>
                  <td className="px-3 py-2">5 min</td>
                  <td className="px-3 py-2">1 s</td>
                  <td className="px-3 py-2 text-right font-semibold text-[#7C5DFA]">300</td>
                </tr>
                <tr>
                  <td className="px-3 py-2">5 min</td>
                  <td className="px-3 py-2">5 s</td>
                  <td className="px-3 py-2 text-right font-semibold text-[#7C5DFA]">60</td>
                </tr>
                <tr>
                  <td className="px-3 py-2">5 min</td>
                  <td className="px-3 py-2">30 s</td>
                  <td className="px-3 py-2 text-right font-semibold text-[#7C5DFA]">10</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="bg-[#F8FAFC] border border-[#E5E9F2] rounded-lg p-3 text-xs text-[#475569]">
            <strong className="text-[#111827]">Forecasting Requirement:</strong> At least{' '}
            <span className="font-mono font-semibold text-[#7C5DFA]">10</span> data points in the latest continuous recording (`gap &lt;= 3 × step`) are needed to fit Damped Holt Exponential Smoothing.
          </div>
        </div>
      </div>

      {/* Known Limitations & Future Extensions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="portal-card p-5 space-y-3">
          <h2 className="text-[15px] font-semibold text-[#111827] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            Known Limitations
          </h2>
          <ul className="space-y-2.5 text-xs text-[#475569]">
            <li>
              <strong className="text-[#111827]">Undercounting in dense crowds:</strong> Heavily overlapped or partially occluded individuals may be missed by object detectors.
            </li>
            <li>
              <strong className="text-[#111827]">Camera view sensitivity:</strong> Wide drone footage and close CCTV angles produce different counts; never mix views under the same <code className="font-mono">camera_id</code>.
            </li>
            <li>
              <strong className="text-[#111827]">Clock-time accuracy:</strong> Entering an inaccurate <code className="font-mono">RECORDING_START</code> shifts all forecast timestamps.
            </li>
            <li>
              <strong className="text-[#111827]">Short-clip horizon:</strong> Disconnected short videos cannot capture daily or weekly seasonality; damped Holt is built for minutes ahead.
            </li>
            <li>
              <strong className="text-[#111827]">Count ≠ safety:</strong> Person counts do not capture crowd flow speed, bottlenecks, or unsafe behaviour.
            </li>
          </ul>
        </div>

        <div className="portal-card p-5 space-y-3">
          <h2 className="text-[15px] font-semibold text-[#111827] flex items-center gap-2">
            <Rocket className="w-4 h-4 text-[#7C5DFA]" />
            Planned Future Extensions
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {[
              ['1. Threshold Alert', 'Pop-up warning when count exceeds a configured safety limit'],
              ['2. Seasonal Models', 'Time-of-day & day-of-week forecasting once multi-day logs exist'],
              ['3. Anomaly Detection', 'Flag unusual spikes vs. normal counts for that camera & hour'],
              ['4. Crowd Density', 'Convert counts to people/m² using per-camera area calibration'],
              ['5. Multi-Frame Tracking', 'Track individuals across frames for flow & speed metrics'],
              ['6. Behaviour & Venue Layer', 'Supervised unsafe-behaviour models and venue risk zones'],
            ].map(([title, desc]) => (
              <div
                key={title}
                className="bg-[#F8FAFC] border border-[#E5E9F2] rounded-lg p-3"
              >
                <div className="font-semibold text-[#111827]">{title}</div>
                <div className="text-[#64748B] mt-0.5 leading-snug">{desc}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Optional Native Python YOLO11 Backend Card */}
      <div className="portal-card p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <h2 className="text-[15px] font-semibold text-[#111827] flex items-center gap-2">
            <Terminal className="w-4 h-4 text-[#1E2538]" />
            Optional Native Python YOLO11 Backend (`backend/main.py`)
          </h2>
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border ${
              backendHealth.available
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-[#F8FAFC] text-[#64748B] border-[#E5E9F2]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            {backendHealth.available ? 'Connected on :8000' : 'Not running (Browser Engine active)'}
          </span>
        </div>
        <p className="text-xs text-[#64748B]">
          The web app runs out of the box in your browser with TensorFlow.js person detection and TypeScript Damped Holt smoothing. If you have Python 3.10+ and want native Ultralytics <code className="font-mono">yolo11n/s/m/l.pt</code> + OpenCV AVI decoding, start the included FastAPI service:
        </p>
        <pre className="bg-[#1E2538] text-[#E2E8F0] rounded-lg p-4 text-xs font-mono overflow-x-auto leading-relaxed">
{`cd backend
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000`}
        </pre>
      </div>
    </div>
  );
};
