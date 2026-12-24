import React from 'react';
import { LocateFixed, Orbit, Play } from 'lucide-react';
import {
  DiagnosticFlags,
  OtherDrawBreakdown,
  StationColliderStats,
} from '../types/simulation';
import type { StationTestSpot } from '../engine/SpaceStationManager';

export interface DiagnosticsPanelProps {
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
}

export const DIAGNOSTIC_TOGGLES: Array<{
  key: keyof DiagnosticFlags;
  label: string;
}> = [
  { key: 'noReentryGlow', label: 'Brilho de reentrada desligado' },
  { key: 'noReentryParticles', label: 'Sem partículas de reentrada' },
  { key: 'noPois', label: 'Sem POIs' },
  { key: 'noPoiEffects', label: 'Sem fumaça/efeitos de POI' },
  { key: 'noFuelHullBars', label: 'Sem barras de combustível e casco' },
  { key: 'noAutosave', label: 'Sem salvar progresso' },
  { key: 'noSonarCooldown', label: 'Sonar sem recarga' },
  { key: 'simpleTerrain', label: 'Terreno simples' },
  { key: 'noAtmosphere', label: 'Sem atmosfera' },
  { key: 'noSpaceBackdrop', label: 'Sem estrelas e nebulosa' },
  { key: 'noFlora', label: 'Sem flora' },
  { key: 'hideShip', label: 'Esconder nave' },
  { key: 'hideCharacter', label: 'Esconder personagem' },
  { key: 'halfResolution', label: 'Resolução 0.5x' },
  { key: 'noProceduralGrass', label: 'Sem grama procedural' },
  { key: 'noContours', label: 'Sem contornos' },
  { key: 'noPixelBiomeBlend', label: 'Sem mistura de bioma por pixel' },
  { key: 'noReceiveShadow', label: 'Sem receber sombra' },
  { key: 'noNoiseDetail', label: 'Sem detalhe de ruído' },
  { key: 'terrainNoTexture', label: 'Terreno sem textura' },
  { key: 'terrainNoLighting', label: 'Terreno sem luz/normal' },
  { key: 'terrainNoSkyAtmo', label: 'Terreno sem sombra do ceu/atmosfera' },
  { key: 'terrainFewerPatches', label: 'Terreno com menos patches' },
  { key: 'useStandardTerrain', label: 'Terreno: material padrão (Standard)' },
  { key: 'showColliders', label: 'Mostrar colisores' },
  { key: 'showStationColliders', label: 'Mostrar colisores da estação' },
];

const STATION_TEST_SPOTS: Array<{ spot: StationTestSpot; label: string }> = [
  { spot: 'arm0-tip', label: 'Ponta braço 0' },
  { spot: 'solar-wing', label: 'Asa solar' },
  { spot: 'crown', label: 'Coroa' },
  { spot: 'under-pad2', label: 'Debaixo plat. 2' },
  { spot: 'arm1-corridor', label: 'Corredor braço 1' },
];

