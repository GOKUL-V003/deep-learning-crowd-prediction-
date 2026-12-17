import type { CrowdCountRow, ForecastPoint, ParsedCsvDataset, UploadedCsvRecord } from '../types/crowd';

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatDateTimeParts(date: Date): {
  date: string;
  time: string;
  datetime: string;
  compact: string;
} {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const mm = pad2(date.getMinutes());
  const ss = pad2(date.getSeconds());
  return {
    date: `${y}-${m}-${d}`,
    time: `${hh}:${mm}:${ss}`,
    datetime: `${y}-${m}-${d} ${hh}:${mm}:${ss}`,
    compact: `${y}${m}${d}_${hh}${mm}${ss}`,
  };
}

/**
 * Parses "YYYY-MM-DD HH:MM:SS" or ISO strings into local epoch milliseconds
 * without unintended UTC shifting for naive timestamps.
 */
export function parseLocalDateTimeMs(raw: string): number {
  const s = raw.trim();
  const match = s.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/,
  );
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const hour = match[4] !== undefined ? Number(match[4]) : 0;
    const min = match[5] !== undefined ? Number(match[5]) : 0;
    const sec = match[6] !== undefined ? Number(match[6]) : 0;
    const dt = new Date(year, month, day, hour, min, sec, 0);
    if (!Number.isNaN(dt.getTime())) {
      return dt.getTime();
    }
  }
  const fallback = new Date(s).getTime();
  return fallback;
}

export function validateRecordingStartInput(raw: string): Date {
  const trimmed = raw.trim();
  if (!trimmed) {
    const now = new Date();
    now.setMilliseconds(0);
    return now;
  }
  const match = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2}):(\d{2})$/,
  );
  if (!match) {
    throw new Error('Recording start must follow YYYY-MM-DD HH:MM:SS format (or leave blank for current time).');
  }
  const ms = parseLocalDateTimeMs(trimmed);
  const dt = new Date(ms);
  if (Number.isNaN(dt.getTime())) {
    throw new Error('Invalid recording start date/time.');
  }
  return dt;
}

