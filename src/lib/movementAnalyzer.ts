import type { DetectionResult, FrameTelemetry, NormalizedBox } from '../types/crowd';
import { formatDateTimeParts } from './csvUtils';

export interface FlowVector {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  speedNormPerSec: number;
  videoTimeSec: number;
}

export interface UnsafeEvent {
  id: string;
  videoTimeSec: number;
  datetime: string;
  type: 'Dense Clustering' | 'Rapid Crowd Surge' | 'High Velocity / Scattering' | 'Bottleneck Dwell';
  severity: 'moderate' | 'high';
  description: string;
  zoneLabel: string;
}

export interface MovementSummary {
  avgSpeedNormPerSec: number;
  peakSpeedNormPerSec: number;
  dominantDirection: string;
  dominantAngleDeg: number;
  clusteringScore: number; // 0..100 (higher = tighter spatial bunching)
  turbulenceIndex: number; // 0..100 (variance of movement directions)
  vectors: FlowVector[];
  events: UnsafeEvent[];
  frameMetrics: Array<{
    videoTimeSec: number;
    datetime: string;
    personCount: number;
    avgSpeed: number;
    clustering: number;
  }>;
}

function directionFromAngle(deg: number): string {
  const dirs = ['East →', 'South-East ↘', 'South ↓', 'South-West ↙', 'West ←', 'North-West ↖', 'North ↑', 'North-East ↗'];
  const norm = ((deg % 360) + 360) % 360;
  const idx = Math.round(norm / 45) % 8;
  return dirs[idx];
}

function zoneName(x: number, y: number): string {
  const col = x < 0.33 ? 'West' : x > 0.66 ? 'East' : 'Center';
  const row = y < 0.33 ? 'North' : y > 0.66 ? 'South' : 'Mid';
  return `${row}-${col} Zone`;
}

/**
 * Computes frame-to-frame centroid tracking, spatial clustering, flow vectors,
 * and heuristic anomaly / unsafe-behaviour flags from normalized detection telemetry.
 */
