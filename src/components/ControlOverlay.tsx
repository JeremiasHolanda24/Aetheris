import React, {
  lazy,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Backpack,
  Coins,
  Crosshair,
  Eye,
  Flame,
  Fuel,
  Home,
  LocateFixed,
  Maximize2,
  Minimize2,
  Orbit,
  Radio,
  RotateCcw,
  Settings,
  Shield,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import {
  CameraMode,
  DiagnosticFlags,
  OtherDrawBreakdown,
  QualityLevel,
  SimulationConfig,
  StationColliderStats,
  TelemetrySnapshot,
} from '../types/simulation';
import { DockBackdropTab } from './dock/DockBackdropTab';
import { DockCameraTab } from './dock/DockCameraTab';
import { DockFlightTab } from './dock/DockFlightTab';
import { DockFooter } from './dock/DockFooter';
import { DockPlanetTab } from './dock/DockPlanetTab';
import type { StationTestSpot } from '../engine/SpaceStationManager';

const LazyDiagnosticsPanel = lazy(() => import('./DiagnosticsPanel'));
const LazyDebugTelemetryReadout = lazy(() =>
  import('./DiagnosticsPanel').then((mod) => ({
    default: mod.DebugTelemetryReadout,
  })),
);

interface TelemetryHeaderProps {
  telemetry: TelemetrySnapshot;
  showFps: boolean;
  debugEnabled?: boolean;
  onToggleDebugMode?: () => void;
  dockOpen: boolean;
  backpackOpen: boolean;
  isFullscreen: boolean;
  isTouchDevice: boolean;
  targetLocked: boolean;
  isMuted: boolean;
  dimmed: boolean;
  hideFuelHullBars?: boolean;
  onToggleDock: () => void;
  onToggleBackpack: () => void;
  onToggleFullscreen: () => void;
  onToggleTargetLock: () => void;
  onToggleMute: () => void;
  onToggleCharacterCamera: () => void;
  onToggleJetpack: () => void;
  onToggleDampeners: () => void;
  onToggleLanding: () => void;
  onTriggerSonar: () => void;
}

export interface TelemetryHeaderHandle {
  updateFuelHull: (
    fuel: number,
    maxFuel: number,
    hull: number,
    maxHull: number,
    reserveMode: boolean,
  ) => void;
  updateSonarCooldown: (cooldownProgress: number, cooldownSec: number) => void;
  updateFastTelemetry: (
    speed: number,
    altitude: number,
    inSpace: boolean,
    atmospherePct: number,
    isBoosting: boolean,
    turboCharge: number,
    turboExhausted: boolean,
    fps: number,
    playerMode: TelemetrySnapshot['playerMode'],
  ) => void;
}

const SONAR_RING_CIRCUMFERENCE = 2 * Math.PI * 14;

export const TelemetryHeader = React.memo(
  React.forwardRef<TelemetryHeaderHandle, TelemetryHeaderProps>(
    (
      {
        telemetry,
        showFps,
        debugEnabled = false,
        onToggleDebugMode,
        dockOpen,
        backpackOpen,
        isFullscreen,
        isTouchDevice,
        targetLocked,
        isMuted,
        dimmed,
        hideFuelHullBars = false,
        onToggleDock,
        onToggleBackpack,
        onToggleFullscreen,
        onToggleTargetLock,
        onToggleMute,
        onToggleCharacterCamera,
        onToggleJetpack,
        onToggleDampeners,
        onToggleLanding,
        onTriggerSonar,
      },
      ref,
    ) => {
      const fuelWrapRef = useRef<HTMLDivElement | null>(null);
      const fuelIconWrapRef = useRef<HTMLSpanElement | null>(null);
      const fuelBarRef = useRef<HTMLDivElement | null>(null);
      const fuelResRef = useRef<HTMLSpanElement | null>(null);

      const hullWrapRef = useRef<HTMLDivElement | null>(null);
      const hullIconWrapRef = useRef<HTMLSpanElement | null>(null);
      const hullBarRef = useRef<HTMLDivElement | null>(null);

      const sonarBtnRef = useRef<HTMLButtonElement | null>(null);
      const sonarRingRef = useRef<SVGCircleElement | null>(null);
      const sonarTextRef = useRef<HTMLSpanElement | null>(null);
      const lastSonarReadyRef = useRef<boolean>(true);
      const lastSonarOffsetRef = useRef<number>(-1);
      const lastSonarSecRef = useRef<number>(-1);

      const lastFuelPctRef = useRef<number>(-1);
      const lastFuelTierRef = useRef<number>(-1);
      const lastHullPctRef = useRef<number>(-1);
      const lastHullTierRef = useRef<number>(-1);

      const speedWrapRef = useRef<HTMLDivElement | null>(null);
      const speedSegRefs = useRef<Array<HTMLSpanElement | null>>([]);
      const speedTextRef = useRef<HTMLElement | null>(null);
      const turboWrapRef = useRef<HTMLDivElement | null>(null);
      const turboIconRef = useRef<HTMLSpanElement | null>(null);
      const turboBarRef = useRef<HTMLDivElement | null>(null);
      const altTextRef = useRef<HTMLElement | null>(null);
      const spaceSpanRef = useRef<HTMLElement | null>(null);
      const atmoSpanRef = useRef<HTMLSpanElement | null>(null);
      const atmoTextRef = useRef<HTMLElement | null>(null);
      const fpsTextRef = useRef<HTMLSpanElement | null>(null);

      const lastSpeedNumRef = useRef<number>(-1);
      const lastSpeedFilledRef = useRef<number>(-1);
      const lastSpeedBoostRef = useRef<boolean | null>(null);
      const lastTurboPctRef = useRef<number>(-1);
      const lastTurboTierRef = useRef<number>(-1);
      const lastAltNumRef = useRef<number>(-1);
      const lastInSpaceRef = useRef<boolean | null>(null);
      const lastAtmoPctRef = useRef<number>(-1);
      const lastFpsNumRef = useRef<number>(-1);
      const fpsTapCountRef = useRef<number>(0);
      const fpsLastTapMsRef = useRef<number>(0);

      const handleFpsTap = useCallback(() => {
        if (!onToggleDebugMode) return;
        const now = performance.now();
        if (now - fpsLastTapMsRef.current > 600) {
          fpsTapCountRef.current = 1;
        } else {
          fpsTapCountRef.current += 1;
        }
        fpsLastTapMsRef.current = now;
        if (fpsTapCountRef.current >= 7) {
          fpsTapCountRef.current = 0;
          fpsLastTapMsRef.current = 0;
          onToggleDebugMode();
        }
      }, [onToggleDebugMode]);

      const applyFuelHullDom = (
        fuel: number,
        maxFuel: number,
        hull: number,
        maxHull: number,
        reserveMode: boolean,
      ) => {
        const fuelPct = Math.round(
          Math.min(100, Math.max(0, (fuel / Math.max(maxFuel, 0.001)) * 100)),
        );
        const fuelTier = reserveMode ? 2 : fuelPct < 25 ? 1 : 0;
        if (fuelPct !== lastFuelPctRef.current) {
          lastFuelPctRef.current = fuelPct;
          if (fuelBarRef.current) {
            fuelBarRef.current.style.width = `${fuelPct}%`;
          }
          if (fuelWrapRef.current) {
            fuelWrapRef.current.title = `Combustível ${fuelPct}%`;
          }
        }
        if (fuelTier !== lastFuelTierRef.current) {
          lastFuelTierRef.current = fuelTier;
          const iconColor =
            fuelTier === 2
              ? '#fb7185'
              : fuelTier === 1
                ? '#fcd34d'
                : '#22d3ee';
          const barColor =
            fuelTier === 2
              ? '#f43f5e'
              : fuelTier === 1
                ? '#fbbf24'
                : '#22d3ee';
          if (fuelIconWrapRef.current) {
            fuelIconWrapRef.current.style.color = iconColor;
          }
          if (fuelBarRef.current) {
            fuelBarRef.current.style.backgroundColor = barColor;
          }
          if (fuelResRef.current) {
            fuelResRef.current.style.display = fuelTier === 2 ? 'inline' : 'none';
          }
        }

        const hullPct = Math.round(
          Math.min(100, Math.max(0, (hull / Math.max(maxHull, 0.001)) * 100)),
        );
        const hullTier = hullPct < 35 ? 2 : hullPct < 65 ? 1 : 0;
        if (hullPct !== lastHullPctRef.current) {
          lastHullPctRef.current = hullPct;
          if (hullBarRef.current) {
            hullBarRef.current.style.width = `${hullPct}%`;
          }
          if (hullWrapRef.current) {
            hullWrapRef.current.title = `Casco ${hullPct}%`;
          }
        }
        if (hullTier !== lastHullTierRef.current) {
          lastHullTierRef.current = hullTier;
          const iconColor =
            hullTier === 2
              ? '#fb7185'
              : hullTier === 1
                ? '#fcd34d'
                : '#34d399';
          const barColor =
            hullTier === 2
              ? '#f43f5e'
              : hullTier === 1
                ? '#fbbf24'
                : '#34d399';
          if (hullIconWrapRef.current) {
            hullIconWrapRef.current.style.color = iconColor;
          }
          if (hullBarRef.current) {
            hullBarRef.current.style.backgroundColor = barColor;
          }
        }
      };

      useImperativeHandle(ref, () => ({
        updateFuelHull: applyFuelHullDom,
        updateSonarCooldown: (cooldownProgress: number, cooldownSec: number) => {
          const clamped = Math.min(1, Math.max(0, cooldownProgress));
          const ready = clamped >= 0.999 && cooldownSec <= 0.05;
          const offsetBucket =
            Math.round((SONAR_RING_CIRCUMFERENCE * (1 - clamped)) / 2) * 2;

          if (sonarRingRef.current && offsetBucket !== lastSonarOffsetRef.current) {
            lastSonarOffsetRef.current = offsetBucket;
            sonarRingRef.current.style.strokeDashoffset = `${offsetBucket.toFixed(0)}`;
          }

          if (ready !== lastSonarReadyRef.current) {
            lastSonarReadyRef.current = ready;
            if (sonarBtnRef.current) {
              sonarBtnRef.current.style.borderColor = ready
                ? 'rgba(34, 211, 238, 0.45)'
                : 'rgba(148, 163, 184, 0.25)';
              sonarBtnRef.current.style.color = ready ? '#a5f3fc' : '#94a3b8';
            }
            if (sonarRingRef.current) {
              sonarRingRef.current.style.stroke = ready ? '#22d3ee' : '#38bdf8';
              sonarRingRef.current.style.opacity = ready ? '0.9' : '0.85';
            }
          }

          const secCeil = ready ? 0 : Math.max(1, Math.ceil(cooldownSec));
          if (sonarTextRef.current && secCeil !== lastSonarSecRef.current) {
            lastSonarSecRef.current = secCeil;
            sonarTextRef.current.textContent = secCeil > 0 ? `${secCeil}s` : 'Sonar';
          }
        },
        updateFastTelemetry: (
          speed,
          altitude,
          inSpace,
          atmospherePct,
          isBoosting,
          turboCharge,
          turboExhausted,
          fps,
          playerMode,
        ) => {
          const speedRounded = Math.round(speed);
          if (speedRounded !== lastSpeedNumRef.current) {
            lastSpeedNumRef.current = speedRounded;
            if (speedTextRef.current) {
              speedTextRef.current.textContent = String(speedRounded);
            }
            if (speedWrapRef.current) {
              speedWrapRef.current.setAttribute(
                'aria-label',
                `Velocidade ${speedRounded} metros por segundo`,
              );
            }
          }

          const maxRef = playerMode === 'character' ? 30 : 120;
          const filledSegs = Math.round(
            Math.min(1, Math.max(0, speed / maxRef)) * 12,
          );
          if (
            filledSegs !== lastSpeedFilledRef.current ||
            isBoosting !== lastSpeedBoostRef.current
          ) {
            lastSpeedFilledRef.current = filledSegs;
            lastSpeedBoostRef.current = isBoosting;
            const activeColor = isBoosting ? '#fbbf24' : '#38bdf8';
            const segs = speedSegRefs.current;
            for (let i = 0; i < 12; i++) {
              const el = segs[i];
              if (!el) continue;
              el.style.backgroundColor =
                i < filledSegs
                  ? i >= 9
                    ? '#f59e0b'
                    : activeColor
                  : 'rgba(148, 163, 184, 0.2)';
            }
          }

          const turboPct = Math.round(
            Math.min(1, Math.max(0, turboCharge)) * 100,
          );
          if (turboPct !== lastTurboPctRef.current) {
            lastTurboPctRef.current = turboPct;
            if (turboBarRef.current) {
              turboBarRef.current.style.width = `${turboPct}%`;
            }
            if (turboWrapRef.current) {
              turboWrapRef.current.setAttribute(
                'aria-label',
                `Carga do turbo ${turboPct} por cento`,
              );
            }
          }
          const turboTier = turboExhausted ? 2 : isBoosting ? 1 : 0;
          if (turboTier !== lastTurboTierRef.current) {
            lastTurboTierRef.current = turboTier;
            if (turboIconRef.current) {
              turboIconRef.current.style.color =
                turboTier === 2
                  ? '#fb7185'
                  : turboTier === 1
                    ? '#fcd34d'
                    : 'rgba(251, 191, 36, 0.8)';
            }
            if (turboBarRef.current) {
              turboBarRef.current.style.backgroundColor =
                turboTier === 2
                  ? '#f43f5e'
                  : turboTier === 1
                    ? '#fcd34d'
                    : '#fbbf24';
            }
          }

          const altRounded = Math.round(altitude);
          if (altRounded !== lastAltNumRef.current) {
            lastAltNumRef.current = altRounded;
            if (altTextRef.current) {
              altTextRef.current.textContent = String(altRounded);
            }
          }

          if (inSpace !== lastInSpaceRef.current) {
            lastInSpaceRef.current = inSpace;
            if (spaceSpanRef.current) {
              spaceSpanRef.current.style.display = inSpace ? 'inline' : 'none';
            }
            if (atmoSpanRef.current) {
              atmoSpanRef.current.style.display = inSpace ? 'none' : 'inline';
            }
          }
          if (!inSpace && atmospherePct !== lastAtmoPctRef.current) {
            lastAtmoPctRef.current = atmospherePct;
            if (atmoTextRef.current) {
              atmoTextRef.current.textContent = `${atmospherePct}%`;
            }
          }

          if (fps !== lastFpsNumRef.current) {
            lastFpsNumRef.current = fps;
            if (fpsTextRef.current) {
              fpsTextRef.current.textContent = `${fps} FPS`;
            }
          }
        },
      }));

      useEffect(() => {
        if (hideFuelHullBars) {
          lastFuelPctRef.current = -1;
          lastFuelTierRef.current = -1;
          lastHullPctRef.current = -1;
          lastHullTierRef.current = -1;
          return;
        }
        applyFuelHullDom(
          telemetry.player.fuel,
          telemetry.player.maxFuel,
          telemetry.player.hull,
          telemetry.player.maxHull,
          telemetry.player.reserveMode,
        );
      }, [
        hideFuelHullBars,
        telemetry.player.fuel,
        telemetry.player.maxFuel,
        telemetry.player.hull,
        telemetry.player.maxHull,
        telemetry.player.reserveMode,
      ]);

      return (
        <header
          className={`pointer-events-none fixed top-2.5 sm:top-4 left-0 right-0 z-30 flex flex-wrap items-center justify-between gap-2 transition-opacity duration-150 ${
            dimmed ? 'opacity-20' : 'opacity-100'
          }`}
          style={{
            paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
            paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
          }}
        >
          <div className="pointer-events-auto bg-[#090c16]/90 border border-white/10 rounded-lg px-3 py-1.5 sm:px-4 sm:py-2 flex flex-wrap items-center gap-x-2.5 sm:gap-x-3 gap-y-1">
            <div
              ref={speedWrapRef}
              className="flex items-center gap-2 shrink-0"
              aria-label={`Velocidade ${Math.round(telemetry.speed)} metros por segundo`}
            >
              <div className="flex items-center gap-[2.5px]" aria-hidden="true">
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((idx) => (
                  <span
                    key={idx}
                    ref={(el) => {
                      speedSegRefs.current[idx] = el;
                    }}
                    className="block w-[4px] sm:w-[5px] h-3 sm:h-3.5"
                    style={{ backgroundColor: 'rgba(148, 163, 184, 0.2)' }}
                  />
                ))}
              </div>
              <span className="text-[11px] sm:text-xs font-mono-tabular text-slate-300">
                <strong
                  ref={speedTextRef}
                  className="text-slate-100 font-medium"
                >
                  {Math.round(telemetry.speed)}
                </strong>{' '}
                m/s
              </span>
            </div>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            {/* Turbo, Fuel & Hull Bars */}
            {telemetry.playerMode === 'ship' && (
              <>
                <div
                  ref={turboWrapRef}
                  className="flex items-center gap-1.5 shrink-0"
                  title="Carga do Turbo (Espaço / Shift)"
                  aria-label={`Carga do turbo ${Math.round(telemetry.turboCharge * 100)} por cento`}
                >
                  <span
                    ref={turboIconRef}
                    style={{ color: 'rgba(251, 191, 36, 0.8)' }}
                  >
                    <Flame className="w-3.5 h-3.5" />
                  </span>
                  <div className="w-10 sm:w-12 h-2 rounded-sm bg-slate-400/20 overflow-hidden">
                    <div
                      ref={turboBarRef}
                      className="h-full"
                      style={{
                        width: `${Math.round(
                          Math.min(1, Math.max(0, telemetry.turboCharge)) * 100,
                        )}%`,
                        backgroundColor: '#fbbf24',
                      }}
                    />
                  </div>
                </div>
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
              </>
            )}
            {!hideFuelHullBars && (
              <>
                <div
                  ref={fuelWrapRef}
                  className="flex items-center gap-1.5 shrink-0"
                  title="Combustível"
                >
                  <span ref={fuelIconWrapRef} style={{ color: '#22d3ee' }}>
                    <Fuel className="w-3.5 h-3.5" />
                  </span>
                  <div className="w-10 sm:w-12 h-2 rounded-sm bg-slate-400/20 overflow-hidden">
                    <div
                      ref={fuelBarRef}
                      className="h-full"
                      style={{ width: '100%', backgroundColor: '#22d3ee' }}
                    />
                  </div>
                  <span
                    ref={fuelResRef}
                    style={{ display: 'none' }}
                    className="text-[9px] font-semibold font-mono-tabular text-rose-400"
                  >
                    RES
                  </span>
                </div>
                <div
                  ref={hullWrapRef}
                  className="flex items-center gap-1.5 shrink-0"
                  title="Casco"
                >
                  <span ref={hullIconWrapRef} style={{ color: '#34d399' }}>
                    <Shield className="w-3.5 h-3.5" />
                  </span>
                  <div className="w-10 sm:w-12 h-2 rounded-sm bg-slate-400/20 overflow-hidden">
                    <div
                      ref={hullBarRef}
                      className="h-full"
                      style={{ width: '100%', backgroundColor: '#34d399' }}
                    />
                  </div>
                </div>
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
              </>
            )}
        <div className="flex flex-wrap items-center gap-x-2 sm:gap-x-2.5 gap-y-0.5 text-[11px] sm:text-xs text-slate-300 font-mono-tabular">
          <span>
            ALT{' '}
            <strong ref={altTextRef} className="text-slate-100 font-medium">
              {telemetry.altitude.toFixed(0)}
            </strong>{' '}
            m
          </span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span>
            <strong
              ref={spaceSpanRef}
              className="text-sky-300 font-medium"
              style={{ display: telemetry.inSpace ? 'inline' : 'none' }}
            >
              ESPAÇO
            </strong>
            <span
              ref={atmoSpanRef}
              style={{ display: telemetry.inSpace ? 'none' : 'inline' }}
            >
              ATM{' '}
              <strong
                ref={atmoTextRef}
                className="text-emerald-300 font-medium"
              >
                {telemetry.atmospherePct}%
              </strong>
            </span>
          </span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span>
            CAP{' '}
            <strong className="text-sky-400 font-medium">
              {telemetry.waypointsCaptured}
            </strong>
          </span>
        </div>
      </div>

      {/* Top-Right: Character Suit / Ship Quick Controls + Fullscreen + Audio + Settings */}
      <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
        {telemetry.playerMode === 'character' && !isTouchDevice && (
          <>
            <button
              type="button"
              onClick={onToggleCharacterCamera}
              className="min-h-[38px] px-2.5 py-1.5 text-xs font-medium rounded-lg border bg-[#090c16]/90 text-slate-200 border-white/15 hover:border-white/30 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
              title="Alternar câmera 3ª / 1ª pessoa (V)"
            >
              <Eye className="w-4 h-4 text-sky-400" />
              <span>
                {telemetry.characterCamera === 'third' ? '3ª Pessoa' : '1ª Pessoa'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleJetpack}
              className={`min-h-[38px] px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
                telemetry.jetpackEnabled
                  ? 'bg-sky-500 text-slate-950 border-sky-300 font-semibold'
                  : 'bg-[#090c16]/90 text-slate-300 border-white/15 hover:border-white/30'
              }`}
              title="Ligar/Desligar Jetpack (X)"
              aria-pressed={telemetry.jetpackEnabled}
            >
              <Flame className="w-4 h-4" />
              <span>Jetpack</span>
            </button>

            <button
              type="button"
              onClick={onToggleDampeners}
              className={`min-h-[38px] px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
                telemetry.dampenersEnabled
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                  : 'bg-[#090c16]/90 text-slate-400 border-white/15 hover:border-white/30'
              }`}
              title="Amortecedores Inerciais (Z)"
              aria-pressed={telemetry.dampenersEnabled}
            >
              <Wind className="w-4 h-4" />
              <span>Inercial</span>
            </button>

            <button
              type="button"
              onClick={onToggleLanding}
              className="min-h-[38px] px-2.5 py-1.5 text-xs font-medium rounded-lg border bg-amber-500/20 text-amber-300 border-amber-400/45 hover:bg-amber-500/30 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
              title="Entrar na nave e decolar (L)"
            >
              <ArrowUpFromLine className="w-4 h-4" />
              <span>Decolar</span>
            </button>
          </>
        )}

        {telemetry.playerMode === 'ship' && !isTouchDevice && (
          <button
            type="button"
            onClick={onToggleTargetLock}
            className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
              targetLocked
                ? 'bg-amber-500 text-slate-950 border-amber-300 font-semibold'
                : 'bg-[#090c16]/90 text-amber-300 border-amber-400/35 hover:border-amber-300'
            }`}
            title="Travar mira no alvo (T)"
            aria-pressed={targetLocked}
          >
            <LocateFixed className="w-4 h-4" />
            <span>{targetLocked ? 'Alvo Travado' : 'Travar Alvo'}</span>
          </button>
        )}

        <div
          className="min-h-[38px] px-2.5 py-1.5 text-xs font-mono-tabular rounded-lg border bg-[#090c16]/90 text-amber-300 border-white/10 whitespace-nowrap shrink-0 flex items-center gap-1.5"
          title="Créditos disponíveis"
        >
          <Coins className="w-3.5 h-3.5 text-amber-400" />
          <span className="font-semibold">{telemetry.player.credits}</span>
        </div>

        <button
          type="button"
          onClick={onToggleBackpack}
          className={`min-h-[38px] px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
            backpackOpen
              ? 'bg-amber-500 text-slate-950 border-amber-300 font-semibold'
              : 'bg-[#090c16]/90 text-slate-200 border-white/10 hover:border-white/25'
          }`}
          aria-label="Abrir mochila e carga"
          aria-expanded={backpackOpen}
          title="Mochila e Carga (B)"
        >
          <Backpack className="w-4 h-4 text-amber-400" />
          <span className="font-mono-tabular">
            {telemetry.player.inventoryCount}/{telemetry.player.inventoryCapacity}
          </span>
        </button>

        <button
          ref={sonarBtnRef}
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onTriggerSonar();
          }}
          className={
            isTouchDevice
              ? 'relative w-[38px] h-[38px] rounded-full border bg-[#090c16]/90 text-cyan-200 border-cyan-400/45 whitespace-nowrap shrink-0 flex items-center justify-center cursor-pointer transition-colors'
              : 'relative min-h-[38px] px-2.5 py-1.5 text-xs font-medium rounded-lg border bg-[#090c16]/90 text-cyan-200 border-cyan-400/45 hover:border-cyan-300/75 whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer transition-colors'
          }
          aria-label="Acionar Sonar"
          title="Acionar Sonar (Q)"
        >
          <span className="relative w-6 h-6 flex items-center justify-center shrink-0">
            <svg
              width="24"
              height="24"
              viewBox="0 0 34 34"
              className="absolute inset-0 -rotate-90 pointer-events-none"
              aria-hidden="true"
            >
              <circle
                cx="17"
                cy="17"
                r="14"
                fill="none"
                stroke="rgba(148,163,184,0.22)"
                strokeWidth="2.5"
              />
              <circle
                ref={sonarRingRef}
                cx="17"
                cy="17"
                r="14"
                fill="none"
                stroke="#22d3ee"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray={SONAR_RING_CIRCUMFERENCE.toFixed(1)}
                strokeDashoffset="0"
              />
            </svg>
            <Radio className="w-3.5 h-3.5 text-cyan-300" />
          </span>
          {!isTouchDevice && (
            <span ref={sonarTextRef} className="font-mono-tabular">
              Sonar
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          className="min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg border bg-[#090c16]/90 text-slate-200 border-white/10 hover:border-white/25 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
          title={isFullscreen ? 'Sair da tela cheia' : 'Ativar tela cheia'}
        >
          {isFullscreen ? (
            <Minimize2 className="w-4 h-4 text-sky-400" />
          ) : (
            <Maximize2 className="w-4 h-4 text-sky-400" />
          )}
          <span>{isFullscreen ? 'Sair' : 'Tela Cheia'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          className={`min-h-[38px] min-w-[38px] px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 flex items-center justify-center cursor-pointer ${
            isMuted
              ? 'bg-[#090c16]/90 text-slate-400 border-white/10 hover:border-white/25'
              : 'bg-[#090c16]/90 text-sky-300 border-white/10 hover:border-white/25'
          }`}
          aria-label={isMuted ? 'Ativar som' : 'Silenciar som'}
          aria-pressed={!isMuted}
          title={isMuted ? 'Ativar som (M)' : 'Silenciar som (M)'}
        >
          {isMuted ? (
            <VolumeX className="w-4 h-4 text-rose-400" />
          ) : (
            <Volume2 className="w-4 h-4 text-sky-400" />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleDock}
          className={`min-h-[38px] min-w-[38px] px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 cursor-pointer ${
            dockOpen
              ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
              : 'bg-[#090c16]/90 text-slate-200 border-white/10 hover:border-white/25'
          }`}
          aria-label="Abrir ou fechar ajustes"
          aria-expanded={dockOpen}
          title="Ajustes (H)"
        >
          <Settings className="w-4 h-4" />
        </button>

        {showFps && (
          <button
            type="button"
            onClick={handleFpsTap}
            className="px-2 py-1 text-[10px] font-mono-tabular text-slate-400 bg-[#090c16]/85 border border-white/10 rounded-md whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer select-none"
            title="FPS médio (~1s)"
          >
            <span ref={fpsTextRef}>{telemetry.fps} FPS</span>
            {debugEnabled && (
              <span className="text-[9px] font-semibold tracking-wider text-amber-300/90">
                DEBUG
              </span>
            )}
          </button>
        )}
        </div>
      </header>
      );
    },
  ),
);

TelemetryHeader.displayName = 'TelemetryHeader';

interface ControlDockProps {
  config: SimulationConfig;
  diagnostics: DiagnosticFlags;
  dockOpen: boolean;
  activeSliderId: string | null;
  autoQuality: boolean;
  qualityLevel: QualityLevel;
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
  onToggleDiagnostic: (key: keyof DiagnosticFlags) => void;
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

type DockTab = 'flight' | 'planet' | 'backdrop' | 'camera';

export const ControlDock: React.FC<ControlDockProps> = React.memo(
  ({
    config,
    diagnostics,
    dockOpen,
    activeSliderId,
    autoQuality,
    qualityLevel,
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
    onToggleDiagnostic,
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
    const [activeTab, setActiveTab] = useState<DockTab>('flight');
    const [confirmNewGame, setConfirmNewGame] = useState(false);

    useEffect(() => {
      if (!dockOpen) {
        setConfirmNewGame(false);
      }
    }, [dockOpen]);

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

    const cameraModes: Array<{ id: CameraMode; label: string }> = [
      { id: 'chase', label: 'Perseguição' },
      { id: 'cockpit', label: 'Cabine' },
      { id: 'orbit', label: 'Órbita Livre' },
    ];

    return (
      <div
        className="fixed bottom-3 sm:bottom-5 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center"
        style={{
          width: 'min(760px, 90vw)',
        }}
      >
        <section
          aria-label="Painel de Ajustes"
          className={`w-full max-h-[68vh] overflow-y-auto rounded-xl p-3 sm:p-4 transition-colors duration-150 ${
            isDraggingAny
              ? 'bg-[#090c16]/18 border border-white/10 shadow-none'
              : 'bg-[#090c16]/94 border border-white/15 shadow-2xl'
          }`}
        >
          {/* Dock Header: Tabs + Quick Action Buttons (fade when holding any slider) */}
          <div
            className={`flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-white/10 transition-opacity duration-150 ${
              isDraggingAny ? 'opacity-15 pointer-events-none' : 'opacity-100'
            }`}
          >
            <div className="flex items-center gap-1 bg-slate-900/90 p-1 rounded-lg border border-white/5 overflow-x-auto">
              {(
                [
                  { id: 'flight', label: 'Nave' },
                  { id: 'planet', label: 'Planeta' },
                  { id: 'backdrop', label: 'Espaço' },
                  { id: 'camera', label: 'Câmera' },
                ] as Array<{ id: DockTab; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={onLaunchOrbit}
                className="px-2.5 py-1.5 text-xs font-medium text-sky-200 bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
                title="Lançar nave para o espaço em órbita do planeta"
              >
                <Orbit className="w-3.5 h-3.5 text-sky-300" />
                <span>Ir para Órbita</span>
              </button>
              <button
                type="button"
                onClick={onLandSurface}
                className="px-2.5 py-1.5 text-xs font-medium text-emerald-200 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
                title="Voltar para voo baixo na superfície do planeta"
              >
                <ArrowDownToLine className="w-3.5 h-3.5 text-emerald-300" />
                <span>Superfície</span>
              </button>
              <button
                type="button"
                onClick={onRelocateTarget}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 border border-white/10 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
                title="Alternar alvo entre superfície, órbita e lua"
              >
                <Crosshair className="w-3.5 h-3.5 text-amber-400" />
                <span>Novo Alvo</span>
              </button>
              {confirmNewGame ? (
                <div className="flex items-center gap-1 bg-rose-500/15 border border-rose-400/45 rounded-md px-1.5 py-0.5">
                  <span className="text-[11px] font-medium text-rose-200 px-1">
                    Zerar progresso?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmNewGame(false);
                      onNewGame();
                    }}
                    className="px-2 py-1 text-[11px] font-semibold bg-rose-500 hover:bg-rose-400 text-white rounded cursor-pointer"
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmNewGame(false)}
                    className="px-1.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmNewGame(true)}
                  className="px-2.5 py-1.5 text-xs font-medium text-rose-200 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  title="Reiniciar créditos, inventário, combustível, casco e POIs"
                >
                  Novo jogo
                </button>
              )}
              <button
                type="button"
                onClick={onResetDefaults}
                className="px-2 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-900 border border-white/10 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer"
                title="Restaurar padrões"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              {showReturnToTitle && onReturnToTitle && (
                <button
                  type="button"
                  onClick={onReturnToTitle}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:text-white bg-slate-900 hover:bg-slate-800 border border-white/15 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
                  title="Voltar para a tela inicial"
                >
                  <Home className="w-3.5 h-3.5 text-sky-400" />
                  <span>Tela inicial</span>
                </button>
              )}
              <button
                type="button"
                onClick={onCloseDock}
                className="px-2 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-900 border border-white/10 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center cursor-pointer"
                aria-label="Fechar ajustes"
                title="Fechar"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Tab Body */}
          <div className="pt-3">
            {activeTab === 'flight' && (
              <DockFlightTab
                config={config}
                activeSliderId={activeSliderId}
                isDraggingAny={isDraggingAny}
                onActiveSliderChange={onActiveSliderChange}
                onUpdateConfig={onUpdateConfig}
              />
            )}

            {activeTab === 'planet' && (
              <DockPlanetTab
                config={config}
                diagnostics={diagnostics}
                activeSliderId={activeSliderId}
                isDraggingAny={isDraggingAny}
                benchmarkActive={benchmarkActive}
                debugEnabled={debugEnabled}
                onDebugLoadError={onDebugLoadError}
                LazyDiagnosticsPanel={LazyDiagnosticsPanel}
                onActiveSliderChange={onActiveSliderChange}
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

            {activeTab === 'backdrop' && (
              <DockBackdropTab
                config={config}
                activeSliderId={activeSliderId}
                onActiveSliderChange={onActiveSliderChange}
                onUpdateConfig={onUpdateConfig}
              />
            )}

            {activeTab === 'camera' && (
              <DockCameraTab
                config={config}
                cameraModes={cameraModes}
                onUpdateConfig={onUpdateConfig}
              />
            )}
          </div>

          <DockFooter
            config={config}
            autoQuality={autoQuality}
            qualityLevel={qualityLevel}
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
            isDraggingAny={isDraggingAny}
            debugEnabled={debugEnabled}
            onDebugLoadError={onDebugLoadError}
            LazyDebugTelemetryReadout={LazyDebugTelemetryReadout}
            onToggleAutoQuality={onToggleAutoQuality}
            onUpdateConfig={onUpdateConfig}
          />
        </section>
      </div>
    );
  },
);

ControlDock.displayName = 'ControlDock';