function escapeCsvCell(val: string | number): string {
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeCrowdCountsCsv(rows: CrowdCountRow[]): string {
  const header = [
    'date',
    'time',
    'datetime',
    'camera_id',
    'video_time_sec',
    'sampling_interval_sec',
    'person_count',
  ];
  const lines = [header.join(',')];
  for (const row of rows) {
    lines.push(
      [
        row.date,
        row.time,
        row.datetime,
        row.camera_id,
        row.video_time_sec,
        row.sampling_interval_sec,
        row.person_count,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n');
}

export function serializeForecastCsv(points: ForecastPoint[]): string {
  const header = [
    'date',
    'time',
    'camera_id',
    'predicted_person_count',
    'lower_estimate',
    'upper_estimate',
  ];
  const lines = [header.join(',')];
  for (const pt of points) {
    lines.push(
      [
        pt.date,
        pt.time,
        pt.camera_id,
        pt.predicted_person_count,
        pt.lower_estimate,
        pt.upper_estimate,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n');
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Parses and merges one or more Part A CSV files, validating required columns
 * (`datetime`, `camera_id`, `person_count`) and deduplicating on `(camera_id, datetime)`.
 */
export function parseAndMergeCsvFiles(
  files: Array<{ name: string; content: string }>,
): ParsedCsvDataset {
  const needed = ['datetime', 'camera_id', 'person_count'];
  const allRows: Array<UploadedCsvRecord & { _ms: number }> = [];

  for (const file of files) {
    const rawLines = file.content
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (rawLines.length < 2) {
      throw new Error(`${file.name} has no data rows.`);
    }

    const headers = parseCsvLine(rawLines[0]);
    const headerIndex = new Map<string, number>();
    headers.forEach((h, idx) => headerIndex.set(h, idx));

    const missing = needed.filter((col) => !headerIndex.has(col));
    if (missing.length > 0) {
      throw new Error(`${file.name} is missing columns: ${missing.join(', ')}`);
    }

    const dtIdx = headerIndex.get('datetime')!;
    const camIdx = headerIndex.get('camera_id')!;
    const countIdx = headerIndex.get('person_count')!;
    const dateIdx = headerIndex.get('date');
    const timeIdx = headerIndex.get('time');
    const videoTimeIdx = headerIndex.get('video_time_sec');
    const intervalIdx = headerIndex.get('sampling_interval_sec');

    for (let r = 1; r < rawLines.length; r++) {
      const cells = parseCsvLine(rawLines[r]);
      if (cells.length < headers.length) continue;

      const dtStr = cells[dtIdx];
      const camStr = cells[camIdx];
      const countNum = Number(cells[countIdx]);
      const ms = parseLocalDateTimeMs(dtStr);

      if (!dtStr || !camStr || Number.isNaN(countNum) || Number.isNaN(ms)) {
        continue;
      }

      const normalizedDt = formatDateTimeParts(new Date(ms));
      allRows.push({
        date: dateIdx !== undefined ? cells[dateIdx] : normalizedDt.date,
        time: timeIdx !== undefined ? cells[timeIdx] : normalizedDt.time,
        datetime: normalizedDt.datetime,
        camera_id: camStr,
        video_time_sec: videoTimeIdx !== undefined ? Number(cells[videoTimeIdx]) : undefined,
        sampling_interval_sec: intervalIdx !== undefined ? Number(cells[intervalIdx]) : undefined,
        person_count: countNum,
        _ms: ms,
      });
    }
  }

  if (allRows.length === 0) {
    throw new Error('No valid records could be parsed from the uploaded CSV file(s).');
  }

  // Deduplicate by (camera_id, datetime) keeping first occurrence, then sort chronologically
  const seen = new Set<string>();
  const deduped: Array<UploadedCsvRecord & { _ms: number }> = [];
  for (const row of allRows) {
    const key = `${row.camera_id}__${row._ms}`;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(row);
    }
  }
  deduped.sort((a, b) => a._ms - b._ms);

  const cameras = Array.from(new Set(deduped.map((r) => r.camera_id)));
  const minDatetime = deduped[0].datetime;
  const maxDatetime = deduped[deduped.length - 1].datetime;

  return {
    records: deduped.map(({ _ms: _, ...rest }) => rest),
    cameras,
    filesCount: files.length,
    fileNames: files.map((f) => f.name),
    minDatetime,
    maxDatetime,
  };
}

/**
 * Generates two realistic Part A CSV files (with an earlier segment + a recent continuous segment
 * showing an upward foot-traffic wave) so users can test Part B forecasting immediately.
 */
export function buildSampleCsvFiles(): Array<{ name: string; content: string }> {
  const now = new Date();
  now.setSeconds(0, 0);

  // File 1: Yesterday morning recording for cam_01 (15 points @ 10s interval)
  const seg1Start = new Date(now.getTime() - 24 * 3600 * 1000);
  const rows1: CrowdCountRow[] = [];
  for (let i = 0; i < 15; i++) {
    const dt = new Date(seg1Start.getTime() + i * 10_000);
    const parts = formatDateTimeParts(dt);
    const count = Math.max(2, Math.round(9 + 3 * Math.sin(i * 0.45)));
    rows1.push({
      date: parts.date,
      time: parts.time,
      datetime: parts.datetime,
      camera_id: 'cam_01',
      video_time_sec: i * 10,
      sampling_interval_sec: 10,
      person_count: count,
    });
  }

  // File 2: Recent continuous recording for cam_01 (36 points @ 10s = 6 min) + cam_02 (24 points)
  const seg2Start = new Date(now.getTime() - 36 * 10_000);
  const rows2: CrowdCountRow[] = [];
  for (let i = 0; i < 36; i++) {
    const dt = new Date(seg2Start.getTime() + i * 10_000);
    const parts = formatDateTimeParts(dt);
    // Steady crowd growth with realistic micro-variation
    const wave = Math.sin(i * 0.35) * 1.4;
    const trend = 12 + i * 0.55;
    const count = Math.max(1, Math.round(trend + wave));
    rows2.push({
      date: parts.date,
      time: parts.time,
      datetime: parts.datetime,
      camera_id: 'cam_01',
      video_time_sec: i * 10,
      sampling_interval_sec: 10,
      person_count: count,
    });
  }

  // Also add cam_02 (gate_north) in File 2 to demonstrate camera filtering
  for (let i = 0; i < 24; i++) {
    const dt = new Date(seg2Start.getTime() + i * 15_000);
    const parts = formatDateTimeParts(dt);
    const count = Math.max(1, Math.round(28 - i * 0.45 + Math.cos(i * 0.5) * 1.8));
    rows2.push({
      date: parts.date,
      time: parts.time,
      datetime: parts.datetime,
      camera_id: 'gate_north',
      video_time_sec: i * 15,
      sampling_interval_sec: 15,
      person_count: count,
    });
  }

  const p1 = formatDateTimeParts(seg1Start);
  const p2 = formatDateTimeParts(seg2Start);
  return [
    {
      name: `crowd_counts_cam_01_${p1.compact}.csv`,
      content: serializeCrowdCountsCsv(rows1),
    },
    {
      name: `crowd_counts_multi_${p2.compact}.csv`,
      content: serializeCrowdCountsCsv(rows2),
    },
  ];
}
