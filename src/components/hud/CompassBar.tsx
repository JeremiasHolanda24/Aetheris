import React, { useImperativeHandle, useRef } from 'react';

export interface CompassBarHandle {
  updateCompass: (
    headingDeg: number,
    stationAngle: number,
    stationActive: boolean,
    shipAngle: number,
    shipActive: boolean,
    beaconAngle: number,
    beaconActive: boolean,
    missionAngle: number,
    missionActive: boolean,
  ) => void;
}

const HALF_FOV_DEG = 85;
const CARDINALS: readonly { deg: number; label: string; major: boolean }[] = [
  { deg: 0, label: 'N', major: true },
  { deg: 45, label: 'NE', major: false },
  { deg: 90, label: 'L', major: true },
  { deg: 135, label: 'SE', major: false },
  { deg: 180, label: 'S', major: true },
  { deg: 225, label: 'SO', major: false },
  { deg: 270, label: 'O', major: true },
  { deg: 315, label: 'NO', major: false },
];

function wrapSigned180(deg: number): number {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

/**
 * Ultra-thin imperative horizontal compass tape rendered at the top center.
 * All per-frame updates mutate transforms/visibility via DOM refs (zero React re-renders).
 */
export const CompassBar = React.memo(
  React.forwardRef<CompassBarHandle>((_, ref) => {
    const cardinalRefs = useRef<Array<HTMLSpanElement | null>>(
      Array(CARDINALS.length).fill(null),
    );
    const headingTextRef = useRef<HTMLSpanElement | null>(null);

    const stationRef = useRef<HTMLDivElement | null>(null);
    const shipRef = useRef<HTMLDivElement | null>(null);
    const beaconRef = useRef<HTMLDivElement | null>(null);
    const missionRef = useRef<HTMLDivElement | null>(null);

    const cacheRef = useRef({
      headingBucket: -1,
      stationPct: -999,
      stationVis: false,
      stationDim: false,
      shipPct: -999,
      shipVis: false,
      shipDim: false,
      beaconPct: -999,
      beaconVis: false,
      beaconDim: false,
      missionPct: -999,
      missionVis: false,
      missionDim: false,
    });

    const applyMarker = (
      el: HTMLDivElement | null,
      angleDeg: number,
      active: boolean,
      prevVis: boolean,
      prevPct: number,
      prevDim: boolean,
    ): [boolean, number, boolean] => {
      if (!el) return [prevVis, prevPct, prevDim];
      if (!active) {
        if (prevVis) {
          el.style.visibility = 'hidden';
        }
        return [false, prevPct, prevDim];
      }
      if (!prevVis) {
        el.style.visibility = 'visible';
      }
      const clamped = Math.max(-HALF_FOV_DEG, Math.min(HALF_FOV_DEG, angleDeg));
      const pct = Math.round(((clamped / HALF_FOV_DEG) * 0.46 + 0.5) * 1000) / 10;
      const dim = Math.abs(angleDeg) > HALF_FOV_DEG;
      if (pct !== prevPct) {
        el.style.left = `${pct}%`;
      }
      if (dim !== prevDim) {
        el.style.opacity = dim ? '0.52' : '1';
      }
      return [true, pct, dim];
    };

    useImperativeHandle(ref, () => ({
      updateCompass: (
        headingDeg,
        stationAngle,
        stationActive,
        shipAngle,
        shipActive,
        beaconAngle,
        beaconActive,
        missionAngle,
        missionActive,
      ) => {
        const c = cacheRef.current;
        const hNorm = ((headingDeg % 360) + 360) % 360;
        const hBucket = Math.round(hNorm);

        if (hBucket !== c.headingBucket) {
          c.headingBucket = hBucket;
          if (headingTextRef.current) {
            headingTextRef.current.textContent = `${String(hBucket % 360).padStart(3, '0')}°`;
          }
          for (let i = 0; i < CARDINALS.length; i++) {
            const el = cardinalRefs.current[i];
            if (!el) continue;
            const delta = wrapSigned180(CARDINALS[i].deg - hNorm);
            if (Math.abs(delta) > HALF_FOV_DEG + 4) {
              el.style.visibility = 'hidden';
            } else {
              const pct = ((delta / HALF_FOV_DEG) * 0.46 + 0.5) * 100;
              el.style.visibility = 'visible';
              el.style.left = `${pct.toFixed(1)}%`;
            }
          }
        }

        [c.stationVis, c.stationPct, c.stationDim] = applyMarker(
          stationRef.current,
          stationAngle,
          stationActive,
          c.stationVis,
          c.stationPct,
          c.stationDim,
        );
        [c.shipVis, c.shipPct, c.shipDim] = applyMarker(
          shipRef.current,
          shipAngle,
          shipActive,
          c.shipVis,
          c.shipPct,
          c.shipDim,
        );
        [c.beaconVis, c.beaconPct, c.beaconDim] = applyMarker(
          beaconRef.current,
          beaconAngle,
          beaconActive,
          c.beaconVis,
          c.beaconPct,
          c.beaconDim,
        );
        [c.missionVis, c.missionPct, c.missionDim] = applyMarker(
          missionRef.current,
          missionAngle,
          missionActive,
          c.missionVis,
          c.missionPct,
          c.missionDim,
        );
      },
    }));

    return (
      <div
        className="pointer-events-none hidden min-[560px]:flex flex-col items-center shrink-0 w-[180px] sm:w-[228px] lg:w-[272px]"
        aria-label="Bússola"
        title="Bússola · Estação (roxo) · Nave (ciano) · Alvo (amarelo) · Missão (ouro)"
      >
        <div className="relative w-full h-[26px] hud-panel overflow-hidden">
          {/* Scrolling cardinal labels */}
          {CARDINALS.map((c, idx) => (
            <span
              key={c.label}
              ref={(el) => {
                cardinalRefs.current[idx] = el;
              }}
              style={{ visibility: 'hidden', left: '50%' }}
              className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 font-mono-tabular leading-none select-none ${
                c.major
                  ? 'text-[10px] font-semibold text-slate-200'
                  : 'text-[8px] font-medium text-slate-500'
              }`}
            >
              {c.label}
            </span>
          ))}

          {/* Bearing markers */}
          <div
            ref={stationRef}
            style={{ visibility: 'hidden', left: '50%' }}
            className="absolute top-[2px] -translate-x-1/2"
            aria-hidden="true"
          >
            <div className="w-2 h-2 rotate-45 bg-[#c084fc] border border-[#05050d]" />
          </div>

          <div
            ref={shipRef}
            style={{ visibility: 'hidden', left: '50%' }}
            className="absolute bottom-[2px] -translate-x-1/2"
            aria-hidden="true"
          >
            <svg width="9" height="8" viewBox="0 0 10 8" fill="none">
              <path d="M5 0L9.5 7.5L5 5.6L0.5 7.5L5 0Z" fill="#22d3ee" />
            </svg>
          </div>

          <div
            ref={beaconRef}
            style={{ visibility: 'hidden', left: '50%' }}
            className="absolute top-[1px] -translate-x-1/2"
            aria-hidden="true"
          >
            <svg width="9" height="8" viewBox="0 0 10 8" fill="none">
              <path d="M5 7.5L0.5 0.5H9.5L5 7.5Z" fill="#facc15" />
            </svg>
          </div>

          <div
            ref={missionRef}
            style={{ visibility: 'hidden', left: '50%' }}
            className="absolute bottom-[1px] -translate-x-1/2"
            aria-hidden="true"
          >
            <div className="w-2 h-2 rounded-full bg-[#fbbf24] border border-[#05050d]" />
          </div>

          {/* Center reticle tick */}
          <div
            className="absolute left-1/2 top-0 bottom-0 w-px -translate-x-1/2 bg-[var(--hud-cyan)]/65"
            aria-hidden="true"
          />
        </div>
        <span
          ref={headingTextRef}
          className="mt-0.5 px-1.5 py-px text-[9px] font-mono-tabular leading-none text-slate-300 bg-[#0b1020]/85 border border-[var(--hud-border-subtle)] rounded-[3px]"
        >
          000°
        </span>
      </div>
    );
  }),
);

CompassBar.displayName = 'CompassBar';
