import React, { Suspense } from 'react';
import {
  DiagnosticFlags,
  SimulationConfig,
} from '../../types/simulation';
import type { StationTestSpot } from '../../engine/SpaceStationManager';
import { DebugErrorBoundary } from '../DebugErrorBoundary';
import { SliderRow } from './SliderRow';

export interface DockPlanetTabProps {
  config: SimulationConfig;
  diagnostics: DiagnosticFlags;
  activeSliderId: string | null;
  isDraggingAny: boolean;
  benchmarkActive: boolean;
  debugEnabled: boolean;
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
  onActiveSliderChange: (id: string | null) => void;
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

export const DockPlanetTab: React.FC<DockPlanetTabProps> = ({
  config,
  diagnostics,
  activeSliderId,
  isDraggingAny,
  benchmarkActive,
  debugEnabled,
  onDebugLoadError,
  LazyDiagnosticsPanel,
  onActiveSliderChange,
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
  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 items-end">
    <SliderRow
      id="planetRadius"
      label="Raio Planeta"
      value={config.planet.planetRadius}
      min={100}
      max={700}
      step={10}
      unit="m"
      activeSliderId={activeSliderId}
      onStartDrag={onActiveSliderChange}
      onChange={(v) =>
        onUpdateConfig((prev) => ({
          ...prev,
          planet: { ...prev.planet, planetRadius: v },
        }))
      }
    />
    <SliderRow
      id="maxHeight"
      label="Altura Relevos"
      value={config.planet.maxHeight}
      min={2}
      max={28}
      step={1}
      unit="m"
      activeSliderId={activeSliderId}
      onStartDrag={onActiveSliderChange}
      onChange={(v) =>
        onUpdateConfig((prev) => ({
          ...prev,
          planet: { ...prev.planet, maxHeight: v },
        }))
      }
    />
    <SliderRow
      id="noiseScale"
      label="Escala Ruído"
      value={config.planet.noiseScale}
      min={0.015}
      max={0.1}
      step={0.005}
      decimals={3}
      activeSliderId={activeSliderId}
      onStartDrag={onActiveSliderChange}
      onChange={(v) =>
        onUpdateConfig((prev) => ({
          ...prev,
          planet: { ...prev.planet, noiseScale: v },
        }))
      }
    />
    <SliderRow
      id="atmosphereHeight"
      label="Atmosfera"
      value={config.planet.atmosphereHeight}
      min={25}
      max={140}
      step={5}
      unit="m"
      activeSliderId={activeSliderId}
      onStartDrag={onActiveSliderChange}
      onChange={(v) =>
        onUpdateConfig((prev) => ({
          ...prev,
          planet: { ...prev.planet, atmosphereHeight: v },
        }))
      }
    />
    <SliderRow
      id="seaLevel"
      label="Nível do mar"
      value={config.planet.seaLevel}
      min={-0.6}
      max={0.4}
      step={0.01}
      decimals={2}
      activeSliderId={activeSliderId}
      onStartDrag={onActiveSliderChange}
      onChange={(v) =>
        onUpdateConfig((prev) => ({
          ...prev,
          planet: { ...prev.planet, seaLevel: v },
        }))
      }
    />
    <SliderRow
      id="floraDensity"
      label="Densidade da flora"
      value={config.flora.density}
      min={0}
      max={1.5}
      step={0.05}
      decimals={2}
      activeSliderId={activeSliderId}
      onStartDrag={onActiveSliderChange}
      onChange={(v) =>
        onUpdateConfig((prev) => ({
          ...prev,
          flora: { ...prev.flora, density: v },
        }))
      }
    />
    <div
      className={`flex items-center gap-2 col-span-2 sm:col-span-3 transition-opacity duration-150 ${
        isDraggingAny ? 'opacity-15' : 'opacity-100'
      }`}
    >
      <button
        type="button"
        role="switch"
        aria-checked={config.flora.enabled}
        onClick={() =>
          onUpdateConfig((prev) => ({
            ...prev,
            flora: {
              ...prev.flora,
              enabled: !prev.flora.enabled,
            },
          }))
        }
        className={`flex-1 px-2.5 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer flex items-center justify-center gap-2 ${
          config.flora.enabled
            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
            : 'bg-slate-800 text-slate-300 border-white/10'
        }`}
      >
        <span>Flora</span>
      </button>
      <button
        type="button"
        onClick={() =>
          onUpdateConfig((prev) => ({
            ...prev,
            planet: {
              ...prev.planet,
              showContours: !prev.planet.showContours,
            },
          }))
        }
        className={`flex-1 px-2.5 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
          config.planet.showContours
            ? 'bg-sky-500/20 text-sky-300 border-sky-400/50'
            : 'bg-slate-800 text-slate-300 border-white/10'
        }`}
      >
        Contornos
      </button>
      <button
        type="button"
        onClick={() =>
          onUpdateConfig((prev) => ({
            ...prev,
            planet: {
              ...prev.planet,
              wireframe: !prev.planet.wireframe,
            },
          }))
        }
        className={`flex-1 px-2.5 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
          config.planet.wireframe
            ? 'bg-amber-500/20 text-amber-300 border-amber-400/50'
            : 'bg-slate-800 text-slate-300 border-white/10'
        }`}
      >
        Malha
      </button>
    </div>

    {debugEnabled && (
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
    )}
  </div>
);
