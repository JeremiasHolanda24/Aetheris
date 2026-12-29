import {
  type CSSProperties,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BackpackModal } from './components/BackpackModal';
import {
  ControlDock,
  TelemetryHeader,
  TelemetryHeaderHandle,
} from './components/ControlOverlay';
import { DebugErrorBoundary } from './components/DebugErrorBoundary';
import { MobileControls } from './components/MobileControls';
import { OffScreenHud, OffScreenHudHandle } from './components/OffScreenHud';
import { StartScreen } from './components/StartScreen';
import { StoreModal, StoreTab } from './components/StoreModal';
import {
  isDebugEnabled,
  setDebugEnabled as persistDebugEnabled,
} from './debugMode';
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
import { KeyBindings, setActiveKeyBindings } from './keyBindings';
import {
  createDefaultConfig,
  detectTouchDevice,
  loadInitialSettings,
  STORAGE_KEY,
} from './settingsStorage';
import {
  BenchmarkProgress,
  BenchmarkStepResult,
  DEFAULT_DIAGNOSTICS,
  DescentBenchmarkRun,
  DiagnosticFlags,
  HudToastMessage,
  HudTextScale,
  QualityLevel,
  SimulationConfig,
  StationColliderAuditReport,
  StationLightLeakReport,
  TelemetrySnapshot,
} from './types/simulation';

const LazyBenchmarkOverlay = lazy(() =>
  import('./components/BenchmarkOverlay').then((mod) => ({
    default: mod.BenchmarkOverlay,
  })),
);
const LazyStationReports = lazy(() => import('./components/StationReports'));

const SONAR_HINT_STORAGE_KEY = 'aetheris.sonarHintSeen.v1';
const SAVE_DEBOUNCE_MS = 300;


