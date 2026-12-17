import { describe, expect, it } from 'vitest';
import {
  buildSampleCsvFiles,
  parseAndMergeCsvFiles,
  serializeCrowdCountsCsv,
  serializeForecastCsv,
  validateRecordingStartInput,
} from '../csvUtils';
import { runDampedHoltForecast } from '../holtForecaster';
import { computeSampleTimestamps, isSupportedVideoFilename } from '../videoDetector';
import { analyzeMovementTelemetry } from '../movementAnalyzer';

describe('CrowdSight CSV & Detection helpers', () => {
  it('validates supported video extensions (MP4, AVI, MOV)', () => {
    expect(isSupportedVideoFilename('gate.mp4')).toBe(true);
    expect(isSupportedVideoFilename('drone.MOV')).toBe(true);
    expect(isSupportedVideoFilename('cctv.avi')).toBe(true);
    expect(isSupportedVideoFilename('clip.mkv')).toBe(false);
  });

  it('computes timestamp schedule matching np.arange(0, duration, interval)', () => {
    // 300s (5 min) at 5s interval = 60 frames, at 30s = 10 frames
    expect(computeSampleTimestamps(300, 5).length).toBe(60);
    expect(computeSampleTimestamps(300, 30).length).toBe(10);
    expect(computeSampleTimestamps(300, 1).length).toBe(300);
  });

  it('validates recording start format or defaults to now', () => {
    const dt = validateRecordingStartInput('2026-12-17 14:30:00');
    expect(dt.getFullYear()).toBe(2026);
    expect(dt.getMonth()).toBe(11);
    expect(dt.getDate()).toBe(17);
    expect(dt.getHours()).toBe(14);
    expect(dt.getMinutes()).toBe(30);

    expect(() => validateRecordingStartInput('17/12/2026')).toThrow();
  });

  it('parses, merges, and deduplicates multiple CSV files', () => {
    const sample = buildSampleCsvFiles();
    // Duplicate first file to verify deduplication
    const merged = parseAndMergeCsvFiles([sample[0], sample[0], sample[1]]);
    expect(merged.cameras).toEqual(['cam_01', 'gate_north']);
    // 15 (cam_01 yesterday) + 36 (cam_01 today) + 24 (gate_north) = 75 unique records
    expect(merged.records.length).toBe(75);
  });

  it('rejects CSV files missing required columns', () => {
    expect(() =>
      parseAndMergeCsvFiles([
        { name: 'bad.csv', content: 'date,time,person_count\n2026-12-17,10:00:00,5' },
      ]),
    ).toThrow(/missing columns/i);
  });

  it('serializes Part A and Part B CSV schemas cleanly', () => {
    const partACsv = serializeCrowdCountsCsv([
      {
        date: '2026-12-17',
        time: '10:00:00',
        datetime: '2026-12-17 10:00:00',
        camera_id: 'cam_01',
        video_time_sec: 0,
        sampling_interval_sec: 5,
        person_count: 12,
      },
    ]);
    expect(partACsv.split('\n')[0]).toBe(
      'date,time,datetime,camera_id,video_time_sec,sampling_interval_sec,person_count',
    );

    const sample = buildSampleCsvFiles();
    const merged = parseAndMergeCsvFiles(sample);
    const fc = runDampedHoltForecast(merged.records, 'cam_01', 10);
    const partBCsv = serializeForecastCsv(fc.forecastPoints);
    expect(partBCsv.split('\n')[0]).toBe(
      'date,time,camera_id,predicted_person_count,lower_estimate,upper_estimate',
    );
  });
});

describe('Damped Holt Forecasting Engine', () => {
  it('splits continuous segments on gap > 3 * step and forecasts from latest segment', () => {
    const sample = buildSampleCsvFiles();
    const merged = parseAndMergeCsvFiles(sample);
    const result = runDampedHoltForecast(merged.records, 'cam_01', 10);

    expect(result.segments.length).toBe(2);
    expect(result.segments[0].isLatest).toBe(false);
    expect(result.segments[1].isLatest).toBe(true);
    expect(result.segments[1].pointCount).toBe(36);
    expect(result.stepSec).toBe(10);
    expect(result.stepsAhead).toBe(60); // 10 min * 60s / 10s
    expect(result.forecastPoints.length).toBe(60);
    expect(result.forecastPoints.every((p) => p.predicted_person_count >= 0)).toBe(true);
    expect(result.forecastPoints.every((p) => p.lower_estimate <= p.upper_estimate)).toBe(true);
  });

  it('throws clear error when latest continuous recording has fewer than 10 points', () => {
    const rows = Array.from({ length: 6 }, (_, i) => ({
      datetime: `2026-12-17 10:00:${String(i * 5).padStart(2, '0')}`,
      camera_id: 'cam_short',
      person_count: 5 + i,
    }));
    expect(() => runDampedHoltForecast(rows, 'cam_short', 5)).toThrow(/At least 10 are needed/i);
  });
});

describe('Movement & Unsafe Behaviour Analyzer', () => {
  it('computes flow vectors, clustering score, and flags rapid surges/dense clusters', () => {
    const telemetry = [
      {
        videoTimeSec: 0,
        datetime: '2026-12-17 10:00:00',
        personCount: 2,
        boxes: [
          { cx: 0.2, cy: 0.5, fx: 0.2, fy: 0.55, w: 0.05, h: 0.12, score: 0.9 },
          { cx: 0.25, cy: 0.5, fx: 0.25, fy: 0.55, w: 0.05, h: 0.12, score: 0.85 },
        ],
      },
      {
        videoTimeSec: 2,
        datetime: '2026-12-17 10:00:02',
        personCount: 7,
        boxes: [
          { cx: 0.3, cy: 0.5, fx: 0.3, fy: 0.55, w: 0.05, h: 0.12, score: 0.9 },
          { cx: 0.32, cy: 0.51, fx: 0.32, fy: 0.56, w: 0.05, h: 0.12, score: 0.88 },
          { cx: 0.34, cy: 0.5, fx: 0.34, fy: 0.55, w: 0.05, h: 0.12, score: 0.87 },
          { cx: 0.33, cy: 0.52, fx: 0.33, fy: 0.57, w: 0.05, h: 0.12, score: 0.86 },
          { cx: 0.35, cy: 0.53, fx: 0.35, fy: 0.58, w: 0.05, h: 0.12, score: 0.85 },
          { cx: 0.31, cy: 0.53, fx: 0.31, fy: 0.58, w: 0.05, h: 0.12, score: 0.84 },
          { cx: 0.34, cy: 0.54, fx: 0.34, fy: 0.59, w: 0.05, h: 0.12, score: 0.83 },
        ],
      },
    ];
    const summary = analyzeMovementTelemetry(telemetry);
    expect(summary.vectors.length).toBeGreaterThan(0);
    expect(summary.clusteringScore).toBeGreaterThan(50);
    expect(summary.events.some((e) => e.type === 'Rapid Crowd Surge')).toBe(true);
    expect(summary.events.some((e) => e.type === 'Dense Clustering')).toBe(true);
  });
});
