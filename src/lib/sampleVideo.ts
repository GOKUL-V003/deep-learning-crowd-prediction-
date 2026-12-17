/**
 * Generates an animated 18-second pedestrian plaza test video directly in the browser
 * so users can test real ML person detection without needing an external CCTV file.
 */
export async function generateSampleCrowdVideoFile(): Promise<File> {
  const width = 640;
  const height = 360;
  const durationMs = 15000;
  const fps = 15;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');

  if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
    throw new Error('Your browser does not support in-browser video recording for sample generation.');
  }

  const stream = canvas.captureStream(fps);
  const mimeCandidates = [
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const recorder = mimeType
    ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1_500_000 })
    : new MediaRecorder(stream);

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  interface Walker {
    x: number;
    y: number;
    vx: number;
    scale: number;
    shirt: string;
    pants: string;
    phase: number;
    enterAt: number;
    exitAt: number;
  }

  const shirts = ['#2563EB', '#DC2626', '#059669', '#D97706', '#7C3AED', '#0891B2', '#334155', '#EC4899'];
  const walkers: Walker[] = Array.from({ length: 14 }, (_, idx) => {
    const dir = idx % 2 === 0 ? 1 : -1;
    const laneY = 170 + ((idx * 37) % 140);
    return {
      x: dir === 1 ? -40 - (idx % 5) * 45 : width + 40 + (idx % 5) * 45,
      y: laneY,
      vx: dir * (48 + (idx % 4) * 16),
      scale: 0.72 + ((laneY - 170) / 140) * 0.35,
      shirt: shirts[idx % shirts.length],
      pants: idx % 3 === 0 ? '#1E293B' : '#334155',
      phase: idx * 0.9,
      enterAt: (idx % 6) * 1.4,
      exitAt: 16,
    };
  });

  const drawPerson = (w: Walker, tSec: number) => {
    const s = w.scale;
    const stride = Math.sin(tSec * 6.5 + w.phase) * 7 * s;
    const cx = w.x;
    const footY = w.y;

    // Ground shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, footY + 2 * s, 12 * s, 4 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Legs
    ctx.strokeStyle = w.pants;
    ctx.lineWidth = 6 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 3 * s, footY - 26 * s);
    ctx.lineTo(cx - 4 * s + stride, footY);
    ctx.moveTo(cx + 3 * s, footY - 26 * s);
    ctx.lineTo(cx + 4 * s - stride, footY);
    ctx.stroke();

    // Torso
    ctx.fillStyle = w.shirt;
    ctx.beginPath();
    ctx.roundRect(cx - 10 * s, footY - 54 * s, 20 * s, 30 * s, 5 * s);
    ctx.fill();

    // Arms
    ctx.strokeStyle = w.shirt;
    ctx.lineWidth = 4.5 * s;
    ctx.beginPath();
    ctx.moveTo(cx - 9 * s, footY - 50 * s);
    ctx.lineTo(cx - 11 * s - stride * 0.7, footY - 30 * s);
    ctx.moveTo(cx + 9 * s, footY - 50 * s);
    ctx.lineTo(cx + 11 * s + stride * 0.7, footY - 30 * s);
    ctx.stroke();

    // Head
    ctx.fillStyle = '#F1C27D';
    ctx.beginPath();
    ctx.arc(cx, footY - 63 * s, 8 * s, 0, Math.PI * 2);
    ctx.fill();

    // Hair
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(cx, footY - 65 * s, 8 * s, Math.PI, Math.PI * 2);
    ctx.fill();
  };

  recorder.start(250);

  const startMs = performance.now();
  await new Promise<void>((resolve) => {
    const stepFrame = () => {
      const elapsedMs = performance.now() - startMs;
      const tSec = elapsedMs / 1000;

      // Plaza floor + sidewalk background
      ctx.fillStyle = '#DCE3EC';
      ctx.fillRect(0, 0, width, height);

      // Upper building facade
      ctx.fillStyle = '#B8C4D4';
      ctx.fillRect(0, 0, width, 125);
      ctx.fillStyle = '#94A3B8';
      for (let wx = 24; wx < width - 20; wx += 78) {
        ctx.fillRect(wx, 24, 48, 66);
      }

      // Crosswalk / pavement lines for CCTV look
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(0, 125, width, 20);
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 3;
      for (let sx = 20; sx < width; sx += 56) {
        ctx.strokeRect(sx, 205, 28, 8);
      }

      // Update & depth-sort walkers
      const active = walkers
        .filter((w) => tSec >= w.enterAt && tSec <= w.exitAt)
        .map((w) => {
          const dtMove = tSec - w.enterAt;
          let x = w.x + w.vx * dtMove;
          if (w.vx > 0) {
            x = -40 + ((x + 40) % (width + 120));
          } else {
            const span = width + 120;
            x = width + 40 - (((width + 40 - x) % span + span) % span);
          }
          return { ...w, x };
        })
        .sort((a, b) => a.y - b.y);

      for (const w of active) {
        drawPerson(w, tSec);
      }

      // CCTV timestamp HUD
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(12, 12, 195, 24);
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '600 11px monospace';
      ctx.fillText(`CAM_01  REC  00:${String(Math.floor(tSec)).padStart(2, '0')}s`, 20, 28);

      if (elapsedMs < durationMs) {
        window.setTimeout(stepFrame, 1000 / fps);
      } else {
        recorder.stop();
        resolve();
      }
    };
    stepFrame();
  });

  await new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
    if (recorder.state === 'inactive') resolve();
  });

  stream.getTracks().forEach((tr) => tr.stop());
  const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
  const ext = mimeType.includes('mp4') ? 'mp4' : 'mp4'; // Chrome decodes the blob container natively via objectURL
  return new File([blob], `sample_plaza_cctv.${ext}`, { type: blob.type });
}
