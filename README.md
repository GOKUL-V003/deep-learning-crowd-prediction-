# CrowdSight Portal — Crowd Count Logging & Forecasting

Web application for video-based crowd detection, spatial density heat maps, movement analysis, short-term damped Holt forecasting, and threshold alert notifications.

## Features

1. **Video Analyze & Summary**: Upload MP4/AVI/MOV footage, configure interval-based sampling, run person-only detection, view KPIs and annotated frame previews, and download structured CSV logs (`date, time, datetime, camera_id, video_time_sec, sampling_interval_sec, person_count`).
2. **Crowd Density Heat Map**: Gaussian kernel-density hotspot overlay across sampled frames with kernel radius, opacity, frame scrubber, 3×3 zone occupancy distribution, and PNG export.
3. **Movement & Unsafe Behaviour**: Frame-to-frame centroid flow vector overlay, dominant flow direction, speed, spatial clustering index, turbulence, and heuristic anomaly flags.
4. **Congestion Prediction & Risk Assessment**: Multi-CSV merge and deduplication, continuous recording segmentation (`gap > 3 × step`), Damped Holt Exponential Smoothing forecast with 95% approximate range band, capacity utilization & risk tiering, and `crowd_forecast.csv` export.
5. **Alert Notification**: Configurable crowd and forecast thresholds with live feed and bottom-right stacked alert pop-ups.

## Run Locally

```powershell
npm.cmd install
npm.cmd run dev
```

### Run Unit Tests & Build

```powershell
npm.cmd run test
npm.cmd run build
```

### Optional Python YOLO11 Backend

```powershell
cd backend
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000
```
