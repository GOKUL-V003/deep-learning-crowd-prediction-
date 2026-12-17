import { useEffect, useState } from 'react';
import type {
  ActiveTab,
  AlertNotificationItem,
  AlertRuleConfig,
  DetectionResult,
  ForecastResult,
  ParsedCsvDataset,
} from './types/crowd';
import { checkPythonBackendHealth, type PythonBackendHealth } from './lib/videoDetector';
import {
  formatDateTimeParts,
  parseAndMergeCsvFiles,
  serializeCrowdCountsCsv,
} from './lib/csvUtils';
import { runDampedHoltForecast } from './lib/holtForecaster';
import { analyzeMovementTelemetry, buildSampleDetectionTelemetry } from './lib/movementAnalyzer';
import { PortalShell } from './components/PortalShell';
import { DetectionView } from './components/DetectionView';
import { HeatmapView } from './components/HeatmapView';
import { MovementView } from './components/MovementView';
import { ForecastView } from './components/ForecastView';
import { AlertsView } from './components/AlertsView';

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('detect');
  const [backendHealth, setBackendHealth] = useState<PythonBackendHealth>({ available: false });
  const [detectionResult, setDetectionResult] = useState<DetectionResult | null>(null);
  const [csvDataset, setCsvDataset] = useState<ParsedCsvDataset | null>(null);
  const [forecastResult, setForecastResult] = useState<ForecastResult | null>(null);

  const [alertRules, setAlertRules] = useState<AlertRuleConfig>({
    personThreshold: 12,
    forecastThreshold: 25,
    enableCrowdAlert: true,
    enableForecastAlert: true,
    enableMovementAlert: true,
    showFloatingToasts: true,
  });
  const [alerts, setAlerts] = useState<AlertNotificationItem[]>([]);

  useEffect(() => {
    void checkPythonBackendHealth().then(setBackendHealth);
  }, []);

  const pushAlert = (item: Omit<AlertNotificationItem, 'id' | 'acknowledged'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setAlerts((prev) => [{ ...item, id, acknowledged: false }, ...prev].slice(0, 30));
  };

  const evaluateDetectionAlerts = (res: DetectionResult) => {
    const nowStr = formatDateTimeParts(new Date()).datetime;
    if (alertRules.enableCrowdAlert && res.stats.max > alertRules.personThreshold) {
      pushAlert({
        title: `Crowd Threshold Exceeded (${res.stats.max} > ${alertRules.personThreshold})`,
        message: `Peak count of ${res.stats.max} people detected on ${res.settings.cameraId}.`,
        severity: res.stats.max >= alertRules.personThreshold * 1.4 ? 'critical' : 'warning',
        source: 'Detection',
        cameraId: res.settings.cameraId,
        timestamp: nowStr,
        countValue: res.stats.max,
        thresholdValue: alertRules.personThreshold,
      });
    }

    if (alertRules.enableMovementAlert && res.frameTelemetry.length > 0) {
      const mv = analyzeMovementTelemetry(res.frameTelemetry);
      const highEv = mv.events.find((e) => e.severity === 'high') ?? mv.events[0];
      if (highEv) {
        pushAlert({
          title: highEv.type,
          message: highEv.description,
          severity: highEv.severity === 'high' ? 'critical' : 'warning',
          source: 'Movement',
          cameraId: res.settings.cameraId,
          timestamp: highEv.datetime,
        });
      }
    }
  };

  const evaluateForecastAlerts = (fc: ForecastResult) => {
    if (!alertRules.enableForecastAlert) return;
    const peakPred = Math.max(...fc.forecastPoints.map((p) => p.predicted_person_count));
    if (peakPred >= alertRules.forecastThreshold) {
      const breach = fc.forecastPoints.find(
        (p) => p.predicted_person_count >= alertRules.forecastThreshold,
      );
      pushAlert({
        title: `Congestion Risk: Peak ${peakPred} Predicted`,
        message: `Forecast crosses capacity limit (${alertRules.forecastThreshold}) around ${breach?.time ?? 'upcoming horizon'}.`,
        severity: peakPred >= alertRules.forecastThreshold * 1.2 ? 'critical' : 'warning',
        source: 'Forecast',
        cameraId: fc.cameraId,
        timestamp: formatDateTimeParts(new Date()).datetime,
        countValue: peakPred,
        thresholdValue: alertRules.forecastThreshold,
      });
    }
  };

  const handleDetectionReady = (res: DetectionResult) => {
    setDetectionResult(res);
    evaluateDetectionAlerts(res);
  };

  const handleForecastReady = (fc: ForecastResult | null) => {
    setForecastResult(fc);
    if (fc) evaluateForecastAlerts(fc);
  };

  const handleSendToForecast = (res: DetectionResult) => {
    const csvContent = serializeCrowdCountsCsv(res.rows);
    const parsed = parseAndMergeCsvFiles([{ name: res.csvFilename, content: csvContent }]);
    setCsvDataset(parsed);
    try {
      const fc = runDampedHoltForecast(parsed.records, res.settings.cameraId, 10);
      handleForecastReady(fc);
    } catch {
      setForecastResult(null);
    }
    setActiveTab('forecast');
  };

  const handleLoadSampleTelemetry = () => {
    const sample = buildSampleDetectionTelemetry();
    handleDetectionReady(sample);
    setActiveTab('heatmap');
  };

  const handleTriggerSampleAlerts = () => {
    const nowStr = formatDateTimeParts(new Date()).datetime;
    setAlerts((prev) => [
      {
        id: `demo-1-${Date.now()}`,
        title: 'Crowd Limit Exceeded · North Plaza',
        message: `Detected 18 people (limit ${alertRules.personThreshold}). Dense clustering observed in Center-South zone.`,
        severity: 'critical',
        source: 'Detection',
        cameraId: 'cam_01',
        timestamp: nowStr,
        acknowledged: false,
      },
      {
        id: `demo-2-${Date.now() + 1}`,
        title: 'Congestion Forecast Warning',
        message: `Damped Holt model predicts 29 people within 8 minutes (capacity ${alertRules.forecastThreshold}).`,
        severity: 'warning',
        source: 'Forecast',
        cameraId: 'cam_01',
        timestamp: nowStr,
        acknowledged: false,
      },
      ...prev,
    ]);
  };

  return (
    <PortalShell
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      backendHealth={backendHealth}
      hasDetectionResult={Boolean(detectionResult)}
      hasForecastResult={Boolean(forecastResult)}
      alerts={alerts}
      showFloatingToasts={alertRules.showFloatingToasts}
      onAcknowledgeAlert={(id) =>
        setAlerts((prev) =>
          prev.map((a) => (a.id === id ? { ...a, acknowledged: true } : a)),
        )
      }
    >
      {activeTab === 'detect' && (
        <DetectionView
          backendHealth={backendHealth}
          result={detectionResult}
          onResultReady={handleDetectionReady}
          onSendToForecast={handleSendToForecast}
        />
      )}

      {activeTab === 'heatmap' && (
        <HeatmapView
          result={detectionResult}
          onLoadSampleTelemetry={handleLoadSampleTelemetry}
          onGoToDetect={() => setActiveTab('detect')}
        />
      )}

      {activeTab === 'movement' && (
        <MovementView
          result={detectionResult}
          onLoadSampleTelemetry={handleLoadSampleTelemetry}
          onGoToDetect={() => setActiveTab('detect')}
        />
      )}

      {activeTab === 'forecast' && (
        <ForecastView
          dataset={csvDataset}
          onDatasetChange={setCsvDataset}
          forecastResult={forecastResult}
          onForecastReady={handleForecastReady}
          capacityThreshold={alertRules.forecastThreshold}
          onCapacityChange={(val) =>
            setAlertRules((prev) => ({ ...prev, forecastThreshold: val }))
          }
        />
      )}

      {activeTab === 'alerts' && (
        <AlertsView
          rules={alertRules}
          onUpdateRules={setAlertRules}
          alerts={alerts}
          onAcknowledgeAlert={(id) =>
            setAlerts((prev) =>
              prev.map((a) => (a.id === id ? { ...a, acknowledged: true } : a)),
            )
          }
          onAcknowledgeAll={() =>
            setAlerts((prev) => prev.map((a) => ({ ...a, acknowledged: true })))
          }
          onClearAll={() => setAlerts([])}
          onTriggerSampleAlerts={handleTriggerSampleAlerts}
        />
      )}
    </PortalShell>
  );
}

export default App;
