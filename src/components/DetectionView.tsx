import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  Film,
  Loader2,
  Play,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type {
  AnnotatedPreview,
  DetectionResult,
  DetectionSettings,
  VideoMetadata,
  YoloImageSize,
  YoloModelName,
} from '../types/crowd';
import {
  computeSampleTimestamps,
  isSupportedVideoFilename,
  readBrowserVideoMetadata,
  runBrowserVideoDetection,
  runPythonBackendDetection,
  type DetectionProgress,
  type PythonBackendHealth,
} from '../lib/videoDetector';
import { generateSampleCrowdVideoFile } from '../lib/sampleVideo';
import { downloadCsvFile, formatDateTimeParts, serializeCrowdCountsCsv } from '../lib/csvUtils';
import { CountOverTimeChart } from './CountOverTimeChart';

interface DetectionViewProps {
  backendHealth: PythonBackendHealth;
  result: DetectionResult | null;
  onResultReady: (res: DetectionResult) => void;
  onSendToForecast: (res: DetectionResult) => void;
}

export const DetectionView: React.FC<DetectionViewProps> = ({
  backendHealth,
  result,
  onResultReady,
  onSendToForecast,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [metadata, setMetadata] = useState<VideoMetadata | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [usePythonBackend, setUsePythonBackend] = useState(false);

  const [settings, setSettings] = useState<DetectionSettings>({
    samplingIntervalSec: 5,
    confidence: 0.35,
    modelName: 'yolo11n.pt',
    imageSize: 960,
    cameraId: 'cam_01',
    recordingStart: '',
    previewCount: 6,
  });

  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<DetectionProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lightboxPreview, setLightboxPreview] = useState<AnnotatedPreview | null>(null);

  const scheduledFrames = useMemo(() => {
    if (!metadata || settings.samplingIntervalSec <= 0) return 0;
    return computeSampleTimestamps(metadata.durationSec, settings.samplingIntervalSec).length;
  }, [metadata, settings.samplingIntervalSec]);

  const handleVideoFile = async (file: File) => {
    setErrorMsg(null);
    if (!isSupportedVideoFilename(file.name)) {
      setErrorMsg('Unsupported format. Please upload an MP4, AVI, or MOV file.');
      return;
    }

    setVideoFile(file);
    try {
      const meta = await readBrowserVideoMetadata(file);
      setMetadata(meta);
      // Sensible default interval for very short test clips (< 25s)
      if (meta.durationSec < 25 && settings.samplingIntervalSec === 5) {
        setSettings((prev) => ({ ...prev, samplingIntervalSec: 2 }));
      }
    } catch (err) {
      setMetadata(null);
      setErrorMsg(err instanceof Error ? err.message : 'Failed reading video metadata.');
    }
  };

  const handleGenerateSampleVideo = async () => {
    setErrorMsg(null);
    setIsGeneratingSample(true);
    try {
      const sampleFile = await generateSampleCrowdVideoFile();
      setVideoFile(sampleFile);
      const meta = await readBrowserVideoMetadata(sampleFile);
      setMetadata(meta);
      setSettings((prev) => ({
        ...prev,
        samplingIntervalSec: 2,
        confidence: 0.3,
        cameraId: 'cam_01',
      }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed generating sample video.');
    } finally {
      setIsGeneratingSample(false);
    }
  };

  const handleRunDetection = async () => {
    if (!videoFile) return;
    setErrorMsg(null);
    setIsRunning(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      if (usePythonBackend && backendHealth.available) {
        setProgress({
          current: 0,
          total: scheduledFrames || 1,
          status: `Uploading to Python YOLO11 (${settings.modelName})...`,
        });
        const res = await runPythonBackendDetection(videoFile, settings);
        onResultReady(res);
      } else {
        if (!metadata) {
          throw new Error('Video metadata unavailable in browser mode. Try Python backend for AVI files.');
        }
        const res = await runBrowserVideoDetection(
          videoFile,
          metadata,
          settings,
          (prog) => setProgress(prog),
          controller.signal,
        );
        onResultReady(res);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Detection failed.');
    } finally {
      setIsRunning(false);
      setProgress(null);
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleDownloadCsv = () => {
    if (!result) return;
    const csv = serializeCrowdCountsCsv(result.rows);
    downloadCsvFile(result.csvFilename, csv);
  };

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-[#334155] tracking-tight">
            1. Video Analyze &amp; Summary
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            Upload video footage, sample frames by time interval, detect people, inspect summary stats, and export CSV logs.
          </p>
        </div>

        {backendHealth.available && (
          <div className="flex items-center gap-2 bg-white border border-[#E5E9F2] rounded-lg p-1 text-xs">
            <button
              type="button"
              onClick={() => setUsePythonBackend(false)}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                !usePythonBackend ? 'bg-[#7C5DFA] text-white' : 'text-[#475569] hover:text-[#111827]'
              }`}
            >
              Browser Engine
            </button>
            <button
              type="button"
              onClick={() => setUsePythonBackend(true)}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                usePythonBackend ? 'bg-[#7C5DFA] text-white' : 'text-[#475569] hover:text-[#111827]'
              }`}
            >
              Python YOLO11 API
            </button>
          </div>
        )}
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

      {/* Top Two-Column Setup Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Video Upload & Metadata */}
        <div className="lg:col-span-5 space-y-5">
          <div className="portal-card p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[15px] font-semibold text-[#111827] flex items-center gap-2">
                <Film className="w-4 h-4 text-[#7C5DFA]" />
                1. Video Input &amp; Validation
              </h2>
              <span className="text-[11px] font-mono text-[#64748B] bg-[#F4F6FA] px-2 py-0.5 rounded">
                MP4 · AVI · MOV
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
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) void handleVideoFile(dropped);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all ${
                isDragging
                  ? 'border-[#7C5DFA] bg-[#F3F0FF]'
                  : 'border-[#D5DCE8] hover:border-[#7C5DFA] hover:bg-[#FAF9FF]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".mp4,.avi,.mov,video/mp4,video/quicktime,video/x-msvideo"
                className="hidden"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  if (chosen) void handleVideoFile(chosen);
                }}
              />
              <div className="w-11 h-11 rounded-full bg-[#F3F0FF] text-[#7C5DFA] flex items-center justify-center mx-auto mb-3">
                <Upload className="w-5 h-5" />
              </div>
              <p className="text-sm font-medium text-[#111827]">
                {videoFile ? videoFile.name : 'Drop CCTV or drone video here'}
              </p>
              <p className="text-xs text-[#64748B] mt-1">
                {videoFile
                  ? `${(videoFile.size / (1024 * 1024)).toFixed(2)} MB · Click to replace`
                  : 'or click to browse local MP4, AVI, or MOV file'}
              </p>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={isGeneratingSample || isRunning}
                onClick={() => void handleGenerateSampleVideo()}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#F3F0FF] hover:bg-[#E7E0FF] text-[#5B3FD9] border border-[#DDD4FF] transition-colors disabled:opacity-60 cursor-pointer"
              >
                {isGeneratingSample ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Generating 15s animated plaza clip...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    Generate &amp; Load Sample Plaza Video (15s)
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Video Metadata Card */}
          <div className="portal-card p-5">
            <h3 className="text-[14px] font-semibold text-[#111827] mb-3">
              Video Metadata
            </h3>
            {metadata ? (
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="bg-[#F8FAFC] border border-[#E5E9F2] rounded-lg p-3">
                  <div className="text-[#64748B]">Resolution</div>
                  <div className="font-mono font-semibold text-[#111827] text-sm mt-0.5">
                    {metadata.width} × {metadata.height}
                  </div>
                </div>
                <div className="bg-[#F8FAFC] border border-[#E5E9F2] rounded-lg p-3">
                  <div className="text-[#64748B]">Duration</div>
                  <div className="font-mono font-semibold text-[#111827] text-sm mt-0.5">
                    {metadata.durationSec.toFixed(1)}s ({(metadata.durationSec / 60).toFixed(2)}m)
                  </div>
                </div>
                <div className="bg-[#F8FAFC] border border-[#E5E9F2] rounded-lg p-3">
                  <div className="text-[#64748B]">FPS</div>
                  <div className="font-mono font-semibold text-[#111827] text-sm mt-0.5">
                    {metadata.fps.toFixed(2)} {usePythonBackend ? '' : '(browser est.)'}
                  </div>
                </div>
                <div className="bg-[#F8FAFC] border border-[#E5E9F2] rounded-lg p-3">
                  <div className="text-[#64748B]">Total Frames</div>
                  <div className="font-mono font-semibold text-[#111827] text-sm mt-0.5">
                    {metadata.totalFrames.toLocaleString()}
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-xs text-[#64748B] bg-[#F8FAFC] border border-dashed border-[#E5E9F2] rounded-lg p-4 text-center">
                Upload a video or generate the sample clip to inspect resolution, FPS, frame count, and duration.
              </div>
            )}
          </div>
        </div>

        {/* Right: Sampling & Model Settings (matches Cell 4 of crowd_count_colab.ipynb) */}
        <div className="lg:col-span-7">
          <div className="portal-card p-5 h-full flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-[15px] font-semibold text-[#111827] flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-[#7C5DFA]" />
                  2. Sampling &amp; Detection Settings
                </h2>
                {metadata && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-[#F3F0FF] text-[#5B3FD9] border border-[#DDD4FF]">
                    Frames to analyse: <span className="font-mono">{scheduledFrames}</span>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* SAMPLING_INTERVAL_SEC */}
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1.5">
                    Sampling Interval (seconds)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0.5}
                      step={0.5}
                      value={settings.samplingIntervalSec}
                      onChange={(e) =>
                        setSettings((p) => ({
                          ...p,
                          samplingIntervalSec: Math.max(0.5, Number(e.target.value) || 1),
                        }))
                      }
                      className="w-24 rounded-lg border border-[#D5DCE8] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#7C5DFA]"
                    />
                    <div className="flex gap-1">
                      {[1, 2, 5, 15, 30].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setSettings((p) => ({ ...p, samplingIntervalSec: sec }))}
                          className={`px-2 py-1.5 rounded-md text-xs font-mono border cursor-pointer transition-colors ${
                            settings.samplingIntervalSec === sec
                              ? 'bg-[#7C5DFA] text-white border-[#7C5DFA]'
                              : 'bg-[#F8FAFC] text-[#475569] border-[#E5E9F2] hover:border-[#7C5DFA]'
                          }`}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-[11px] text-[#64748B] mt-1">
                    Time-based sampling ensures consistent results across different FPS videos.
                  </p>
                </div>

                {/* CAMERA_ID */}
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1.5">
                    Camera ID
                  </label>
                  <div className="relative">
                    <Camera className="w-4 h-4 text-[#94A3B8] absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={settings.cameraId}
                      onChange={(e) => setSettings((p) => ({ ...p, cameraId: e.target.value }))}
                      placeholder="cam_01"
                      className="w-full rounded-lg border border-[#D5DCE8] pl-9 pr-3 py-2 text-sm font-mono focus:outline-none focus:border-[#7C5DFA]"
                    />
                  </div>
                  <p className="text-[11px] text-[#64748B] mt-1">
                    Keep the same ID for a fixed camera view so Part B merges accurately.
                  </p>
                </div>

                {/* RECORDING_START */}
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-[#334155]">
                      Recording Start Time (YYYY-MM-DD HH:MM:SS)
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((p) => ({
                          ...p,
                          recordingStart: formatDateTimeParts(new Date()).datetime,
                        }))
                      }
                      className="text-[11px] font-medium text-[#7C5DFA] hover:underline cursor-pointer"
                    >
                      Fill current time
                    </button>
                  </div>
                  <div className="relative">
                    <Clock className="w-4 h-4 text-[#94A3B8] absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={settings.recordingStart}
                      onChange={(e) => setSettings((p) => ({ ...p, recordingStart: e.target.value }))}
                      placeholder="Leave empty to use current time (or enter e.g. 2026-12-17 18:30:00)"
                      className="w-full rounded-lg border border-[#D5DCE8] pl-9 pr-3 py-2 text-sm font-mono focus:outline-none focus:border-[#7C5DFA]"
                    />
                  </div>
                </div>

                {/* CONFIDENCE */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-[#334155]">
                      Confidence Threshold
                    </label>
                    <span className="text-xs font-mono font-semibold text-[#7C5DFA]">
                      {settings.confidence.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={0.9}
                    step={0.05}
                    value={settings.confidence}
                    onChange={(e) =>
                      setSettings((p) => ({ ...p, confidence: Number(e.target.value) }))
                    }
                    className="w-full accent-[#7C5DFA] cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] font-mono text-[#94A3B8]">
                    <span>0.10</span>
                    <span>0.50</span>
                    <span>0.90</span>
                  </div>
                </div>

                {/* PREVIEW_COUNT */}
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1.5">
                    Annotated Preview Frames
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={settings.previewCount}
                    onChange={(e) =>
                      setSettings((p) => ({
                        ...p,
                        previewCount: Math.max(1, Math.min(12, Number(e.target.value) || 6)),
                      }))
                    }
                    className="w-full rounded-lg border border-[#D5DCE8] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#7C5DFA]"
                  />
                </div>

                {/* MODEL_NAME */}
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1.5">
                    Detection Model Tier
                  </label>
                  <select
                    value={settings.modelName}
                    onChange={(e) =>
                      setSettings((p) => ({ ...p, modelName: e.target.value as YoloModelName }))
                    }
                    className="w-full rounded-lg border border-[#D5DCE8] px-3 py-2 text-sm bg-white font-mono focus:outline-none focus:border-[#7C5DFA]"
                  >
                    <option value="yolo11n.pt">yolo11n.pt (Nano · Fastest)</option>
                    <option value="yolo11s.pt">yolo11s.pt (Small · Balanced)</option>
                    <option value="yolo11m.pt">yolo11m.pt (Medium)</option>
                    <option value="yolo11l.pt">yolo11l.pt (Large · Highest Accuracy)</option>
                  </select>
                </div>

                {/* IMAGE_SIZE */}
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1.5">
                    Inference Input Size (px)
                  </label>
                  <select
                    value={settings.imageSize}
                    onChange={(e) =>
                      setSettings((p) => ({
                        ...p,
                        imageSize: Number(e.target.value) as YoloImageSize,
                      }))
                    }
                    className="w-full rounded-lg border border-[#D5DCE8] px-3 py-2 text-sm bg-white font-mono focus:outline-none focus:border-[#7C5DFA]"
                  >
                    <option value={640}>640 px</option>
                    <option value={960}>960 px (Default)</option>
                    <option value={1280}>1280 px</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Action Bar & Progress */}
            <div className="mt-6 pt-4 border-t border-[#F1F5F9] space-y-3">
              {isRunning && progress && (
                <div className="bg-[#F3F0FF] border border-[#DDD4FF] rounded-lg p-3">
                  <div className="flex items-center justify-between text-xs font-medium text-[#5B3FD9] mb-1.5">
                    <span className="flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {progress.status}
                    </span>
                    <span className="font-mono">
                      {progress.current}/{progress.total}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-white rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#7C5DFA] transition-all duration-200"
                      style={{
                        width: `${
                          progress.total > 0
                            ? Math.round((progress.current / progress.total) * 100)
                            : 10
                        }%`,
                      }}
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-[#64748B]">
                  {usePythonBackend && backendHealth.available
                    ? 'Using Python Ultralytics YOLO11 backend'
                    : 'Running locally in-browser (TensorFlow.js COCO-SSD person class)'}
                </span>
                <div className="flex items-center gap-2">
                  {isRunning && (
                    <button
                      type="button"
                      onClick={handleCancel}
                      className="px-4 py-2 rounded-lg text-xs font-semibold border border-[#D5DCE8] text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!videoFile || isRunning || isGeneratingSample}
                    onClick={() => void handleRunDetection()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#7C5DFA] hover:bg-[#6948EB] text-white shadow-xs disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    {isRunning ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Analysing Video...
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4" />
                        Run Person Detection
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Results Section */}
      {result && (
        <div className="space-y-5">
          {/* Summary Banner + KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="portal-card p-4">
              <div className="text-xs text-[#64748B]">Max People Detected</div>
              <div className="text-2xl font-bold text-[#111827] mt-1 font-mono">
                {result.stats.max}
              </div>
            </div>
            <div className="portal-card p-4">
              <div className="text-xs text-[#64748B]">Mean Count</div>
              <div className="text-2xl font-bold text-[#0066CC] mt-1 font-mono">
                {result.stats.mean}
              </div>
            </div>
            <div className="portal-card p-4">
              <div className="text-xs text-[#64748B]">Min People Detected</div>
              <div className="text-2xl font-bold text-[#111827] mt-1 font-mono">
                {result.stats.min}
              </div>
            </div>
            <div className="portal-card p-4">
              <div className="text-xs text-[#64748B]">Frames Analysed</div>
              <div className="text-2xl font-bold text-[#7C5DFA] mt-1 font-mono">
                {result.stats.totalFramesAnalysed}
              </div>
            </div>
          </div>

          {/* Count-over-time Chart */}
          <div className="portal-card p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
              <div>
                <h3 className="text-[15px] font-semibold text-[#111827]">
                  Person Count Over Time
                </h3>
                <p className="text-xs text-[#64748B]">
                  Camera <span className="font-mono text-[#111827]">{result.settings.cameraId}</span> · Start{' '}
                  <span className="font-mono text-[#111827]">{result.recordingStartUsed}</span> ·{' '}
                  <span>{result.modelLabel}</span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#D5DCE8] bg-white hover:bg-[#F8FAFC] text-[#111827] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#0066CC]" />
                  Download CSV
                </button>
                <button
                  type="button"
                  onClick={() => onSendToForecast(result)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#7C5DFA] hover:bg-[#6948EB] text-white cursor-pointer"
                >
                  Send to Part B Forecast
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <CountOverTimeChart rows={result.rows} />
          </div>

          {/* Annotated Preview Frames */}
          <div className="portal-card p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-[15px] font-semibold text-[#111827]">
                  Annotated Frame Previews
                </h3>
                <p className="text-xs text-[#64748B]">
                  Visual verification of bounding boxes across sampled timestamps (click any frame to enlarge).
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {result.previews.length} previews
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {result.previews.map((prev, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setLightboxPreview(prev)}
                  className="text-left rounded-xl border border-[#E5E9F2] overflow-hidden bg-[#F8FAFC] hover:border-[#7C5DFA] transition-all cursor-pointer group"
                >
                  <div className="aspect-video bg-[#0F172A] overflow-hidden">
                    <img
                      src={prev.imageDataUrl}
                      alt={`Annotated frame at ${prev.videoTimeSec}s`}
                      className="w-full h-full object-contain group-hover:scale-[1.02] transition-transform"
                    />
                  </div>
                  <div className="px-3.5 py-2.5 flex items-center justify-between text-xs bg-white">
                    <span className="font-mono text-[#475569]">
                      t = {prev.videoTimeSec}s
                    </span>
                    <span className="font-semibold text-[#7C5DFA] bg-[#F3F0FF] px-2 py-0.5 rounded-md">
                      {prev.personCount} {prev.personCount === 1 ? 'person' : 'people'}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* CSV Log Preview Table */}
          <div className="portal-card p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-[15px] font-semibold text-[#111827]">
                  Structured Log Records ({result.csvFilename})
                </h3>
                <p className="text-xs text-[#64748B]">
                  Showing {Math.min(15, result.rows.length)} of {result.rows.length} rows · No images stored.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7C5DFA] hover:underline cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export all {result.rows.length} rows
              </button>
            </div>

            <div className="overflow-x-auto border border-[#E5E9F2] rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] font-mono border-b border-[#E5E9F2]">
                  <tr>
                    <th className="px-3 py-2.5">date</th>
                    <th className="px-3 py-2.5">time</th>
                    <th className="px-3 py-2.5">camera_id</th>
                    <th className="px-3 py-2.5">video_time_sec</th>
                    <th className="px-3 py-2.5">sampling_interval_sec</th>
                    <th className="px-3 py-2.5">person_count</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] font-mono">
                  {result.rows.slice(0, 15).map((r, i) => (
                    <tr key={i} className="hover:bg-[#FAF9FF]">
                      <td className="px-3 py-2 text-[#111827]">{r.date}</td>
                      <td className="px-3 py-2 text-[#111827]">{r.time}</td>
                      <td className="px-3 py-2 text-[#0066CC]">{r.camera_id}</td>
                      <td className="px-3 py-2 text-[#475569]">{r.video_time_sec}</td>
                      <td className="px-3 py-2 text-[#475569]">{r.sampling_interval_sec}</td>
                      <td className="px-3 py-2 font-semibold text-[#7C5DFA]">{r.person_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox modal */}
      {lightboxPreview && (
        <div
          onClick={() => setLightboxPreview(null)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl max-w-4xl w-full overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#E5E9F2]">
              <div className="text-sm font-semibold text-[#111827] font-mono">
                t = {lightboxPreview.videoTimeSec}s · {lightboxPreview.realDatetime} ·{' '}
                <span className="text-[#7C5DFA]">{lightboxPreview.personCount} people</span>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPreview(null)}
                className="p-1 rounded-lg hover:bg-[#F4F6FA] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-[#0F172A] flex justify-center">
              <img
                src={lightboxPreview.imageDataUrl}
                alt="Enlarged annotated frame"
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
