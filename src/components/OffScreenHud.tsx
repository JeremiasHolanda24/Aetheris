import React, { useEffect, useImperativeHandle, useRef } from 'react';
import {
  CollectHudState,
  HorizonHudState,
  HudToastMessage,
  OffScreenIndicatorState,
  PoiHudMarkerState,
  SonarHudState,
  StationIndicatorState,
  StationInteractPrompt,
} from '../types/simulation';

export interface OffScreenHudHandle {
  updateIndicator: (indicator: OffScreenIndicatorState) => void;
  updateShipIndicator: (indicator: OffScreenIndicatorState) => void;
  updateStationIndicator: (indicator: StationIndicatorState) => void;
  updateStationPrompt: (prompt: StationInteractPrompt) => void;
  updateMissionMarker: (
    marker: OffScreenIndicatorState & { label: string },
  ) => void;
  updatePoiMarkers: (markers: readonly PoiHudMarkerState[]) => void;
  updateSonarMarkers: (
    markers: readonly PoiHudMarkerState[],
    alpha: number,
  ) => void;
  updateSonarHud: (sonar: SonarHudState) => void;
  updateCollectHud: (collect: CollectHudState) => void;
  updateHorizon: (horizon: HorizonHudState) => void;
  updateReentry: (intensity: number, hideGlow?: boolean) => void;
  flashHitmarker: (kind: 'beacon' | 'terrain') => void;
}

interface OffScreenHudProps {
  captureFlash: number | null;
  targetLocked: boolean;
  toast?: HudToastMessage | null;
}

const POI_SLOT_INDICES = [0, 1, 2] as const;
const SONAR_SLOT_INDICES = [0, 1, 2, 3, 4, 5, 6, 7] as const;

