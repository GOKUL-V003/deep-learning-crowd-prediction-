import type {
  ContinuousSegment,
  ForecastPoint,
  ForecastResult,
  ObservedPoint,
  UploadedCsvRecord,
} from '../types/crowd';
import { formatDateTimeParts, parseLocalDateTimeMs } from './csvUtils';

function median(values: number[]): number {
  if (values.length === 0) return 1;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

interface HoltParams {
  alpha: number;
  beta: number;
  phi: number;
  l0: number;
  b0: number;
}

interface HoltFit {
  params: HoltParams;
  fitted: number[];
  level: number;
  trend: number;
  sse: number;
}

function evaluateDampedHolt(series: number[], rawParams: HoltParams): HoltFit {
  const alpha = clamp(rawParams.alpha, 0.01, 0.99);
  const beta = clamp(rawParams.beta, 0.001, 0.99);
  const phi = clamp(rawParams.phi, 0.80, 0.995);
  const l0 = rawParams.l0;
  const b0 = rawParams.b0;

  let level = l0;
  let trend = b0;
  const fitted: number[] = new Array(series.length);
  let sse = 0;

  for (let t = 0; t < series.length; t++) {
    const forecastOneStep = level + phi * trend;
    fitted[t] = forecastOneStep;
    const err = series[t] - forecastOneStep;
    sse += err * err;

    const prevLevel = level;
    level = alpha * series[t] + (1 - alpha) * forecastOneStep;
    trend = beta * (level - prevLevel) + (1 - beta) * phi * trend;
  }

  return {
    params: { alpha, beta, phi, l0, b0 },
    fitted,
    level,
    trend,
    sse,
  };
}

/**
 * Nelder-Mead simplex optimizer for 5-parameter Damped Holt SSE minimization.
 */
function optimizeDampedHolt(series: number[]): HoltFit {
  const n = series.length;
  const k = Math.min(n, Math.max(3, Math.floor(n / 3)));
  // Initial OLS estimate over first k points
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < k; i++) {
    sumX += i;
    sumY += series[i];
    sumXY += i * series[i];
    sumXX += i * i;
  }
  const denom = k * sumXX - sumX * sumX;
  const initSlope = denom !== 0 ? (k * sumXY - sumX * sumY) / denom : 0;
  const initLevel = sumY / k - initSlope * (sumX / k);

  const starts: number[][] = [
    [0.35, 0.12, 0.92, initLevel, initSlope],
    [0.6, 0.25, 0.95, series[0], 0],
    [0.2, 0.05, 0.88, initLevel, initSlope * 0.5],
  ];

  const objective = (vec: number[]): number => {
    const fit = evaluateDampedHolt(series, {
      alpha: vec[0],
      beta: vec[1],
      phi: vec[2],
      l0: vec[3],
      b0: vec[4],
    });
    // Slight soft boundary penalty outside valid parameter ranges
    let penalty = 0;
    if (vec[0] < 0.01 || vec[0] > 0.99) penalty += 1e6;
    if (vec[1] < 0.001 || vec[1] > 0.99) penalty += 1e6;
    if (vec[2] < 0.80 || vec[2] > 0.995) penalty += 1e6;
    return fit.sse + penalty;
  };

  let bestFit = evaluateDampedHolt(series, {
    alpha: starts[0][0],
    beta: starts[0][1],
    phi: starts[0][2],
    l0: starts[0][3],
    b0: starts[0][4],
  });

  for (const x0 of starts) {
    const dim = x0.length;
    const simplex: Array<{ x: number[]; val: number }> = [];
    const steps = [0.12, 0.08, 0.04, Math.max(1, Math.abs(x0[3]) * 0.15), Math.max(0.25, Math.abs(x0[4]) * 0.3)];

    simplex.push({ x: [...x0], val: objective(x0) });
    for (let i = 0; i < dim; i++) {
      const xi = [...x0];
      xi[i] += steps[i];
      simplex.push({ x: xi, val: objective(xi) });
    }

    for (let iter = 0; iter < 180; iter++) {
      simplex.sort((a, b) => a.val - b.val);
      if (Math.abs(simplex[dim].val - simplex[0].val) < 1e-6) break;

      const centroid = new Array(dim).fill(0);
      for (let i = 0; i < dim; i++) {
        for (let j = 0; j < dim; j++) {
          centroid[j] += simplex[i].x[j] / dim;
        }
      }

      const worst = simplex[dim];
      const reflected = centroid.map((c, j) => c + 1.0 * (c - worst.x[j]));
      const fRef = objective(reflected);

      if (fRef < simplex[0].val) {
        const expanded = centroid.map((c, j) => c + 2.0 * (reflected[j] - c));
        const fExp = objective(expanded);
        simplex[dim] = fExp < fRef ? { x: expanded, val: fExp } : { x: reflected, val: fRef };
      } else if (fRef < simplex[dim - 1].val) {
        simplex[dim] = { x: reflected, val: fRef };
      } else {
        const contracted =
          fRef < worst.val
            ? centroid.map((c, j) => c + 0.5 * (reflected[j] - c))
            : centroid.map((c, j) => c + 0.5 * (worst.x[j] - c));
        const fCon = objective(contracted);
        if (fCon < Math.min(fRef, worst.val)) {
          simplex[dim] = { x: contracted, val: fCon };
        } else {
          for (let i = 1; i <= dim; i++) {
            simplex[i].x = simplex[i].x.map((v, j) => simplex[0].x[j] + 0.5 * (v - simplex[0].x[j]));
            simplex[i].val = objective(simplex[i].x);
          }
        }
      }
    }

    simplex.sort((a, b) => a.val - b.val);
    const candidate = evaluateDampedHolt(series, {
      alpha: simplex[0].x[0],
      beta: simplex[0].x[1],
      phi: simplex[0].x[2],
      l0: simplex[0].x[3],
      b0: simplex[0].x[4],
    });
    if (candidate.sse < bestFit.sse) {
      bestFit = candidate;
    }
  }

  return bestFit;
}