export function analyzeMovementTelemetry(telemetry: FrameTelemetry[]): MovementSummary {
  if (telemetry.length === 0) {
    return {
      avgSpeedNormPerSec: 0,
      peakSpeedNormPerSec: 0,
      dominantDirection: 'Stationary',
      dominantAngleDeg: 0,
      clusteringScore: 0,
      turbulenceIndex: 0,
      vectors: [],
      events: [],
      frameMetrics: [],
    };
  }

  const vectors: FlowVector[] = [];
  const events: UnsafeEvent[] = [];
  const frameMetrics: MovementSummary['frameMetrics'] = [];
  const angles: number[] = [];

  for (let i = 0; i < telemetry.length; i++) {
    const curr = telemetry[i];
    const boxes = curr.boxes;

    // 1. Pairwise proximity / clustering score for this frame
    let closePairs = 0;
    let totalPairs = 0;
    let minClusterCenter = { x: 0.5, y: 0.5 };
    if (boxes.length >= 2) {
      for (let a = 0; a < boxes.length; a++) {
        for (let b = a + 1; b < boxes.length; b++) {
          totalPairs++;
          const dist = Math.hypot(boxes[a].fx - boxes[b].fx, boxes[a].fy - boxes[b].fy);
          if (dist < 0.14) {
            closePairs++;
            minClusterCenter = {
              x: (boxes[a].fx + boxes[b].fx) / 2,
              y: (boxes[a].fy + boxes[b].fy) / 2,
            };
          }
        }
      }
    }
    const clustering = totalPairs > 0 ? Math.min(100, Math.round((closePairs / totalPairs) * 140)) : 0;

    // 2. Nearest-neighbor centroid matching with previous frame
    let frameSpeedSum = 0;
    let matchedCount = 0;

    if (i > 0) {
      const prev = telemetry[i - 1];
      const dt = Math.max(0.25, curr.videoTimeSec - prev.videoTimeSec);
      const usedPrev = new Set<number>();

      for (const b of boxes) {
        let bestIdx = -1;
        let bestDist = 0.25; // max jump normalized distance between sampled frames
        for (let pIdx = 0; pIdx < prev.boxes.length; pIdx++) {
          if (usedPrev.has(pIdx)) continue;
          const pb = prev.boxes[pIdx];
          const d = Math.hypot(b.fx - pb.fx, b.fy - pb.fy);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = pIdx;
          }
        }

        if (bestIdx !== -1) {
          usedPrev.add(bestIdx);
          const pb = prev.boxes[bestIdx];
          const speed = bestDist / dt;
          frameSpeedSum += speed;
          matchedCount++;

          if (bestDist > 0.008) {
            const angle = (Math.atan2(b.fy - pb.fy, b.fx - pb.fx) * 180) / Math.PI;
            angles.push(angle);
            vectors.push({
              fromX: pb.fx,
              fromY: pb.fy,
              toX: b.fx,
              toY: b.fy,
              speedNormPerSec: Number(speed.toFixed(4)),
              videoTimeSec: curr.videoTimeSec,
            });
          }
        }
      }

      // Flag rapid crowd count surge
      const countJump = curr.personCount - prev.personCount;
      if (countJump >= 4 && countJump / Math.max(1, prev.personCount) >= 0.45) {
        events.push({
          id: `surge-${i}`,
          videoTimeSec: curr.videoTimeSec,
          datetime: curr.datetime,
          type: 'Rapid Crowd Surge',
          severity: countJump >= 7 ? 'high' : 'moderate',
          description: `Sudden inflow of +${countJump} people within ${dt.toFixed(1)}s (${prev.personCount} → ${curr.personCount}).`,
          zoneLabel: 'Frame-wide',
        });
      }
    }

    const avgFrameSpeed = matchedCount > 0 ? frameSpeedSum / matchedCount : 0;
    frameMetrics.push({
      videoTimeSec: curr.videoTimeSec,
      datetime: curr.datetime,
      personCount: curr.personCount,
      avgSpeed: Number(avgFrameSpeed.toFixed(4)),
      clustering,
    });

    if (clustering >= 55 && curr.personCount >= 5) {
      events.push({
        id: `cluster-${i}`,
        videoTimeSec: curr.videoTimeSec,
        datetime: curr.datetime,
        type: 'Dense Clustering',
        severity: clustering >= 78 ? 'high' : 'moderate',
        description: `${curr.personCount} individuals tightly bunched (${clustering}% proximity clustering).`,
        zoneLabel: zoneName(minClusterCenter.x, minClusterCenter.y),
      });
    }

    if (avgFrameSpeed >= 0.08 && matchedCount >= 3) {
      events.push({
        id: `vel-${i}`,
        videoTimeSec: curr.videoTimeSec,
        datetime: curr.datetime,
        type: 'High Velocity / Scattering',
        severity: avgFrameSpeed >= 0.13 ? 'high' : 'moderate',
        description: `Fast collective displacement (${(avgFrameSpeed * 100).toFixed(1)}% frame/s across ${matchedCount} tracked subjects).`,
        zoneLabel: 'Active Corridor',
      });
    }
  }

  const avgSpeed =
    frameMetrics.length > 0
      ? frameMetrics.reduce((acc, m) => acc + m.avgSpeed, 0) / frameMetrics.length
      : 0;
  const peakSpeed =
    frameMetrics.length > 0 ? Math.max(...frameMetrics.map((m) => m.avgSpeed)) : 0;
  const avgClustering =
    frameMetrics.length > 0
      ? Math.round(frameMetrics.reduce((acc, m) => acc + m.clustering, 0) / frameMetrics.length)
      : 0;

  // Circular mean angle & directional turbulence (1 - R)
  let dominantAngleDeg = 0;
  let turbulenceIndex = 0;
  if (angles.length > 0) {
    let sumSin = 0;
    let sumCos = 0;
    for (const a of angles) {
      const rad = (a * Math.PI) / 180;
      sumSin += Math.sin(rad);
      sumCos += Math.cos(rad);
    }
    const r = Math.hypot(sumCos, sumSin) / angles.length;
    dominantAngleDeg = (Math.atan2(sumSin, sumCos) * 180) / Math.PI;
    turbulenceIndex = Math.round((1 - r) * 100);
  }

  // Deduplicate repetitive consecutive events of the same type within 6s
  const filteredEvents: UnsafeEvent[] = [];
  for (const ev of events) {
    const recentSame = filteredEvents.find(
      (f) => f.type === ev.type && Math.abs(f.videoTimeSec - ev.videoTimeSec) < 6,
    );
    if (!recentSame) {
      filteredEvents.push(ev);
    }
  }

  return {
    avgSpeedNormPerSec: Number(avgSpeed.toFixed(4)),
    peakSpeedNormPerSec: Number(peakSpeed.toFixed(4)),
    dominantDirection: angles.length > 0 ? directionFromAngle(dominantAngleDeg) : 'Low Motion',
    dominantAngleDeg: Math.round(dominantAngleDeg),
    clusteringScore: avgClustering,
    turbulenceIndex,
    vectors,
    events: filteredEvents,
    frameMetrics,
  };
}

/**
 * Generates realistic multi-hotspot crowd detection telemetry + reference backdrop
 * so Tab 2 (Heatmap) and Tab 3 (Movement & Unsafe Behaviour) can be explored in 1 click.
 */
