import React, { Suspense } from 'react';
import {
  DiagnosticFlags,
  OtherDrawBreakdown,
  SimulationConfig,
  StationColliderStats,
} from '../../types/simulation';
import type { StationTestSpot } from '../../engine/SpaceStationManager';
import { DebugErrorBoundary } from '../DebugErrorBoundary';
import { ToggleRow } from './ToggleRow';

export interface DebugTabProps {
  config: SimulationConfig;
  diagnostics: DiagnosticFlags;
  isDraggingAny: boolean;
  benchmarkActive: boolean;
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
  onDebugLoadError?: () => void;
  LazyDiagnosticsPanel: React.LazyExoticComponent<
    React.ComponentType<{
      diagnostics: DiagnosticFlags;
      isDraggingAny: boolean;
      benchmarkActive: boolean;
      onToggleDiagnostic: (key: keyof DiagnosticFlags) => void;
      onStartBenchmark: () => void;
      onStartDescentBenchmark: () => void;
      onDebugAddCredits: () => void;
      onDebugAddCredits500: () => void;
      onDebugFillInventory: () => void;
      onDebugDamageHull: () => void;
      onDebugCompleteActiveMission: () => void;
      onTeleportNearestPoi: () => void;
      onTeleportToStationPlatform1: () => void;
      onTeleportToStationConcourse: () => void;
      onTeleportStationTestSpot: (spot: StationTestSpot) => void;
      onAuditStationColliders: () => void;
      onScanStationLightLeaks: () => void;
    }>
  >;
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
  onUpdateConfig: (updater: (prev: SimulationConfig) => SimulationConfig) => void;
  onToggleDiagnostic: (key: keyof DiagnosticFlags) => void;
  onStartBenchmark: () => void;
  onStartDescentBenchmark: () => void;
  onDebugAddCredits: () => void;
  onDebugAddCredits500: () => void;
  onDebugFillInventory: () => void;
  onDebugDamageHull: () => void;
  onDebugCompleteActiveMission: () => void;
  onTeleportNearestPoi: () => void;
  onTeleportToStationPlatform1: () => void;
  onTeleportToStationConcourse: () => void;
  onTeleportStationTestSpot: (spot: StationTestSpot) => void;
  onAuditStationColliders: () => void;
  onScanStationLightLeaks: () => void;
}

export const DebugTab: React.FC<DebugTabProps> = ({
  config,
  diagnostics,
  isDraggingAny,
  benchmarkActive,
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
  onDebugLoadError,
  LazyDiagnosticsPanel,
  LazyDebugTelemetryReadout,
  onUpdateConfig,
  onToggleDiagnostic,
  onStartBenchmark,
  onStartDescentBenchmark,
  onDebugAddCredits,
  onDebugAddCredits500,
  onDebugFillInventory,
  onDebugDamageHull,
  onDebugCompleteActiveMission,
  onTeleportNearestPoi,
  onTeleportToStationPlatform1,
  onTeleportToStationConcourse,
  onTeleportStationTestSpot,
  onAuditStationColliders,
  onScanStationLightLeaks,
}) => (
  <div className="flex flex-col gap-3">
    <h3 className="hud-label text-xs font-semibold text-[var(--hud-amber-bright)]">
      Debug e diagnóstico
    </h3>

    <ToggleRow
      label="Mostrar FPS"
      description="Exibe o contador de FPS e o selo DEBUG no canto superior direito"
      checked={config.showFps}
      accent="amber"
      onToggle={() =>
        onUpdateConfig((prev) => ({ ...prev, showFps: !prev.showFps }))
      }
    />

    <div className="hud-panel-subtle p-2.5 text-[11px] font-mono-tabular text-slate-300 flex flex-wrap gap-x-3 gap-y-1">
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
    </div>

    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
      <DebugErrorBoundary onError={onDebugLoadError}>
        <Suspense fallback={null}>
          <LazyDiagnosticsPanel
            diagnostics={diagnostics}
            isDraggingAny={isDraggingAny}
            benchmarkActive={benchmarkActive}
            onToggleDiagnostic={onToggleDiagnostic}
            onStartBenchmark={onStartBenchmark}
            onStartDescentBenchmark={onStartDescentBenchmark}
            onDebugAddCredits={onDebugAddCredits}
            onDebugAddCredits500={onDebugAddCredits500}
            onDebugFillInventory={onDebugFillInventory}
            onDebugDamageHull={onDebugDamageHull}
            onDebugCompleteActiveMission={onDebugCompleteActiveMission}
            onTeleportNearestPoi={onTeleportNearestPoi}
            onTeleportToStationPlatform1={onTeleportToStationPlatform1}
            onTeleportToStationConcourse={onTeleportToStationConcourse}
            onTeleportStationTestSpot={onTeleportStationTestSpot}
            onAuditStationColliders={onAuditStationColliders}
            onScanStationLightLeaks={onScanStationLightLeaks}
          />
        </Suspense>
      </DebugErrorBoundary>
    </div>
  </div>
);
