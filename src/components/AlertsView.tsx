import React from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  Check,
  CheckCheck,
  Info,
  ShieldAlert,
  Sliders,
  Trash2,
} from 'lucide-react';
import type { AlertNotificationItem, AlertRuleConfig } from '../types/crowd';

interface AlertsViewProps {
  rules: AlertRuleConfig;
  onUpdateRules: (next: AlertRuleConfig) => void;
  alerts: AlertNotificationItem[];
  onAcknowledgeAlert: (id: string) => void;
  onAcknowledgeAll: () => void;
  onClearAll: () => void;
  onTriggerSampleAlerts: () => void;
}

export const AlertsView: React.FC<AlertsViewProps> = ({
  rules,
  onUpdateRules,
  alerts,
  onAcknowledgeAlert,
  onAcknowledgeAll,
  onClearAll,
  onTriggerSampleAlerts,
}) => {
  const unreadCount = alerts.filter((a) => !a.acknowledged).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-[#334155] tracking-tight">
            5. Alert Notification Center
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            Configure crowd-limit thresholds, forecast congestion warnings, and bottom-right pop-up alerts.
          </p>
        </div>

        <button
          type="button"
          onClick={onTriggerSampleAlerts}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#7C5DFA] hover:bg-[#6948EB] text-white cursor-pointer self-start"
        >
          <BellRing className="w-3.5 h-3.5" />
          Preview Stacked Pop-up Alerts
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Threshold & Rule Settings */}
        <div className="lg:col-span-5 portal-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-[#111827] flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#7C5DFA]" />
              Threshold &amp; Pop-up Rules
            </h2>
            <span className="text-[11px] font-mono text-[#64748B] bg-[#F4F6FA] px-2 py-0.5 rounded">
              Auto-Trigger
            </span>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label className="font-medium text-[#334155]">
                  Live Crowd Count Threshold (people)
                </label>
                <span className="font-mono font-semibold text-[#7C5DFA]">
                  &gt; {rules.personThreshold}
                </span>
              </div>
              <input
                type="range"
                min={3}
                max={100}
                value={rules.personThreshold}
                onChange={(e) =>
                  onUpdateRules({ ...rules, personThreshold: Number(e.target.value) })
                }
                className="w-full accent-[#7C5DFA] cursor-pointer"
              />
              <p className="text-[11px] text-[#64748B] mt-0.5">
                Raises an alert when detected person count exceeds this limit in Part A.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label className="font-medium text-[#334155]">
                  Predicted Congestion Capacity Limit
                </label>
                <span className="font-mono font-semibold text-[#0066CC]">
                  &gt; {rules.forecastThreshold}
                </span>
              </div>
              <input
                type="range"
                min={5}
                max={120}
                value={rules.forecastThreshold}
                onChange={(e) =>
                  onUpdateRules({ ...rules, forecastThreshold: Number(e.target.value) })
                }
                className="w-full accent-[#0066CC] cursor-pointer"
              />
              <p className="text-[11px] text-[#64748B] mt-0.5">
                Triggers a high-risk congestion alert if Holt forecast exceeds this capacity.
              </p>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-[#F1F5F9] text-xs">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-[#334155]">Enable Video Count Threshold Alerts</span>
                <input
                  type="checkbox"
                  checked={rules.enableCrowdAlert}
                  onChange={(e) =>
                    onUpdateRules({ ...rules, enableCrowdAlert: e.target.checked })
                  }
                  className="accent-[#7C5DFA] w-4 h-4"
                />
              </label>

              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-[#334155]">Enable Congestion Forecast Alerts</span>
                <input
                  type="checkbox"
                  checked={rules.enableForecastAlert}
                  onChange={(e) =>
                    onUpdateRules({ ...rules, enableForecastAlert: e.target.checked })
                  }
                  className="accent-[#7C5DFA] w-4 h-4"
                />
              </label>

              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-[#334155]">Enable Movement &amp; Surge Alerts</span>
                <input
                  type="checkbox"
                  checked={rules.enableMovementAlert}
                  onChange={(e) =>
                    onUpdateRules({ ...rules, enableMovementAlert: e.target.checked })
                  }
                  className="accent-[#7C5DFA] w-4 h-4"
                />
              </label>

              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-medium text-[#111827]">
                  Show Bottom-Right Floating Pop-up Cards
                </span>
                <input
                  type="checkbox"
                  checked={rules.showFloatingToasts}
                  onChange={(e) =>
                    onUpdateRules({ ...rules, showFloatingToasts: e.target.checked })
                  }
                  className="accent-[#7C5DFA] w-4 h-4"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Right: Alert Event Log */}
        <div className="lg:col-span-7 portal-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#7C5DFA]" />
              <h2 className="text-[15px] font-semibold text-[#111827]">
                Notification Feed
              </h2>
              <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-full bg-[#F3F0FF] text-[#5B3FD9]">
                {unreadCount} active
              </span>
            </div>

            {alerts.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onAcknowledgeAll}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-[#E5E9F2] hover:bg-[#F8FAFC] text-[#475569] cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Acknowledge All
                </button>
                <button
                  type="button"
                  onClick={onClearAll}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-[#E5E9F2] hover:bg-red-50 text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              </div>
            )}
          </div>

          {alerts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D5DCE8] bg-[#F8FAFC] p-8 text-center space-y-2">
              <Info className="w-6 h-6 text-[#94A3B8] mx-auto" />
              <p className="text-sm font-medium text-[#334155]">No alerts triggered yet</p>
              <p className="text-xs text-[#64748B]">
                Run detection, forecast congestion, or click <strong>Preview Stacked Pop-up Alerts</strong> above to test bottom-right notifications.
              </p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[430px] overflow-y-auto pr-1">
              {alerts.map((al) => {
                const isCrit = al.severity === 'critical';
                const isWarn = al.severity === 'warning';
                return (
                  <div
                    key={al.id}
                    className={`rounded-xl p-4 border transition-all ${
                      al.acknowledged
                        ? 'bg-[#F8FAFC] border-[#E5E9F2] opacity-70'
                        : isCrit
                        ? 'bg-red-50/70 border-red-200'
                        : isWarn
                        ? 'bg-amber-50/70 border-amber-200'
                        : 'bg-[#F3F0FF]/60 border-[#DDD4FF]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                            isCrit
                              ? 'bg-red-100 text-red-600'
                              : isWarn
                              ? 'bg-amber-100 text-amber-600'
                              : 'bg-[#E7E0FF] text-[#7C5DFA]'
                          }`}
                        >
                          {isCrit ? (
                            <ShieldAlert className="w-4 h-4" />
                          ) : isWarn ? (
                            <AlertTriangle className="w-4 h-4" />
                          ) : (
                            <Bell className="w-4 h-4" />
                          )}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[#111827]">
                              {al.title}
                            </span>
                            <span className="text-[10px] font-mono font-semibold uppercase px-2 py-0.5 rounded bg-white border border-[#E5E9F2] text-[#475569]">
                              {al.source}
                            </span>
                            <span className="text-[10px] font-mono text-[#64748B]">
                              {al.cameraId}
                            </span>
                          </div>
                          <p className="text-xs text-[#475569] mt-1">{al.message}</p>
                          <div className="text-[11px] font-mono text-[#64748B] mt-1.5">
                            {al.timestamp}
                          </div>
                        </div>
                      </div>

                      {!al.acknowledged && (
                        <button
                          type="button"
                          onClick={() => onAcknowledgeAlert(al.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-white border border-[#D5DCE8] hover:border-[#7C5DFA] text-[#334155] shrink-0 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          Acknowledge
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
