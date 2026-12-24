import React, { Suspense } from 'react';
import {
  OtherDrawBreakdown,
  QualityLevel,
  SimulationConfig,
  StationColliderStats,
} from '../../types/simulation';
import { DebugErrorBoundary } from '../DebugErrorBoundary';

export interface DockFooterProps {
  config: SimulationConfig;
  autoQuality: boolean;
  qualityLevel: QualityLevel;
  fps: number;
  worstFps: number;
  cpuFrameMs: number;
  floraGroups: number;
  floraInstances: number;
  renderCalls: number;
  terrainDraws: number;
  floraDraws: number;
  otherDraws: number;
  otherBreakdown: OtherDrawBreakdown;
  stationColliderStats: StationColliderStats;
  isDraggingAny: boolean;
  debugEnabled: boolean;
  onDebugLoadError?: () => void;
  LazyDebugTelemetryReadout: React.LazyExoticComponent<
    React.ComponentType<{
      fps: number;
      worstFps: number;
      cpuFrameMs: number;
      floraGroups: number;
      floraInstances: number;
      renderCalls: number;
      terrainDraws: number;
      floraDraws: number;
      otherDraws: number;
      otherBreakdown: OtherDrawBreakdown;
      stationColliderStats: StationColliderStats;
    }>
  >;
  onToggleAutoQuality: () => void;
  onUpdateConfig: (updater: (prev: SimulationConfig) => SimulationConfig) => void;
}

export const DockFooter: React.FC<DockFooterProps> = ({
  config,
  autoQuality,
  qualityLevel,
  fps,
  worstFps,
  cpuFrameMs,
  floraGroups,
  floraInstances,
  renderCalls,
  terrainDraws,
  floraDraws,
  otherDraws,
  otherBreakdown,
  stationColliderStats,
  isDraggingAny,
  debugEnabled,
  onDebugLoadError,
  LazyDebugTelemetryReadout,
  onToggleAutoQuality,
  onUpdateConfig,
}) => (
  <div
    className={`mt-3 pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs transition-opacity duration-150 ${
      isDraggingAny ? 'opacity-15 pointer-events-none' : 'opacity-100'
    }`}
  >
    <div className="flex flex-wrap items-center gap-4">
      <button
        type="button"
        role="switch"
        aria-checked={autoQuality}
        onClick={onToggleAutoQuality}
        className="flex items-center gap-2 text-slate-200 hover:text-white cursor-pointer"
      >
        <span
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
            autoQuality
              ? 'bg-emerald-500/85 border-emerald-300/70'
              : 'bg-slate-800 border-white/15'
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
              autoQuality ? 'translate-x-4' : 'translate-x-0.5'
            }`}
          />
        </span>
        <span className="font-medium">Qualidade automática</span>
      </button>

      <button
        type="button"
        role="switch"
        aria-checked={config.showFps}
        onClick={() =>
          onUpdateConfig((prev) => ({
            ...prev,
            showFps: !prev.showFps,
          }))
        }
        className="flex items-center gap-2 text-slate-200 hover:text-white cursor-pointer"
      >
        <span
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
            config.showFps
              ? 'bg-sky-500/85 border-sky-300/70'
              : 'bg-slate-800 border-white/15'
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
              config.showFps ? 'translate-x-4' : 'translate-x-0.5'
            }`}
          />
        </span>
        <span className="font-medium">Mostrar FPS</span>
      </button>
    </div>

    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-tabular text-[11px] text-slate-300">
      {debugEnabled && (
        <DebugErrorBoundary onError={onDebugLoadError}>
          <Suspense fallback={null}>
            <LazyDebugTelemetryReadout
              fps={fps}
              worstFps={worstFps}
              cpuFrameMs={cpuFrameMs}
              floraGroups={floraGroups}
              floraInstances={floraInstances}
              renderCalls={renderCalls}
              terrainDraws={terrainDraws}
              floraDraws={floraDraws}
              otherDraws={otherDraws}
              otherBreakdown={otherBreakdown}
              stationColliderStats={stationColliderStats}
            />
          </Suspense>
        </DebugErrorBoundary>
      )}
      <span>
        Qualidade:{' '}
        <strong className="text-sky-300 font-medium">{qualityLevel}</strong>
      </span>
    </div>
  </div>
);