function formatDist(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} km`;
  }
  return `${Math.round(meters)}m`;
}

function getPoiGlyph(type: PoiHudMarkerState['type']): string {
  switch (type) {
    case 'crystal':
      return '◆';
    case 'wreck':
      return '▲';
    case 'ruin':
      return '❖';
  }
}

/**
 * Direct-DOM OffScreenIndicator + POI/Station/Platform/Mission Markers + Collect Prompt + Crosshair HUD:
 * Updates screen-edge arrows, on-screen reticles, collect bar, re-entry glow/banner,
 * and hitmarker flashes via refs without triggering React re-renders of the HUD tree.
 */
export const OffScreenHud = React.forwardRef<
  OffScreenHudHandle,
  OffScreenHudProps
>(({ captureFlash, targetLocked, toast = null }, ref) => {
  const offScreenWrapRef = useRef<HTMLDivElement | null>(null);
  const offScreenArrowRef = useRef<HTMLDivElement | null>(null);
  const offScreenPathRef = useRef<SVGPathElement | null>(null);
  const offScreenLabelRef = useRef<HTMLSpanElement | null>(null);

  const onScreenWrapRef = useRef<HTMLDivElement | null>(null);
  const onScreenBoxRef = useRef<HTMLDivElement | null>(null);
  const onScreenDotRef = useRef<HTMLDivElement | null>(null);
  const onScreenLabelRef = useRef<HTMLSpanElement | null>(null);

  const shipOffWrapRef = useRef<HTMLDivElement | null>(null);
  const shipOffArrowRef = useRef<HTMLDivElement | null>(null);
  const shipOffLabelRef = useRef<HTMLSpanElement | null>(null);
  const shipOnWrapRef = useRef<HTMLDivElement | null>(null);
  const shipOnLabelRef = useRef<HTMLSpanElement | null>(null);

  const stationOffWrapRef = useRef<HTMLDivElement | null>(null);
  const stationOffArrowRef = useRef<HTMLDivElement | null>(null);
  const stationOffIconRef = useRef<HTMLDivElement | null>(null);
  const stationOffLabelRef = useRef<HTMLSpanElement | null>(null);
  const stationOnWrapRef = useRef<HTMLDivElement | null>(null);
  const stationOnIconRef = useRef<HTMLDivElement | null>(null);
  const stationOnLabelRef = useRef<HTMLSpanElement | null>(null);
  const stationCacheRef = useRef({
    mode: 'hidden' as 'hidden' | 'off' | 'on',
    transform: '',
    angle: 9999,
    text: '',
    flashBucket: -1,
  });

  const missionOffWrapRef = useRef<HTMLDivElement | null>(null);
  const missionOffArrowRef = useRef<HTMLDivElement | null>(null);
  const missionOffLabelRef = useRef<HTMLSpanElement | null>(null);
  const missionOnWrapRef = useRef<HTMLDivElement | null>(null);
  const missionOnLabelRef = useRef<HTMLSpanElement | null>(null);

  const stationPromptRef = useRef<HTMLDivElement | null>(null);
  const stationPromptTextRef = useRef<HTMLSpanElement | null>(null);
  const lastStationPromptTextRef = useRef('');
  const lastStationPromptVisibleRef = useRef(false);

  const sonarWaveRef = useRef<HTMLDivElement | null>(null);
  const sonarWaveVisibleRef = useRef(false);

  const sonarWrapRefs = useRef<Array<HTMLDivElement | null>>(
    Array(8).fill(null),
  );
  const sonarArrowRefs = useRef<Array<HTMLDivElement | null>>(
    Array(8).fill(null),
  );
  const sonarRingRefs = useRef<Array<HTMLDivElement | null>>(
    Array(8).fill(null),
  );
  const sonarCrystalRefs = useRef<Array<SVGSVGElement | null>>(
    Array(8).fill(null),
  );
  const sonarWreckRefs = useRef<Array<SVGSVGElement | null>>(
    Array(8).fill(null),
  );
  const sonarRuinRefs = useRef<Array<SVGSVGElement | null>>(
    Array(8).fill(null),
  );
  const sonarDistRefs = useRef<Array<HTMLSpanElement | null>>(
    Array(8).fill(null),
  );
  const sonarSlotCacheRef = useRef(
    Array.from({ length: 8 }, () => ({
      visible: false,
      transform: '',
      opacity: '',
      onScreen: true,
      angle: 9999,
      type: '' as PoiHudMarkerState['type'] | '',
      color: '',
      distText: '',
    })),
  );

  const poiWrapRefs = useRef<Array<HTMLDivElement | null>>([null, null, null]);
  const poiGlyphRefs = useRef<Array<HTMLSpanElement | null>>([null, null, null]);
  const poiDistRefs = useRef<Array<HTMLSpanElement | null>>([null, null, null]);
  const poiSlotCacheRef = useRef([
    { visible: false, transform: '', opacity: '', glyph: '', color: '', distText: '' },
    { visible: false, transform: '', opacity: '', glyph: '', color: '', distText: '' },
    { visible: false, transform: '', opacity: '', glyph: '', color: '', distText: '' },
  ]);

  const collectWrapRef = useRef<HTMLDivElement | null>(null);
  const collectTextRef = useRef<HTMLSpanElement | null>(null);
  const collectBarRef = useRef<HTMLDivElement | null>(null);

  const hitmarkerRef = useRef<SVGSVGElement | null>(null);
  const hitTimerRef = useRef<number | null>(null);

  const horizonSvgRef = useRef<SVGSVGElement | null>(null);
  const horizonGlowRef = useRef<SVGPathElement | null>(null);
  const horizonCoreRef = useRef<SVGPathElement | null>(null);
  const horizonMaskRectRef = useRef<SVGRectElement | null>(null);
  const horizonXGradRef = useRef<SVGLinearGradientElement | null>(null);
  const horizonHoleRef = useRef<SVGRadialGradientElement | null>(null);
  const horizonHoleCircleRef = useRef<SVGCircleElement | null>(null);
  const lastHorizonWRef = useRef(0);
  const lastHorizonHRef = useRef(0);

  const reentryGlowRef = useRef<HTMLDivElement | null>(null);
  const reentryBannerRef = useRef<HTMLDivElement | null>(null);
  const lastReentryGlowVisibleRef = useRef(false);
  const lastReentryGlowOpacityRef = useRef('');
  const lastReentryBannerVisibleRef = useRef(false);

  useEffect(() => {
    return () => {
      if (hitTimerRef.current !== null) {
        window.clearTimeout(hitTimerRef.current);
      }
    };
  }, []);

  useImperativeHandle(ref, () => ({
    updateIndicator: (ind: OffScreenIndicatorState) => {
      if (!ind.active) {
        if (offScreenWrapRef.current) offScreenWrapRef.current.style.display = 'none';
        if (onScreenWrapRef.current) onScreenWrapRef.current.style.display = 'none';
        return;
      }

      const distText = `${Math.round(ind.distance)}m`;

      if (!ind.onScreen) {
        if (offScreenWrapRef.current) {
          offScreenWrapRef.current.style.display = 'flex';
          offScreenWrapRef.current.style.transform = `translate3d(${ind.x}px, ${ind.y}px, 0) translate(-50%, -50%)`;
        }
        if (offScreenArrowRef.current) {
          offScreenArrowRef.current.style.transform = `rotate(${ind.angleDeg}deg)`;
        }
        if (offScreenPathRef.current) {
          offScreenPathRef.current.setAttribute('fill', ind.color);
        }
        if (offScreenLabelRef.current) {
          offScreenLabelRef.current.style.color = ind.color;
          offScreenLabelRef.current.textContent = distText;
        }
        if (onScreenWrapRef.current) {
          onScreenWrapRef.current.style.display = 'none';
        }
      } else {
        if (offScreenWrapRef.current) {
          offScreenWrapRef.current.style.display = 'none';
        }
        if (onScreenWrapRef.current) {
          onScreenWrapRef.current.style.display = 'flex';
          onScreenWrapRef.current.style.transform = `translate3d(${ind.x}px, ${ind.y}px, 0) translate(-50%, -50%)`;
        }
        if (onScreenBoxRef.current) {
          onScreenBoxRef.current.style.borderColor = ind.color;
        }
        if (onScreenDotRef.current) {
          onScreenDotRef.current.style.backgroundColor = ind.color;
        }
        if (onScreenLabelRef.current) {
          onScreenLabelRef.current.style.color = ind.color;
          onScreenLabelRef.current.textContent = distText;
        }
      }
    },

    updateShipIndicator: (ind: OffScreenIndicatorState) => {
      if (!ind.active) {
        if (shipOffWrapRef.current) shipOffWrapRef.current.style.display = 'none';
        if (shipOnWrapRef.current) shipOnWrapRef.current.style.display = 'none';
        return;
      }

      const distText = formatDist(ind.distance);
      const rx = Math.round(ind.x);
      const ry = Math.round(ind.y);

      if (!ind.onScreen) {
        if (shipOffWrapRef.current) {
          shipOffWrapRef.current.style.display = 'flex';
          shipOffWrapRef.current.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
        }
        if (shipOffArrowRef.current) {
          shipOffArrowRef.current.style.transform = `rotate(${Math.round(ind.angleDeg)}deg)`;
        }
        if (shipOffLabelRef.current) {
          shipOffLabelRef.current.textContent = distText;
        }
        if (shipOnWrapRef.current) {
          shipOnWrapRef.current.style.display = 'none';
        }
      } else {
        if (shipOffWrapRef.current) {
          shipOffWrapRef.current.style.display = 'none';
        }
        if (shipOnWrapRef.current) {
          shipOnWrapRef.current.style.display = 'flex';
          shipOnWrapRef.current.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
        }
        if (shipOnLabelRef.current) {
          shipOnLabelRef.current.textContent = distText;
        }
      }
    },

    updateStationIndicator: (ind: StationIndicatorState) => {
      const cache = stationCacheRef.current;
      if (!ind.active) {
        if (cache.mode !== 'hidden') {
          if (stationOffWrapRef.current) stationOffWrapRef.current.style.display = 'none';
          if (stationOnWrapRef.current) stationOnWrapRef.current.style.display = 'none';
          cache.mode = 'hidden';
        }
        return;
      }

      const distText = formatDist(ind.distance);
      const rx = Math.round(ind.x);
      const ry = Math.round(ind.y);
      const transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
      const flashBucket = Math.round(Math.min(1, Math.max(0, ind.sonarFlash)) * 20);

      if (!ind.onScreen) {
        if (cache.mode !== 'off') {
          if (stationOffWrapRef.current) stationOffWrapRef.current.style.display = 'flex';
          if (stationOnWrapRef.current) stationOnWrapRef.current.style.display = 'none';
          cache.mode = 'off';
          cache.transform = '';
          cache.angle = 9999;
          cache.text = '';
          cache.flashBucket = -1;
        }
        if (stationOffWrapRef.current && cache.transform !== transform) {
          stationOffWrapRef.current.style.transform = transform;
          cache.transform = transform;
        }
        const angle = Math.round(ind.angleDeg);
        if (stationOffArrowRef.current && cache.angle !== angle) {
          stationOffArrowRef.current.style.transform = `rotate(${angle}deg)`;
          cache.angle = angle;
        }
        if (stationOffLabelRef.current && cache.text !== distText) {
          stationOffLabelRef.current.textContent = distText;
          cache.text = distText;
        }
        if (stationOffIconRef.current && cache.flashBucket !== flashBucket) {
          const f = flashBucket / 20;
          stationOffIconRef.current.style.transform = f > 0 ? `scale(${(1 + f * 0.45).toFixed(2)})` : '';
          stationOffIconRef.current.style.boxShadow =
            f > 0 ? `0 0 ${Math.round(14 * f)}px rgba(192,132,252,${(0.75 * f).toFixed(2)})` : 'none';
          cache.flashBucket = flashBucket;
        }
      } else {
        if (cache.mode !== 'on') {
          if (stationOffWrapRef.current) stationOffWrapRef.current.style.display = 'none';
          if (stationOnWrapRef.current) stationOnWrapRef.current.style.display = 'flex';
          cache.mode = 'on';
          cache.transform = '';
          cache.text = '';
          cache.flashBucket = -1;
        }
        if (stationOnWrapRef.current && cache.transform !== transform) {
          stationOnWrapRef.current.style.transform = transform;
          cache.transform = transform;
        }
        if (stationOnLabelRef.current && cache.text !== distText) {
          stationOnLabelRef.current.textContent = distText;
          cache.text = distText;
        }
        if (stationOnIconRef.current && cache.flashBucket !== flashBucket) {
          const f = flashBucket / 20;
          stationOnIconRef.current.style.transform = f > 0 ? `scale(${(1 + f * 0.5).toFixed(2)})` : '';
          stationOnIconRef.current.style.boxShadow =
            f > 0 ? `0 0 ${Math.round(16 * f)}px rgba(192,132,252,${(0.8 * f).toFixed(2)})` : 'none';
          cache.flashBucket = flashBucket;
        }
      }
    },

    updateMissionMarker: (
      ind: OffScreenIndicatorState & { label: string },
    ) => {
      if (!ind.active) {
        if (missionOffWrapRef.current) missionOffWrapRef.current.style.display = 'none';
        if (missionOnWrapRef.current) missionOnWrapRef.current.style.display = 'none';
        return;
      }

      const distText = `${ind.label} · ${Math.round(ind.distance)}m`;
      const rx = Math.round(ind.x);
      const ry = Math.round(ind.y);

      if (!ind.onScreen) {
        if (missionOffWrapRef.current) {
          missionOffWrapRef.current.style.display = 'flex';
          missionOffWrapRef.current.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
        }
        if (missionOffArrowRef.current) {
          missionOffArrowRef.current.style.transform = `rotate(${Math.round(ind.angleDeg)}deg)`;
        }
        if (missionOffLabelRef.current) {
          missionOffLabelRef.current.textContent = distText;
        }
        if (missionOnWrapRef.current) {
          missionOnWrapRef.current.style.display = 'none';
        }
      } else {
        if (missionOffWrapRef.current) {
          missionOffWrapRef.current.style.display = 'none';
        }
        if (missionOnWrapRef.current) {
          missionOnWrapRef.current.style.display = 'flex';
          missionOnWrapRef.current.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
        }
        if (missionOnLabelRef.current) {
          missionOnLabelRef.current.textContent = distText;
        }
      }
    },

    updateStationPrompt: (prompt: StationInteractPrompt) => {
      if (lastStationPromptVisibleRef.current !== prompt.visible) {
        lastStationPromptVisibleRef.current = prompt.visible;
        if (stationPromptRef.current) {
          stationPromptRef.current.style.display = prompt.visible
            ? 'flex'
            : 'none';
        }
      }
      if (prompt.visible && stationPromptTextRef.current) {
        const text = `[E] · ${prompt.actionText} · ${prompt.label}`;
        if (lastStationPromptTextRef.current !== text) {
          lastStationPromptTextRef.current = text;
          stationPromptTextRef.current.textContent = text;
        }
      }
    },

    updateSonarHud: (sonar: SonarHudState) => {
      const waveEl = sonarWaveRef.current;
      if (!waveEl) return;
      if (sonar.waveProgress < 0 || sonar.waveProgress >= 1) {
        if (sonarWaveVisibleRef.current) {
          waveEl.style.display = 'none';
          sonarWaveVisibleRef.current = false;
        }
        return;
      }
      if (!sonarWaveVisibleRef.current) {
        waveEl.style.display = 'block';
        sonarWaveVisibleRef.current = true;
      }
      const p = sonar.waveProgress;
      const scale = 0.08 + p * 2.15;
      const opacity = Math.max(0, (1 - p) * (1 - p * 0.25) * 0.85);
      waveEl.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(3)})`;
      waveEl.style.opacity = opacity.toFixed(3);
    },

    updateSonarMarkers: (
      markers: readonly PoiHudMarkerState[],
      alpha: number,
    ) => {
      const cache = sonarSlotCacheRef.current;
      const clampedAlpha = Math.min(1, Math.max(0, alpha));
      for (let i = 0; i < 8; i++) {
        const wrap = sonarWrapRefs.current[i];
        const arrow = sonarArrowRefs.current[i];
        const ring = sonarRingRefs.current[i];
        const crystalIcon = sonarCrystalRefs.current[i];
        const wreckIcon = sonarWreckRefs.current[i];
        const ruinIcon = sonarRuinRefs.current[i];
        const distEl = sonarDistRefs.current[i];
        const m = markers[i];
        const c = cache[i];
        if (!wrap || !ring || !distEl) continue;

        if (!m || !m.active || clampedAlpha <= 0.01) {
          if (c.visible) {
            wrap.style.display = 'none';
            c.visible = false;
          }
          continue;
        }

        if (!c.visible) {
          wrap.style.display = 'flex';
          c.visible = true;
        }

        const rx = Math.round(m.x);
        const ry = Math.round(m.y);
        const transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
        if (c.transform !== transform) {
          wrap.style.transform = transform;
          c.transform = transform;
        }

        const opacity = (clampedAlpha * (m.onScreen ? 0.95 : 0.78)).toFixed(2);
        if (c.opacity !== opacity) {
          wrap.style.opacity = opacity;
          c.opacity = opacity;
        }

        if (arrow) {
          if (c.onScreen !== m.onScreen) {
            arrow.style.display = m.onScreen ? 'none' : 'block';
            c.onScreen = m.onScreen;
          }
          if (!m.onScreen) {
            const angle = Math.round(m.angleDeg);
            if (c.angle !== angle) {
              arrow.style.transform = `rotate(${angle}deg)`;
              c.angle = angle;
            }
          }
        }

        if (c.type !== m.type) {
          if (crystalIcon) {
            crystalIcon.style.display = m.type === 'crystal' ? 'block' : 'none';
          }
          if (wreckIcon) {
            wreckIcon.style.display = m.type === 'wreck' ? 'block' : 'none';
          }
          if (ruinIcon) {
            ruinIcon.style.display = m.type === 'ruin' ? 'block' : 'none';
          }
          c.type = m.type;
        }

        if (c.color !== m.color) {
          ring.style.borderColor = m.color;
          ring.style.color = m.color;
          distEl.style.color = m.color;
          c.color = m.color;
        }

        const distText = formatDist(m.distance);
        if (c.distText !== distText) {
          distEl.textContent = distText;
          c.distText = distText;
        }
      }
    },

    updatePoiMarkers: (markers: readonly PoiHudMarkerState[]) => {
      const cache = poiSlotCacheRef.current;
      for (let i = 0; i < 3; i++) {
        const wrap = poiWrapRefs.current[i];
        const glyph = poiGlyphRefs.current[i];
        const distEl = poiDistRefs.current[i];
        const m = markers[i];
        const c = cache[i];
        if (!wrap || !glyph || !distEl) continue;

        if (!m || !m.active) {
          if (c.visible) {
            wrap.style.display = 'none';
            c.visible = false;
          }
          continue;
        }

        if (!c.visible) {
          wrap.style.display = 'flex';
          c.visible = true;
        }

        const rx = Math.round(m.x);
        const ry = Math.round(m.y);
        const transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
        if (c.transform !== transform) {
          wrap.style.transform = transform;
          c.transform = transform;
        }

        const opacity = m.onScreen ? '0.94' : '0.78';
        if (c.opacity !== opacity) {
          wrap.style.opacity = opacity;
          c.opacity = opacity;
        }

        const glyphStr = getPoiGlyph(m.type);
        if (c.glyph !== glyphStr) {
          glyph.textContent = glyphStr;
          c.glyph = glyphStr;
        }

        if (c.color !== m.color) {
          glyph.style.color = m.color;
          glyph.style.borderColor = m.color;
          distEl.style.color = m.color;
          c.color = m.color;
        }

        const distText = `${Math.round(m.distance)}m`;
        if (c.distText !== distText) {
          distEl.textContent = distText;
          c.distText = distText;
        }
      }
    },

    updateCollectHud: (collect: CollectHudState) => {
      const wrap = collectWrapRef.current;
      const textEl = collectTextRef.current;
      const barEl = collectBarRef.current;
      if (!wrap || !textEl || !barEl) return;

      if (!collect.available) {
        wrap.style.display = 'none';
        return;
      }

      const cap = collect.capacity ?? 40;
      wrap.style.display = 'flex';
      if (collect.inventoryFull) {
        textEl.textContent = `${collect.label} · Mochila cheia (${cap}/${cap})`;
        textEl.style.color = '#fbbf24';
      } else if (collect.collecting) {
        textEl.textContent = `Coletando ${collect.label}...`;
        textEl.style.color = '#7dd3fc';
      } else {
        textEl.textContent = `Segure [E] · Coletar ${collect.label}`;
        textEl.style.color = '#f1f5f9';
      }

      const pct = Math.round(Math.min(1, Math.max(0, collect.progress)) * 100);
      barEl.style.width = `${pct}%`;
    },

    flashHitmarker: (kind: 'beacon' | 'terrain') => {
      const el = hitmarkerRef.current;
      if (!el) return;
      el.style.color = kind === 'beacon' ? '#facc15' : '#38bdf8';
      el.style.opacity = '1';
      el.style.transform = 'scale(1.12)';

      if (hitTimerRef.current !== null) {
        window.clearTimeout(hitTimerRef.current);
      }
      hitTimerRef.current = window.setTimeout(() => {
        if (hitmarkerRef.current) {
          hitmarkerRef.current.style.opacity = '0';
          hitmarkerRef.current.style.transform = 'scale(0.85)';
        }
      }, 150);
    },

    updateHorizon: (horizon: HorizonHudState) => {
      const svg = horizonSvgRef.current;
      const glow = horizonGlowRef.current;
      const core = horizonCoreRef.current;
      if (!svg || !glow || !core) return;

      if (!horizon.visible || !horizon.pathD || horizon.opacity <= 0.01) {
        svg.style.opacity = '0';
        return;
      }

      if (
        horizon.viewportW !== lastHorizonWRef.current ||
        horizon.viewportH !== lastHorizonHRef.current
      ) {
        const w = horizon.viewportW;
        const h = horizon.viewportH;
        lastHorizonWRef.current = w;
        lastHorizonHRef.current = h;

        const spanHalf = Math.min(w * 0.38, 380);
        const cx = w * 0.5;
        const cy = h * 0.5;

        horizonXGradRef.current?.setAttribute('x1', `${(cx - spanHalf).toFixed(1)}`);
        horizonXGradRef.current?.setAttribute('x2', `${(cx + spanHalf).toFixed(1)}`);
        horizonMaskRectRef.current?.setAttribute('width', `${w}`);
        horizonMaskRectRef.current?.setAttribute('height', `${h}`);
        horizonHoleRef.current?.setAttribute('cx', `${cx.toFixed(1)}`);
        horizonHoleRef.current?.setAttribute('cy', `${cy.toFixed(1)}`);
        horizonHoleCircleRef.current?.setAttribute('cx', `${cx.toFixed(1)}`);
        horizonHoleCircleRef.current?.setAttribute('cy', `${cy.toFixed(1)}`);
      }

      glow.setAttribute('d', horizon.pathD);
      glow.setAttribute('stroke', horizon.color);
      core.setAttribute('d', horizon.pathD);
      core.setAttribute('stroke', horizon.color);
      svg.style.opacity = horizon.opacity.toFixed(3);
    },

    updateReentry: (intensity: number, hideGlow = false) => {
      const glowEl = reentryGlowRef.current;
      if (glowEl) {
        const showGlow = !hideGlow && intensity >= 0.08;
        if (showGlow) {
          if (!lastReentryGlowVisibleRef.current) {
            glowEl.style.display = 'block';
            lastReentryGlowVisibleRef.current = true;
          }
          const nextOpacity = Math.min(0.65, intensity * 0.72).toFixed(3);
          if (nextOpacity !== lastReentryGlowOpacityRef.current) {
            glowEl.style.opacity = nextOpacity;
            lastReentryGlowOpacityRef.current = nextOpacity;
          }
        } else if (lastReentryGlowVisibleRef.current) {
          glowEl.style.display = 'none';
          glowEl.style.opacity = '0';
          lastReentryGlowVisibleRef.current = false;
          lastReentryGlowOpacityRef.current = '0';
        }
      }

      const bannerEl = reentryBannerRef.current;
      if (bannerEl) {
        const showBanner = intensity > 0.2;
        if (showBanner !== lastReentryBannerVisibleRef.current) {
          bannerEl.style.visibility = showBanner ? 'visible' : 'hidden';
          lastReentryBannerVisibleRef.current = showBanner;
        }
      }
    },
  }));

  const toastStyles =
    toast?.tone === 'danger'
      ? 'bg-[#1a090d]/95 border-rose-400/60 text-rose-200'
      : toast?.tone === 'warn'
        ? 'bg-[#161006]/95 border-amber-400/55 text-amber-200'
        : toast?.tone === 'success'
          ? 'bg-[#071610]/95 border-emerald-400/55 text-emerald-200'
          : 'bg-[#090c16]/95 border-sky-400/45 text-sky-200';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* Cheap Always-Mounted Atmospheric Re-Entry Edge Heat Glow */}
      <div
        ref={reentryGlowRef}
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none"
        style={{
          display: 'none',
          opacity: 0,
          willChange: 'opacity',
          background:
            'radial-gradient(ellipse at center, transparent 55%, rgba(249,115,22,0.55) 85%, rgba(192,38,211,0.4) 100%)',
        }}
      />

      {/* Subtle Glowing Curvature Horizon Line */}
      <svg
        ref={horizonSvgRef}
        aria-hidden="true"
        className="fixed inset-0 w-full h-full pointer-events-none"
        style={{ opacity: 0 }}
      >
        <defs>
          <linearGradient
            ref={horizonXGradRef}
            id="hud-horizon-xgrad"
            gradientUnits="userSpaceOnUse"
            x1="150"
            y1="0"
            x2="850"
            y2="0"
          >
            <stop offset="0%" stopColor="black" />
            <stop offset="18%" stopColor="white" />
            <stop offset="82%" stopColor="white" />
            <stop offset="100%" stopColor="black" />
          </linearGradient>
          <radialGradient
            ref={horizonHoleRef}
            id="hud-horizon-hole"
            gradientUnits="userSpaceOnUse"
            cx="500"
            cy="500"
            r="46"
          >
            <stop offset="0%" stopColor="black" stopOpacity="1" />
            <stop offset="62%" stopColor="black" stopOpacity="1" />
            <stop offset="100%" stopColor="black" stopOpacity="0" />
          </radialGradient>
          <mask id="hud-horizon-mask" maskUnits="userSpaceOnUse">
            <rect
              ref={horizonMaskRectRef}
              x="0"
              y="0"
              width="1000"
              height="1000"
              fill="url(#hud-horizon-xgrad)"
            />
            <circle
              ref={horizonHoleCircleRef}
              cx="500"
              cy="500"
              r="46"
              fill="url(#hud-horizon-hole)"
            />
          </mask>
        </defs>
        <g mask="url(#hud-horizon-mask)">
          <path
            ref={horizonGlowRef}
            fill="none"
            stroke="#38bdf8"
            strokeWidth="6"
            strokeOpacity="0.22"
            strokeLinecap="round"
          />
          <path
            ref={horizonCoreRef}
            fill="none"
            stroke="#38bdf8"
            strokeWidth="1.35"
            strokeOpacity="0.82"
            strokeLinecap="round"
          />
        </g>
      </svg>

      {/* Expanding HUD Sonar Wave (pure DOM/SVG overlay animated via ref) */}
      <div
        ref={sonarWaveRef}
        aria-hidden="true"
        style={{
          display: 'none',
          opacity: 0,
          willChange: 'transform, opacity',
        }}
        className="fixed left-1/2 top-1/2 w-[110vmin] h-[110vmin] rounded-full border-2 border-cyan-300/80 shadow-[0_0_28px_rgba(34,211,238,0.45)_inset,0_0_24px_rgba(34,211,238,0.35)] pointer-events-none"
      />

      {/* Up to 3 Nearest Proximity POI Markers (<= 400m) */}
      {POI_SLOT_INDICES.map((slot) => (
        <div
          key={slot}
          ref={(el) => {
            poiWrapRefs.current[slot] = el;
          }}
          style={{ display: 'none' }}
          className="absolute left-0 top-0 flex-col items-center pointer-events-none"
        >
          <span
            ref={(el) => {
              poiGlyphRefs.current[slot] = el;
            }}
            className="w-5 h-5 rounded border bg-[#05050d]/80 flex items-center justify-center text-[10px] leading-none font-bold"
          >
            ◆
          </span>
          <span
            ref={(el) => {
              poiDistRefs.current[slot] = el;
            }}
            className="mt-0.5 px-1 py-0.5 text-[10px] font-medium leading-none font-mono-tabular bg-[#05050d]/80 rounded"
          >
            0m
          </span>
        </div>
      ))}

      {/* Up to 8 Sonar-Revealed POI Markers (dashed ring + SVG type icon + distance) */}
      {SONAR_SLOT_INDICES.map((slot) => (
        <div
          key={`sonar-${slot}`}
          ref={(el) => {
            sonarWrapRefs.current[slot] = el;
          }}
          style={{ display: 'none' }}
          className="absolute left-0 top-0 flex-col items-center pointer-events-none"
        >
          <div
            ref={(el) => {
              sonarArrowRefs.current[slot] = el;
            }}
            style={{ display: 'none' }}
            className="mb-0.5"
          >
            <svg width="12" height="10" viewBox="0 0 12 10" fill="none" aria-hidden="true">
              <path d="M6 0L11 9L6 6.5L1 9L6 0Z" fill="#e2e8f0" />
            </svg>
          </div>
          <div
            ref={(el) => {
              sonarRingRefs.current[slot] = el;
            }}
            className="w-7 h-7 rounded-full border-2 border-dashed bg-[#05050d]/80 flex items-center justify-center"
          >
            <svg
              ref={(el) => {
                sonarCrystalRefs.current[slot] = el;
              }}
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              style={{ display: 'none' }}
              aria-hidden="true"
            >
              <path
                d="M8 1.5L13 6.5L8 14.5L3 6.5L8 1.5Z"
                stroke="currentColor"
                strokeWidth="1.6"
                fill="currentColor"
                fillOpacity="0.25"
              />
            </svg>
            <svg
              ref={(el) => {
                sonarWreckRefs.current[slot] = el;
              }}
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              style={{ display: 'none' }}
              aria-hidden="true"
            >
              <path
                d="M8 2L14 13L8 10.2L2 13L8 2Z"
                stroke="currentColor"
                strokeWidth="1.5"
                fill="currentColor"
                fillOpacity="0.25"
              />
            </svg>
            <svg
              ref={(el) => {
                sonarRuinRefs.current[slot] = el;
              }}
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              style={{ display: 'none' }}
              aria-hidden="true"
            >
              <path
                d="M3 13V6L8 2L13 6V13M6 13V9H10V13"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <span
            ref={(el) => {
              sonarDistRefs.current[slot] = el;
            }}
            className="mt-0.5 px-1 py-0.5 text-[10px] font-medium leading-none font-mono-tabular bg-[#05050d]/85 rounded whitespace-nowrap"
          >
            0m
          </span>
        </div>
      ))}

      {/* Centered Combat Crosshair (Mira Centralizada) */}
      <div
        aria-hidden="true"
        className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center"
      >
        <div className="relative flex items-center justify-center">
          {targetLocked && (
            <div className="absolute w-11 h-11 border border-amber-400/80 rotate-45 pointer-events-none" />
          )}
          <svg
            width="48"
            height="48"
            viewBox="0 0 48 48"
            fill="none"
            className={`${
              targetLocked ? 'text-amber-300' : 'text-sky-300/85'
            } drop-shadow-[0_0_4px_rgba(5,5,13,0.9)] transition-colors duration-150`}
          >
            <path
              d="M15 9H9V15M33 9H39V15M15 39H9V33M33 39H39V33"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.75"
            />
            <line x1="24" y1="12" x2="24" y2="19" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="24" y1="29" x2="24" y2="36" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="12" y1="24" x2="19" y2="24" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="29" y1="24" x2="36" y2="24" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="24" cy="24" r="1.6" fill="#facc15" />
          </svg>

          <svg
            ref={hitmarkerRef}
            width="36"
            height="36"
            viewBox="0 0 36 36"
            fill="none"
            style={{ opacity: 0, transition: 'opacity 90ms ease, transform 90ms ease' }}
            className="absolute"
          >
            <path
              d="M8 8L14 14M28 8L22 14M8 28L14 22M28 28L22 22"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {targetLocked && (
          <span className="mt-1 px-1.5 py-0.5 text-[9px] font-semibold tracking-wider uppercase font-mono-tabular bg-[#090c16]/85 text-amber-300 border border-amber-400/45 rounded">
            Alvo Travado
          </span>
        )}
      </div>

      {/* Off-Screen Arrow Indicator (Beacon) */}
      <div
        ref={offScreenWrapRef}
        className="absolute left-0 top-0 flex-col items-center hidden"
      >
        <div ref={offScreenArrowRef}>
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            fill="none"
            aria-hidden="true"
          >
            <path
              ref={offScreenPathRef}
              d="M14 2L24 23L14 18.2L4 23L14 2Z"
              fill="#facc15"
              stroke="#05050d"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <span
          ref={offScreenLabelRef}
          className="mt-1 px-1.5 py-0.5 text-[11px] font-medium leading-none font-mono-tabular bg-[#05050d]/85 border border-white/15 rounded"
        >
          0m
        </span>
      </div>

      {/* On-Screen Target Reticle (Beacon) */}
      <div
        ref={onScreenWrapRef}
        className="absolute left-0 top-0 flex-col items-center hidden"
      >
        <div
          ref={onScreenBoxRef}
          className="w-7 h-7 border rotate-45 flex items-center justify-center"
        >
          <div ref={onScreenDotRef} className="w-1.5 h-1.5" />
        </div>
        <span
          ref={onScreenLabelRef}
          className="mt-2 px-1.5 py-0.5 text-[11px] font-medium leading-none font-mono-tabular bg-[#05050d]/80 rounded"
        >
          0m
        </span>
      </div>

      {/* Off-Screen Arrow Indicator (Ship when > 60m on foot) */}
      <div
        ref={shipOffWrapRef}
        className="absolute left-0 top-0 flex-col items-center hidden"
      >
        <div ref={shipOffArrowRef}>
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M12 2L20 19L12 15L4 19L12 2Z"
              fill="#22d3ee"
              stroke="#05050d"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <div className="mt-0.5 flex items-center gap-1 px-1.5 py-0.5 bg-[#05050d]/85 border border-cyan-400/40 rounded whitespace-nowrap">
          <svg
            width="13"
            height="13"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M10 2L14 11L17 15L12 14L10 17L8 14L3 15L6 11L10 2Z"
              fill="#22d3ee"
            />
          </svg>
          <span
            ref={shipOffLabelRef}
            className="text-[10px] font-medium leading-none font-mono-tabular text-cyan-200"
          >
            0m
          </span>
        </div>
      </div>

      {/* On-Screen Marker (Ship when > 60m on foot) */}
      <div
        ref={shipOnWrapRef}
        className="absolute left-0 top-0 flex-col items-center hidden"
      >
        <div className="w-7 h-7 rounded-full border border-cyan-400/80 bg-[#05050d]/80 flex items-center justify-center">
          <svg
            width="15"
            height="15"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M10 2L14 11L17 15L12 14L10 17L8 14L3 15L6 11L10 2Z"
              fill="#22d3ee"
            />
          </svg>
        </div>
        <span
          ref={shipOnLabelRef}
          className="mt-1 px-1.5 py-0.5 text-[10px] font-medium leading-none font-mono-tabular text-cyan-200 bg-[#05050d]/85 border border-cyan-400/35 rounded whitespace-nowrap"
        >
          0m
        </span>
      </div>

      {/* Off-Screen Arrow Indicator (Space Station) */}
      <div
        ref={stationOffWrapRef}
        className="absolute left-0 top-0 flex-col items-center hidden"
      >
        <div ref={stationOffArrowRef}>
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M12 2L20 19L12 15L4 19L12 2Z"
              fill="#c084fc"
              stroke="#05050d"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <div
          ref={stationOffIconRef}
          className="mt-0.5 flex items-center gap-1 px-1.5 py-0.5 bg-[#05050d]/85 border border-violet-400/45 rounded whitespace-nowrap transition-transform duration-150"
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="10" cy="10" r="5" stroke="#c084fc" strokeWidth="1.7" />
            <circle cx="10" cy="10" r="1.6" fill="#5eead4" />
            <path
              d="M10 1.5V4.5M10 15.5V18.5M1.5 10H4.5M15.5 10H18.5"
              stroke="#c084fc"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
          <span
            ref={stationOffLabelRef}
            className="text-[10px] font-medium leading-none font-mono-tabular text-violet-200"
          >
            0m
          </span>
        </div>
      </div>

      {/* On-Screen Marker (Space Station) */}
      <div
        ref={stationOnWrapRef}
        className="absolute left-0 top-0 flex-col items-center hidden"
      >
        <div
          ref={stationOnIconRef}
          className="w-7 h-7 rounded-full border border-violet-400/90 bg-[#05050d]/80 flex items-center justify-center transition-transform duration-150"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="10" cy="10" r="5.2" stroke="#c084fc" strokeWidth="1.7" />
            <circle cx="10" cy="10" r="1.8" fill="#5eead4" />
            <path
              d="M10 1.5V4.5M10 15.5V18.5M1.5 10H4.5M15.5 10H18.5"
              stroke="#c084fc"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <span
          ref={stationOnLabelRef}
          className="mt-1 px-1.5 py-0.5 text-[10px] font-medium leading-none font-mono-tabular text-violet-200 bg-[#05050d]/85 border border-violet-400/35 rounded whitespace-nowrap"
        >
          0m
        </span>
      </div>

      {/* Off-Screen Arrow Indicator (Explore Mission Ruins #fbbf24) */}
      <div
        ref={missionOffWrapRef}
        className="absolute left-0 top-0 flex-col items-center hidden"
      >
        <div ref={missionOffArrowRef}>
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M12 2L20 19L12 15L4 19L12 2Z"
              fill="#fbbf24"
              stroke="#05050d"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <span
          ref={missionOffLabelRef}
          className="mt-1 px-1.5 py-0.5 text-[10px] font-semibold leading-none font-mono-tabular text-amber-300 bg-[#05050d]/90 border border-amber-400/50 rounded whitespace-nowrap"
        >
          Missão · 0m
        </span>
      </div>

      {/* On-Screen Marker (Explore Mission Ruins #fbbf24) */}
      <div
        ref={missionOnWrapRef}
        className="absolute left-0 top-0 flex-col items-center hidden"
      >
        <div className="w-6 h-6 border-2 border-amber-400 rotate-45 flex items-center justify-center bg-amber-500/15">
          <div className="w-1.5 h-1.5 bg-amber-300" />
        </div>
        <span
          ref={missionOnLabelRef}
          className="mt-2 px-1.5 py-0.5 text-[10px] font-semibold leading-none font-mono-tabular text-amber-300 bg-[#05050d]/90 border border-amber-400/50 rounded whitespace-nowrap"
        >
          Missão · 0m
        </span>
      </div>

      {/* Contextual On-Foot Collect Prompt + Progress Bar (direct-DOM) */}
      <div
        ref={collectWrapRef}
        style={{ display: 'none' }}
        className="fixed bottom-24 sm:bottom-16 left-1/2 -translate-x-1/2 flex-col items-center gap-1.5 px-3.5 py-2 bg-[#090c16]/92 border border-white/15 rounded-lg min-w-[220px] max-w-[90vw]"
      >
        <span
          ref={collectTextRef}
          className="text-xs font-medium text-slate-100 whitespace-nowrap"
        >
          Segure [E] · Coletar
        </span>
        <div className="w-full h-1.5 rounded-sm bg-slate-800 overflow-hidden">
          <div
            ref={collectBarRef}
            className="h-full bg-cyan-400"
            style={{ width: '0%' }}
          />
        </div>
      </div>

      {/* Contextual Station Kiosk Interact Prompt (direct-DOM) */}
      <div
        ref={stationPromptRef}
        style={{ display: 'none' }}
        className="fixed bottom-24 sm:bottom-16 left-1/2 -translate-x-1/2 items-center gap-2 px-4 py-2 bg-[#090c16]/95 border border-violet-400/55 rounded-lg shadow-lg max-w-[92vw]"
      >
        <span
          ref={stationPromptTextRef}
          className="text-xs font-semibold text-violet-200 whitespace-nowrap truncate"
        >
          [E] · Usar terminal
        </span>
      </div>

      {/* Atmospheric Re-Entry Banner */}
      <div
        ref={reentryBannerRef}
        style={{ visibility: 'hidden' }}
        className="absolute top-22 left-1/2 -translate-x-1/2 px-3.5 py-1 bg-[#160b09]/90 border border-orange-400/60 rounded-lg text-center"
      >
        <div className="text-[11px] font-semibold text-orange-300 font-display tracking-wider uppercase whitespace-nowrap">
          Entrada Atmosférica · Blindagem Térmica Ativa
        </div>
      </div>

      {/* Waypoint Captured Banner */}
      {captureFlash !== null && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 px-4 py-1.5 bg-[#0b0f1c]/95 border border-amber-400/50 rounded-lg text-center">
          <div className="text-xs font-medium text-amber-300 font-display tracking-wide whitespace-nowrap">
            Alvo #{captureFlash} Capturado · Próximo Beacon Travado
          </div>
        </div>
      )}

      {/* Economy / Hull / Fuel / Mission Alert Toast Banner */}
      {toast && (
        <div
          className={`absolute top-28 left-1/2 -translate-x-1/2 px-4 py-1.5 border rounded-lg text-center max-w-[92vw] ${toastStyles}`}
        >
          <div className="text-xs font-medium font-display tracking-wide whitespace-nowrap truncate">
            {toast.text}
          </div>
        </div>
      )}
    </div>
  );
});

OffScreenHud.displayName = 'OffScreenHud';
