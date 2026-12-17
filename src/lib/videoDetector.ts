import type * as cocoSsd from '@tensorflow-models/coco-ssd';
import type {
  AnnotatedPreview,
  BoundingBox,
  CrowdCountRow,
  DetectionResult,
  DetectionSettings,
  FrameTelemetry,
  NormalizedBox,
  VideoMetadata,
} from '../types/crowd';
import { formatDateTimeParts, validateRecordingStartInput } from './csvUtils';

let cachedModelPromise: Promise<cocoSsd.ObjectDetection> | null = null;
let cachedBase: cocoSsd.ObjectDetectionBaseModel | null = null;

export function isSupportedVideoFilename(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.endsWith('.mp4') || lower.endsWith('.avi') || lower.endsWith('.mov');
}

export function getVideoExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot >= 0 ? fileName.slice(dot + 1).toUpperCase() : 'UNKNOWN';
}

export async function readBrowserVideoMetadata(file: File): Promise<VideoMetadata> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.muted = true;
  video.playsInline = true;

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        reject(new Error('Timed out while reading video metadata.'));
      }, 12000);

      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        const ext = getVideoExtension(file.name);
        if (ext === 'AVI') {
          reject(
            new Error(
              'AVI files use codecs that browsers cannot decode natively. Start the included Python YOLO11 backend (OpenCV) or convert the video to MP4/MOV.',
            ),
          );
        } else {
          reject(new Error('The video could not be opened. The file or codec may be unsupported.'));
        }
      };
      video.src = url;
    });

    const width = video.videoWidth;
    const height = video.videoHeight;
    const durationSec = video.duration;

    if (!width || !height || !Number.isFinite(durationSec) || durationSec <= 0) {
      throw new Error('Could not read valid dimensions or duration from this video.');
    }

    // Standard browser fallback FPS (exact FPS is read when using the Python OpenCV backend)
    const fps = 30;
    const totalFrames = Math.max(1, Math.round(durationSec * fps));

    return {
      fileName: file.name,
      fileSizeBytes: file.size,
      width,
      height,
      fps,
      totalFrames,
      durationSec,
      format: getVideoExtension(file.name),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function computeSampleTimestamps(durationSec: number, intervalSec: number): number[] {
  if (intervalSec <= 0 || durationSec <= 0) return [];
  const timestamps: number[] = [];
  for (let t = 0; t < durationSec; t += intervalSec) {
    timestamps.push(Number(t.toFixed(3)));
  }
  return timestamps;
}

function getPreviewIndexSet(totalSteps: number, previewCount: number): Set<number> {
  const count = Math.min(Math.max(1, previewCount), totalSteps);
  if (count === 1) return new Set([0]);
  const indices = new Set<number>();
  for (let k = 0; k < count; k++) {
    const idx = Math.floor((k * (totalSteps - 1)) / (count - 1));
    indices.add(idx);
  }
  return indices;
}

async function getBrowserDetector(
  modelName: DetectionSettings['modelName'],
  onStatus?: (msg: string) => void,
): Promise<cocoSsd.ObjectDetection> {
  const targetBase: cocoSsd.ObjectDetectionBaseModel =
    modelName === 'yolo11n.pt' ? 'lite_mobilenet_v2' : 'mobilenet_v2';

  if (cachedModelPromise && cachedBase === targetBase) {
    return cachedModelPromise;
  }

  onStatus?.(`Initializing TensorFlow.js (${targetBase === 'lite_mobilenet_v2' ? 'Fast' : 'Accurate'} person detector)...`);
  const [tf, cocoSsdModule] = await Promise.all([
    import('@tensorflow/tfjs'),
    import('@tensorflow-models/coco-ssd'),
  ]);
  await tf.ready();

  cachedBase = targetBase;
  cachedModelPromise = cocoSsdModule.load({ base: targetBase }).catch((err) => {
    cachedModelPromise = null;
    cachedBase = null;
    throw err;
  });

  return cachedModelPromise;
}

function seekVideo(video: HTMLVideoElement, targetSec: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const clamped = Math.max(0, Math.min(targetSec, Math.max(0, video.duration - 0.02)));
    if (Math.abs(video.currentTime - clamped) < 0.01) {
      resolve();
      return;
    }

    const timeout = window.setTimeout(() => {
      video.removeEventListener('seeked', onSeeked);
      resolve();
    }, 4000);

    const onSeeked = () => {
      window.clearTimeout(timeout);
      video.removeEventListener('seeked', onSeeked);
      resolve();
    };

    video.addEventListener('seeked', onSeeked, { once: true });
    video.onerror = () => {
      window.clearTimeout(timeout);
      reject(new Error('Failed seeking video frame.'));
    };
    video.currentTime = clamped;
  });
}

function drawAnnotatedFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  boxes: BoundingBox[],
): void {
  const scale = Math.max(1, width / 640);
  ctx.lineWidth = Math.max(2, 2.2 * scale);
  ctx.font = `600 ${Math.round(12 * scale)}px Inter, sans-serif`;

  for (const box of boxes) {
    ctx.strokeStyle = '#7C5DFA';
    ctx.fillStyle = 'rgba(124, 93, 250, 0.14)';
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, 4);
    ctx.fill();
    ctx.stroke();

    const labelText = `person ${Math.round(box.score * 100)}%`;
    const metrics = ctx.measureText(labelText);
    const padX = 6 * scale;
    const tagH = 18 * scale;
    const tagW = metrics.width + padX * 2;
    const tagY = Math.max(0, box.y - tagH);

    ctx.fillStyle = '#7C5DFA';
    ctx.beginPath();
    ctx.roundRect(box.x, tagY, tagW, tagH, 4);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(labelText, box.x + padX, tagY + 13 * scale);
  }
}

export interface DetectionProgress {
  current: number;
  total: number;
  status: string;
}

export async function runBrowserVideoDetection(
  file: File,
  metadata: VideoMetadata,
  settings: DetectionSettings,
  onProgress: (progress: DetectionProgress) => void,
  signal?: AbortSignal,
): Promise<DetectionResult> {
  if (settings.samplingIntervalSec <= 0) {
    throw new Error('Sampling interval must be greater than 0.');
  }

  const startDt = validateRecordingStartInput(settings.recordingStart);
  const startParts = formatDateTimeParts(startDt);
  const timestamps = computeSampleTimestamps(metadata.durationSec, settings.samplingIntervalSec);

  if (timestamps.length === 0) {
    throw new Error('No frames scheduled for analysis. Check video duration and sampling interval.');
  }

  const model = await getBrowserDetector(settings.modelName, (msg) =>
    onProgress({ current: 0, total: timestamps.length, status: msg }),
  );

  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error('Could not decode video frames in browser.'));
      video.src = url;
    });

    // Resize canvas up to settings.imageSize while preserving aspect ratio
    const maxDim = settings.imageSize;
    const ratio = Math.min(1, maxDim / Math.max(metadata.width, metadata.height));
    const procW = Math.max(64, Math.round(metadata.width * ratio));
    const procH = Math.max(64, Math.round(metadata.height * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = procW;
    canvas.height = procH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');

    const previewIdxSet = getPreviewIndexSet(timestamps.length, settings.previewCount);
    const rows: CrowdCountRow[] = [];
    const previews: AnnotatedPreview[] = [];
    const frameTelemetry: FrameTelemetry[] = [];
    let referenceFrameUrl: string | undefined;

    for (let i = 0; i < timestamps.length; i++) {
      if (signal?.aborted) {
        throw new Error('Detection cancelled by user.');
      }

      const t = timestamps[i];
      onProgress({
        current: i + 1,
        total: timestamps.length,
        status: `Analysing frame ${i + 1} of ${timestamps.length} (t = ${t.toFixed(1)}s)...`,
      });

      await seekVideo(video, t);
      ctx.drawImage(video, 0, 0, procW, procH);

      if (i === 0) {
        referenceFrameUrl = canvas.toDataURL('image/jpeg', 0.85);
      }

      const predictions = await model.detect(canvas, 60, settings.confidence);
      const personBoxes: BoundingBox[] = predictions
        .filter((p) => p.class === 'person' && p.score >= settings.confidence)
        .map((p) => ({
          x: p.bbox[0],
          y: p.bbox[1],
          width: p.bbox[2],
          height: p.bbox[3],
          score: p.score,
          label: 'person',
        }));

      const normalizedBoxes: NormalizedBox[] = personBoxes.map((b) => ({
        cx: Math.min(1, Math.max(0, (b.x + b.width / 2) / procW)),
        cy: Math.min(1, Math.max(0, (b.y + b.height / 2) / procH)),
        fx: Math.min(1, Math.max(0, (b.x + b.width / 2) / procW)),
        fy: Math.min(1, Math.max(0, (b.y + b.height * 0.92) / procH)),
        w: Math.min(1, Math.max(0, b.width / procW)),
        h: Math.min(1, Math.max(0, b.height / procH)),
        score: b.score,
      }));

      const realDt = new Date(startDt.getTime() + t * 1000);
      const dtParts = formatDateTimeParts(realDt);
      const count = personBoxes.length;

      rows.push({
        date: dtParts.date,
        time: dtParts.time,
        datetime: dtParts.datetime,
        camera_id: settings.cameraId.trim() || 'cam_01',
        video_time_sec: Number(t.toFixed(2)),
        sampling_interval_sec: settings.samplingIntervalSec,
        person_count: count,
      });

      frameTelemetry.push({
        videoTimeSec: Number(t.toFixed(2)),
        datetime: dtParts.datetime,
        personCount: count,
        boxes: normalizedBoxes,
      });

      if (previewIdxSet.has(i)) {
        drawAnnotatedFrame(ctx, procW, personBoxes);
        previews.push({
          videoTimeSec: Number(t.toFixed(1)),
          realDatetime: dtParts.datetime,
          personCount: count,
          imageDataUrl: canvas.toDataURL('image/jpeg', 0.86),
          boxes: personBoxes,
        });
      }

      // Yield briefly to keep UI responsive
      await new Promise((r) => setTimeout(r, 0));
    }

    const counts = rows.map((r) => r.person_count);
    const max = Math.max(...counts);
    const min = Math.min(...counts);
    const mean = counts.reduce((acc, c) => acc + c, 0) / counts.length;
    const camSafe = settings.cameraId.trim() || 'cam_01';

    return {
      metadata,
      settings,
      recordingStartUsed: startParts.datetime,
      rows,
      previews,
      frameTelemetry,
      referenceFrameUrl,
      stats: {
        max,
        mean: Number(mean.toFixed(1)),
        min,
        totalFramesAnalysed: rows.length,
      },
      engineUsed: 'browser',
      modelLabel: `Browser COCO-SSD (${settings.modelName === 'yolo11n.pt' ? 'Lite' : 'MobileNetV2'})`,
      csvFilename: `crowd_counts_${camSafe}_${startParts.compact}.csv`,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface PythonBackendHealth {
  available: boolean;
  yoloAvailable?: boolean;
  device?: string;
}

export async function checkPythonBackendHealth(): Promise<PythonBackendHealth> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1400);
    const res = await fetch('/api/health', { signal: controller.signal });
    window.clearTimeout(timer);
    if (!res.ok) return { available: false };
    const data = (await res.json()) as { ok?: boolean; yolo?: boolean; device?: string };
    return {
      available: Boolean(data.ok),
      yoloAvailable: data.yolo,
      device: data.device,
    };
  } catch {
    return { available: false };
  }
}

export async function runPythonBackendDetection(
  file: File,
  settings: DetectionSettings,
): Promise<DetectionResult> {
  const form = new FormData();
  form.append('file', file);
  form.append('sampling_interval_sec', String(settings.samplingIntervalSec));
  form.append('confidence', String(settings.confidence));
  form.append('model_name', settings.modelName);
  form.append('image_size', String(settings.imageSize));
  form.append('camera_id', settings.cameraId.trim() || 'cam_01');
  form.append('recording_start', settings.recordingStart.trim());
  form.append('preview_count', String(settings.previewCount));

  const res = await fetch('/api/detect', {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Backend detection failed (${res.status}).`);
  }

  return (await res.json()) as DetectionResult;
}
