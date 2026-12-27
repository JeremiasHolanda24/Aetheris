import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { Flame, Fuel, Shield } from 'lucide-react';
import { TelemetrySnapshot } from '../../types/simulation';

export interface TopStatusHandle {
  updateFuelHull: (
    fuel: number,
    maxFuel: number,
    hull: number,
    maxHull: number,
    reserveMode: boolean,
  ) => void;
  updateFastTelemetry: (
    speed: number,
    altitude: number,
    inSpace: boolean,
    atmospherePct: number,
    isBoosting: boolean,
    turboCharge: number,
    turboExhausted: boolean,
    playerMode: TelemetrySnapshot['playerMode'],
    altitudeActive?: boolean,
  ) => void;
}

interface TopStatusProps {
  telemetry: TelemetrySnapshot;
  hideFuelHullBars: boolean;
}

function triggerOneShotFlash(el: HTMLElement | null): void {
  if (!el) return;
  el.classList.remove('hud-warn-flash');
  // Force reflow so the single-iteration animation replays only on tier drop
  void el.offsetWidth;
  el.classList.add('hud-warn-flash');
}

export const TopStatus = React.memo(
  React.forwardRef<TopStatusHandle, TopStatusProps>(
    ({ telemetry, hideFuelHullBars }, ref) => {
      const fuelWrapRef = useRef<HTMLDivElement | null>(null);
      const fuelIconWrapRef = useRef<HTMLSpanElement | null>(null);
      const fuelBarRef = useRef<HTMLDivElement | null>(null);
      const fuelWarnRef = useRef<HTMLSpanElement | null>(null);

      const hullWrapRef = useRef<HTMLDivElement | null>(null);
      const hullIconWrapRef = useRef<HTMLSpanElement | null>(null);
      const hullBarRef = useRef<HTMLDivElement | null>(null);
      const hullWarnRef = useRef<HTMLSpanElement | null>(null);

      const turboWrapRef = useRef<HTMLDivElement | null>(null);
      const turboIconRef = useRef<HTMLSpanElement | null>(null);
      const turboBarRef = useRef<HTMLDivElement | null>(null);

      const speedTextRef = useRef<HTMLElement | null>(null);
      const altDotRef = useRef<HTMLSpanElement | null>(null);
      const altWrapRef = useRef<HTMLSpanElement | null>(null);
      const altTextRef = useRef<HTMLElement | null>(null);
      const spaceSpanRef = useRef<HTMLSpanElement | null>(null);
      const atmoSpanRef = useRef<HTMLSpanElement | null>(null);
      const atmoTextRef = useRef<HTMLElement | null>(null);

      const lastFuelPctRef = useRef<number>(-1);
      const lastFuelTierRef = useRef<number>(-1);
      const lastHullPctRef = useRef<number>(-1);
      const lastHullTierRef = useRef<number>(-1);
      const lastTurboVisibleRef = useRef<boolean | null>(null);
      const lastTurboPctRef = useRef<number>(-1);
      const lastTurboTierRef = useRef<number>(-1);
      const lastSpeedNumRef = useRef<number>(-1);
      const lastAltNumRef = useRef<number>(-1);
      const lastAltActiveRef = useRef<boolean | null>(null);
      const lastInSpaceRef = useRef<boolean | null>(null);
      const lastAtmoPctRef = useRef<number>(-1);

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
            fuelWrapRef.current.title = `Combustível do turbo ${fuelPct}%`;
          }
        }

        if (fuelTier !== lastFuelTierRef.current) {
          const prevTier = lastFuelTierRef.current;
          lastFuelTierRef.current = fuelTier;
          const color =
            fuelTier === 2
              ? 'var(--hud-red)'
              : fuelTier === 1
                ? 'var(--hud-amber)'
                : 'var(--hud-cyan)';
          if (fuelIconWrapRef.current) fuelIconWrapRef.current.style.color = color;
          if (fuelBarRef.current) fuelBarRef.current.style.backgroundColor = color;
          if (fuelWarnRef.current) {
            if (fuelTier === 2) {
              fuelWarnRef.current.textContent = 'VAZIO';
              fuelWarnRef.current.style.color = 'var(--hud-red-bright)';
              fuelWarnRef.current.style.display = 'inline';
            } else if (fuelTier === 1) {
              fuelWarnRef.current.textContent = 'BAIXO';
              fuelWarnRef.current.style.color = 'var(--hud-amber-bright)';
              fuelWarnRef.current.style.display = 'inline';
            } else {
              fuelWarnRef.current.style.display = 'none';
            }
          }
          if (prevTier !== -1 && fuelTier > prevTier) {
            triggerOneShotFlash(fuelWrapRef.current);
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
          const prevTier = lastHullTierRef.current;
          lastHullTierRef.current = hullTier;
          const color =
            hullTier === 2
              ? 'var(--hud-red)'
              : hullTier === 1
                ? 'var(--hud-amber)'
                : 'var(--hud-green)';
          if (hullIconWrapRef.current) hullIconWrapRef.current.style.color = color;
          if (hullBarRef.current) hullBarRef.current.style.backgroundColor = color;
          if (hullWarnRef.current) {
            if (hullTier === 2) {
              hullWarnRef.current.textContent = 'CRÍT';
              hullWarnRef.current.style.color = 'var(--hud-red-bright)';
              hullWarnRef.current.style.display = 'inline';
            } else if (hullTier === 1) {
              hullWarnRef.current.textContent = 'DANO';
              hullWarnRef.current.style.color = 'var(--hud-amber-bright)';
              hullWarnRef.current.style.display = 'inline';
            } else {
              hullWarnRef.current.style.display = 'none';
            }
          }
          if (prevTier !== -1 && hullTier > prevTier) {
            triggerOneShotFlash(hullWrapRef.current);
          }
        }
      };

      useImperativeHandle(ref, () => ({
        updateFuelHull: applyFuelHullDom,
        updateFastTelemetry: (
          speed,
          altitude,
          inSpace,
          atmospherePct,
          isBoosting,
          turboCharge,
          turboExhausted,
          playerMode,
          altitudeActive = true,
        ) => {
          const speedRounded = Math.round(speed);
          if (speedRounded !== lastSpeedNumRef.current) {
            lastSpeedNumRef.current = speedRounded;
            if (speedTextRef.current) {
              speedTextRef.current.textContent = String(speedRounded);
            }
          }

          if (altitudeActive !== lastAltActiveRef.current) {
            lastAltActiveRef.current = altitudeActive;
            const altDisplay = altitudeActive ? 'inline' : 'none';
            if (altDotRef.current) altDotRef.current.style.display = altDisplay;
            if (altWrapRef.current) altWrapRef.current.style.display = altDisplay;
          }

          if (altitudeActive) {
            const altRounded = Math.round(altitude);
            if (altRounded !== lastAltNumRef.current) {
              lastAltNumRef.current = altRounded;
              if (altTextRef.current) {
                altTextRef.current.textContent = String(altRounded);
              }
            }
          }

          if (inSpace !== lastInSpaceRef.current) {
            lastInSpaceRef.current = inSpace;
            if (spaceSpanRef.current) {
              spaceSpanRef.current.style.display = inSpace ? 'inline-block' : 'none';
            }
            if (atmoSpanRef.current) {
              atmoSpanRef.current.style.display = inSpace ? 'none' : 'inline-block';
            }
          }

          if (!inSpace && atmospherePct !== lastAtmoPctRef.current) {
            lastAtmoPctRef.current = atmospherePct;
            if (atmoTextRef.current) {
              atmoTextRef.current.textContent = `${atmospherePct}%`;
            }
          }

          // The fuel bar directly tracks turbo fuel; only show the secondary flame indicator while actively boosting
          const showTurbo =
            playerMode === 'ship' && isBoosting && !turboExhausted && turboCharge > 0.001;
          if (showTurbo !== lastTurboVisibleRef.current) {
            lastTurboVisibleRef.current = showTurbo;
            if (turboWrapRef.current) {
              turboWrapRef.current.style.display = showTurbo ? 'flex' : 'none';
            }
          }

          if (showTurbo) {
            const turboPct = Math.round(
              Math.min(1, Math.max(0, turboCharge)) * 100,
            );
            if (turboPct !== lastTurboPctRef.current) {
              lastTurboPctRef.current = turboPct;
              if (turboBarRef.current) {
                turboBarRef.current.style.width = `${turboPct}%`;
              }
            }
            const turboTier = turboExhausted ? 2 : isBoosting ? 1 : 0;
            if (turboTier !== lastTurboTierRef.current) {
              lastTurboTierRef.current = turboTier;
              const color =
                turboTier === 2
                  ? 'var(--hud-red)'
                  : turboTier === 1
                    ? 'var(--hud-amber-bright)'
                    : 'var(--hud-amber)';
              if (turboIconRef.current) turboIconRef.current.style.color = color;
              if (turboBarRef.current) turboBarRef.current.style.backgroundColor = color;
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
        <div className="pointer-events-auto hud-panel hud-panel-chamfer px-3 py-2 flex flex-col gap-1.5 min-w-[148px]">
          {/* Fuel & Hull compact thin bars */}
          {!hideFuelHullBars && (
            <div className="flex flex-col gap-1">
              <div
                ref={fuelWrapRef}
                className="flex items-center gap-2"
                title="Combustível"
              >
                <span
                  ref={fuelIconWrapRef}
                  className="shrink-0"
                  style={{ color: 'var(--hud-cyan)' }}
                >
                  <Fuel className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <div className="w-20 sm:w-24 h-1.5 rounded-[2px] bg-slate-400/20 overflow-hidden">
                  <div
                    ref={fuelBarRef}
                    className="h-full"
                    style={{ width: '100%', backgroundColor: 'var(--hud-cyan)' }}
                  />
                </div>
                <span
                  ref={fuelWarnRef}
                  style={{ display: 'none' }}
                  className="text-[9px] font-bold font-mono-tabular tracking-wider leading-none"
                />
              </div>

              <div
                ref={hullWrapRef}
                className="flex items-center gap-2"
                title="Casco"
              >
                <span
                  ref={hullIconWrapRef}
                  className="shrink-0"
                  style={{ color: 'var(--hud-green)' }}
                >
                  <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <div className="w-20 sm:w-24 h-1.5 rounded-[2px] bg-slate-400/20 overflow-hidden">
                  <div
                    ref={hullBarRef}
                    className="h-full"
                    style={{ width: '100%', backgroundColor: 'var(--hud-green)' }}
                  />
                </div>
                <span
                  ref={hullWarnRef}
                  style={{ display: 'none' }}
                  className="text-[9px] font-bold font-mono-tabular tracking-wider leading-none"
                />
              </div>
            </div>
          )}

          {/* Single-line speed · alt + mode tag */}
          <div className="flex items-center gap-2 text-[11px] font-mono-tabular text-slate-300 leading-none whitespace-nowrap">
            <span>
              <strong ref={speedTextRef} className="text-slate-100 font-semibold">
                {Math.round(telemetry.speed)}
              </strong>{' '}
              <span className="text-slate-400">m/s</span>
            </span>
            <span
              ref={altDotRef}
              className="text-slate-600"
              aria-hidden="true"
              style={{ display: telemetry.altitudeActive ? 'inline' : 'none' }}
            >
              ·
            </span>
            <span
              ref={altWrapRef}
              style={{ display: telemetry.altitudeActive ? 'inline' : 'none' }}
            >
              <strong ref={altTextRef} className="text-slate-100 font-semibold">
                {Math.round(telemetry.altitude)}
              </strong>{' '}
              <span className="text-slate-400">m</span>
            </span>
            <span
              ref={spaceSpanRef}
              className="px-1 py-0.5 text-[9px] font-semibold tracking-wider border border-[var(--hud-border)] rounded-[3px] text-[var(--hud-cyan-bright)]"
              style={{ display: telemetry.inSpace ? 'inline-block' : 'none' }}
            >
              ESPAÇO
            </span>
            <span
              ref={atmoSpanRef}
              className="px-1 py-0.5 text-[9px] font-semibold tracking-wider border border-[var(--hud-border-green)] rounded-[3px] text-[var(--hud-green)]"
              style={{ display: telemetry.inSpace ? 'none' : 'inline-block' }}
            >
              ATM <strong ref={atmoTextRef}>{telemetry.atmospherePct}%</strong>
            </span>
            {telemetry.waypointsCaptured > 0 && (
              <span className="text-[10px] text-[var(--hud-cyan-bright)] font-semibold">
                CAP {telemetry.waypointsCaptured}
              </span>
            )}
          </div>

          {/* Turbo bar — shown only while boosting or recharging */}
          <div
            ref={turboWrapRef}
            style={{ display: 'none' }}
            className="flex items-center gap-2 pt-0.5"
            aria-label="Carga do turbo"
          >
            <span
              ref={turboIconRef}
              className="shrink-0"
              style={{ color: 'var(--hud-amber)' }}
            >
              <Flame className="w-3 h-3" aria-hidden="true" />
            </span>
            <div className="w-20 sm:w-24 h-1 rounded-[2px] bg-slate-400/20 overflow-hidden">
              <div
                ref={turboBarRef}
                className="h-full"
                style={{ width: '100%', backgroundColor: 'var(--hud-amber)' }}
              />
            </div>
          </div>
        </div>
      );
    },
  ),
);

TopStatus.displayName = 'TopStatus';
