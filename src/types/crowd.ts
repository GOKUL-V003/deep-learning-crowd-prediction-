export type YoloModelName = 'yolo11n.pt' | 'yolo11s.pt' | 'yolo11m.pt' | 'yolo11l.pt';
export type YoloImageSize = 640 | 960 | 1280;
export type InferenceEngine = 'browser' | 'python-yolo11';

export interface VideoMetadata {
  fileName: string;
  fileSizeBytes: number;
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  durationSec: number;
  format: string;
}

export interface DetectionSettings {
  samplingIntervalSec: number;
  confidence: number;
  modelName: YoloModelName;
  imageSize: YoloImageSize;
  cameraId: string;
  recordingStart: string; // "YYYY-MM-DD HH:MM:SS" or ""
  previewCount: number;
}

export interface CrowdCountRow {
  date: string;
  time: string;
  datetime: string;
  camera_id: string;
  video_time_sec: number;
  sampling_interval_sec: number;
  person_count: number;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
  score: number;
  label: string;
}

export interface NormalizedBox {
  cx: number; // 0..1 center X
  cy: number; // 0..1 center Y
  fx: number; // 0..1 foot X (bottom-center, ideal for floor heatmap)
  fy: number; // 0..1 foot Y
  w: number;  // 0..1 width
  h: number;  // 0..1 height
  score: number;
}

export interface FrameTelemetry {
  videoTimeSec: number;
  datetime: string;
  personCount: number;
  boxes: NormalizedBox[];
}

export interface AnnotatedPreview {
  videoTimeSec: number;
  realDatetime: string;
  personCount: number;
  imageDataUrl: string;
  boxes: BoundingBox[];
}

export interface DetectionResult {
  metadata: VideoMetadata;
  settings: DetectionSettings;
  recordingStartUsed: string;
  rows: CrowdCountRow[];
  previews: AnnotatedPreview[];
  frameTelemetry: FrameTelemetry[];
  referenceFrameUrl?: string;
  stats: {
    max: number;
    mean: number;
    min: number;
    totalFramesAnalysed: number;
  };
  engineUsed: InferenceEngine;
  modelLabel: string;
  csvFilename: string;
}

export interface UploadedCsvRecord {
  date?: string;
  time?: string;
  datetime: string;
  camera_id: string;
  video_time_sec?: number;
  sampling_interval_sec?: number;
  person_count: number;
}

export interface ParsedCsvDataset {
  records: UploadedCsvRecord[];
  cameras: string[];
  filesCount: number;
  fileNames: string[];
  minDatetime: string;
  maxDatetime: string;
}

export interface ContinuousSegment {
  segmentIndex: number;
  startTime: string;
  endTime: string;
  pointCount: number;
  isLatest: boolean;
}

export interface ObservedPoint {
  datetime: string;
  timestampMs: number;
  value: number;
}

export interface ForecastPoint {
  date: string;
  time: string;
  datetime: string;
  timestampMs: number;
  camera_id: string;
  predicted_person_count: number;
  lower_estimate: number;
  upper_estimate: number;
  rawPredicted: number;
  rawLower: number;
  rawUpper: number;
}

export interface ForecastResult {
  cameraId: string;
  forecastMinutes: number;
  stepSec: number;
  stepsAhead: number;
  segments: ContinuousSegment[];
  observedSeries: ObservedPoint[];
  forecastPoints: ForecastPoint[];
  modelInfo: {
    alpha: number;
    beta: number;
    phi: number;
    level: number;
    trend: number;
    residStd: number;
    band: number;
    method: string;
  };
}

export type RiskLevel = 'Low' | 'Moderate' | 'High' | 'Critical';

export interface AlertRuleConfig {
  personThreshold: number;
  forecastThreshold: number;
  enableCrowdAlert: boolean;
  enableForecastAlert: boolean;
  enableMovementAlert: boolean;
  showFloatingToasts: boolean;
}

export interface AlertNotificationItem {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  source: 'Detection' | 'Movement' | 'Forecast' | 'System';
  cameraId: string;
  timestamp: string;
  acknowledged: boolean;
  countValue?: number;
  thresholdValue?: number;
}

export type ActiveTab =
  | 'detect'
  | 'heatmap'
  | 'movement'
  | 'forecast'
  | 'alerts';