/**
 * Mirrors Cell 10 of `crowd_count_colab.ipynb`:
 * 1. Filter by cameraId
 * 2. Compute median sampling step (>= 1s)
 * 3. Split continuous segments where gap > 3 * step
 * 4. Take the most recent continuous recording
 * 5. Resample onto an even `step`s time grid & interpolate small gaps
 * 6. Require >= 10 points
 * 7. Fit Damped Holt Exponential Smoothing & forecast next N minutes
 */
export function runDampedHoltForecast(
  records: UploadedCsvRecord[],
  cameraId: string,
  forecastMinutes: number,
): ForecastResult {
  if (!Number.isFinite(forecastMinutes) || forecastMinutes <= 0) {
    throw new Error('Forecast duration must be greater than 0 minutes.');
  }

  const camRecords = records
    .filter((r) => r.camera_id === cameraId)
    .map((r) => ({
      ...r,
      ms: parseLocalDateTimeMs(r.datetime),
    }))
    .filter((r) => !Number.isNaN(r.ms))
    .sort((a, b) => a.ms - b.ms);

  if (camRecords.length === 0) {
    const avail = Array.from(new Set(records.map((r) => r.camera_id)));
    throw new Error(
      `No data for camera '${cameraId}'. Available: ${avail.length ? avail.join(', ') : 'none'}`,
    );
  }

  const diffsSec: number[] = [];
  for (let i = 1; i < camRecords.length; i++) {
    const diff = (camRecords[i].ms - camRecords[i - 1].ms) / 1000;
    if (diff > 0) diffsSec.push(diff);
  }
  const step = diffsSec.length > 0 ? Math.max(1, Math.round(median(diffsSec))) : 1;

  // Segment splitting: gap > 3 * step starts a new continuous recording
  const segmented: Array<Array<(typeof camRecords)[number]>> = [[camRecords[0]]];
  for (let i = 1; i < camRecords.length; i++) {
    const gapSec = (camRecords[i].ms - camRecords[i - 1].ms) / 1000;
    if (gapSec > 3 * step) {
      segmented.push([camRecords[i]]);
    } else {
      segmented[segmented.length - 1].push(camRecords[i]);
    }
  }

  const segmentsSummary: ContinuousSegment[] = segmented.map((seg, idx) => ({
    segmentIndex: idx + 1,
    startTime: seg[0].datetime,
    endTime: seg[seg.length - 1].datetime,
    pointCount: seg.length,
    isLatest: idx === segmented.length - 1,
  }));

  const latestSeg = segmented[segmented.length - 1];
  const stepMs = step * 1000;
  const originMs = latestSeg[0].ms;
  const endMs = latestSeg[latestSeg.length - 1].ms;
  const totalBins = Math.floor((endMs - originMs) / stepMs) + 1;

  // Resample to even `step`s time grid (mean per bin)
  const binSums = new Array<number>(totalBins).fill(0);
  const binCounts = new Array<number>(totalBins).fill(0);
  for (const pt of latestSeg) {
    const idx = Math.round((pt.ms - originMs) / stepMs);
    if (idx >= 0 && idx < totalBins) {
      binSums[idx] += pt.person_count;
      binCounts[idx] += 1;
    }
  }

  const gridValues: Array<number | null> = binSums.map((s, idx) =>
    binCounts[idx] > 0 ? s / binCounts[idx] : null,
  );

  // Linear interpolation for interior gaps + ffill / bfill for edge gaps
  let lastValidIdx = -1;
  for (let i = 0; i < gridValues.length; i++) {
    if (gridValues[i] !== null) {
      if (lastValidIdx === -1 && i > 0) {
        // backfill start
        for (let k = 0; k < i; k++) gridValues[k] = gridValues[i];
      } else if (lastValidIdx !== -1 && i - lastValidIdx > 1) {
        const startVal = gridValues[lastValidIdx]!;
        const endVal = gridValues[i]!;
        const span = i - lastValidIdx;
        for (let k = 1; k < span; k++) {
          gridValues[lastValidIdx + k] = startVal + ((endVal - startVal) * k) / span;
        }
      }
      lastValidIdx = i;
    }
  }
  if (lastValidIdx !== -1 && lastValidIdx < gridValues.length - 1) {
    for (let k = lastValidIdx + 1; k < gridValues.length; k++) {
      gridValues[k] = gridValues[lastValidIdx];
    }
  }

  const series = gridValues.map((v) => v ?? 0);

  if (series.length < 10) {
    throw new Error(
      `Only ${series.length} points in the latest continuous recording. At least 10 are needed. Use a longer video or a smaller sampling interval.`,
    );
  }

  const observedSeries: ObservedPoint[] = series.map((val, idx) => {
    const ts = originMs + idx * stepMs;
    return {
      datetime: formatDateTimeParts(new Date(ts)).datetime,
      timestampMs: ts,
      value: Number(val.toFixed(2)),
    };
  });

  const fit = optimizeDampedHolt(series);

  // Residual population std (matching np.std(series - fit.fittedvalues))
  const residuals = series.map((y, idx) => y - fit.fitted[idx]);
  const meanResid = residuals.reduce((acc, r) => acc + r, 0) / residuals.length;
  const variance =
    residuals.reduce((acc, r) => acc + (r - meanResid) * (r - meanResid), 0) / residuals.length;
  const residStd = Math.sqrt(variance);
  const band = 1.96 * residStd;

  const stepsAhead = Math.min(Math.max(1, Math.ceil((forecastMinutes * 60) / step)), 500);
  const lastObservedMs = originMs + (series.length - 1) * stepMs;

  const forecastPoints: ForecastPoint[] = [];
  let phiSum = 0;
  let phiPow = 1;
  for (let h = 1; h <= stepsAhead; h++) {
    phiPow *= fit.params.phi;
    phiSum += phiPow;
    const rawPred = Math.max(0, fit.level + phiSum * fit.trend);
    const rawLower = Math.max(0, rawPred - band);
    const rawUpper = rawPred + band;

    const ts = lastObservedMs + h * stepMs;
    const parts = formatDateTimeParts(new Date(ts));
    forecastPoints.push({
      date: parts.date,
      time: parts.time,
      datetime: parts.datetime,
      timestampMs: ts,
      camera_id: cameraId,
      predicted_person_count: Math.round(rawPred),
      lower_estimate: Math.round(rawLower),
      upper_estimate: Math.round(rawUpper),
      rawPredicted: Number(rawPred.toFixed(2)),
      rawLower: Number(rawLower.toFixed(2)),
      rawUpper: Number(rawUpper.toFixed(2)),
    });
  }

  return {
    cameraId,
    forecastMinutes,
    stepSec: step,
    stepsAhead,
    segments: segmentsSummary,
    observedSeries,
    forecastPoints,
    modelInfo: {
      alpha: Number(fit.params.alpha.toFixed(3)),
      beta: Number(fit.params.beta.toFixed(3)),
      phi: Number(fit.params.phi.toFixed(3)),
      level: Number(fit.level.toFixed(2)),
      trend: Number(fit.trend.toFixed(3)),
      residStd: Number(residStd.toFixed(2)),
      band: Number(band.toFixed(2)),
      method: 'Damped Holt Exponential Smoothing (Additive Trend)',
    },
  };
}
