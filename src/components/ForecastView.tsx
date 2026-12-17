import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  GitBranch,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import type { ForecastResult, ParsedCsvDataset, RiskLevel } from '../types/crowd';
import {
  buildSampleCsvFiles,
  downloadCsvFile,
  parseAndMergeCsvFiles,
  serializeForecastCsv,
} from '../lib/csvUtils';
import { runDampedHoltForecast } from '../lib/holtForecaster';
import { ForecastChart } from './ForecastChart';

interface ForecastViewProps {
  dataset: ParsedCsvDataset | null;
  onDatasetChange: (dataset: ParsedCsvDataset | null) => void;
  forecastResult: ForecastResult | null;
  onForecastReady: (res: ForecastResult | null) => void;
  capacityThreshold: number;
  onCapacityChange: (val: number) => void;
}

export const ForecastView: React.FC<ForecastViewProps> = ({
  dataset,
  onDatasetChange,
  forecastResult,
  onForecastReady,
  capacityThreshold,
  onCapacityChange,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedCamera, setSelectedCamera] = useState<string>('cam_01');
  const [forecastMinutes, setForecastMinutes] = useState<number>(10);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sync camera selector when dataset updates
  useEffect(() => {
    if (dataset && dataset.cameras.length > 0) {
      if (!dataset.cameras.includes(selectedCamera)) {
        setSelectedCamera(dataset.cameras[0]);
      }
    }
  }, [dataset, selectedCamera]);

  const handleFilesSelected = async (fileList: FileList) => {
    setErrorMsg(null);
    try {
      const files = await Promise.all(
        Array.from(fileList).map(async (f) => ({
          name: f.name,
          content: await f.text(),
        })),
      );
      const parsed = parseAndMergeCsvFiles(files);
      onDatasetChange(parsed);
      const cam = parsed.cameras[0];
      setSelectedCamera(cam);
      try {
        const fc = runDampedHoltForecast(parsed.records, cam, forecastMinutes);
        onForecastReady(fc);
      } catch (err) {
        onForecastReady(null);
        setErrorMsg(err instanceof Error ? err.message : 'Forecast failed.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed parsing CSV file(s).');
    }
  };

  const handleLoadSample = () => {
    setErrorMsg(null);
    const sampleFiles = buildSampleCsvFiles();
    const parsed = parseAndMergeCsvFiles(sampleFiles);
    onDatasetChange(parsed);
    const cam = parsed.cameras[0];
    setSelectedCamera(cam);
    const fc = runDampedHoltForecast(parsed.records, cam, forecastMinutes);
    onForecastReady(fc);
  };

  const handleRunForecast = (camOverride?: string, minOverride?: number) => {
    if (!dataset) return;
    setErrorMsg(null);
    const cam = camOverride ?? selectedCamera;
    const mins = minOverride ?? forecastMinutes;
    try {
      const fc = runDampedHoltForecast(dataset.records, cam, mins);
      onForecastReady(fc);
    } catch (err) {
      onForecastReady(null);
      setErrorMsg(err instanceof Error ? err.message : 'Could not compute forecast.');
    }
  };

  const handleDownloadForecast = () => {
    if (!forecastResult) return;
    const csv = serializeForecastCsv(forecastResult.forecastPoints);
    downloadCsvFile('crowd_forecast.csv', csv);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-[#334155] tracking-tight">
            4. Congestion Prediction &amp; Risk Assessment
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            Damped Holt crowd forecasting paired with zone capacity utilization and congestion risk evaluation.
          </p>
        </div>

        <button
          type="button"
          onClick={handleLoadSample}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#F3F0FF] hover:bg-[#E7E0FF] text-[#5B3FD9] border border-[#DDD4FF] transition-colors cursor-pointer self-start"
        >
          <Sparkles className="w-3.5 h-3.5" />
          Load Sample Multi-Day CSVs
        </button>
      </div>

      {/* Error Alert */}
      {errorMsg && (
        <div className="portal-card p-4 border-red-200 bg-red-50/70 flex items-start gap-3 text-sm text-red-800">
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div className="flex-1">{errorMsg}</div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-red-500 hover:text-red-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Upload & Forecast Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* CSV Upload & Merge Card */}
        <div className="lg:col-span-6 portal-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-[#111827] flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#7C5DFA]" />
              1. Upload Part A CSV File(s)
            </h2>
            <span className="text-[11px] font-mono text-[#64748B] bg-[#F4F6FA] px-2 py-0.5 rounded">
              Multi-file merge
            </span>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) {
                void handleFilesSelected(e.dataTransfer.files);
              }
            }}
            onClick={() => inputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-all ${
              isDragging
                ? 'border-[#7C5DFA] bg-[#F3F0FF]'
                : 'border-[#D5DCE8] hover:border-[#7C5DFA] hover:bg-[#FAF9FF]'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".csv,text/csv"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void handleFilesSelected(e.target.files);
                }
              }}
            />
            <div className="w-10 h-10 rounded-full bg-[#F3F0FF] text-[#7C5DFA] flex items-center justify-center mx-auto mb-2.5">
              <Upload className="w-5 h-5" />
            </div>
            <p className="text-sm font-medium text-[#111827]">
              Drop one or more Part A CSV files here
            </p>
            <p className="text-xs text-[#64748B] mt-1">
              Requires columns: <code className="font-mono text-[#111827]">datetime</code>,{' '}
              <code className="font-mono text-[#111827]">camera_id</code>,{' '}
              <code className="font-mono text-[#111827]">person_count</code>
            </p>
          </div>

          {dataset && (
            <div className="bg-[#F8FAFC] border border-[#E5E9F2] rounded-xl p-3.5 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#111827] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Loaded {dataset.records.length} deduplicated records from {dataset.filesCount} file(s)
                </span>
              </div>
              <div className="text-[#475569] font-mono text-[11px] truncate">
                Files: {dataset.fileNames.join(', ')}
              </div>
              <div className="flex flex-wrap gap-4 text-[#475569]">
                <span>
                  Cameras:{' '}
                  <strong className="font-mono text-[#111827]">{dataset.cameras.join(', ')}</strong>
                </span>
                <span>
                  Range:{' '}
                  <strong className="font-mono text-[#111827]">
                    {dataset.minDatetime} → {dataset.maxDatetime}
                  </strong>
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Forecast Settings Card */}
        <div className="lg:col-span-6 portal-card p-5 flex flex-col justify-between">
          <div className="space-y-4">
            <h2 className="text-[15px] font-semibold text-[#111827] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#7C5DFA]" />
              2. Forecast Settings
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* FORECAST_CAMERA */}
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1.5">
                  Target Camera ID
                </label>
                <div className="relative">
                  <Camera className="w-4 h-4 text-[#94A3B8] absolute left-3 top-2.5" />
                  {dataset && dataset.cameras.length > 0 ? (
                    <select
                      value={selectedCamera}
                      onChange={(e) => {
                        const cam = e.target.value;
                        setSelectedCamera(cam);
                        handleRunForecast(cam, forecastMinutes);
                      }}
                      className="w-full rounded-lg border border-[#D5DCE8] bg-white pl-9 pr-3 py-2 text-sm font-mono focus:outline-none focus:border-[#7C5DFA]"
                    >
                      {dataset.cameras.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={selectedCamera}
                      onChange={(e) => setSelectedCamera(e.target.value)}
                      className="w-full rounded-lg border border-[#D5DCE8] pl-9 pr-3 py-2 text-sm font-mono focus:outline-none focus:border-[#7C5DFA]"
                    />
                  )}
                </div>
              </div>

              {/* FORECAST_MINUTES */}
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1.5">
                  Forecast Horizon (minutes)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={forecastMinutes}
                    onChange={(e) =>
                      setForecastMinutes(Math.max(1, Number(e.target.value) || 10))
                    }
                    className="w-24 rounded-lg border border-[#D5DCE8] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#7C5DFA]"
                  />
                  <div className="flex gap-1">
                    {[5, 10, 15, 30].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setForecastMinutes(m);
                          if (dataset) handleRunForecast(selectedCamera, m);
                        }}
                        className={`px-2 py-1.5 rounded-md text-xs font-mono border cursor-pointer transition-colors ${
                          forecastMinutes === m
                            ? 'bg-[#7C5DFA] text-white border-[#7C5DFA]'
                            : 'bg-[#F8FAFC] text-[#475569] border-[#E5E9F2] hover:border-[#7C5DFA]'
                        }`}
                      >
                        {m}m
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-lg bg-[#F8FAFC] border border-[#E5E9F2] p-3 text-xs text-[#475569] space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-medium text-[#111827]">Zone Safe Capacity Threshold</span>
                <span className="font-mono font-semibold text-[#7C5DFA]">{capacityThreshold} people</span>
              </div>
              <input
                type="range"
                min={5}
                max={120}
                value={capacityThreshold}
                onChange={(e) => onCapacityChange(Number(e.target.value))}
                className="w-full accent-[#7C5DFA] cursor-pointer"
              />
              <p className="text-[11px] text-[#64748B]">
                Continuous recordings split when gaps exceed <code className="font-mono">3 × median_step</code>; risk is evaluated against this capacity limit.
              </p>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-[#F1F5F9] flex items-center justify-end">
            <button
              type="button"
              disabled={!dataset}
              onClick={() => handleRunForecast()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#7C5DFA] hover:bg-[#6948EB] text-white shadow-xs disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4" />
              Run Forecast
            </button>
          </div>
        </div>
      </div>

      {/* Forecast Output Section */}
      {forecastResult && (() => {
        const peakPred = Math.max(...forecastResult.forecastPoints.map((p) => p.predicted_person_count));
        const peakUpper = Math.max(...forecastResult.forecastPoints.map((p) => p.upper_estimate));
        const cap = Math.max(1, capacityThreshold);
        const utilizationPct = Math.round((peakPred / cap) * 100);
        const breachPoint = forecastResult.forecastPoints.find((p) => p.predicted_person_count >= cap);
        const riskLevel: RiskLevel =
          utilizationPct >= 100
            ? 'Critical'
            : utilizationPct >= 80
            ? 'High'
            : utilizationPct >= 55
            ? 'Moderate'
            : 'Low';
        const riskStyles: Record<RiskLevel, string> = {
          Low: 'bg-emerald-50 border-emerald-200 text-emerald-700',
          Moderate: 'bg-amber-50 border-amber-200 text-amber-700',
          High: 'bg-orange-50 border-orange-200 text-orange-700',
          Critical: 'bg-red-50 border-red-200 text-red-700',
        };
        return (
        <div className="space-y-5">
          {/* Risk Assessment Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="portal-card p-4">
              <div className="text-xs text-[#64748B]">Congestion Risk Level</div>
              <div className="mt-1.5 flex items-center gap-2">
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${riskStyles[riskLevel]}`}>
                  {riskLevel === 'Low' ? <ShieldCheck className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
                  {riskLevel}
                </span>
              </div>
            </div>
            <div className="portal-card p-4">
              <div className="text-xs text-[#64748B]">Peak Predicted Count</div>
              <div className="text-2xl font-bold font-mono text-[#7C5DFA] mt-1">{peakPred}</div>
              <div className="text-[11px] font-mono text-[#64748B]">Upper bound: {peakUpper}</div>
            </div>
            <div className="portal-card p-4">
              <div className="text-xs text-[#64748B]">Capacity Utilization</div>
              <div className="text-2xl font-bold font-mono text-[#111827] mt-1">{utilizationPct}%</div>
              <div className="text-[11px] font-mono text-[#64748B]">Threshold: {cap} people</div>
            </div>
            <div className="portal-card p-4">
              <div className="text-xs text-[#64748B]">Threshold Breach ETA</div>
              <div className="text-base font-bold font-mono text-[#111827] mt-1.5">
                {breachPoint ? breachPoint.time : 'None in horizon'}
              </div>
              <div className="text-[11px] text-[#64748B]">
                {breachPoint ? `Predicted ${breachPoint.predicted_person_count} people` : `Within ${forecastResult.forecastMinutes}m window`}
              </div>
            </div>
          </div>

          {/* Continuous Recording Segment Breakdown */}
          <div className="portal-card p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
              <h3 className="text-[15px] font-semibold text-[#111827] flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-[#7C5DFA]" />
                Continuous Recording Detection (Camera: {forecastResult.cameraId})
              </h3>
              <span className="text-xs text-[#64748B] font-mono">
                Even grid spacing: {forecastResult.stepSec}s · {forecastResult.stepsAhead} forecast steps
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {forecastResult.segments.map((seg) => (
                <div
                  key={seg.segmentIndex}
                  className={`rounded-xl p-3.5 border text-xs ${
                    seg.isLatest
                      ? 'bg-[#F3F0FF]/70 border-[#7C5DFA]'
                      : 'bg-[#F8FAFC] border-[#E5E9F2] opacity-80'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-semibold text-[#111827]">
                      Segment #{seg.segmentIndex}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        seg.isLatest
                          ? 'bg-[#7C5DFA] text-white'
                          : 'bg-[#E2E8F0] text-[#475569]'
                      }`}
                    >
                      {seg.isLatest ? 'Active · Latest' : 'Historical'}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-[#475569]">
                    {seg.startTime} → {seg.endTime}
                  </div>
                  <div className="mt-1 font-medium text-[#111827]">
                    {seg.pointCount} recorded samples
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Main Forecast Plot */}
          <div className="portal-card p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
              <div>
                <h3 className="text-[15px] font-semibold text-[#111827]">
                  Observed &amp; Forecasted Crowd Size — {forecastResult.cameraId}
                </h3>
                <p className="text-xs text-[#64748B]">
                  Based on {forecastResult.observedSeries.length} resampled points at{' '}
                  {forecastResult.stepSec}s spacing · Forecasting {forecastResult.stepsAhead} steps (
                  {forecastResult.forecastMinutes} min)
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadForecast}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#7C5DFA] hover:bg-[#6948EB] text-white cursor-pointer self-start"
              >
                <Download className="w-3.5 h-3.5" />
                Download crowd_forecast.csv
              </button>
            </div>

            <ForecastChart result={forecastResult} />

            {/* Model Parameter Readout */}
            <div className="mt-5 pt-4 border-t border-[#F1F5F9] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div className="bg-[#F8FAFC] rounded-lg p-2.5 border border-[#E5E9F2]">
                <div className="text-[#64748B]">Level (α)</div>
                <div className="font-mono font-semibold text-[#111827] mt-0.5">
                  {forecastResult.modelInfo.alpha}
                </div>
              </div>
              <div className="bg-[#F8FAFC] rounded-lg p-2.5 border border-[#E5E9F2]">
                <div className="text-[#64748B]">Trend (β)</div>
                <div className="font-mono font-semibold text-[#111827] mt-0.5">
                  {forecastResult.modelInfo.beta}
                </div>
              </div>
              <div className="bg-[#F8FAFC] rounded-lg p-2.5 border border-[#E5E9F2]">
                <div className="text-[#64748B]">Damping (φ)</div>
                <div className="font-mono font-semibold text-[#7C5DFA] mt-0.5">
                  {forecastResult.modelInfo.phi}
                </div>
              </div>
              <div className="bg-[#F8FAFC] rounded-lg p-2.5 border border-[#E5E9F2]">
                <div className="text-[#64748B]">Final Level</div>
                <div className="font-mono font-semibold text-[#111827] mt-0.5">
                  {forecastResult.modelInfo.level}
                </div>
              </div>
              <div className="bg-[#F8FAFC] rounded-lg p-2.5 border border-[#E5E9F2]">
                <div className="text-[#64748B]">Residual σ</div>
                <div className="font-mono font-semibold text-[#111827] mt-0.5">
                  ±{forecastResult.modelInfo.residStd}
                </div>
              </div>
              <div className="bg-[#F8FAFC] rounded-lg p-2.5 border border-[#E5E9F2]">
                <div className="text-[#64748B]">95% Band</div>
                <div className="font-mono font-semibold text-[#0066CC] mt-0.5">
                  ±{forecastResult.modelInfo.band}
                </div>
              </div>
            </div>
          </div>

          {/* Forecast CSV Table */}
          <div className="portal-card p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-[15px] font-semibold text-[#111827]">
                  Forecast Schedule (crowd_forecast.csv)
                </h3>
                <p className="text-xs text-[#64748B]">
                  Showing first {Math.min(15, forecastResult.forecastPoints.length)} of{' '}
                  {forecastResult.forecastPoints.length} projected steps.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto border border-[#E5E9F2] rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] font-mono border-b border-[#E5E9F2]">
                  <tr>
                    <th className="px-3 py-2.5">date</th>
                    <th className="px-3 py-2.5">time</th>
                    <th className="px-3 py-2.5">camera_id</th>
                    <th className="px-3 py-2.5">predicted_person_count</th>
                    <th className="px-3 py-2.5">lower_estimate</th>
                    <th className="px-3 py-2.5">upper_estimate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] font-mono">
                  {forecastResult.forecastPoints.slice(0, 15).map((pt, i) => (
                    <tr key={i} className="hover:bg-[#FAF9FF]">
                      <td className="px-3 py-2 text-[#111827]">{pt.date}</td>
                      <td className="px-3 py-2 text-[#111827]">{pt.time}</td>
                      <td className="px-3 py-2 text-[#0066CC]">{pt.camera_id}</td>
                      <td className="px-3 py-2 font-semibold text-[#7C5DFA]">
                        {pt.predicted_person_count}
                      </td>
                      <td className="px-3 py-2 text-[#475569]">{pt.lower_estimate}</td>
                      <td className="px-3 py-2 text-[#475569]">{pt.upper_estimate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        );
      })()}
    </div>
  );
};