export const DiagnosticsPanel: React.FC<DiagnosticsPanelProps> = React.memo(
  ({
    diagnostics,
    isDraggingAny,
    benchmarkActive,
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
  }) => {
    return (
      <div
        className={`col-span-2 sm:col-span-3 pt-2 border-t border-white/10 transition-opacity duration-150 ${
          isDraggingAny ? 'opacity-15 pointer-events-none' : 'opacity-100'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="text-[11px] font-medium text-slate-400">
            Diagnóstico (reinicia ao recarregar)
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={benchmarkActive}
              onClick={onTeleportNearestPoi}
              className="px-2.5 py-1 text-[11px] font-semibold rounded-md border bg-cyan-500/20 text-cyan-200 border-cyan-400/45 hover:bg-cyan-500/30 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5"
            >
              <LocateFixed className="w-3 h-3" />
              <span>Teleportar ao POI mais próximo</span>
            </button>
            <button
              type="button"
              disabled={benchmarkActive}
              onClick={onTeleportToStationPlatform1}
              className="px-2.5 py-1 text-[11px] font-semibold rounded-md border bg-violet-500/20 text-violet-200 border-violet-400/45 hover:bg-violet-500/30 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5"
            >
              <Orbit className="w-3 h-3" />
              <span>Teleportar para a plataforma 1</span>
            </button>
            <button
              type="button"
              disabled={benchmarkActive}
              onClick={onTeleportToStationConcourse}
              className="px-2.5 py-1 text-[11px] font-semibold rounded-md border bg-teal-500/20 text-teal-200 border-teal-400/45 hover:bg-teal-500/30 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5"
            >
              <Orbit className="w-3 h-3" />
              <span>Teleportar para o saguão</span>
            </button>
            <button
              type="button"
              disabled={benchmarkActive}
              onClick={onStartDescentBenchmark}
              className="px-2.5 py-1 text-[11px] font-semibold rounded-md border bg-amber-500/20 text-amber-200 border-amber-400/45 hover:bg-amber-500/30 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5"
            >
              <Play className="w-3 h-3" />
              <span>Benchmark de descida</span>
            </button>
            <button
              type="button"
              disabled={benchmarkActive}
              onClick={onStartBenchmark}
              className="px-2.5 py-1 text-[11px] font-semibold rounded-md border bg-sky-500/20 text-sky-200 border-sky-400/45 hover:bg-sky-500/30 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5"
            >
              <Play className="w-3 h-3" />
              <span>Rodar benchmark</span>
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {DIAGNOSTIC_TOGGLES.map((item) => {
            const active = diagnostics[item.key];
            return (
              <button
                key={item.key}
                type="button"
                role="switch"
                aria-checked={active}
                onClick={() => onToggleDiagnostic(item.key)}
                className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer flex items-center gap-2 ${
                  active
                    ? 'bg-amber-500/20 text-amber-300 border-amber-400/50'
                    : 'bg-slate-800/90 text-slate-300 border-white/10 hover:border-white/25'
                }`}
              >
                <span
                  className={`inline-block w-2 h-2 rounded-full ${
                    active ? 'bg-amber-400' : 'bg-slate-500'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-2.5 pt-2 border-t border-white/10 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-slate-400">
            Testes rápidos (economia e nave):
          </span>
          <button
            type="button"
            onClick={onDebugAddCredits}
            className="px-2.5 py-1 text-[11px] font-medium rounded-md border bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-400/35 transition-colors cursor-pointer"
          >
            +100 créditos
          </button>
          <button
            type="button"
            onClick={onDebugAddCredits500}
            className="px-2.5 py-1 text-[11px] font-medium rounded-md border bg-violet-500/15 hover:bg-violet-500/25 text-violet-200 border-violet-400/35 transition-colors cursor-pointer"
          >
            +500 créditos
          </button>
          <button
            type="button"
            onClick={onDebugFillInventory}
            className="px-2.5 py-1 text-[11px] font-medium rounded-md border bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border-sky-400/35 transition-colors cursor-pointer"
          >
            Encher inventário
          </button>
          <button
            type="button"
            onClick={onDebugDamageHull}
            className="px-2.5 py-1 text-[11px] font-medium rounded-md border bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border-rose-400/35 transition-colors cursor-pointer"
          >
            Dano de 30 no casco
          </button>
          <button
            type="button"
            onClick={onDebugCompleteActiveMission}
            className="px-2.5 py-1 text-[11px] font-medium rounded-md border bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-400/35 transition-colors cursor-pointer"
          >
            Completar missão ativa
          </button>
        </div>
        <div className="mt-2.5 pt-2 border-t border-white/10 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-slate-400 mr-1">
            Colisores da estação:
          </span>
          <button
            type="button"
            onClick={onAuditStationColliders}
            className="px-2.5 py-1 text-[11px] font-semibold rounded-md border bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border-emerald-400/45 transition-colors cursor-pointer"
          >
            Auditar colisores da estação
          </button>
          <button
            type="button"
            onClick={onScanStationLightLeaks}
            className="px-2.5 py-1 text-[11px] font-semibold rounded-md border bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border-rose-400/45 transition-colors cursor-pointer"
          >
            Procurar vazamentos de luz
          </button>
          {STATION_TEST_SPOTS.map((item) => (
            <button
              key={item.spot}
              type="button"
              disabled={benchmarkActive}
              onClick={() => onTeleportStationTestSpot(item.spot)}
              className="px-2 py-1 text-[11px] font-medium rounded-md border bg-slate-800/90 hover:bg-slate-700/80 text-slate-200 border-white/15 disabled:opacity-40 transition-colors cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
    );
  },
);

DiagnosticsPanel.displayName = 'DiagnosticsPanel';

export interface DebugTelemetryReadoutProps {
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
}

export const DebugTelemetryReadout: React.FC<DebugTelemetryReadoutProps> =
  React.memo(
    ({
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
    }) => (
      <>
        <span className="text-slate-400">
          Flora:{' '}
          <strong className="text-slate-200 font-medium">
            FPS {fps} · pior {worstFps} · CPU {cpuFrameMs.toFixed(1)} ms ·{' '}
            {floraGroups} grupos · {floraInstances} inst · {renderCalls} draws
            (terreno {terrainDraws} · flora {floraDraws} · outros {otherDraws})
          </strong>
        </span>
        <span className="text-slate-400">
          outros:{' '}
          <strong className="text-slate-200 font-medium">
            nave {otherBreakdown.nave} · alvo {otherBreakdown.alvo} · fundo{' '}
            {otherBreakdown.fundo} · atm/lua {otherBreakdown.atmLua} · fx{' '}
            {otherBreakdown.fx}
          </strong>
        </span>
        <span className="text-slate-400">
          estação:{' '}
          <strong className="text-slate-200 font-medium">
            OBB {stationColliderStats.obb} · Cil {stationColliderStats.cyl} ·
            Esf {stationColliderStats.sphere} · testes{' '}
            {stationColliderStats.shipTests}/{stationColliderStats.charTests} ·{' '}
            {stationColliderStats.avgMs.toFixed(2)} ms (pior{' '}
            {stationColliderStats.worstMs.toFixed(2)})
          </strong>
        </span>
      </>
    ),
  );

DebugTelemetryReadout.displayName = 'DebugTelemetryReadout';

export default DiagnosticsPanel;
