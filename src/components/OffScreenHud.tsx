import React, { useEffect, useImperativeHandle, useRef } from 'react';
import {
  CollectHudState,
  HorizonHudState,
  HudToastMessage,
  LockedTargetHudState,
  OffScreenIndicatorState,
  PoiHudMarkerState,
  ScannerHudState,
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
  updateLockedTarget: (target: LockedTargetHudState) => void;
  updateSonarMarkers: (
    markers: readonly PoiHudMarkerState[],
    alpha: number,
  ) => void;
  updateSonarHud: (sonar: SonarHudState) => void;
  updateCollectHud: (collect: CollectHudState) => void;
  updateScannerHud: (scanner: ScannerHudState) => void;
  updateHorizon: (horizon: HorizonHudState) => void;
  updateReentry: (intensity: number, hideGlow?: boolean) => void;
  flashHitmarker: (kind: 'beacon' | 'terrain' | 'drone') => void;
}

interface OffScreenHudProps {
  captureFlash: number | null;
  targetLocked: boolean;
  toast?: HudToastMessage | null;
  sonarHintVisible?: boolean;
}

const SONAR_SLOT_INDICES = [0, 1, 2, 3, 4, 5, 6, 7] as const;

function formatDist(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} km`;
  }
  return `${Math.round(meters)}m`;
}

/**
 * Direct-DOM OffScreenIndicator + Sonar/Ship/Station/Mission Markers + Collect Prompt + Crosshair HUD:
 * Updates screen-edge arrows, on-screen reticles, collect bar, re-entry glow/banner,
 * and hitmarker flashes via refs without triggering React re-renders of the HUD tree.
 */
export const OffScreenHud = React.forwardRef<
  OffScreenHudHandle,
  OffScreenHudProps
>(({ captureFlash, targetLocked, toast = null, sonarHintVisible = false }, ref) => {
  const offScreenWrapRef = useRef<HTMLDivElement | null>(null);
  const offScreenArrowRef = useRef<HTMLDivElement | null>(null);
  const offScreenPathRef = useRef<SVGPathElement | null>(null);
  const offScreenLabelRef = useRef<HTMLSpanElement | null>(null);

  const onScreenWrapRef = useRef<HTMLDivElement | null>(null);
  const onScreenBoxRef = useRef<HTMLDivElement | null>(null);
  const onScreenDotRef = useRef<HTMLDivElement | null>(null);
  const onScreenLabelRef = useRef<HTMLSpanElement | null>(null);
  const beaconCacheRef = useRef({
    mode: 'hidden' as 'hidden' | 'off' | 'on',
    rx: -99999,
    ry: -99999,
    angle: 9999,
    color: '',
    text: '',
    lastTextMs: 0,
  });

  const shipOffWrapRef = useRef<HTMLDivElement | null>(null);
  const shipOffArrowRef = useRef<HTMLDivElement | null>(null);
  const shipOffLabelRef = useRef<HTMLSpanElement | null>(null);
  const shipOnWrapRef = useRef<HTMLDivElement | null>(null);
  const shipOnLabelRef = useRef<HTMLSpanElement | null>(null);
  const shipCacheRef = useRef({
    mode: 'hidden' as 'hidden' | 'off' | 'on',
    rx: -99999,
    ry: -99999,
    angle: 9999,
    text: '',
    lastTextMs: 0,
  });

  const missionCacheRef = useRef({
    mode: 'hidden' as 'hidden' | 'off' | 'on',
    rx: -99999,
    ry: -99999,
    angle: 9999,
    text: '',
    lastTextMs: 0,
  });

  const stationOffWrapRef = useRef<HTMLDivElement | null>(null);
  const stationOffArrowRef = useRef<HTMLDivElement | null>(null);
  const stationOffIconRef = useRef<HTMLDivElement | null>(null);
  const stationOffLabelRef = useRef<HTMLSpanElement | null>(null);
  const stationOnWrapRef = useRef<HTMLDivElement | null>(null);
  const stationOnIconRef = useRef<HTMLDivElement | null>(null);
  const stationOnLabelRef = useRef<HTMLSpanElement | null>(null);
  const stationCacheRef = useRef({
    mode: 'hidden' as 'hidden' | 'off' | 'on',
    rx: -99999,
    ry: -99999,
    opacityBucket: -1,
    angle: 9999,
    text: '',
    lastTextMs: 0,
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
  const sonarWaveScaleBucketRef = useRef(-1);
  const sonarWaveOpacityBucketRef = useRef(-1);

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
      rx: -99999,
      ry: -99999,
      opacityBucket: -1,
      onScreen: true,
      angle: 9999,
      type: '' as PoiHudMarkerState['type'] | '',
      color: '',
      distText: '',
      lastTextMs: 0,
    })),
  );

  const collectWrapRef = useRef<HTMLDivElement | null>(null);
  const collectTextRef = useRef<HTMLSpanElement | null>(null);
  const collectBarRef = useRef<HTMLDivElement | null>(null);

  const lockWrapRef = useRef<HTMLDivElement | null>(null);
  const lockBoxRef = useRef<HTMLDivElement | null>(null);
  const lockLabelRef = useRef<HTMLSpanElement | null>(null);
  const lockCacheRef = useRef({
    visible: false,
    rx: -99999,
    ry: -99999,
    kind: '' as LockedTargetHudState['kind'] | '',
    text: '',
    lastTextMs: 0,
  });

  const scannerWrapRef = useRef<HTMLDivElement | null>(null);
  const scannerBadgeRef = useRef<HTMLSpanElement | null>(null);
  const scannerTitleRef = useRef<HTMLSpanElement | null>(null);
  const scannerMetaRef = useRef<HTMLSpanElement | null>(null);
  const scannerBarWrapRef = useRef<HTMLDivElement | null>(null);
  const scannerBarRef = useRef<HTMLDivElement | null>(null);
  const scannerHintRef = useRef<HTMLSpanElement | null>(null);
  const scannerCacheRef = useRef({
    visible: false,
    hasTarget: false,
    mode: '',
    title: '',
    meta: '',
    hint: '',
    barVisible: false,
    widthBucket: -1,
  });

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
      const cache = beaconCacheRef.current;
      if (!ind.active) {
        if (cache.mode !== 'hidden') {
          if (offScreenWrapRef.current) offScreenWrapRef.current.style.visibility = 'hidden';
          if (onScreenWrapRef.current) onScreenWrapRef.current.style.visibility = 'hidden';
          cache.mode = 'hidden';
        }
        return;
      }

      const nowMs = performance.now();
      const rx = Math.round(ind.x);
      const ry = Math.round(ind.y);

      if (!ind.onScreen) {
        const modeChanged = cache.mode !== 'off';
        if (modeChanged) {
          if (offScreenWrapRef.current) offScreenWrapRef.current.style.visibility = 'visible';
          if (onScreenWrapRef.current) onScreenWrapRef.current.style.visibility = 'hidden';
          cache.mode = 'off';
          cache.rx = -99999;
          cache.ry = -99999;
          cache.angle = 9999;
          cache.color = '';
          cache.text = '';
          cache.lastTextMs = 0;
        }
        if (offScreenWrapRef.current && (cache.rx !== rx || cache.ry !== ry)) {
          offScreenWrapRef.current.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
          cache.rx = rx;
          cache.ry = ry;
        }
        const angle = Math.round(ind.angleDeg);
        if (offScreenArrowRef.current && cache.angle !== angle) {
          offScreenArrowRef.current.style.transform = `rotate(${angle}deg)`;
          cache.angle = angle;
        }
        if (cache.color !== ind.color) {
          if (offScreenPathRef.current) offScreenPathRef.current.setAttribute('fill', ind.color);
          if (offScreenLabelRef.current) offScreenLabelRef.current.style.color = ind.color;
          cache.color = ind.color;
        }
        if (offScreenLabelRef.current && (modeChanged || nowMs - cache.lastTextMs >= 200)) {
          const distText = `${Math.round(ind.distance)}m`;
          if (cache.text !== distText) {
            offScreenLabelRef.current.textContent = distText;
            cache.text = distText;
          }
          cache.lastTextMs = nowMs;
        }
      } else {
        const modeChanged = cache.mode !== 'on';
        if (modeChanged) {
          if (offScreenWrapRef.current) offScreenWrapRef.current.style.visibility = 'hidden';
          if (onScreenWrapRef.current) onScreenWrapRef.current.style.visibility = 'visible';
          cache.mode = 'on';
          cache.rx = -99999;
          cache.ry = -99999;
          cache.color = '';
          cache.text = '';
          cache.lastTextMs = 0;
        }
        if (onScreenWrapRef.current && (cache.rx !== rx || cache.ry !== ry)) {
          onScreenWrapRef.current.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
          cache.rx = rx;
          cache.ry = ry;
        }
        if (cache.color !== ind.color) {
          if (onScreenBoxRef.current) onScreenBoxRef.current.style.borderColor = ind.color;
          if (onScreenDotRef.current) onScreenDotRef.current.style.backgroundColor = ind.color;
          if (onScreenLabelRef.current) onScreenLabelRef.current.style.color = ind.color;
          cache.color = ind.color;
        }
        if (onScreenLabelRef.current && (modeChanged || nowMs - cache.lastTextMs >= 200)) {
          const distText = `${Math.round(ind.distance)}m`;
          if (cache.text !== distText) {
            onScreenLabelRef.current.textContent = distText;
            cache.text = distText;
          }
          cache.lastTextMs = nowMs;
        }
      }
    },

    updateShipIndicator: (ind: OffScreenIndicatorState) => {
      const cache = shipCacheRef.current;
      if (!ind.active) {
        if (cache.mode !== 'hidden') {
          if (shipOffWrapRef.current) shipOffWrapRef.current.style.visibility = 'hidden';
          if (shipOnWrapRef.current) shipOnWrapRef.current.style.visibility = 'hidden';
          cache.mode = 'hidden';
        }
        return;
      }

      const nowMs = performance.now();
      const rx = Math.round(ind.x);
      const ry = Math.round(ind.y);

      if (!ind.onScreen) {
        const modeChanged = cache.mode !== 'off';
        if (modeChanged) {
          if (shipOffWrapRef.current) shipOffWrapRef.current.style.visibility = 'visible';
          if (shipOnWrapRef.current) shipOnWrapRef.current.style.visibility = 'hidden';
          cache.mode = 'off';
          cache.rx = -99999;
          cache.ry = -99999;
          cache.angle = 9999;
          cache.text = '';
          cache.lastTextMs = 0;
        }
        if (shipOffWrapRef.current && (cache.rx !== rx || cache.ry !== ry)) {
          shipOffWrapRef.current.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
          cache.rx = rx;
          cache.ry = ry;
        }
        const angle = Math.round(ind.angleDeg);
        if (shipOffArrowRef.current && cache.angle !== angle) {
          shipOffArrowRef.current.style.transform = `rotate(${angle}deg)`;
          cache.angle = angle;
        }
        if (shipOffLabelRef.current && (modeChanged || nowMs - cache.lastTextMs >= 200)) {
          const distText = formatDist(ind.distance);
          if (cache.text !== distText) {
            shipOffLabelRef.current.textContent = distText;
            cache.text = distText;
          }
          cache.lastTextMs = nowMs;
        }
      } else {
        const modeChanged = cache.mode !== 'on';
        if (modeChanged) {
          if (shipOffWrapRef.current) shipOffWrapRef.current.style.visibility = 'hidden';
          if (shipOnWrapRef.current) shipOnWrapRef.current.style.visibility = 'visible';
          cache.mode = 'on';
          cache.rx = -99999;
          cache.ry = -99999;
          cache.text = '';
          cache.lastTextMs = 0;
        }
        if (shipOnWrapRef.current && (cache.rx !== rx || cache.ry !== ry)) {
          shipOnWrapRef.current.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
          cache.rx = rx;
          cache.ry = ry;
        }
        if (shipOnLabelRef.current && (modeChanged || nowMs - cache.lastTextMs >= 200)) {
          const distText = formatDist(ind.distance);
          if (cache.text !== distText) {
            shipOnLabelRef.current.textContent = distText;
            cache.text = distText;
          }
          cache.lastTextMs = nowMs;
        }
      }
    },

    updateStationIndicator: (ind: StationIndicatorState) => {
      const cache = stationCacheRef.current;
      const clampedAlpha = Math.min(1, Math.max(0, ind.alpha));
      if (!ind.active || clampedAlpha <= 0.01) {
        if (cache.mode !== 'hidden') {
          if (stationOffWrapRef.current) {
            stationOffWrapRef.current.style.visibility = 'hidden';
            stationOffWrapRef.current.style.opacity = '0';
          }
          if (stationOnWrapRef.current) {
            stationOnWrapRef.current.style.visibility = 'hidden';
            stationOnWrapRef.current.style.opacity = '0';
          }
          cache.mode = 'hidden';
        }
        return;
      }

      const nowMs = performance.now();
      const rx = Math.round(ind.x);
      const ry = Math.round(ind.y);
      const opacityBucket = Math.round(
        clampedAlpha * (ind.onScreen ? 0.95 : 0.8) * 25,
      );
      const flashBucket = Math.round(Math.min(1, Math.max(0, ind.sonarFlash)) * 12);

      if (!ind.onScreen) {
        const modeChanged = cache.mode !== 'off';
        if (modeChanged) {
          if (stationOffWrapRef.current) {
            stationOffWrapRef.current.style.visibility = 'visible';
          }
          if (stationOnWrapRef.current) {
            stationOnWrapRef.current.style.visibility = 'hidden';
            stationOnWrapRef.current.style.opacity = '0';
          }
          cache.mode = 'off';
          cache.rx = -99999;
          cache.ry = -99999;
          cache.opacityBucket = -1;
          cache.angle = 9999;
          cache.text = '';
          cache.lastTextMs = 0;
          cache.flashBucket = -1;
        }
        if (stationOffWrapRef.current && (cache.rx !== rx || cache.ry !== ry)) {
          stationOffWrapRef.current.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
          cache.rx = rx;
          cache.ry = ry;
        }
        if (stationOffWrapRef.current && cache.opacityBucket !== opacityBucket) {
          stationOffWrapRef.current.style.opacity = (opacityBucket / 25).toFixed(2);
          cache.opacityBucket = opacityBucket;
        }
        const angle = Math.round(ind.angleDeg);
        if (stationOffArrowRef.current && cache.angle !== angle) {
          stationOffArrowRef.current.style.transform = `rotate(${angle}deg)`;
          cache.angle = angle;
        }
        if (
          stationOffLabelRef.current &&
          (modeChanged || nowMs - cache.lastTextMs >= 200)
        ) {
          const distText = formatDist(ind.distance);
          if (cache.text !== distText) {
            stationOffLabelRef.current.textContent = distText;
            cache.text = distText;
          }
          cache.lastTextMs = nowMs;
        }
        if (stationOffIconRef.current && cache.flashBucket !== flashBucket) {
          const f = flashBucket / 12;
          stationOffIconRef.current.style.transform =
            f > 0 ? `scale(${(1 + f * 0.35).toFixed(2)})` : 'scale(1)';
          cache.flashBucket = flashBucket;
        }
      } else {
        const modeChanged = cache.mode !== 'on';
        if (modeChanged) {
          if (stationOffWrapRef.current) {
            stationOffWrapRef.current.style.visibility = 'hidden';
            stationOffWrapRef.current.style.opacity = '0';
          }
          if (stationOnWrapRef.current) {
            stationOnWrapRef.current.style.visibility = 'visible';
          }
          cache.mode = 'on';
          cache.rx = -99999;
          cache.ry = -99999;
          cache.opacityBucket = -1;
          cache.text = '';
          cache.lastTextMs = 0;
          cache.flashBucket = -1;
        }
        if (stationOnWrapRef.current && (cache.rx !== rx || cache.ry !== ry)) {
          stationOnWrapRef.current.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
          cache.rx = rx;
          cache.ry = ry;
        }
        if (stationOnWrapRef.current && cache.opacityBucket !== opacityBucket) {
          stationOnWrapRef.current.style.opacity = (opacityBucket / 25).toFixed(2);
          cache.opacityBucket = opacityBucket;
        }
        if (
          stationOnLabelRef.current &&
          (modeChanged || nowMs - cache.lastTextMs >= 200)
        ) {
          const distText = formatDist(ind.distance);
          if (cache.text !== distText) {
            stationOnLabelRef.current.textContent = distText;
            cache.text = distText;
          }
          cache.lastTextMs = nowMs;
        }
        if (stationOnIconRef.current && cache.flashBucket !== flashBucket) {
          const f = flashBucket / 12;
          stationOnIconRef.current.style.transform =
            f > 0 ? `scale(${(1 + f * 0.4).toFixed(2)})` : 'scale(1)';
          cache.flashBucket = flashBucket;
        }
      }
    },

    updateMissionMarker: (
      ind: OffScreenIndicatorState & { label: string },
    ) => {
      const cache = missionCacheRef.current;
      if (!ind.active) {
        if (cache.mode !== 'hidden') {
          if (missionOffWrapRef.current) missionOffWrapRef.current.style.visibility = 'hidden';
          if (missionOnWrapRef.current) missionOnWrapRef.current.style.visibility = 'hidden';
          cache.mode = 'hidden';
        }
        return;
      }

      const nowMs = performance.now();
      const rx = Math.round(ind.x);
      const ry = Math.round(ind.y);

      if (!ind.onScreen) {
        const modeChanged = cache.mode !== 'off';
        if (modeChanged) {
          if (missionOffWrapRef.current) missionOffWrapRef.current.style.visibility = 'visible';
          if (missionOnWrapRef.current) missionOnWrapRef.current.style.visibility = 'hidden';
          cache.mode = 'off';
          cache.rx = -99999;
          cache.ry = -99999;
          cache.angle = 9999;
          cache.text = '';
          cache.lastTextMs = 0;
        }
        if (missionOffWrapRef.current && (cache.rx !== rx || cache.ry !== ry)) {
          missionOffWrapRef.current.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
          cache.rx = rx;
          cache.ry = ry;
        }
        const angle = Math.round(ind.angleDeg);
        if (missionOffArrowRef.current && cache.angle !== angle) {
          missionOffArrowRef.current.style.transform = `rotate(${angle}deg)`;
          cache.angle = angle;
        }
        if (missionOffLabelRef.current && (modeChanged || nowMs - cache.lastTextMs >= 200)) {
          const distText = `${ind.label} · ${Math.round(ind.distance)}m`;
          if (cache.text !== distText) {
            missionOffLabelRef.current.textContent = distText;
            cache.text = distText;
          }
          cache.lastTextMs = nowMs;
        }
      } else {
        const modeChanged = cache.mode !== 'on';
        if (modeChanged) {
          if (missionOffWrapRef.current) missionOffWrapRef.current.style.visibility = 'hidden';
          if (missionOnWrapRef.current) missionOnWrapRef.current.style.visibility = 'visible';
          cache.mode = 'on';
          cache.rx = -99999;
          cache.ry = -99999;
          cache.text = '';
          cache.lastTextMs = 0;
        }
        if (missionOnWrapRef.current && (cache.rx !== rx || cache.ry !== ry)) {
          missionOnWrapRef.current.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
          cache.rx = rx;
          cache.ry = ry;
        }
        if (missionOnLabelRef.current && (modeChanged || nowMs - cache.lastTextMs >= 200)) {
          const distText = `${ind.label} · ${Math.round(ind.distance)}m`;
          if (cache.text !== distText) {
            missionOnLabelRef.current.textContent = distText;
            cache.text = distText;
          }
          cache.lastTextMs = nowMs;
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
          waveEl.style.visibility = 'hidden';
          waveEl.style.opacity = '0';
          sonarWaveVisibleRef.current = false;
          sonarWaveScaleBucketRef.current = -1;
          sonarWaveOpacityBucketRef.current = -1;
        }
        return;
      }
      if (!sonarWaveVisibleRef.current) {
        waveEl.style.visibility = 'visible';
        sonarWaveVisibleRef.current = true;
      }
      const p = sonar.waveProgress;
      const scaleBucket = Math.round((0.08 + p * 1.95) * 100);
      if (scaleBucket !== sonarWaveScaleBucketRef.current) {
        sonarWaveScaleBucketRef.current = scaleBucket;
        waveEl.style.transform = `translate3d(-50%, -50%, 0) scale(${(scaleBucket / 100).toFixed(2)})`;
      }
      const opacityBucket = Math.round(
        Math.max(0, (1 - p) * (1 - p * 0.25) * 0.85) * 50,
      );
      if (opacityBucket !== sonarWaveOpacityBucketRef.current) {
        sonarWaveOpacityBucketRef.current = opacityBucket;
        waveEl.style.opacity = (opacityBucket / 50).toFixed(2);
      }
    },

    updateSonarMarkers: (
      markers: readonly PoiHudMarkerState[],
      alpha: number,
    ) => {
      const cache = sonarSlotCacheRef.current;
      const clampedAlpha = Math.min(1, Math.max(0, alpha));
      const nowMs = performance.now();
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
            wrap.style.visibility = 'hidden';
            wrap.style.opacity = '0';
            c.visible = false;
          }
          continue;
        }

        const becameVisible = !c.visible;
        if (becameVisible) {
          wrap.style.visibility = 'visible';
          c.visible = true;
          c.rx = -99999;
          c.ry = -99999;
          c.opacityBucket = -1;
          c.lastTextMs = 0;
        }

        const rx = Math.round(m.x);
        const ry = Math.round(m.y);
        if (c.rx !== rx || c.ry !== ry) {
          wrap.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
          c.rx = rx;
          c.ry = ry;
        }

        const opacityBucket = Math.round(
          clampedAlpha * (m.onScreen ? 0.95 : 0.78) * 25,
        );
        if (c.opacityBucket !== opacityBucket) {
          wrap.style.opacity = (opacityBucket / 25).toFixed(2);
          c.opacityBucket = opacityBucket;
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

        if (becameVisible || nowMs - c.lastTextMs >= 200) {
          const distText = formatDist(m.distance);
          if (c.distText !== distText) {
            distEl.textContent = distText;
            c.distText = distText;
          }
          c.lastTextMs = nowMs;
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

    flashHitmarker: (kind: 'beacon' | 'terrain' | 'drone') => {
      const el = hitmarkerRef.current;
      if (!el) return;
      el.style.color =
        kind === 'beacon' ? '#facc15' : kind === 'drone' ? '#fb7185' : '#38bdf8';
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

    updateLockedTarget: (target: LockedTargetHudState) => {
      const wrap = lockWrapRef.current;
      const box = lockBoxRef.current;
      const label = lockLabelRef.current;
      if (!wrap || !box || !label) return;
      const cache = lockCacheRef.current;

      if (!target.active || target.kind === 'none') {
        if (cache.visible) {
          wrap.style.visibility = 'hidden';
          cache.visible = false;
        }
        return;
      }

      if (!cache.visible) {
        wrap.style.visibility = 'visible';
        cache.visible = true;
        cache.rx = -99999;
        cache.ry = -99999;
        cache.kind = '';
        cache.text = '';
      }

      const rx = Math.round(target.x);
      const ry = Math.round(target.y);
      if (cache.rx !== rx || cache.ry !== ry) {
        wrap.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
        cache.rx = rx;
        cache.ry = ry;
      }

      if (cache.kind !== target.kind) {
        const isDrone = target.kind === 'drone';
        box.style.borderColor = isDrone ? '#fb7185' : '#fbbf24';
        label.style.color = isDrone ? '#fda4af' : '#fcd34d';
        label.style.borderColor = isDrone
          ? 'rgba(251,113,133,0.6)'
          : 'rgba(251,191,36,0.55)';
        cache.kind = target.kind;
      }

      const nowMs = performance.now();
      if (nowMs - cache.lastTextMs > 90 || !cache.text) {
        const nextText = `${target.label} · ${formatDist(target.distance)}`;
        if (nextText !== cache.text) {
          label.textContent = nextText;
          cache.text = nextText;
        }
        cache.lastTextMs = nowMs;
      }
    },

    updateScannerHud: (scanner: ScannerHudState) => {
      const wrap = scannerWrapRef.current;
      const badge = scannerBadgeRef.current;
      const title = scannerTitleRef.current;
      const meta = scannerMetaRef.current;
      const barWrap = scannerBarWrapRef.current;
      const bar = scannerBarRef.current;
      const hint = scannerHintRef.current;
      if (!wrap || !badge || !title || !meta || !barWrap || !bar || !hint) {
        return;
      }
      const cache = scannerCacheRef.current;

      if (!scanner.visible) {
        if (cache.visible) {
          wrap.style.display = 'none';
          cache.visible = false;
        }
        return;
      }

      if (!cache.visible) {
        wrap.style.display = 'flex';
        cache.visible = true;
      }

      const isScan = scanner.mode === 'scan';
      if (cache.mode !== scanner.mode) {
        const accent = isScan ? '#38bdf8' : '#f59e0b';
        badge.textContent = isScan ? 'SCAN' : 'COLETA';
        badge.style.color = isScan ? '#7dd3fc' : '#fcd34d';
        badge.style.borderColor = isScan
          ? 'rgba(56,189,248,0.5)'
          : 'rgba(245,158,11,0.55)';
        bar.style.backgroundColor = accent;
        cache.mode = scanner.mode;
      }

      const nextTitle = scanner.hasTarget
        ? scanner.targetLabel
        : isScan
          ? 'Aponte para analisar'
          : 'Aponte para coletar';
      if (cache.title !== nextTitle) {
        title.textContent = nextTitle;
        title.style.color = scanner.hasTarget ? '#f1f5f9' : '#94a3b8';
        cache.title = nextTitle;
      }

      let nextMeta = '';
      if (scanner.hasTarget) {
        const distTxt = `${Math.round(scanner.distance)}m`;
        if (isScan) {
          nextMeta = scanner.alreadyScanned
            ? `${scanner.targetCategory} · Catalogado · ${distTxt}`
            : `${scanner.targetCategory} · Novo (+${scanner.scanReward} cr) · ${distTxt}`;
        } else {
          nextMeta = scanner.inventoryFull
            ? `Mochila cheia · ${distTxt}`
            : `${scanner.targetCategory} · ${scanner.harvestResourceLabel} · ${distTxt}`;
        }
      }
      if (cache.meta !== nextMeta) {
        meta.textContent = nextMeta;
        meta.style.display = nextMeta ? 'block' : 'none';
        meta.style.color = scanner.inventoryFull
          ? '#fbbf24'
          : isScan && scanner.hasTarget && !scanner.alreadyScanned
            ? '#7dd3fc'
            : '#94a3b8';
        cache.meta = nextMeta;
      }

      const showBar = scanner.active || (scanner.hasTarget && scanner.progress > 0);
      if (cache.barVisible !== showBar) {
        barWrap.style.display = showBar ? 'block' : 'none';
        cache.barVisible = showBar;
      }
      if (showBar) {
        const pct = Math.round(Math.max(0, Math.min(1, scanner.progress)) * 100);
        if (cache.widthBucket !== pct) {
          bar.style.width = `${pct}%`;
          cache.widthBucket = pct;
        }
      } else {
        cache.widthBucket = -1;
      }

      const nextHint = scanner.hasTarget
        ? isScan
          ? '[E] Escanear · [F] Coleta'
          : scanner.inventoryFull
            ? 'Esvazie a mochila · [F] Scan'
            : '[E] Coletar · [F] Scan'
        : isScan
          ? 'Modo Análise · [F] Coleta'
          : 'Modo Coleta · [F] Scan';
      if (cache.hint !== nextHint) {
        hint.textContent = nextHint;
        cache.hint = nextHint;
      }
    },
  }));

  const toastStyles =
    toast?.tone === 'danger'
      ? 'bg-[#1a090d]/92 border-[var(--hud-border-red)] text-[var(--hud-red-bright)]'
      : toast?.tone === 'warn'
        ? 'bg-[#161006]/92 border-[var(--hud-border-amber)] text-[var(--hud-amber-bright)]'
        : toast?.tone === 'success'
          ? 'bg-[#071610]/92 border-[var(--hud-border-green)] text-[var(--hud-green)]'
          : 'bg-[#0b1020]/92 border-[var(--hud-border)] text-[var(--hud-cyan-bright)]';

  return (
    <div
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
      style={{ contain: 'layout style' }}
    >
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

      {/* Expanding HUD Sonar Wave (pure GPU-composited ring, zero blur shadows) */}
      <div
        ref={sonarWaveRef}
        aria-hidden="true"
        style={{
          visibility: 'hidden',
          opacity: 0,
          transform: 'translate3d(-50%, -50%, 0) scale(0.08)',
          willChange: 'transform, opacity',
          contain: 'layout style paint',
          backfaceVisibility: 'hidden',
          background:
            'radial-gradient(circle, transparent 91%, rgba(34,211,238,0.20) 97%, rgba(34,211,238,0.08) 100%)',
        }}
        className="fixed left-1/2 top-1/2 w-[86vmin] h-[86vmin] rounded-full border-2 border-cyan-300/85 pointer-events-none"
      />

      {/* Up to 8 Sonar-Revealed POI Markers (isolated GPU layers + throttled text) */}
      {SONAR_SLOT_INDICES.map((slot) => (
        <div
          key={`sonar-${slot}`}
          ref={(el) => {
            sonarWrapRefs.current[slot] = el;
          }}
          style={{
            visibility: 'hidden',
            opacity: 0,
            transform: 'translate3d(-200px, -200px, 0) translate(-50%, -50%)',
            willChange: 'transform, opacity',
            contain: 'layout style',
            backfaceVisibility: 'hidden',
          }}
          className="absolute left-0 top-0 flex flex-col items-center pointer-events-none min-w-[44px]"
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
            className="w-7 h-7 rounded-full border-2 bg-[#05050d]/85 flex items-center justify-center"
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
            className="mt-0.5 px-1 py-0.5 text-[10px] font-medium leading-none font-mono-tabular bg-[#05050d]/85 rounded whitespace-nowrap text-center min-w-[36px]"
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
          <svg
            width="48"
            height="48"
            viewBox="0 0 48 48"
            fill="none"
            className={`${
              targetLocked ? 'text-amber-300' : 'text-sky-300/90'
            } transition-colors duration-150`}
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
      </div>

      {/* Dynamic World-Projected Locked Target Reticle (Drone / Beacon) */}
      <div
        ref={lockWrapRef}
        aria-hidden="true"
        style={{
          visibility: 'hidden',
          transform: 'translate3d(-200px, -200px, 0) translate(-50%, -50%)',
          willChange: 'transform',
          contain: 'layout style',
          backfaceVisibility: 'hidden',
        }}
        className="absolute left-0 top-0 flex flex-col items-center pointer-events-none"
      >
        <div
          ref={lockBoxRef}
          className="w-10 h-10 border-2 border-amber-400 rotate-45 flex items-center justify-center"
        />
        <span
          ref={lockLabelRef}
          className="mt-2.5 px-1.5 py-0.5 text-[10px] font-semibold leading-none font-mono-tabular bg-[#05050d]/92 border border-amber-400/60 text-amber-300 rounded whitespace-nowrap"
        >
          Alvo · 0m
        </span>
      </div>

      {/* Off-Screen Arrow Indicator (Beacon) */}
      <div
        ref={offScreenWrapRef}
        style={{
          visibility: 'hidden',
          transform: 'translate3d(-200px, -200px, 0) translate(-50%, -50%)',
          willChange: 'transform',
          contain: 'layout style',
          backfaceVisibility: 'hidden',
        }}
        className="absolute left-0 top-0 flex flex-col items-center min-w-[44px]"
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
        style={{
          visibility: 'hidden',
          transform: 'translate3d(-200px, -200px, 0) translate(-50%, -50%)',
          willChange: 'transform',
          contain: 'layout style',
          backfaceVisibility: 'hidden',
        }}
        className="absolute left-0 top-0 flex flex-col items-center min-w-[44px]"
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
        style={{
          visibility: 'hidden',
          transform: 'translate3d(-200px, -200px, 0) translate(-50%, -50%)',
          willChange: 'transform',
          contain: 'layout style',
          backfaceVisibility: 'hidden',
        }}
        className="absolute left-0 top-0 flex flex-col items-center min-w-[44px]"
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
        style={{
          visibility: 'hidden',
          transform: 'translate3d(-200px, -200px, 0) translate(-50%, -50%)',
          willChange: 'transform',
          contain: 'layout style',
          backfaceVisibility: 'hidden',
        }}
        className="absolute left-0 top-0 flex flex-col items-center min-w-[44px]"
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
        style={{
          visibility: 'hidden',
          opacity: 0,
          transform: 'translate3d(-200px, -200px, 0) translate(-50%, -50%)',
          willChange: 'transform, opacity',
          contain: 'layout style',
          backfaceVisibility: 'hidden',
        }}
        className="absolute left-0 top-0 flex flex-col items-center min-w-[48px]"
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
          style={{ willChange: 'transform' }}
          className="mt-0.5 flex items-center gap-1 px-1.5 py-0.5 bg-[#05050d]/85 border border-violet-400/70 rounded whitespace-nowrap"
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

      {/* On-Screen Marker (Space Station, Sonar-Only) */}
      <div
        ref={stationOnWrapRef}
        style={{
          visibility: 'hidden',
          opacity: 0,
          transform: 'translate3d(-200px, -200px, 0) translate(-50%, -50%)',
          willChange: 'transform, opacity',
          contain: 'layout style',
          backfaceVisibility: 'hidden',
        }}
        className="absolute left-0 top-0 flex flex-col items-center min-w-[44px]"
      >
        <div
          ref={stationOnIconRef}
          style={{ willChange: 'transform' }}
          className="w-7 h-7 rounded-full border-2 border-violet-400/90 bg-[#05050d]/85 flex items-center justify-center"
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
        style={{
          visibility: 'hidden',
          transform: 'translate3d(-200px, -200px, 0) translate(-50%, -50%)',
          willChange: 'transform',
          contain: 'layout style',
          backfaceVisibility: 'hidden',
        }}
        className="absolute left-0 top-0 flex flex-col items-center min-w-[76px]"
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
        style={{
          visibility: 'hidden',
          transform: 'translate3d(-200px, -200px, 0) translate(-50%, -50%)',
          willChange: 'transform',
          contain: 'layout style',
          backfaceVisibility: 'hidden',
        }}
        className="absolute left-0 top-0 flex flex-col items-center min-w-[76px]"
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
        className="fixed bottom-24 sm:bottom-16 left-1/2 -translate-x-1/2 flex-col items-center gap-1.5 px-3.5 py-2 hud-panel min-w-[220px] max-w-[90vw]"
      >
        <span
          ref={collectTextRef}
          className="text-xs font-medium text-slate-100 whitespace-nowrap"
        >
          Segure [E] · Coletar
        </span>
        <div className="w-full h-1.5 rounded-[2px] bg-slate-800 overflow-hidden">
          <div
            ref={collectBarRef}
            className="h-full"
            style={{ width: '0%', backgroundColor: 'var(--hud-cyan)' }}
          />
        </div>
      </div>

      {/* 1st-Person Handheld Scanner Readout Panel (direct-DOM) */}
      <div
        ref={scannerWrapRef}
        style={{ display: 'none' }}
        className="fixed bottom-24 sm:bottom-16 left-1/2 -translate-x-1/2 flex-col gap-1 px-3.5 py-2 hud-panel min-w-[230px] max-w-[90vw]"
      >
        <div className="flex items-center gap-2">
          <span
            ref={scannerBadgeRef}
            className="px-1.5 py-0.5 text-[9px] font-bold hud-label border rounded-[4px] border-sky-400/50 text-sky-300 shrink-0"
          >
            SCAN
          </span>
          <span
            ref={scannerTitleRef}
            className="text-xs font-semibold text-slate-100 whitespace-nowrap truncate"
          >
            Aponte para analisar
          </span>
        </div>
        <span
          ref={scannerMetaRef}
          style={{ display: 'none' }}
          className="text-[11px] font-mono-tabular text-slate-400 whitespace-nowrap truncate"
        />
        <div
          ref={scannerBarWrapRef}
          style={{ display: 'none' }}
          className="w-full h-1.5 rounded-[2px] bg-slate-800 overflow-hidden mt-0.5"
        >
          <div
            ref={scannerBarRef}
            className="h-full"
            style={{ width: '0%', backgroundColor: '#38bdf8' }}
          />
        </div>
        <span
          ref={scannerHintRef}
          className="text-[10px] text-slate-400 whitespace-nowrap"
        >
          Modo Análise · [F] Coleta
        </span>
      </div>

      {/* Contextual Station Kiosk Interact Prompt (direct-DOM) */}
      <div
        ref={stationPromptRef}
        style={{ display: 'none' }}
        className="fixed bottom-24 sm:bottom-16 left-1/2 -translate-x-1/2 items-center gap-2 px-4 py-2 hud-panel max-w-[92vw]"
      >
        <span
          ref={stationPromptTextRef}
          className="text-xs font-semibold text-[var(--hud-cyan-bright)] whitespace-nowrap truncate"
        >
          [E] · Usar terminal
        </span>
      </div>

      {/* Atmospheric Re-Entry Banner */}
      <div
        ref={reentryBannerRef}
        style={{ visibility: 'hidden' }}
        className="absolute top-22 left-1/2 -translate-x-1/2 px-3.5 py-1 bg-[#160b09]/90 border border-[var(--hud-border-amber)] rounded-[6px] text-center"
      >
        <div className="text-[11px] font-semibold text-[var(--hud-amber-bright)] hud-label whitespace-nowrap">
          Entrada Atmosférica · Blindagem Térmica Ativa
        </div>
      </div>

      {/* Waypoint Captured Banner */}
      {captureFlash !== null && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 px-4 py-1.5 bg-[#0b1020]/92 border border-[var(--hud-border-amber)] rounded-[6px] text-center">
          <div className="text-xs font-medium text-[var(--hud-amber-bright)] hud-label whitespace-nowrap">
            Alvo #{captureFlash} Capturado · Próximo Beacon Travado
          </div>
        </div>
      )}

      {/* Economy / Hull / Fuel / Mission / Sonar Alert Toast Banner */}
      {toast && (
        <div
          className={`absolute top-28 left-1/2 -translate-x-1/2 px-4 py-1.5 border rounded-[6px] text-center max-w-[92vw] ${toastStyles}`}
        >
          <div className="text-xs font-medium font-display tracking-wide whitespace-nowrap truncate flex items-center justify-center gap-1.5">
            {toast.icon === 'sonar' && (
              <svg
                width="14"
                height="14"
                viewBox="0 0 20 20"
                fill="none"
                className="shrink-0 text-cyan-300"
                aria-hidden="true"
              >
                <circle cx="10" cy="10" r="2.2" fill="currentColor" />
                <path
                  d="M6.3 6.3a5.2 5.2 0 0 1 7.4 0M3.8 3.8a8.8 8.8 0 0 1 12.4 0M13.7 13.7a5.2 5.2 0 0 1-7.4 0M16.2 16.2a8.8 8.8 0 0 1-12.4 0"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            )}
            <span className="truncate">{toast.text}</span>
          </div>
        </div>
      )}

      {/* First-Time Sonar Hint (6s on initial launch) */}
      {sonarHintVisible && (
        <div className="absolute bottom-24 sm:bottom-10 left-1/2 -translate-x-1/2 px-3.5 py-2 hud-panel max-w-[90vw] sm:max-w-md flex items-center gap-2">
          <svg
            width="15"
            height="15"
            viewBox="0 0 20 20"
            fill="none"
            className="shrink-0 text-[var(--hud-cyan)]"
            aria-hidden="true"
          >
            <circle cx="10" cy="10" r="2.2" fill="currentColor" />
            <path
              d="M6.3 6.3a5.2 5.2 0 0 1 7.4 0M3.8 3.8a8.8 8.8 0 0 1 12.4 0M13.7 13.7a5.2 5.2 0 0 1-7.4 0M16.2 16.2a8.8 8.8 0 0 1-12.4 0"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
          <span className="text-xs text-[var(--hud-cyan-bright)] leading-snug">
            Toque no sonar à direita (ou Q) para encontrar pontos de interesse e a estação.
          </span>
        </div>
      )}
    </div>
  );
});

OffScreenHud.displayName = 'OffScreenHud';
