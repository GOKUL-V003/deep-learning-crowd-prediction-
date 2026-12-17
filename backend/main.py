import base64
import math
import os
import tempfile
from datetime import datetime, timedelta
from typing import Optional

import cv2
import numpy as np
import pandas as pd
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from ultralytics import YOLO

app = FastAPI(title="CrowdSight YOLO11 Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

_model_cache: dict[str, YOLO] = {}


def get_yolo_model(model_name: str) -> YOLO:
    allowed = {"yolo11n.pt", "yolo11s.pt", "yolo11m.pt", "yolo11l.pt"}
    if model_name not in allowed:
        raise HTTPException(status_code=400, detail=f"Unsupported model: {model_name}")
    if model_name not in _model_cache:
        _model_cache[model_name] = YOLO(model_name)
    return _model_cache[model_name]


@app.get("/api/health")
def health():
    device = "cpu"
    try:
        import torch
        if torch.cuda.is_available():
            device = torch.cuda.get_device_name(0)
    except Exception:
        pass
    return {"ok": True, "yolo": True, "device": device}


@app.post("/api/detect")
async def detect_video(
    file: UploadFile = File(...),
    sampling_interval_sec: float = Form(5.0),
    confidence: float = Form(0.35),
    model_name: str = Form("yolo11n.pt"),
    image_size: int = Form(960),
    camera_id: str = Form("cam_01"),
    recording_start: str = Form(""),
    preview_count: int = Form(6),
):
    filename = file.filename or "upload.mp4"
    if not filename.lower().endswith((".mp4", ".avi", ".mov")):
        raise HTTPException(
            status_code=400,
            detail="Unsupported format. Please upload an MP4, AVI or MOV file.",
        )

    if sampling_interval_sec <= 0:
        raise HTTPException(status_code=400, detail="Sampling interval must be greater than 0.")

    if recording_start.strip():
        try:
            start_dt = datetime.strptime(recording_start.strip(), "%Y-%m-%d %H:%M:%S")
        except ValueError:
            raise HTTPException(
                status_code=400,
                detail="recording_start must match YYYY-MM-DD HH:MM:SS",
            )
    else:
        start_dt = datetime.now().replace(microsecond=0)

    suffix = os.path.splitext(filename)[1]
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        content = await file.read()
        tmp.write(content)
        tmp_path = tmp.name

    try:
        cap = cv2.VideoCapture(tmp_path)
        if not cap.isOpened():
            raise HTTPException(status_code=400, detail="The video could not be opened.")

        fps = float(cap.get(cv2.CAP_PROP_FPS))
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

        if fps <= 0 or total_frames <= 0:
            cap.release()
            raise HTTPException(status_code=400, detail="Could not read FPS or frame count.")

        duration = total_frames / fps
        timestamps = np.arange(0, duration, sampling_interval_sec)
        model = get_yolo_model(model_name)

        preview_idx = set(
            np.linspace(0, max(0, len(timestamps) - 1), min(preview_count, len(timestamps)))
            .astype(int)
            .tolist()
        )

        rows = []
        previews = []
        frame_telemetry = []
        reference_frame_url = None
        cam_safe = camera_id.strip() or "cam_01"

        for i, t in enumerate(timestamps):
            frame_no = min(int(round(float(t) * fps)), total_frames - 1)
            cap.set(cv2.CAP_PROP_POS_FRAMES, frame_no)
            ok, frame = cap.read()
            if not ok or frame is None:
                continue

            if reference_frame_url is None:
                ok_ref, ref_buf = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 82])
                if ok_ref:
                    reference_frame_url = "data:image/jpeg;base64," + base64.b64encode(ref_buf.tobytes()).decode("ascii")

            res = model.predict(
                frame,
                classes=[0],
                conf=confidence,
                imgsz=int(image_size),
                verbose=False,
            )[0]
            count = len(res.boxes)
            real_dt = start_dt + timedelta(seconds=float(t))

            norm_boxes = []
            if res.boxes is not None and len(res.boxes) > 0:
                xywhn = res.boxes.xywhn.cpu().numpy()
                confs = res.boxes.conf.cpu().numpy()
                for (cx, cy, bw, bh), sc in zip(xywhn, confs):
                    norm_boxes.append({
                        "cx": float(cx),
                        "cy": float(cy),
                        "fx": float(cx),
                        "fy": float(min(1.0, cy + bh * 0.42)),
                        "w": float(bw),
                        "h": float(bh),
                        "score": float(sc),
                    })

            rows.append(
                {
                    "date": real_dt.strftime("%Y-%m-%d"),
                    "time": real_dt.strftime("%H:%M:%S"),
                    "datetime": real_dt.strftime("%Y-%m-%d %H:%M:%S"),
                    "camera_id": cam_safe,
                    "video_time_sec": round(float(t), 2),
                    "sampling_interval_sec": sampling_interval_sec,
                    "person_count": count,
                }
            )
            frame_telemetry.append(
                {
                    "videoTimeSec": round(float(t), 2),
                    "datetime": real_dt.strftime("%Y-%m-%d %H:%M:%S"),
                    "personCount": count,
                    "boxes": norm_boxes,
                }
            )

            if i in preview_idx:
                annotated = res.plot()
                ok_enc, buf = cv2.imencode(".jpg", annotated, [int(cv2.IMWRITE_JPEG_QUALITY), 85])
                if ok_enc:
                    b64 = base64.b64encode(buf.tobytes()).decode("ascii")
                    previews.append(
                        {
                            "videoTimeSec": round(float(t), 1),
                            "realDatetime": real_dt.strftime("%Y-%m-%d %H:%M:%S"),
                            "personCount": count,
                            "imageDataUrl": f"data:image/jpeg;base64,{b64}",
                            "boxes": [],
                        }
                    )

        cap.release()
        if not rows:
            raise HTTPException(status_code=400, detail="No frames could be decoded.")

        counts = [r["person_count"] for r in rows]
        safe_start = start_dt.strftime("%Y%m%d_%H%M%S")

        return {
            "metadata": {
                "fileName": filename,
                "fileSizeBytes": len(content),
                "width": width,
                "height": height,
                "fps": round(fps, 2),
                "totalFrames": total_frames,
                "durationSec": round(duration, 2),
                "format": suffix.lstrip(".").upper(),
            },
            "settings": {
                "samplingIntervalSec": sampling_interval_sec,
                "confidence": confidence,
                "modelName": model_name,
                "imageSize": image_size,
                "cameraId": cam_safe,
                "recordingStart": recording_start,
                "previewCount": preview_count,
            },
            "recordingStartUsed": start_dt.strftime("%Y-%m-%d %H:%M:%S"),
            "rows": rows,
            "previews": previews,
            "frameTelemetry": frame_telemetry,
            "referenceFrameUrl": reference_frame_url,
            "stats": {
                "max": max(counts),
                "mean": round(sum(counts) / len(counts), 1),
                "min": min(counts),
                "totalFramesAnalysed": len(rows),
            },
            "engineUsed": "python-yolo11",
            "modelLabel": f"Ultralytics {model_name}",
            "csvFilename": f"crowd_counts_{cam_safe}_{safe_start}.csv",
        }
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
