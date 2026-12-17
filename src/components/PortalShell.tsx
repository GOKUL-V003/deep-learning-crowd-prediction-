import React from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  Cpu,
  Flame,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Video,
  X,
} from 'lucide-react';
import type { ActiveTab, AlertNotificationItem } from '../types/crowd';
import type { PythonBackendHealth } from '../lib/videoDetector';

interface PortalShellProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  backendHealth: PythonBackendHealth;
  hasDetectionResult: boolean;
  hasForecastResult: boolean;
  alerts: AlertNotificationItem[];
  showFloatingToasts: boolean;
  onAcknowledgeAlert: (id: string) => void;
  children: React.ReactNode;
}

interface NavItem {
  id: ActiveTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: boolean;
  unreadCount?: number;
}

export const PortalShell: React.FC<PortalShellProps> = ({
  activeTab,
  onSelectTab,
  backendHealth,
  hasDetectionResult,
  hasForecastResult,
  alerts,
  showFloatingToasts,
  onAcknowledgeAlert,
  children,
}) => {
  const unreadAlerts = alerts.filter((a) => !a.acknowledged);

  const navItems: NavItem[] = [
    { id: 'detect', label: '1. Video Analyze & Summary', shortLabel: 'Video', icon: Video, badge: hasDetectionResult },
    { id: 'heatmap', label: '2. Crowd Density Heat Map', shortLabel: 'Heat Map', icon: Flame, badge: hasDetectionResult },
    { id: 'movement', label: '3. Movement & Unsafe Behaviour', shortLabel: 'Movement', icon: Activity, badge: hasDetectionResult },
    { id: 'forecast', label: '4. Congestion Prediction & Risk', shortLabel: 'Risk', icon: TrendingUp, badge: hasForecastResult },
    {
      id: 'alerts',
      label: '5. Alert Notification',
      shortLabel: 'Alerts',
      icon: Bell,
      unreadCount: unreadAlerts.length,
    },
  ];

  // Show up to 2 stacked floating alerts in bottom-right corner matching Image 2
  const floatingStack = showFloatingToasts ? unreadAlerts.slice(0, 2) : [];

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6FA] text-[#111827]">
      {/* Top Header Bar — crisp white PCDP Portal style */}
      <header className="sticky top-0 z-30 h-14 bg-white border-b border-[#E5E9F2] px-4 sm:px-5 flex items-center justify-between">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={() => onSelectTab('detect')}
            className="flex items-center gap-3 text-left group focus:outline-none cursor-pointer"
            title="Video Analyze & Summary"
          >
            <div className="w-8 h-8 rounded-lg bg-[#1E2538] flex items-center justify-center text-white shadow-xs group-hover:bg-[#7C5DFA] transition-colors">
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.9">
                <circle cx="9" cy="8" r="3" />
                <path d="M3.5 18.5c0-2.8 2.4-4.5 5.5-4.5s5.5 1.7 5.5 4.5" strokeLinecap="round" />
                <circle cx="16.5" cy="9.5" r="2.2" />
                <path d="M15 14.5c2.4.2 4.5 1.6 4.5 4" strokeLinecap="round" />
              </svg>
            </div>
            <div>
              <span className="text-[17px] font-semibold tracking-tight text-[#111827]">
                CrowdSight Portal
              </span>
              <span className="hidden md:inline-block ml-2.5 text-xs font-medium text-[#64748B] bg-[#F4F6FA] border border-[#E5E9F2] px-2 py-0.5 rounded-md">
                Crowd Count &amp; Forecasting
              </span>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          {backendHealth.available && (
            <div
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border bg-emerald-50 text-emerald-700 border-emerald-200"
              title={`Connected to Python Ultralytics YOLO11 API (${backendHealth.device || 'CPU'})`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>Python YOLO11 API</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => onSelectTab('alerts')}
            className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#E5E9F2] bg-white hover:bg-[#F8FAFC] text-[#475569] cursor-pointer"
            title="Alert Notifications"
          >
            <Bell className="w-4 h-4" />
            {unreadAlerts.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#EF4444] text-white text-[10px] font-bold flex items-center justify-center">
                {unreadAlerts.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab(activeTab === 'detect' ? 'forecast' : 'detect')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#7C5DFA] hover:bg-[#6948EB] text-white transition-colors shadow-xs cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{activeTab === 'detect' ? 'Predict Risk' : 'Start Detection'}</span>
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Left Vertical Icon Rail — 6 tabs with signature floating purple pill */}
        <aside className="hidden sm:flex flex-col items-center w-16 shrink-0 bg-white border-r border-[#E5E9F2] py-4 gap-3 relative z-20">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <div key={item.id} className="relative group w-full flex justify-center">
                <button
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-label={item.label}
                  className={`relative w-11 h-10 rounded-lg flex items-center justify-center transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#7C5DFA] text-white rail-pill-shadow'
                      : 'text-[#4B5563] hover:bg-[#F3F0FF] hover:text-[#7C5DFA]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  {item.unreadCount && item.unreadCount > 0 ? (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#EF4444] text-white text-[10px] font-bold flex items-center justify-center">
                      {item.unreadCount}
                    </span>
                  ) : item.badge && !isActive ? (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#7C5DFA]" />
                  ) : null}
                </button>

                {/* Floating purple label pill on hover */}
                <div className="pointer-events-none absolute left-14 top-1/2 -translate-y-1/2 whitespace-nowrap px-3 py-1.5 rounded-md text-xs font-medium text-white bg-[#7C5DFA] rail-pill-shadow opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150">
                  {item.label}
                </div>
              </div>
            );
          })}
        </aside>

        {/* Main Scrollable Content Canvas */}
        <main className="flex-1 min-w-0 pb-20 sm:pb-10">
          <div className="max-w-[1360px] mx-auto px-4 sm:px-7 py-6">{children}</div>
        </main>
      </div>

      {/* Bottom-Right Stacked Alert Notification Cards (styled after uploaded Image 2) */}
      {floatingStack.length > 0 && (
        <div
          className="fixed bottom-16 sm:bottom-5 right-4 sm:right-6 z-40 w-[330px] max-w-[calc(100vw-2rem)] flex flex-col gap-3"
          role="region"
          aria-label="Live crowd alert notifications"
        >
          {floatingStack.map((alertItem, idx) => {
            // Card 0: Light bordered upper box; Card 1: Dark translucent lower box (matching Image 2 stack)
            const isUpperLight = idx === 0;
            return (
              <div
                key={alertItem.id}
                className={`rounded-lg p-3.5 shadow-xl border transition-all ${
                  isUpperLight
                    ? 'bg-[#E5E7EB]/95 border-[#111827] text-[#111827] backdrop-blur-xs'
                    : 'bg-[#475569]/92 border-[#64748B] text-white backdrop-blur-xs'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 mt-0.5 ${
                      isUpperLight
                        ? alertItem.severity === 'critical'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-amber-100 text-amber-700'
                        : 'bg-white/15 text-white'
                    }`}
                  >
                    {alertItem.severity === 'critical' ? (
                      <ShieldAlert className="w-4 h-4" />
                    ) : (
                      <AlertTriangle className="w-4 h-4" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold tracking-tight truncate">
                        {alertItem.title}
                      </span>
                      <button
                        type="button"
                        onClick={() => onAcknowledgeAlert(alertItem.id)}
                        className={`p-0.5 rounded cursor-pointer ${
                          isUpperLight ? 'text-[#475569] hover:text-[#111827]' : 'text-white/70 hover:text-white'
                        }`}
                        title="Dismiss alert"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p
                      className={`text-[11px] mt-0.5 leading-snug ${
                        isUpperLight ? 'text-[#334155]' : 'text-slate-100'
                      }`}
                    >
                      {alertItem.message}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono opacity-80">
                      <span>{alertItem.cameraId} · {alertItem.source}</span>
                      <button
                        type="button"
                        onClick={() => onSelectTab('alerts')}
                        className="underline font-semibold cursor-pointer"
                      >
                        View all
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      <nav className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E5E9F2] flex items-center justify-around py-1.5 px-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative flex flex-col items-center gap-0.5 px-2 py-1 rounded-lg text-[10px] font-medium transition-colors ${
                isActive ? 'bg-[#7C5DFA] text-white' : 'text-[#4B5563]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