export function buildSampleDetectionTelemetry(): DetectionResult {
  const now = new Date();
  now.setMilliseconds(0);
  const startParts = formatDateTimeParts(now);

  // Create clean SVG-to-dataURL plaza backdrop for heatmap & vector overlay
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#E8EDF5';
    ctx.fillRect(0, 0, 640, 360);
    // Walkway corridors & entrance zones
    ctx.fillStyle = '#D6DFEC';
    ctx.fillRect(0, 120, 640, 130);
    ctx.fillRect(250, 0, 150, 360);
    ctx.strokeStyle = '#B9C6D8';
    ctx.lineWidth = 2;
    ctx.strokeRect(40, 40, 175, 65);
    ctx.strokeRect(435, 40, 165, 65);
    ctx.strokeRect(40, 265, 175, 65);
    ctx.strokeRect(435, 265, 165, 65);
    ctx.fillStyle = '#64748B';
    ctx.font = '600 12px Inter, sans-serif';
    ctx.fillText('NORTH GATE', 284, 24);
    ctx.fillText('MAIN PLAZA CONCOURSE', 248, 190);
    ctx.fillText('SOUTH EXIT', 288, 344);
    ctx.fillText('KIOSK A', 100, 77);
    ctx.fillText('TICKET BOOTH', 475, 77);
  }
  const referenceFrameUrl = canvas.toDataURL('image/png');

  const frameTelemetry: FrameTelemetry[] = [];
  const rows = [];

  // 20 sampled frames @ 2s interval (40s total) with realistic hotspots & movement
  for (let i = 0; i < 20; i++) {
    const t = i * 2;
    const dt = new Date(now.getTime() + t * 1000);
    const parts = formatDateTimeParts(dt);
    const boxes: NormalizedBox[] = [];

    // Hotspot 1: Central-South concourse gathering (grows mid-clip)
    const hubCount = i >= 6 && i <= 15 ? 7 : 3;
    for (let k = 0; k < hubCount; k++) {
      const angle = k * 0.9 + i * 0.15;
      const rad = i >= 8 && i <= 13 ? 0.045 : 0.08;
      const fx = 0.56 + Math.cos(angle) * rad;
      const fy = 0.62 + Math.sin(angle) * rad * 0.8;
      boxes.push({ cx: fx, cy: fy - 0.04, fx, fy, w: 0.04, h: 0.11, score: 0.82 });
    }

    // Hotspot 2: West-Center entry stream moving East-Southeast
    const walkers = 4 + (i % 3);
    for (let w = 0; w < walkers; w++) {
      const fx = Math.min(0.92, 0.16 + ((i * 0.032 + w * 0.12) % 0.72));
      const fy = 0.43 + Math.sin(i * 0.4 + w) * 0.03;
      boxes.push({ cx: fx, cy: fy - 0.04, fx, fy, w: 0.04, h: 0.11, score: 0.76 });
    }

    // Hotspot 3: Ticket booth queue (East-North)
    for (let q = 0; q < 3; q++) {
      const fx = 0.78 + q * 0.035;
      const fy = 0.27 + (i % 2) * 0.008;
      boxes.push({ cx: fx, cy: fy - 0.04, fx, fy, w: 0.038, h: 0.10, score: 0.79 });
    }

    frameTelemetry.push({
      videoTimeSec: t,
      datetime: parts.datetime,
      personCount: boxes.length,
      boxes,
    });

    rows.push({
      date: parts.date,
      time: parts.time,
      datetime: parts.datetime,
      camera_id: 'cam_01',
      video_time_sec: t,
      sampling_interval_sec: 2,
      person_count: boxes.length,
    });
  }

  const counts = rows.map((r) => r.person_count);
  return {
    metadata: {
      fileName: 'sample_concourse_telemetry.mp4',
      fileSizeBytes: 2_480_000,
      width: 640,
      height: 360,
      fps: 30,
      totalFrames: 1200,
      durationSec: 40,
      format: 'MP4',
    },
    settings: {
      samplingIntervalSec: 2,
      confidence: 0.35,
      modelName: 'yolo11n.pt',
      imageSize: 960,
      cameraId: 'cam_01',
      recordingStart: startParts.datetime,
      previewCount: 6,
    },
    recordingStartUsed: startParts.datetime,
    rows,
    previews: [],
    frameTelemetry,
    referenceFrameUrl,
    stats: {
      max: Math.max(...counts),
      mean: Number((counts.reduce((a, b) => a + b, 0) / counts.length).toFixed(1)),
      min: Math.min(...counts),
      totalFramesAnalysed: rows.length,
    },
    engineUsed: 'browser',
    modelLabel: 'Sample Concourse Telemetry',
    csvFilename: `crowd_counts_cam_01_${startParts.compact}.csv`,
  };
}
