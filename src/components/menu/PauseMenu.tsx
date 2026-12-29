/**
 * Mapeamento dos controles antigos (ControlDock) → novas abas (PauseMenu):
 * - Ir para Órbita, Superfície, Novo Alvo                     → Jogo
 * - Qualidade automática, nível de Qualidade                 → Gráficos
 * - Raio Planeta, Altura Relevos, Escala Ruído, Atmosfera    → Gráficos
 * - Nível do mar, Densidade da flora, Flora, Contornos, Malha → Gráficos
 * - Estrelas, Tam. Estrela, Nebulosa, Margem Seta            → Gráficos
 * - Mudo (M), Volume propulsores da nave, Volume do jetpack  → Som
 * - Propulsão, Vel. Rotação, Vel. Máxima, Inércia / Drag     → Controles
 * - Pitch: Normal/Invertido                                  → Controles
 * - Câmera da nave (Perseguição/Cabine/Órbita Livre)         → Controles
 * - Câmera do astronauta (3ª Pessoa / 1ª Pessoa)             → Controles
 * - Tela Cheia / Sair da tela cheia                          → Controles
 * - Resumo de atalhos                                        → Controles + Ajuda
 * - Mostrar FPS, Telemetria debug, Diagnósticos, Benchmarks  → Debug (só com debug ligado)
 * - Auditorias, Varredura de luz, Teleportes, Cheats         → Debug (só com debug ligado)
 * - Salvar agora / Progresso salvo, Tela inicial, Novo jogo  → Rodapé fixo
 * - Restaurar padrões                                        → Por aba + Rodapé fixo
 */
import React, { lazy, useEffect, useState } from 'react';
import { Home, Play, RotateCcw, Save } from 'lucide-react';
import {
  DiagnosticFlags,
  HudTextScale,
  OtherDrawBreakdown,
  QualityLevel,
  SimulationConfig,
  StationColliderStats,
} from '../../types/simulation';
import type { KeyBindings } from '../../keyBindings';
import type { PlayerStateSnapshot } from '../../engine/playerState';
import type { StationTestSpot } from '../../engine/SpaceStationManager';
import { AudioTab } from './AudioTab';
import { AccessibilityTab } from './AccessibilityTab';
import { ControlsTab } from './ControlsTab';
import { DebugTab } from './DebugTab';
import { GameTab } from './GameTab';
import { GraphicsTab } from './GraphicsTab';
import { HelpTab } from './HelpTab';
import { PauseMenuTab, TabBar } from './TabBar';

const LazyDiagnosticsPanel = lazy(() => import('../DiagnosticsPanel'));
const LazyDebugTelemetryReadout = lazy(() =>
  import('../DiagnosticsPanel').then((mod) => ({
    default: mod.DebugTelemetryReadout,
  })),
);

export interface PauseMenuProps {
  config: SimulationConfig;
  player: PlayerStateSnapshot;
  diagnostics: DiagnosticFlags;
  dockOpen: boolean;
  activeSliderId: string | null;
  autoQuality: boolean;
  manualQuality: QualityLevel;
  reducedEffects: boolean;
  onToggleReducedEffects: () => void;
  hudTextScale: HudTextScale;
  onSelectTextScale: (scale: HudTextScale) => void;
  keyBindings: KeyBindings;
  onChangeKeyBindings: (bindings: KeyBindings) => void;
  qualityLevel: QualityLevel;
  isTouchDevice?: boolean;
  isFullscreen?: boolean;
  isMuted?: boolean;
  lastSavedAt?: string | null;
  fps: number;
  worstFps: number;
  cpuFrameMs: number;
  floraInstances: number;
  floraGroups: number;
  renderCalls: number;
  terrainDraws: number;
  floraDraws: number;
  otherDraws: number;
  otherBreakdown: OtherDrawBreakdown;
  stationColliderStats: StationColliderStats;
  benchmarkActive: boolean;
  onActiveSliderChange: (id: string | null) => void;
  onToggleAutoQuality: () => void;
  onSelectQuality: (level: QualityLevel) => void;
  onToggleDiagnostic: (key: keyof DiagnosticFlags) => void;
  onToggleFullscreen?: () => void;
  onToggleMute?: () => void;
  onTestThruster?: (kind: 'ship' | 'jetpack') => void;
  onSaveNow?: () => void;
  onStartBenchmark: () => void;
  onStartDescentBenchmark: () => void;
  onCloseDock: () => void;
  onUpdateConfig: (updater: (prev: SimulationConfig) => SimulationConfig) => void;
  onLandSurface: () => void;
  onLaunchOrbit: () => void;
  onRelocateTarget: () => void;
  onResetDefaults: () => void;
  onNewGame: () => void;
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
  showReturnToTitle?: boolean;
  onReturnToTitle?: () => void;
  debugEnabled?: boolean;
  onDebugLoadError?: () => void;
}

