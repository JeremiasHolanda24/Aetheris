import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackpackModal } from './components/BackpackModal';
import { BenchmarkOverlay } from './components/BenchmarkOverlay';
import {
  ControlDock,
  TelemetryHeader,
  TelemetryHeaderHandle,
} from './components/ControlOverlay';
import { MobileControls } from './components/MobileControls';
import { OffScreenHud, OffScreenHudHandle } from './components/OffScreenHud';
import { StartScreen } from './components/StartScreen';
import { StoreModal, StoreTab } from './components/StoreModal';
import {
  INVENTORY_CAPACITY,
  MAX_FUEL,
  MAX_HULL,
  ResourceId,
  StationMission,
  UpgradeId,
} from './engine/economy';
import {
  FlightEngine,
  SavedGameSummary,
  StationTestSpot,
  VirtualInputs,
} from './engine/FlightEngine';
import { readSavedPlayerSummary } from './engine/playerState';
import {
  BenchmarkProgress,
  BenchmarkStepResult,
  CameraMode,
  CharacterCameraMode,
  DEFAULT_CONFIG,
  DEFAULT_DIAGNOSTICS,
  DescentBenchmarkRun,
  DiagnosticFlags,
  HudToastMessage,
  SimulationConfig,
  StationColliderAuditReport,
  StationLightLeakReport,
  TelemetrySnapshot,
} from './types/simulation';

const STORAGE_KEY = 'aetheris.config.v2';
const LEGACY_STORAGE_KEY = 'aetheris.config.v1';
const SONAR_HINT_STORAGE_KEY = 'aetheris.sonarHintSeen.v1';
const SAVE_DEBOUNCE_MS = 300;

interface LoadedSettings {
  config: SimulationConfig;
  muted: boolean;
  autoQuality: boolean;
}

const INITIAL_TELEMETRY: TelemetrySnapshot = {
  speed: 0,
  altitude: 10,
  headingDeg: 0,
  inSpace: false,
  atmospherePct: 100,
  biome: '',
  planetPatches: 96,
  targetDistance: 90,
  targetZone: 'surface',
  waypointsCaptured: 0,
  targetLocked: false,
  reentryIntensity: 0,
  isThrusting: false,
  isBoosting: false,
  turboCharge: 1,
  turboExhausted: false,
  playerMode: 'ship',
  characterCamera: 'third',
  jetpackEnabled: false,
  dampenersEnabled: true,
  qualityLevel: 0,
  fps: 60,
  worstFps: 60,
  cpuFrameMs: 8.0,
  floraInstances: 0,
  floraGroups: 0,
  renderCalls: 0,
  terrainDraws: 0,
  floraDraws: 0,
  otherDraws: 0,
  otherBreakdown: {
    nave: 0,
    alvo: 0,
    fundo: 0,
    atmLua: 0,
    fx: 0,
  },
  landingState: 'flying',
  canLand: false,
  landHint: '',
  collectAvailable: false,
  collectLabel: '',
  nearStationInteract: false,
  stationInteractKiosk: 'merchant',
  stationInteractLabel: '',
  stationColliderStats: {
    obb: 0,
    cyl: 0,
    sphere: 0,
    shipTests: 0,
    charTests: 0,
    avgMs: 0,
    worstMs: 0,
  },
  player: {
    credits: 0,
    inventory: { crystal: 0, scrap: 0, fiber: 0, relic: 0 },
    inventoryCount: 0,
    inventoryCapacity: INVENTORY_CAPACITY,
    fuel: MAX_FUEL,
    maxFuel: MAX_FUEL,
    hull: MAX_HULL,
    maxHull: MAX_HULL,
    reserveMode: false,
    stationDiscovered: false,
    reputationPoints: 0,
    reputationLevel: 0,
    reputationTitle: 'Visitante',
    reputationNextPoints: 30,
    missionRefreshSeed: 0,
    activeMissions: [],
    completedOfferIds: [],
    upgrades: {
      tankLevel: 0,
      hullLevel: 0,
      cargoLevel: 0,
      turboLevel: 0,
      engineLevel: 0,
      collectorLevel: 0,
      sonarLevel: 0,
    },
  },
  indicator: {
    active: false,
    onScreen: false,
    x: 0,
    y: 0,
    angleDeg: 0,
    distance: 90,
    color: '#ef4444',
  },
};

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isCameraMode(value: unknown): value is CameraMode {
  return value === 'chase' || value === 'cockpit' || value === 'orbit';
}

function isCharacterCameraMode(value: unknown): value is CharacterCameraMode {
  return value === 'third' || value === 'first';
}