const INITIAL_TELEMETRY: TelemetrySnapshot = {
  speed: 0,
  altitude: 10,
  altitudeActive: true,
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
  canBoardShip: false,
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
    scannedSpecies: [],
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
  const targetLockedRef = useRef(false);
  const [scannerMode, setScannerMode] = useState<'scan' | 'mine'>('scan');
  const [isMuted, setIsMuted] = useState(initialSettings.muted);
  const [autoQuality, setAutoQuality] = useState(initialSettings.autoQuality);
  const [manualQuality, setManualQuality] = useState<QualityLevel>(
    initialSettings.manualQuality,
  );
  const [reducedEffects, setReducedEffects] = useState(initialSettings.reducedEffects);
  const [hudTextScale, setHudTextScale] = useState<HudTextScale>(
    initialSettings.hudTextScale,
  );
  const [keyBindings, setKeyBindings] = useState<KeyBindings>(
    initialSettings.keyBindings,
  );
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
  const [debugEnabled, setDebugEnabledState] = useState<boolean>(() =>
    isDebugEnabled(),
  );
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  const formatSaveClock = useCallback((): string => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }, []);

  const showToast = useCallback(
    (toast: {
      text: string;
      tone?: HudToastMessage['tone'];
      icon?: HudToastMessage['icon'];
      durationMs?: number;
    }) => {
      const id = ++toastIdRef.current;
      setHudToast({
        id,
        text: toast.text,
        tone: toast.tone ?? 'info',
        icon: toast.icon,
      });
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setHudToast((cur) => (cur?.id === id ? null : cur));
      }, toast.durationMs ?? 2800);
    },
    [],
  );

  const handleDebugLoadError = useCallback(() => {
    showToast({
      text: 'Não foi possível carregar o modo debug',
      tone: 'danger',
      durationMs: 2800,
    });
  }, [showToast]);

  const handleToggleDebugMode = useCallback(() => {
    setDebugEnabledState((prev) => {
      const next = !prev;
      persistDebugEnabled(next);
      engineRef.current?.setDebugEnabled(next);
      if (!next) {
        setDiagnostics(DEFAULT_DIAGNOSTICS);
        setStationAuditReport(null);
        setStationLeakReport(null);
        engineRef.current?.setStationLightLeaksVisible(false);
        setBenchmarkProgress(null);
        setBenchmarkResults(null);
        setDescentRuns(null);
        setDescentError(null);
        setShowDescentModal(false);
      }
      showToast({
        text: next ? 'Modo debug ligado' : 'Modo debug desligado',
        tone: 'info',
        durationMs: 1500,
      });
      return next;
    });
  }, [showToast]);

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
        altitudeActive,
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
          altitudeActive,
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
      onCompassFrame: (
        headingDeg,
        stationAngle,
        stationActive,
        shipAngle,
        shipActive,
        beaconAngle,
        beaconActive,
        missionAngle,
        missionActive,
      ) =>
        telemetryHeaderRef.current?.updateCompass(
          headingDeg,
          stationAngle,
          stationActive,
          shipAngle,
          shipActive,
          beaconAngle,
          beaconActive,
          missionAngle,
          missionActive,
        ),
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
      onLockedTargetFrame: (target) =>
        hudRef.current?.updateLockedTarget(target),
      onTargetLockChange: (locked) => {
        targetLockedRef.current = locked;
        setTargetLocked(locked);
      },
      onScannerHudFrame: (scanner) => hudRef.current?.updateScannerHud(scanner),
      onScannerModeChange: (mode) => setScannerMode(mode),
      onHudToast: showToast,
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
      onCameraModeChange: (mode) => {
        setConfig((prev) =>
          prev.cameraMode === mode ? prev : { ...prev, cameraMode: mode },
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
    engine.setManualQuality(initialSettings.manualQuality);
    engine.setReducedEffects(initialSettings.reducedEffects);
    engine.setKeyBindings(initialSettings.keyBindings);
    engine.setDebugEnabled(isDebugEnabled());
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
  }, [initialSettings, showToast]);

  useEffect(() => {
    engineRef.current?.updateConfig(config);
  }, [config]);

  useEffect(() => {
    engineRef.current?.setAutoQuality(autoQuality);
    if (!autoQuality) engineRef.current?.setManualQuality(manualQuality);
  }, [autoQuality, manualQuality]);

  useEffect(() => {
    engineRef.current?.setReducedEffects(reducedEffects);
  }, [reducedEffects]);

  useEffect(() => {
    setActiveKeyBindings(keyBindings);
    engineRef.current?.setKeyBindings(keyBindings);
  }, [keyBindings]);

  useEffect(() => {
    engineRef.current?.setDiagnostics(diagnostics);
  }, [diagnostics]);

  useEffect(() => {
    engineRef.current?.setSliderDragging(activeSliderId !== null);
  }, [activeSliderId]);

  useEffect(() => {
    engineRef.current?.setSettingsPanelOpen(dockOpen);
  }, [dockOpen]);

  // Sons de interface: cliques em menus, loja, mochila e tela inicial.
  useEffect(() => {
    const onClick = (ev: MouseEvent): void => {
      const target = ev.target;
      if (!(target instanceof Element)) return;
      if (!target.closest('.hud-modal-backdrop, [role="dialog"], [data-ui-sound]')) {
        return;
      }
      const el = target.closest(
        'button, [role="tab"], [role="switch"], input[type="checkbox"], a[href]',
      );
      if (!el || el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') {
        return;
      }
      const engine = engineRef.current;
      if (!engine) return;
      if (el.getAttribute('role') === 'tab') {
        engine.playUiSound('tab');
      } else if (el.getAttribute('role') === 'switch') {
        // aria-checked ainda guarda o valor anterior neste ponto
        engine.playUiSound(
          el.getAttribute('aria-checked') === 'true' ? 'toggleOff' : 'toggleOn',
        );
      } else {
        engine.playUiSound('click');
      }
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  const prevUiOpenRef = useRef<{ store: boolean; dock: boolean } | null>(null);
  useEffect(() => {
    const prev = prevUiOpenRef.current;
    prevUiOpenRef.current = { store: storeOpen, dock: dockOpen };
    if (!prev) return;
    if (!prev.store && storeOpen) engineRef.current?.playUiSound('open');
    else if (prev.store && !storeOpen) engineRef.current?.playUiSound('close');
    else if (!prev.dock && dockOpen && !titleScreenOpen) engineRef.current?.playUiSound('open');
    else if (prev.dock && !dockOpen && !titleScreenOpen) engineRef.current?.playUiSound('close');
  }, [storeOpen, dockOpen, titleScreenOpen]);

  useEffect(() => {
    engineRef.current?.setSimulationPaused(
      storeOpen || (dockOpen && !titleScreenOpen),
    );
  }, [storeOpen, dockOpen, titleScreenOpen]);

  const persistSettingsNow = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            config,
            muted: isMuted,
            autoQuality,
            manualQuality,
            reducedEffects,
            hudTextScale,
            keyBindings,
          }),
        );
        setLastSavedAt(formatSaveClock());
      }
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }, [
    config,
    isMuted,
    autoQuality,
    manualQuality,
    reducedEffects,
    hudTextScale,
    keyBindings,
    formatSaveClock,
  ]);

  const handleSaveNow = useCallback(() => {
    persistSettingsNow();
    showToast({
      text: 'Progresso e ajustes salvos',
      tone: 'success',
      durationMs: 1600,
    });
  }, [persistSettingsNow, showToast]);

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
      persistSettingsNow();
    }, SAVE_DEBOUNCE_MS);

    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [
    config,
    isMuted,
    autoQuality,
    manualQuality,
    reducedEffects,
    hudTextScale,
    keyBindings,
    persistSettingsNow,
  ]);

  const handleToggleTargetLock = useCallback(() => {
    engineRef.current?.setTargetLocked(!targetLockedRef.current);
  }, []);

  const handleToggleScannerMode = useCallback(() => {
    engineRef.current?.toggleScannerMode();
  }, []);

  const handleTestThruster = useCallback((kind: 'ship' | 'jetpack') => {
    engineRef.current?.playThrusterTest(kind);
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
        if (titleScreenOpen) {
          setStoreOpen(false);
          setBackpackOpen(false);
          setTitleControlsOpen(false);
          setDockOpen(false);
          setActiveSliderId(null);
          return;
        }
        if (storeOpen) {
          setStoreOpen(false);
          return;
        }
        if (backpackOpen) {
          setBackpackOpen(false);
          return;
        }
        if (!benchmarkActive) {
          setDockOpen((prev) => !prev);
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
    backpackOpen,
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

  const handleExitShip = useCallback(() => {
    engineRef.current?.exitShip();
  }, []);

  const handleToggleCharacterCamera = useCallback(() => {
    engineRef.current?.toggleCharacterCamera();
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
    <main
      className={`relative w-screen h-[100dvh] overflow-hidden bg-[#05050d] ${
        hudTextScale > 1 ? 'hud-scaled' : ''
      } ${reducedEffects ? 'reduce-effects' : ''}`}
      style={{ '--hud-text-scale': hudTextScale } as CSSProperties}
    >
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
          cameraMode={config.cameraMode}
          characterCamera={config.characterCamera}
          scannerMode={scannerMode}
          jetpackEnabled={telemetry.jetpackEnabled}
          dampenersEnabled={telemetry.dampenersEnabled}
          targetLocked={targetLocked}
          landingState={telemetry.landingState}
          canLand={telemetry.canLand}
          canBoardShip={telemetry.canBoardShip}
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
          showSettingsFallback={false}
          onInteractStation={handleInteractStation}
          onOpenDock={handleToggleDock}
          onDismissPortrait={handleDismissPortrait}
          onRequestLandscapeFullscreen={handleRequestLandscapeFullscreen}
          onToggleTargetLock={handleToggleTargetLock}
          onToggleScannerMode={handleToggleScannerMode}
          onToggleLanding={handleToggleLanding}
          onExitShip={handleExitShip}
          onToggleCharacterCamera={handleToggleCharacterCamera}
          onToggleJetpack={handleToggleJetpack}
          onToggleDampeners={handleToggleDampeners}
          onVirtualInputChange={handleVirtualInput}
        />
      </div>

      {!titleScreenOpen &&
        benchmarkProgress?.kind !== 'descent' && (
          <TelemetryHeader
            ref={telemetryHeaderRef}
            telemetry={telemetry}
            cameraMode={config.cameraMode}
            cockpitMinimalHud={hideTopHud}
            showFps={config.showFps}
            debugEnabled={debugEnabled}
            onToggleDebugMode={handleToggleDebugMode}
            dockOpen={dockOpen}
            backpackOpen={backpackOpen}
            isFullscreen={isFullscreen}
            isTouchDevice={isTouchDevice}
            targetLocked={targetLocked}
            scannerMode={scannerMode}
            isMuted={isMuted}
            dimmed={isDraggingSlider}
            hideFuelHullBars={diagnostics.noFuelHullBars}
            onToggleDock={handleToggleDock}
            onToggleBackpack={handleToggleBackpack}
            onToggleFullscreen={handleToggleFullscreen}
            onToggleTargetLock={handleToggleTargetLock}
            onToggleScannerMode={handleToggleScannerMode}
            onToggleMute={handleToggleMute}
            onToggleCharacterCamera={handleToggleCharacterCamera}
            onToggleJetpack={handleToggleJetpack}
            onToggleDampeners={handleToggleDampeners}
            onToggleLanding={handleToggleLanding}
            onExitShip={handleExitShip}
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
        player={telemetry.player}
        diagnostics={diagnostics}
        dockOpen={dockOpen && !benchmarkActive && !storeOpen}
        activeSliderId={activeSliderId}
        autoQuality={autoQuality}
        manualQuality={manualQuality}
        reducedEffects={reducedEffects}
        onToggleReducedEffects={() => setReducedEffects((v) => !v)}
        hudTextScale={hudTextScale}
        onSelectTextScale={setHudTextScale}
        keyBindings={keyBindings}
        onChangeKeyBindings={setKeyBindings}
        qualityLevel={telemetry.qualityLevel}
        isTouchDevice={isTouchDevice}
        isFullscreen={isFullscreen}
        isMuted={isMuted}
        lastSavedAt={lastSavedAt}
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
        onSelectQuality={setManualQuality}
        onToggleDiagnostic={handleToggleDiagnostic}
        onToggleFullscreen={handleToggleFullscreen}
        onToggleMute={handleToggleMute}
        onTestThruster={handleTestThruster}
        onSaveNow={handleSaveNow}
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
        debugEnabled={debugEnabled}
        onDebugLoadError={handleDebugLoadError}
      />

      {debugEnabled && (stationAuditReport || stationLeakReport) && (
        <DebugErrorBoundary onError={handleDebugLoadError}>
          <Suspense fallback={null}>
            <LazyStationReports
              stationAuditReport={stationAuditReport}
              stationAuditCopied={stationAuditCopied}
              stationLeakReport={stationLeakReport}
              stationLeakCopied={stationLeakCopied}
              onCopyAuditReport={handleCopyAuditReport}
              onCloseAuditReport={handleCloseAuditReport}
              onCopyLeakReport={handleCopyLeakReport}
              onCloseLeakReport={handleCloseLeakReport}
            />
          </Suspense>
        </DebugErrorBoundary>
      )}

      {debugEnabled &&
        (benchmarkProgress ||
          benchmarkResults ||
          descentRuns ||
          descentError ||
          showDescentModal) && (
          <DebugErrorBoundary onError={handleDebugLoadError}>
            <Suspense fallback={null}>
              <LazyBenchmarkOverlay
                progress={benchmarkProgress}
                results={benchmarkResults}
                descentRuns={descentRuns}
                descentError={descentError}
                showDescentModal={showDescentModal}
                onCancel={handleCancelBenchmark}
                onCloseResults={handleCloseBenchmarkResults}
              />
            </Suspense>
          </DebugErrorBoundary>
        )}
    </main>
  );
}