export const PauseMenu: React.FC<PauseMenuProps> = React.memo(
  ({
    config,
    player,
    diagnostics,
    dockOpen,
    activeSliderId,
    autoQuality,
    manualQuality,
    reducedEffects,
    onToggleReducedEffects,
    hudTextScale,
    onSelectTextScale,
    keyBindings,
    onChangeKeyBindings,
    qualityLevel,
    isTouchDevice = false,
    isFullscreen = false,
    isMuted = false,
    lastSavedAt = null,
    fps,
    worstFps,
    cpuFrameMs,
    floraInstances,
    floraGroups,
    renderCalls,
    terrainDraws,
    floraDraws,
    otherDraws,
    otherBreakdown,
    stationColliderStats,
    benchmarkActive,
    onActiveSliderChange,
    onToggleAutoQuality,
    onSelectQuality,
    onToggleDiagnostic,
    onToggleFullscreen,
    onToggleMute,
    onTestThruster,
    onSaveNow,
    onStartBenchmark,
    onStartDescentBenchmark,
    onCloseDock,
    onUpdateConfig,
    onLandSurface,
    onLaunchOrbit,
    onRelocateTarget,
    onResetDefaults,
    onNewGame,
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
    showReturnToTitle = false,
    onReturnToTitle,
    debugEnabled = false,
    onDebugLoadError,
  }) => {
    const [activeTab, setActiveTab] = useState<PauseMenuTab>('game');
    const [confirmNewGame, setConfirmNewGame] = useState(false);

    useEffect(() => {
      if (!dockOpen) {
        setConfirmNewGame(false);
      }
    }, [dockOpen]);

    useEffect(() => {
      if (!debugEnabled && activeTab === 'debug') {
        setActiveTab('game');
      }
    }, [debugEnabled, activeTab]);

    // Release slider transparency cleanly even if pointer lifts outside the slider
    useEffect(() => {
      if (activeSliderId === null) return;

      const handleRelease = () => onActiveSliderChange(null);
      window.addEventListener('pointerup', handleRelease);
      window.addEventListener('pointercancel', handleRelease);
      window.addEventListener('mouseup', handleRelease);
      window.addEventListener('touchend', handleRelease);
      window.addEventListener('touchcancel', handleRelease);

      return () => {
        window.removeEventListener('pointerup', handleRelease);
        window.removeEventListener('pointercancel', handleRelease);
        window.removeEventListener('mouseup', handleRelease);
        window.removeEventListener('touchend', handleRelease);
        window.removeEventListener('touchcancel', handleRelease);
      };
    }, [activeSliderId, onActiveSliderChange]);

    if (!dockOpen) {
      return null;
    }

    const isDraggingAny = activeSliderId !== null;
    const isTitleContext = !showReturnToTitle;

    return (
      <div
        className={`fixed inset-0 z-40 flex items-stretch sm:items-center justify-center p-0 sm:p-4 lg:p-6 transition-opacity duration-150 ${
          isDraggingAny ? 'bg-transparent' : 'hud-modal-backdrop'
        }`}
        style={{
          paddingLeft: 'env(safe-area-inset-left)',
          paddingRight: 'env(safe-area-inset-right)',
          paddingTop: 'env(safe-area-inset-top)',
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}
      >
        <section
          role="dialog"
          aria-modal="true"
          aria-label="Menu de pausa e ajustes"
          className={`w-full h-full sm:h-auto sm:max-h-[92dvh] sm:max-w-3xl lg:max-w-4xl flex flex-col overflow-hidden rounded-none sm:rounded-[6px] border-0 sm:border transition-colors duration-150 ${
            isDraggingAny
              ? 'bg-[#0b1020]/20 sm:border-white/10'
              : 'bg-[#0b1020]/94 sm:border-[var(--hud-border)]'
          }`}
        >
          {/* Top Bar: Title + Big always-visible Continuar button */}
          <header
            className={`shrink-0 flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--hud-border-subtle)] transition-opacity duration-150 ${
              isDraggingAny ? 'opacity-15 pointer-events-none' : 'opacity-100'
            }`}
          >
            <div>
              <h2 className="hud-label text-base sm:text-lg font-bold text-slate-100 leading-none">
                {isTitleContext ? 'Ajustes' : 'Pausa'}
              </h2>
              {!isTitleContext && (
                <p className="mt-0.5 text-[11px] text-[var(--hud-muted)] leading-none">
                  Simulação pausada
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onCloseDock}
              className="hud-btn hud-btn-active-amber px-5 sm:px-7 text-sm hud-label flex items-center gap-2 cursor-pointer shrink-0"
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              <span>Continuar</span>
            </button>
          </header>

          {/* Body: fixed tab bar top on short/mobile landscape, left sidebar on wide screens */}
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row px-4 pt-3 pb-2 gap-3 overflow-hidden">
            <div
              className={`shrink-0 transition-opacity duration-150 ${
                isDraggingAny ? 'opacity-15 pointer-events-none' : 'opacity-100'
              }`}
            >
              <TabBar
                activeTab={activeTab}
                debugEnabled={debugEnabled}
                onSelectTab={setActiveTab}
              />
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto pr-1 pb-2">
              {activeTab === 'game' && (
                <GameTab
                  player={player}
                  onLaunchOrbit={onLaunchOrbit}
                  onLandSurface={onLandSurface}
                  onRelocateTarget={onRelocateTarget}
                  onResume={onCloseDock}
                />
              )}

              {activeTab === 'graphics' && (
                <GraphicsTab
                  config={config}
                  autoQuality={autoQuality}
                  manualQuality={manualQuality}
                  qualityLevel={qualityLevel}
                  isTouchDevice={isTouchDevice}
                  activeSliderId={activeSliderId}
                  isDraggingAny={isDraggingAny}
                  onActiveSliderChange={onActiveSliderChange}
                  onToggleAutoQuality={onToggleAutoQuality}
                  onSelectQuality={onSelectQuality}
                  onUpdateConfig={onUpdateConfig}
                />
              )}

              {activeTab === 'audio' && (
                <AudioTab
                  config={config}
                  isMuted={isMuted}
                  activeSliderId={activeSliderId}
                  isDraggingAny={isDraggingAny}
                  onActiveSliderChange={onActiveSliderChange}
                  onToggleMute={onToggleMute ?? (() => {})}
                  onTestThruster={onTestThruster}
                  onUpdateConfig={onUpdateConfig}
                />
              )}

              {activeTab === 'controls' && (
                <ControlsTab
                  config={config}
                  keyBindings={keyBindings}
                  isFullscreen={isFullscreen}
                  activeSliderId={activeSliderId}
                  isDraggingAny={isDraggingAny}
                  onActiveSliderChange={onActiveSliderChange}
                  onToggleFullscreen={onToggleFullscreen ?? (() => {})}
                  onUpdateConfig={onUpdateConfig}
                />
              )}

              {activeTab === 'access' && (
                <AccessibilityTab
                  reducedEffects={reducedEffects}
                  hudTextScale={hudTextScale}
                  keyBindings={keyBindings}
                  isTouchDevice={isTouchDevice}
                  onToggleReducedEffects={onToggleReducedEffects}
                  onSelectTextScale={onSelectTextScale}
                  onChangeKeyBindings={onChangeKeyBindings}
                />
              )}

              {activeTab === 'help' && <HelpTab keyBindings={keyBindings} />}

              {activeTab === 'debug' && debugEnabled && (
                <DebugTab
                  config={config}
                  diagnostics={diagnostics}
                  isDraggingAny={isDraggingAny}
                  benchmarkActive={benchmarkActive}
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
                  onDebugLoadError={onDebugLoadError}
                  LazyDiagnosticsPanel={LazyDiagnosticsPanel}
                  LazyDebugTelemetryReadout={LazyDebugTelemetryReadout}
                  onUpdateConfig={onUpdateConfig}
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
              )}
            </div>
          </div>

          {/* Footer: Save status/action, Title screen, 2-step New game, Reset all */}
          <footer
            className={`shrink-0 px-4 py-2.5 border-t border-[var(--hud-border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs transition-opacity duration-150 ${
              isDraggingAny ? 'opacity-15 pointer-events-none' : 'opacity-100'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              {onSaveNow ? (
                <button
                  type="button"
                  onClick={onSaveNow}
                  className="hud-btn px-3 text-xs font-medium flex items-center gap-1.5 cursor-pointer text-[var(--hud-green)] border-[var(--hud-border-green)]"
                  title="Salvar ajustes agora"
                >
                  <Save className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Salvar agora</span>
                </button>
              ) : null}

              <span className="text-[11px] font-mono-tabular text-[var(--hud-muted)]">
                {lastSavedAt
                  ? `Progresso salvo · ${lastSavedAt}`
                  : 'Salvamento automático ativo'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onResetDefaults}
                className="hud-btn px-3 text-xs font-medium flex items-center gap-1.5 cursor-pointer text-slate-300"
                title="Restaurar todos os ajustes ao padrão"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Restaurar tudo</span>
              </button>

              {showReturnToTitle && onReturnToTitle && (
                <button
                  type="button"
                  onClick={onReturnToTitle}
                  className="hud-btn px-3 text-xs font-medium flex items-center gap-1.5 cursor-pointer text-slate-200"
                  title="Voltar para a tela inicial"
                >
                  <Home className="w-3.5 h-3.5 text-[var(--hud-cyan)] shrink-0" aria-hidden="true" />
                  <span>Tela inicial</span>
                </button>
              )}

              {confirmNewGame ? (
                <div className="min-h-[44px] flex items-center gap-1.5 px-2 rounded-[6px] border border-[var(--hud-border-red)] bg-[#190c14]">
                  <span className="text-[11px] font-medium text-[var(--hud-red-bright)] whitespace-nowrap">
                    Zerar progresso?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmNewGame(false);
                      onNewGame();
                    }}
                    className="min-h-[34px] px-2.5 text-[11px] font-bold bg-[var(--hud-red)] text-white rounded-[4px] cursor-pointer hud-focus"
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmNewGame(false)}
                    className="min-h-[34px] px-2 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer hud-focus"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmNewGame(true)}
                  className="hud-btn hud-btn-danger px-3 text-xs font-medium whitespace-nowrap cursor-pointer"
                  title="Reiniciar créditos, inventário, combustível, casco e POIs"
                >
                  Novo jogo
                </button>
              )}
            </div>
          </footer>
        </section>
      </div>
    );
  },
);

PauseMenu.displayName = 'PauseMenu';