function readStoredSettingsRaw(): Record<string, unknown> | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    if (window.localStorage.getItem(LEGACY_STORAGE_KEY) !== null) {
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function createDefaultConfig(isTouch: boolean): SimulationConfig {
  const base = structuredClone(DEFAULT_CONFIG);
  if (isTouch) {
    base.backdrop.starCount = 900;
  }
  return base;
}

function createInitialConfig(isTouch: boolean): SimulationConfig {
  const base = structuredClone(DEFAULT_CONFIG);
  const stored = readStoredSettingsRaw();
  const rawConfig = stored
    ? isRecord(stored.config)
      ? stored.config
      : stored
    : null;

  let hasSavedStarCount = false;

  if (rawConfig) {
    if (isRecord(rawConfig.ship)) {
      const s = rawConfig.ship;
      if (isFiniteNum(s.rotationSpeed)) base.ship.rotationSpeed = s.rotationSpeed;
      if (isFiniteNum(s.thrustForce)) base.ship.thrustForce = s.thrustForce;
      if (isFiniteNum(s.maxSpeed)) base.ship.maxSpeed = s.maxSpeed;
      if (isFiniteNum(s.drag)) base.ship.drag = s.drag;
      if (typeof s.invertPitch === 'boolean') base.ship.invertPitch = s.invertPitch;
    }

    if (isRecord(rawConfig.planet)) {
      const p = rawConfig.planet;
      if (isFiniteNum(p.planetRadius)) base.planet.planetRadius = p.planetRadius;
      if (isFiniteNum(p.maxHeight)) base.planet.maxHeight = p.maxHeight;
      if (isFiniteNum(p.noiseScale)) base.planet.noiseScale = p.noiseScale;
      if (isFiniteNum(p.atmosphereHeight)) {
        base.planet.atmosphereHeight = p.atmosphereHeight;
      }
      if (isFiniteNum(p.seaLevel)) base.planet.seaLevel = p.seaLevel;
      if (typeof p.wireframe === 'boolean') base.planet.wireframe = p.wireframe;
      if (typeof p.showContours === 'boolean') base.planet.showContours = p.showContours;
    }

    if (isRecord(rawConfig.backdrop)) {
      const b = rawConfig.backdrop;
      if (isFiniteNum(b.starCount)) {
        base.backdrop.starCount = b.starCount;
        hasSavedStarCount = true;
      }
      if (isFiniteNum(b.minStarSize)) base.backdrop.minStarSize = b.minStarSize;
      if (isFiniteNum(b.maxStarSize)) base.backdrop.maxStarSize = b.maxStarSize;
      if (isFiniteNum(b.nebulaOpacity)) base.backdrop.nebulaOpacity = b.nebulaOpacity;
      if (isFiniteNum(b.indicatorMargin)) {
        base.backdrop.indicatorMargin = b.indicatorMargin;
      }
    }

    if (isRecord(rawConfig.flora)) {
      const f = rawConfig.flora;
      if (typeof f.enabled === 'boolean') base.flora.enabled = f.enabled;
      if (isFiniteNum(f.density) && f.density >= 0 && f.density <= 1.5) {
        base.flora.density = f.density;
      }
    }

    if (isCameraMode(rawConfig.cameraMode)) {
      base.cameraMode = rawConfig.cameraMode;
    }

    if (isCharacterCameraMode(rawConfig.characterCamera)) {
      base.characterCamera = rawConfig.characterCamera;
    }

    if (typeof rawConfig.showFps === 'boolean') {
      base.showFps = rawConfig.showFps;
    }
  }

  if (isTouch && !hasSavedStarCount) {
    base.backdrop.starCount = 900;
  }

  return base;
}

function loadInitialSettings(isTouch: boolean): LoadedSettings {
  const stored = readStoredSettingsRaw();
  return {
    config: createInitialConfig(isTouch),
    muted: stored && typeof stored.muted === 'boolean' ? stored.muted : false,
    autoQuality:
      stored && typeof stored.autoQuality === 'boolean' ? stored.autoQuality : true,
  };
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FlightEngine | null>(null);
  const hudRef = useRef<OffScreenHudHandle | null>(null);
  const telemetryHeaderRef = useRef<TelemetryHeaderHandle | null>(null);
  const captureTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastIdRef = useRef(0);
  const saveTimerRef = useRef<number | null>(null);
  const isFirstSaveEffectRef = useRef(true);
  const skipNextSaveRef = useRef(false);

  const initialTouch = useMemo(() => detectTouchDevice(), []);
  const initialSettings = useMemo(
    () => loadInitialSettings(initialTouch),
    [initialTouch],
  );

  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(initialTouch);
  const [isPortraitMobile, setIsPortraitMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return initialTouch && window.innerHeight > window.innerWidth;
  });
  const [portraitDismissed, setPortraitDismissed] = useState(false);

  const [config, setConfig] = useState<SimulationConfig>(initialSettings.config);
  const [telemetry, setTelemetry] =
    useState<TelemetrySnapshot>(INITIAL_TELEMETRY);

  // Start screen & UI modal state
  const [titleScreenOpen, setTitleScreenOpen] = useState<boolean>(true);
  const [titleControlsOpen, setTitleControlsOpen] = useState<boolean>(false);
  const [savedSummary, setSavedSummary] = useState<SavedGameSummary | null>(
    () => readSavedPlayerSummary(),
  );
  const [dockOpen, setDockOpen] = useState<boolean>(false);
  const [backpackOpen, setBackpackOpen] = useState<boolean>(false);
  const [storeOpen, setStoreOpen] = useState<boolean>(false);
  const [storeInitialTab, setStoreInitialTab] = useState<StoreTab>('sell');
  const [activeSliderId, setActiveSliderId] = useState<string | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [targetLocked, setTargetLocked] = useState(false);
  const [isMuted, setIsMuted] = useState(initialSettings.muted);
  const [autoQuality, setAutoQuality] = useState(initialSettings.autoQuality);
  const [diagnostics, setDiagnostics] =
    useState<DiagnosticFlags>(DEFAULT_DIAGNOSTICS);
  const [benchmarkProgress, setBenchmarkProgress] =
    useState<BenchmarkProgress | null>(null);
  const [benchmarkResults, setBenchmarkResults] = useState<
    BenchmarkStepResult[] | null
  >(null);
  const [descentRuns, setDescentRuns] = useState<DescentBenchmarkRun[] | null>(
    null,
  );
  const [descentError, setDescentError] = useState<string | null>(null);
  const [showDescentModal, setShowDescentModal] = useState(false);
  const [captureFlash, setCaptureFlash] = useState<number | null>(null);
  const [hudToast, setHudToast] = useState<HudToastMessage | null>(null);
  const [sonarHintVisible, setSonarHintVisible] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [stationAuditReport, setStationAuditReport] =
    useState<StationColliderAuditReport | null>(null);
  const [stationAuditCopied, setStationAuditCopied] = useState(false);
  const [stationLeakReport, setStationLeakReport] =
    useState<StationLightLeakReport | null>(null);
  const [stationLeakCopied, setStationLeakCopied] = useState(false);

  useEffect(() => {
    if (titleScreenOpen) return;

    let seen = false;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        seen = window.localStorage.getItem(SONAR_HINT_STORAGE_KEY) === '1';
        if (!seen) {
          window.localStorage.setItem(SONAR_HINT_STORAGE_KEY, '1');
        }
      }
    } catch {
      seen = true;
    }
    if (seen) return;

    setSonarHintVisible(true);
    const timerId = window.setTimeout(() => {
      setSonarHintVisible(false);
    }, 6000);
    return () => {
      window.clearTimeout(timerId);
    };
  }, [titleScreenOpen]);

  useEffect(() => {
    const syncViewportState = () => {
      const touch = detectTouchDevice();
      setIsTouchDevice(touch);
      const portrait = window.innerHeight > window.innerWidth;
      setIsPortraitMobile(touch && portrait);
      if (!portrait) {
        setPortraitDismissed(false);
      }
    };

    const syncFullscreen = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    window.addEventListener('resize', syncViewportState);
    window.addEventListener('orientationchange', syncViewportState);
    document.addEventListener('fullscreenchange', syncFullscreen);

    return () => {
      window.removeEventListener('resize', syncViewportState);
      window.removeEventListener('orientationchange', syncViewportState);
      document.removeEventListener('fullscreenchange', syncFullscreen);
    };
  }, []);

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const engine = new FlightEngine(mountEl, initialSettings.config, {
      onTelemetry: (snap) => setTelemetry(snap),
      onFastTelemetry: (
        speed,
        altitude,
        inSpace,
        atmospherePct,
        isBoosting,
        turboCharge,
        turboExhausted,
        fps,
        playerMode,
      ) =>
        telemetryHeaderRef.current?.updateFastTelemetry(
          speed,
          altitude,
          inSpace,
          atmospherePct,
          isBoosting,
          turboCharge,
          turboExhausted,
          fps,
          playerMode,
        ),
      onFuelHullFrame: (fuel, maxFuel, hull, maxHull, reserveMode) =>
        telemetryHeaderRef.current?.updateFuelHull(
          fuel,
          maxFuel,
          hull,
          maxHull,
          reserveMode,
        ),
      onIndicatorFrame: (ind) => hudRef.current?.updateIndicator(ind),
      onShipIndicatorFrame: (ind) => hudRef.current?.updateShipIndicator(ind),
      onStationIndicatorFrame: (ind) =>
        hudRef.current?.updateStationIndicator(ind),
      onStationPromptFrame: (prompt) =>
        hudRef.current?.updateStationPrompt(prompt),
      onMissionMarkerFrame: (marker) =>
        hudRef.current?.updateMissionMarker(marker),
      onOpenStoreRequested: (initialTab) => {
        setStoreInitialTab(initialTab);
        setBackpackOpen(false);
        setDockOpen(false);
        setStoreOpen(true);
      },
      onSonarMarkersFrame: (markers, alpha) =>
        hudRef.current?.updateSonarMarkers(markers, alpha),
      onSonarHudFrame: (sonar) => {
        hudRef.current?.updateSonarHud(sonar);
        telemetryHeaderRef.current?.updateSonarCooldown(
          sonar.cooldownProgress,
          sonar.cooldownSec,
        );
      },
      onCollectHudFrame: (collect) => hudRef.current?.updateCollectHud(collect),
      onHudToast: (toast) => {
        const id = ++toastIdRef.current;
        setHudToast({
          id,
          text: toast.text,
          tone: toast.tone,
          icon: toast.icon,
        });
        if (toastTimerRef.current !== null) {
          window.clearTimeout(toastTimerRef.current);
        }
        toastTimerRef.current = window.setTimeout(() => {
          setHudToast((cur) => (cur?.id === id ? null : cur));
        }, toast.durationMs ?? 2800);
      },
      onReentryFrame: (intensity, hideGlow) =>
        hudRef.current?.updateReentry(intensity, hideGlow),
      onHitmarker: (kind) => hudRef.current?.flashHitmarker(kind),
      onWaypointCaptured: (count) => {
        setCaptureFlash(count);
        if (captureTimerRef.current !== null) {
          window.clearTimeout(captureTimerRef.current);
        }
        captureTimerRef.current = window.setTimeout(() => {
          setCaptureFlash(null);
        }, 2400);
      },
      onContextLostChange: (lost) => setContextLost(lost),
      onCharacterCameraChange: (mode) => {
        setConfig((prev) =>
          prev.characterCamera === mode
            ? prev
            : { ...prev, characterCamera: mode },
        );
      },
      onBenchmarkProgress: (prog) => setBenchmarkProgress(prog),
      onBenchmarkComplete: (res) => {
        setShowDescentModal(false);
        setDescentError(null);
        setBenchmarkResults(res);
      },
      onDescentBenchmarkComplete: (runs) => {
        setBenchmarkResults(null);
        setDescentError(null);
        setDescentRuns(runs);
        setShowDescentModal(true);
      },
      onDescentBenchmarkError: (msg) => {
        setBenchmarkResults(null);
        setShowDescentModal(false);
        setDescentError(msg);
      },
      onDiagnosticsRestored: (flags) => setDiagnostics(flags),
    });

    engine.setMuted(initialSettings.muted);
    engine.setAutoQuality(initialSettings.autoQuality);
    engineRef.current = engine;

    return () => {
      if (captureTimerRef.current !== null) {
        window.clearTimeout(captureTimerRef.current);
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, [initialSettings]);

  useEffect(() => {
    engineRef.current?.updateConfig(config);
  }, [config]);

  useEffect(() => {
    engineRef.current?.setAutoQuality(autoQuality);
  }, [autoQuality]);

  useEffect(() => {
    engineRef.current?.setDiagnostics(diagnostics);
  }, [diagnostics]);

  useEffect(() => {
    engineRef.current?.setSliderDragging(activeSliderId !== null);
  }, [activeSliderId]);

  useEffect(() => {
    engineRef.current?.setSettingsPanelOpen(dockOpen);
  }, [dockOpen]);

  useEffect(() => {
    engineRef.current?.setSimulationPaused(storeOpen);
  }, [storeOpen]);

  useEffect(() => {
    if (isFirstSaveEffectRef.current) {
      isFirstSaveEffectRef.current = false;
      return;
    }
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({ config, muted: isMuted, autoQuality }),
          );
        }
      } catch {
        // Ignore storage quota or private browsing errors
      }
    }, SAVE_DEBOUNCE_MS);

    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [config, isMuted, autoQuality]);

  const handleToggleTargetLock = useCallback(() => {
    setTargetLocked((prev) => {
      const next = !prev;
      engineRef.current?.setTargetLocked(next);
      return next;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const benchmarkActive = Boolean(benchmarkProgress?.active);

  const handleStartFlight = useCallback((mode: 'continue' | 'new') => {
    setDockOpen(false);
    setActiveSliderId(null);
    setTitleControlsOpen(false);
    setBackpackOpen(false);
    setStoreOpen(false);
    setTitleScreenOpen(false);
    engineRef.current?.startFromTitleScreen(mode);
    setSavedSummary(
      engineRef.current?.getSavedGameSummary() ?? readSavedPlayerSummary(),
    );
  }, []);

  const handleReturnToTitle = useCallback(() => {
    setDockOpen(false);
    setActiveSliderId(null);
    setBackpackOpen(false);
    setStoreOpen(false);
    setTitleControlsOpen(false);
    setCaptureFlash(null);
    setHudToast(null);
    engineRef.current?.enterTitleScreen();
    setSavedSummary(
      engineRef.current?.getSavedGameSummary() ?? readSavedPlayerSummary(),
    );
    setTitleScreenOpen(true);
  }, []);

  const handleToggleTitleControls = useCallback(() => {
    setTitleControlsOpen((prev) => !prev);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      if (e.code === 'Escape') {
        setStoreOpen(false);
        setBackpackOpen(false);
        setTitleControlsOpen(false);
        if (titleScreenOpen) {
          setDockOpen(false);
          setActiveSliderId(null);
        }
        return;
      }
      if (titleScreenOpen) {
        if (e.code === 'KeyM') {
          handleToggleMute();
        } else if (
          e.code === 'Enter' &&
          !e.repeat &&
          !dockOpen &&
          document.activeElement?.tagName !== 'BUTTON'
        ) {
          handleStartFlight(savedSummary ? 'continue' : 'new');
        }
        return;
      }
      if (storeOpen) {
        return;
      }
      if (e.code === 'KeyH') {
        if (!benchmarkActive) setDockOpen((prev) => !prev);
      } else if (e.code === 'KeyB' || e.code === 'KeyI') {
        if (!benchmarkActive) setBackpackOpen((prev) => !prev);
      } else if (e.code === 'KeyT') {
        if (!benchmarkActive) handleToggleTargetLock();
      } else if (e.code === 'KeyM') {
        handleToggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    benchmarkActive,
    dockOpen,
    savedSummary,
    storeOpen,
    titleScreenOpen,
    handleStartFlight,
    handleToggleTargetLock,
    handleToggleMute,
  ]);

  const handleRequestLandscapeFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
      }
    } catch {
      // Orientation lock or fullscreen may be restricted in iOS Safari / embedded iframe
    } finally {
      setPortraitDismissed(true);
    }
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        const orientation = screen.orientation as ScreenOrientation & {
          unlock?: () => void;
        };
        if (orientation && typeof orientation.unlock === 'function') {
          orientation.unlock();
        }
        await document.exitFullscreen();
      } else {
        await handleRequestLandscapeFullscreen();
      }
    } catch {
      // Graceful no-op
    }
  }, [handleRequestLandscapeFullscreen]);

  const handleUpdateConfig = useCallback(
    (updater: (prev: SimulationConfig) => SimulationConfig) => {
      setConfig((prev) => updater(prev));
    },
    [],
  );

  const handleToggleDock = useCallback(() => {
    if (benchmarkActive) return;
    setDockOpen((prev) => !prev);
  }, [benchmarkActive]);

  const handleCloseDock = useCallback(() => {
    setDockOpen(false);
    setActiveSliderId(null);
  }, []);

  const handleDismissPortrait = useCallback(() => {
    setPortraitDismissed(true);
  }, []);

  const handleLandSurface = useCallback(() => {
    engineRef.current?.landOnSurface();
  }, []);

  const handleLaunchOrbit = useCallback(() => {
    engineRef.current?.launchToOrbit();
  }, []);

  const handleRelocateTarget = useCallback(() => {
    engineRef.current?.relocateTarget('alternate');
  }, []);

  const handleResetDefaults = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
    skipNextSaveRef.current = true;
    setConfig(createDefaultConfig(detectTouchDevice()));
    setIsMuted(false);
    engineRef.current?.setMuted(false);
    setAutoQuality(true);
    engineRef.current?.setAutoQuality(true);
    setDiagnostics(DEFAULT_DIAGNOSTICS);
  }, []);

  const handleToggleAutoQuality = useCallback(() => {
    setAutoQuality((prev) => !prev);
  }, []);

  const handleToggleDiagnostic = useCallback(
    (key: keyof DiagnosticFlags) => {
      setDiagnostics((prev) => ({
        ...prev,
        [key]: !prev[key],
      }));
    },
    [],
  );

  const handleStartBenchmark = useCallback(() => {
    setDockOpen(false);
    setActiveSliderId(null);
    setBenchmarkResults(null);
    setDescentError(null);
    setShowDescentModal(false);
    engineRef.current?.startBenchmark();
  }, []);

  const handleStartDescentBenchmark = useCallback(() => {
    setDockOpen(false);
    setActiveSliderId(null);
    setBenchmarkResults(null);
    setDescentError(null);
    setShowDescentModal(false);
    engineRef.current?.startDescentBenchmark();
  }, []);

  const handleCancelBenchmark = useCallback(() => {
    engineRef.current?.cancelBenchmark();
  }, []);

  const handleCloseBenchmarkResults = useCallback(() => {
    setBenchmarkResults(null);
    setDescentError(null);
    setShowDescentModal(false);
  }, []);

  const handleVirtualInput = useCallback((inputs: VirtualInputs) => {
    engineRef.current?.setVirtualInputs(inputs);
  }, []);

  const handleToggleLanding = useCallback(() => {
    engineRef.current?.toggleLanding();
  }, []);

  const handleToggleCharacterCamera = useCallback(() => {
    setConfig((prev) => ({
      ...prev,
      characterCamera: prev.characterCamera === 'third' ? 'first' : 'third',
    }));
  }, []);

  const handleToggleJetpack = useCallback(() => {
    engineRef.current?.toggleJetpack();
  }, []);

  const handleToggleDampeners = useCallback(() => {
    engineRef.current?.toggleDampeners();
  }, []);

  const handleTriggerSonar = useCallback(() => {
    engineRef.current?.triggerSonar();
  }, []);

  const handleToggleBackpack = useCallback(() => {
    if (benchmarkActive) return;
    setBackpackOpen((prev) => !prev);
  }, [benchmarkActive]);

  const handleCloseBackpack = useCallback(() => {
    setBackpackOpen(false);
  }, []);

  const handleSellResource = useCallback((id: ResourceId, amount?: number) => {
    engineRef.current?.sellResource(id, amount);
  }, []);

  const handleSellAll = useCallback(() => {
    engineRef.current?.sellAllResources();
  }, []);

  const handleUseCrystal = useCallback(() => {
    engineRef.current?.useCrystalForFuel();
  }, []);

  const handleRepairHull = useCallback(() => {
    engineRef.current?.repairHullWithScrap();
  }, []);

  const handleNewGame = useCallback(() => {
    engineRef.current?.resetNewGame();
    setBackpackOpen(false);
    setStoreOpen(false);
    setSavedSummary(
      engineRef.current?.getSavedGameSummary() ?? readSavedPlayerSummary(),
    );
  }, []);

  const handleInteractStation = useCallback(() => {
    if (benchmarkActive) return;
    engineRef.current?.interactCurrentStationKiosk();
  }, [benchmarkActive]);

  const handleCloseStore = useCallback(() => {
    setStoreOpen(false);
  }, []);

  const handleSellAtStation = useCallback((id: ResourceId, amount?: number) => {
    engineRef.current?.sellResourceAtStation(id, amount);
  }, []);

  const handleSellAllAtStation = useCallback(() => {
    engineRef.current?.sellAllResourcesAtStation();
  }, []);

  const handleBuyUpgrade = useCallback((id: UpgradeId) => {
    engineRef.current?.buyUpgrade(id);
  }, []);

  const handleBuyRefuel = useCallback(() => {
    engineRef.current?.buyRefuelService();
  }, []);

  const handleBuyRepair = useCallback(() => {
    engineRef.current?.buyRepairService();
  }, []);

  const handleAcceptMission = useCallback((offer: StationMission) => {
    engineRef.current?.acceptMission(offer);
  }, []);

  const handleTurnInMission = useCallback((missionId: string) => {
    engineRef.current?.turnInMission(missionId);
  }, []);

  const handleAbandonMission = useCallback((missionId: string) => {
    engineRef.current?.abandonMission(missionId);
  }, []);

  const handleDebugAddCredits = useCallback(() => {
    engineRef.current?.debugAddCredits(100);
  }, []);

  const handleDebugAddCredits500 = useCallback(() => {
    engineRef.current?.debugAddCredits(500);
  }, []);

  const handleDebugFillInventory = useCallback(() => {
    engineRef.current?.debugFillInventory();
  }, []);

  const handleDebugDamageHull = useCallback(() => {
    engineRef.current?.debugDamageHull();
  }, []);

  const handleDebugCompleteActiveMission = useCallback(() => {
    engineRef.current?.debugCompleteActiveMission();
  }, []);

  const handleTeleportNearestPoi = useCallback(() => {
    engineRef.current?.teleportToNearestPoi();
  }, []);

  const handleTeleportToStationPlatform1 = useCallback(() => {
    engineRef.current?.teleportToStationPlatform1();
  }, []);

  const handleTeleportToStationConcourse = useCallback(() => {
    engineRef.current?.teleportToStationConcourse();
  }, []);

  const handleTeleportStationTestSpot = useCallback((spot: StationTestSpot) => {
    engineRef.current?.teleportToStationTestSpot(spot);
  }, []);

  const handleAuditStationColliders = useCallback(() => {
    const report = engineRef.current?.auditStationColliders();
    if (report) {
      setStationAuditCopied(false);
      setStationAuditReport(report);
    }
  }, []);

  const handleCloseAuditReport = useCallback(() => {
    setStationAuditReport(null);
  }, []);

  const handleCopyAuditReport = useCallback(async () => {
    if (!stationAuditReport) return;
    try {
      await navigator.clipboard.writeText(stationAuditReport.formattedText);
      setStationAuditCopied(true);
    } catch {
      setStationAuditCopied(false);
    }
  }, [stationAuditReport]);

  const handleScanStationLightLeaks = useCallback(() => {
    const report = engineRef.current?.scanStationLightLeaks();
    if (report) {
      setStationLeakCopied(false);
      setStationLeakReport(report);
      engineRef.current?.setStationLightLeaksVisible(true, report.allLeakPoints);
    }
  }, []);

  const handleCloseLeakReport = useCallback(() => {
    setStationLeakReport(null);
    engineRef.current?.setStationLightLeaksVisible(false);
  }, []);

  const handleCopyLeakReport = useCallback(async () => {
    if (!stationLeakReport) return;
    try {
      await navigator.clipboard.writeText(stationLeakReport.formattedText);
      setStationLeakCopied(true);
    } catch {
      setStationLeakCopied(false);
    }
  }, [stationLeakReport]);

  const missionOffers = useMemo(() => {
    if (!storeOpen) return [];
    void telemetry.player.missionRefreshSeed;
    void telemetry.player.completedOfferIds.length;
    return engineRef.current?.getMissionOffers() ?? [];
  }, [
    storeOpen,
    telemetry.player.missionRefreshSeed,
    telemetry.player.completedOfferIds.length,
  ]);

  const isDraggingSlider = activeSliderId !== null;
  const hideTopHud =
    config.cameraMode === 'cockpit' && telemetry.playerMode === 'ship';

  return (
    <main className="relative w-screen h-[100dvh] overflow-hidden bg-[#05050d]">
      <div
        ref={canvasMountRef}
        className="w-full h-full"
        aria-label="3D Flight Simulation Viewport"
      />

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#05050d]/95 p-6">
          <div className="max-w-md border border-white/15 bg-[#090c16] rounded-xl p-6 text-center">
            <h2 className="font-display text-lg font-semibold text-slate-100">
              Graphics Context Suspended
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              WebGL rendering was interrupted by the browser. Waiting for automatic
              restoration or reload the viewport to resume flight.
            </p>
          </div>
        </div>
      )}

      {!titleScreenOpen && (
        <OffScreenHud
          ref={hudRef}
          captureFlash={captureFlash}
          targetLocked={targetLocked}
          toast={hudToast}
          sonarHintVisible={sonarHintVisible}
        />
      )}

      {/* Mobile touch controls stay active on touch devices without needing a disable button */}
      <div
        className={`transition-opacity duration-150 ${
          isDraggingSlider ? 'opacity-20 pointer-events-none' : 'opacity-100'
        }`}
      >
        <MobileControls
          visible={!titleScreenOpen && isTouchDevice && !benchmarkActive && !storeOpen}
          playerMode={telemetry.playerMode}
          characterCamera={config.characterCamera}
          jetpackEnabled={telemetry.jetpackEnabled}
          dampenersEnabled={telemetry.dampenersEnabled}
          targetLocked={targetLocked}
          landingState={telemetry.landingState}
          canLand={telemetry.canLand}
          collectAvailable={telemetry.collectAvailable}
          collectLabel={telemetry.collectLabel}
          nearStationInteract={telemetry.nearStationInteract}
          stationInteractKiosk={telemetry.stationInteractKiosk}
          stationInteractLabel={telemetry.stationInteractLabel}
          isPortraitMobile={
            !titleScreenOpen &&
            isPortraitMobile &&
            isTouchDevice &&
            !benchmarkActive
          }
          portraitDismissed={portraitDismissed}
          showSettingsFallback={
            !titleScreenOpen && hideTopHud && !dockOpen && !benchmarkActive
          }
          onInteractStation={handleInteractStation}
          onOpenDock={handleToggleDock}
          onDismissPortrait={handleDismissPortrait}
          onRequestLandscapeFullscreen={handleRequestLandscapeFullscreen}
          onToggleTargetLock={handleToggleTargetLock}
          onToggleLanding={handleToggleLanding}
          onToggleCharacterCamera={handleToggleCharacterCamera}
          onToggleJetpack={handleToggleJetpack}
          onToggleDampeners={handleToggleDampeners}
          onVirtualInputChange={handleVirtualInput}
        />
      </div>

      {!titleScreenOpen &&
        !hideTopHud &&
        benchmarkProgress?.kind !== 'descent' && (
          <TelemetryHeader
            ref={telemetryHeaderRef}
            telemetry={telemetry}
            showFps={config.showFps}
            dockOpen={dockOpen}
            backpackOpen={backpackOpen}
            isFullscreen={isFullscreen}
            isTouchDevice={isTouchDevice}
            targetLocked={targetLocked}
            isMuted={isMuted}
            dimmed={isDraggingSlider}
            hideFuelHullBars={diagnostics.noFuelHullBars}
            onToggleDock={handleToggleDock}
            onToggleBackpack={handleToggleBackpack}
            onToggleFullscreen={handleToggleFullscreen}
            onToggleTargetLock={handleToggleTargetLock}
            onToggleMute={handleToggleMute}
            onToggleCharacterCamera={handleToggleCharacterCamera}
            onToggleJetpack={handleToggleJetpack}
            onToggleDampeners={handleToggleDampeners}
            onToggleLanding={handleToggleLanding}
            onTriggerSonar={handleTriggerSonar}
          />
        )}

      {titleScreenOpen && (
        <StartScreen
          savedSummary={savedSummary}
          isTouchDevice={isTouchDevice}
          isFullscreen={isFullscreen}
          isMuted={isMuted}
          dockOpen={dockOpen}
          controlsOpen={titleControlsOpen}
          onStartContinue={() => handleStartFlight('continue')}
          onStartNew={() => handleStartFlight('new')}
          onToggleControls={handleToggleTitleControls}
          onToggleMute={handleToggleMute}
          onToggleFullscreen={handleToggleFullscreen}
          onToggleDock={handleToggleDock}
        />
      )}

      <BackpackModal
        open={!titleScreenOpen && backpackOpen && !benchmarkActive && !storeOpen}
        player={telemetry.player}
        playerMode={telemetry.playerMode}
        landingState={telemetry.landingState}
        onClose={handleCloseBackpack}
        onSellResource={handleSellResource}
        onSellAll={handleSellAll}
        onUseCrystal={handleUseCrystal}
        onRepairHull={handleRepairHull}
      />

      <StoreModal
        open={!titleScreenOpen && storeOpen && !benchmarkActive}
        initialTab={storeInitialTab}
        player={telemetry.player}
        missionOffers={missionOffers}
        onClose={handleCloseStore}
        onSellResource={handleSellAtStation}
        onSellAll={handleSellAllAtStation}
        onBuyUpgrade={handleBuyUpgrade}
        onBuyRefuel={handleBuyRefuel}
        onBuyRepair={handleBuyRepair}
        onAcceptMission={handleAcceptMission}
        onTurnInMission={handleTurnInMission}
        onAbandonMission={handleAbandonMission}
      />

      <ControlDock
        config={config}
        diagnostics={diagnostics}
        dockOpen={dockOpen && !benchmarkActive && !storeOpen}
        activeSliderId={activeSliderId}
        autoQuality={autoQuality}
        qualityLevel={telemetry.qualityLevel}
        fps={telemetry.fps}
        worstFps={telemetry.worstFps}
        cpuFrameMs={telemetry.cpuFrameMs}
        floraInstances={telemetry.floraInstances}
        floraGroups={telemetry.floraGroups}
        renderCalls={telemetry.renderCalls}
        terrainDraws={telemetry.terrainDraws}
        floraDraws={telemetry.floraDraws}
        otherDraws={telemetry.otherDraws}
        otherBreakdown={telemetry.otherBreakdown}
        stationColliderStats={telemetry.stationColliderStats}
        benchmarkActive={benchmarkActive}
        onActiveSliderChange={setActiveSliderId}
        onToggleAutoQuality={handleToggleAutoQuality}
        onToggleDiagnostic={handleToggleDiagnostic}
        onStartBenchmark={handleStartBenchmark}
        onStartDescentBenchmark={handleStartDescentBenchmark}
        onCloseDock={handleCloseDock}
        onUpdateConfig={handleUpdateConfig}
        onLandSurface={handleLandSurface}
        onLaunchOrbit={handleLaunchOrbit}
        onRelocateTarget={handleRelocateTarget}
        onResetDefaults={handleResetDefaults}
        onNewGame={handleNewGame}
        onDebugAddCredits={handleDebugAddCredits}
        onDebugAddCredits500={handleDebugAddCredits500}
        onDebugFillInventory={handleDebugFillInventory}
        onDebugDamageHull={handleDebugDamageHull}
        onDebugCompleteActiveMission={handleDebugCompleteActiveMission}
        onTeleportNearestPoi={handleTeleportNearestPoi}
        onTeleportToStationPlatform1={handleTeleportToStationPlatform1}
        onTeleportToStationConcourse={handleTeleportToStationConcourse}
        onTeleportStationTestSpot={handleTeleportStationTestSpot}
        onAuditStationColliders={handleAuditStationColliders}
        onScanStationLightLeaks={handleScanStationLightLeaks}
        showReturnToTitle={!titleScreenOpen}
        onReturnToTitle={handleReturnToTitle}
      />

      {stationAuditReport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Auditoria de Colisores da Estação"
        >
          <div className="w-full max-w-3xl max-h-[86vh] flex flex-col rounded-xl bg-[#090c16] border border-white/15 shadow-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
              <div>
                <h2 className="font-display text-base sm:text-lg font-semibold text-slate-100">
                  Auditoria de Colisores da Estação
                </h2>
                <p className="text-xs text-slate-400">
                  {stationAuditReport.totalPieces} peças ({stationAuditReport.collidablePieces} colidíveis) ·{' '}
                  {stationAuditReport.colliderCounts.total} colisores · cobertura média{' '}
                  <span className="text-emerald-300 font-semibold">
                    {stationAuditReport.averageCoveragePct.toFixed(1)}%
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyAuditReport}
                  className="px-3 py-1.5 text-xs font-semibold rounded-md border bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border-sky-400/45 transition-colors cursor-pointer"
                >
                  {stationAuditCopied ? 'Copiado!' : 'Copiar resultado'}
                </button>
                <button
                  type="button"
                  onClick={handleCloseAuditReport}
                  className="px-3 py-1.5 text-xs font-medium rounded-md border bg-slate-800 hover:bg-slate-700 text-slate-200 border-white/15 transition-colors cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2">
                <div className="text-slate-400">OBB / Cil / Esf</div>
                <div className="font-mono-tabular text-slate-100 font-semibold">
                  {stationAuditReport.colliderCounts.obb} / {stationAuditReport.colliderCounts.cyl} / {stationAuditReport.colliderCounts.sphere}
                </div>
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2">
                <div className="text-slate-400">Nave / Pers / Ambos</div>
                <div className="font-mono-tabular text-slate-100 font-semibold">
                  {stationAuditReport.colliderCounts.ship} / {stationAuditReport.colliderCounts.char} / {stationAuditReport.colliderCounts.both}
                </div>
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2">
                <div className="text-slate-400">Barreiras invisíveis</div>
                <div className="font-mono-tabular text-sky-300 font-semibold">
                  {stationAuditReport.colliderCounts.invisible}
                </div>
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2">
                <div className="text-slate-400">Abaixo de 100% / Vãos &gt; 0,8 m</div>
                <div
                  className={`font-mono-tabular font-semibold ${
                    stationAuditReport.under100Pieces.length === 0 &&
                    stationAuditReport.detectedGaps.length === 0
                      ? 'text-emerald-300'
                      : 'text-amber-300'
                  }`}
                >
                  {stationAuditReport.under100Pieces.length} / {stationAuditReport.detectedGaps.length}
                </div>
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2">
                <div className="text-slate-400">Estanqueidade exterior (400)</div>
                <div
                  className={`font-mono-tabular font-semibold ${
                    stationAuditReport.watertightness.exteriorLeaks.length === 0
                      ? 'text-emerald-300'
                      : 'text-amber-300'
                  }`}
                >
                  {stationAuditReport.watertightness.exteriorWatertightPct.toFixed(1)}%
                </div>
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2">
                <div className="text-slate-400">Varredura horiz. personagem</div>
                <div
                  className={`font-mono-tabular font-semibold ${
                    stationAuditReport.watertightness.charHorizLeaks.length === 0
                      ? 'text-emerald-300'
                      : 'text-amber-300'
                  }`}
                >
                  {stationAuditReport.watertightness.charHorizWatertightPct.toFixed(1)}%
                </div>
              </div>
            </div>

            {(stationAuditReport.under100Pieces.length > 0 ||
              stationAuditReport.detectedGaps.length > 0) && (
              <div className="mt-3 max-h-40 overflow-auto rounded-lg border border-white/10 bg-slate-900/70">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-slate-900 text-slate-400 border-b border-white/10">
                    <tr>
                      <th className="py-1.5 px-2.5 font-medium">Peça / Módulo</th>
                      <th className="py-1.5 px-2.5 font-medium">Posição local</th>
                      <th className="py-1.5 px-2.5 font-medium text-right">Tamanho do vão</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-mono-tabular text-slate-200">
                    {stationAuditReport.under100Pieces.map((item) => (
                      <tr key={`cov-${item.id}`}>
                        <td className="py-1 px-2.5">
                          {item.id} <span className="text-slate-400">({item.module})</span>
                        </td>
                        <td className="py-1 px-2.5 text-slate-300">
                          ({item.localPos.join(', ')})
                        </td>
                        <td className="py-1 px-2.5 text-right text-amber-300">
                          {item.coveragePct.toFixed(1)}% · {item.maxGapMeters.toFixed(2)} m
                        </td>
                      </tr>
                    ))}
                    {stationAuditReport.detectedGaps.map((g, idx) => (
                      <tr key={`gap-${idx}-${g.pieceA}-${g.pieceB}`}>
                        <td className="py-1 px-2.5">
                          {g.pieceA} ↔ {g.pieceB}{' '}
                          <span className="text-slate-400">({g.module})</span>
                        </td>
                        <td className="py-1 px-2.5 text-slate-300">
                          ({g.localPos.join(', ')})
                        </td>
                        <td className="py-1 px-2.5 text-right text-amber-300">
                          {g.gapMeters.toFixed(2)} m
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <pre className="mt-3 flex-1 overflow-auto rounded-lg bg-slate-950/90 border border-white/10 p-3 text-xs font-mono text-slate-200 whitespace-pre-wrap select-text">
              {stationAuditReport.formattedText}
            </pre>
          </div>
        </div>
      )}

      {stationLeakReport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Vazamentos de Luz da Estação"
        >
          <div className="w-full max-w-3xl max-h-[86vh] flex flex-col rounded-xl bg-[#090c16] border border-white/15 shadow-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
              <div>
                <h2 className="font-display text-base sm:text-lg font-semibold text-slate-100">
                  Vazamentos de Luz da Estação
                </h2>
                <p className="text-xs text-slate-400">
                  {stationLeakReport.totalRays} raios ({stationLeakReport.effectiveRays} efetivos ·{' '}
                  {stationLeakReport.excludedIntentionalRays} aberturas intencionais) ·{' '}
                  {stationLeakReport.drawCallsNear} draw calls ·{' '}
                  {stationLeakReport.trianglesNear} triângulos (perto)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyLeakReport}
                  className="px-3 py-1.5 text-xs font-semibold rounded-md border bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border-sky-400/45 transition-colors cursor-pointer"
                >
                  {stationLeakCopied ? 'Copiado!' : 'Copiar'}
                </button>
                <button
                  type="button"
                  onClick={handleCloseLeakReport}
                  className="px-3 py-1.5 text-xs font-medium rounded-md border bg-slate-800 hover:bg-slate-700 text-slate-200 border-white/15 transition-colors cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2">
                <div className="text-slate-400">Vazamento nos interiores</div>
                <div
                  className={`font-mono-tabular font-semibold ${
                    stationLeakReport.interiorLeakPct < 1
                      ? 'text-emerald-300'
                      : 'text-rose-300'
                  }`}
                >
                  {stationLeakReport.interiorLeakPct.toFixed(2)}% ({stationLeakReport.interiorLeakedRays})
                </div>
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2">
                <div className="text-slate-400">Vazamento total</div>
                <div
                  className={`font-mono-tabular font-semibold ${
                    stationLeakReport.leakPct < 1
                      ? 'text-emerald-300'
                      : 'text-amber-300'
                  }`}
                >
                  {stationLeakReport.leakPct.toFixed(2)}% ({stationLeakReport.leakedRays}/{stationLeakReport.effectiveRays})
                </div>
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2">
                <div className="text-slate-400">Aberturas excluídas</div>
                <div className="font-mono-tabular text-sky-300 font-semibold truncate">
                  {stationLeakReport.excludedIntentionalRays} ({stationLeakReport.excludedIds.length} IDs)
                </div>
              </div>
            </div>

            {stationLeakReport.topLeaks.length > 0 && (
              <div className="mt-3 max-h-48 overflow-auto rounded-lg border border-white/10 bg-slate-900/70">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-slate-900 text-slate-400 border-b border-white/10">
                    <tr>
                      <th className="py-1.5 px-2.5 font-medium">Módulo</th>
                      <th className="py-1.5 px-2.5 font-medium">Posição local</th>
                      <th className="py-1.5 px-2.5 font-medium">Motivo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-mono-tabular text-slate-200">
                    {stationLeakReport.topLeaks.map((pt, idx) => (
                      <tr key={`leak-${idx}-${pt.module}`}>
                        <td className="py-1 px-2.5 text-rose-300">{pt.module}</td>
                        <td className="py-1 px-2.5 text-slate-300">
                          ({pt.localPos.join(', ')})
                        </td>
                        <td className="py-1 px-2.5 text-slate-400 font-sans">{pt.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <pre className="mt-3 flex-1 overflow-auto rounded-lg bg-slate-950/90 border border-white/10 p-3 text-xs font-mono text-slate-200 whitespace-pre-wrap select-text">
              {stationLeakReport.formattedText}
            </pre>
          </div>
        </div>
      )}

      <BenchmarkOverlay
        progress={benchmarkProgress}
        results={benchmarkResults}
        descentRuns={descentRuns}
        descentError={descentError}
        showDescentModal={showDescentModal}
        onCancel={handleCancelBenchmark}
        onCloseResults={handleCloseBenchmarkResults}
      />
    </main>
  );
}
