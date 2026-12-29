import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { isDebugEnabled } from '../debugMode';
import {
  computeSunDir as computePureSunDir,
  computeSunPhaseOffset,
} from './dayCycle';
import {
  AUTOPILOT_INPUTS,
  BENCHMARK_STEP_DURATION,
  BENCHMARK_STEPS,
  BENCHMARK_WARMUP,
  DESCENT_BENCHMARK_STEPS,
  DESCENT_GROUND_HOVER_SECONDS,
  DESCENT_ORBIT_WAIT_SECONDS,
  FlightEngineCallbacks,
  IDLE_FLIGHT_INPUTS,
} from './flightEngineTypes';
import {
  BenchmarkStepResult,
  CameraMode,
  CharacterCameraMode,
  CollectHudState,
  DEFAULT_DIAGNOSTICS,
  DescentBenchmarkRun,
  DescentBenchmarkSample,
  DescentBenchmarkSummary,
  DiagnosticFlags,
  LandingState,
  LockedTargetHudState,
  LockedTargetKind,
  OffScreenIndicatorState,
  PlayerMode,
  PoiHudMarkerState,
  QualityLevel,
  ScannerHudState,
  ScannerMode,
  SimulationConfig,
  SonarHudState,
  StationColliderAuditReport,
  StationIndicatorState,
  StationInteractPrompt,
  StationKioskId,
  StationLightLeakPoint,
  StationLightLeakReport,
} from '../types/simulation';
import { BeaconController } from './BeaconController';
import { CameraRig } from './CameraRig';
import { CharacterController } from './CharacterController';
import {
  FLORA_COLLECT_DURATION_SEC,
  FLORA_INTERACT_RADIUS,
  getCollectorRadiusBonus,
  getSonarRange,
  getTurboDurationMultiplier,
  LOUNGE_TIPS,
  MAX_HULL,
  POI_COLLECT_DURATION_SEC,
  POI_INTERACT_RADIUS,
  REPUTATION_TITLES,
  ResourceId,
  SONAR_COOLDOWN_SEC,
  SONAR_MAX_MARKERS,
  SONAR_REVEAL_SEC,
  StationMission,
  UpgradeId,
} from './economy';
import {
  abandonMissionAction,
  acceptMissionAction,
  buyRefuelServiceAction,
  buyRepairServiceAction,
  buyUpgradeAction,
  debugAddCreditsAction,
  debugCompleteActiveMissionAction,
  debugDamageHullAction,
  debugFillInventoryAction,
  EconomyActionsContext,
  getMissionOffersAction,
  repairHullWithScrapAction,
  resetNewGameAction,
  sellAllResourcesAction,
  sellAllResourcesAtStationAction,
  sellResourceAction,
  sellResourceAtStationAction,
  turnInMissionAction,
  useCrystalForFuelAction,
} from './EngineEconomyActions';
import {
  detectSoftwareGl,
  FlightDebugAudit,
  formatWorstFrameCulprit,
} from './FlightDebugAudit';
import {
  FlightEnvironment,
  FlightEnvironmentDeps,
  FlightEnvironmentFrameInput,
} from './FlightEnvironment';
import { FlightHudContext, FlightHudEmitter } from './FlightHudEmitter';
import { FlightPhysics } from './FlightPhysics';
import {
  FlightTeleportContext,
  runTeleportToNearestPoi,
  runTeleportToStationConcourse,
  runTeleportToStationPlatform1,
  runTeleportToStationTestSpot,
} from './FlightTeleports';
import {
  FloraHarvestQuery,
  FloraManager,
  FloraScanQuery,
} from './FloraManager';
import { FLORA_SPECIES_META, SPECIES_LIST } from './floraTypes';
import { ScannerTool } from './ScannerTool';
import {
  FlightInputSample,
  InputController,
  VirtualInputs,
} from './InputController';
import { LandingBody, LandingHooks } from './LandingController';
import { ParticleSystem } from './ParticleSystem';
import { PlanetTerrainManager } from './PlanetTerrainManager';
import {
  PlayerState,
  readSavedPlayerSummary,
  SavedGameSummary,
} from './playerState';
import { PoiManager, PoiQueryResult } from './PoiManager';
import { createShipModel, ShipModelHandle } from './proceduralModels';
import { QualityPreset, QualityScaler } from './QualityScaler';
import { SoundEngine } from './SoundEngine';
import { SpaceBackground } from './SpaceBackground';
import {
  SpaceStationManager,
  StationInteractQuery,
  StationTestSpot,
} from './SpaceStationManager';
import { DRONE_REWARD_CREDITS, ThreatManager } from './ThreatManager';
import { WeaponsSystem } from './WeaponsSystem';
import {
  DUST_COLOR_DEFAULT,
  DUST_COLOR_STATION,
  DustFx,
} from './DustFx';
import { BiomeSample, sampleBiome } from './biomes';
import type { KeyBindings } from '../keyBindings';

export type {
  FlightEngineCallbacks,
  SavedGameSummary,
  StationTestSpot,
  VirtualInputs,
};

// Pre-allocated math helpers outside render loop (Zero GC)
const _fxNormal = new THREE.Vector3();
const _fxGround = new THREE.Vector3();
const _fxUp = new THREE.Vector3();
const _fxRight = new THREE.Vector3();
const _fxFwd = new THREE.Vector3();
const _fxPos = new THREE.Vector3();
const _localUp = new THREE.Vector3();
const _snapCamPos = new THREE.Vector3();
const _snapLookAt = new THREE.Vector3();
const _snapUp = new THREE.Vector3();
const _sunDir = new THREE.Vector3();
const _clearingPos = new THREE.Vector3();
const _shipWorldQuat = new THREE.Quaternion();
const _boardShipInvQuat = new THREE.Quaternion();
const _boardShipLocalPos = new THREE.Vector3();
const BOARD_SHIP_MAX_DIST = 3.0;
const _benchDir = new THREE.Vector3();
const _benchUp = new THREE.Vector3();
const _benchForward = new THREE.Vector3();
const _benchBack = new THREE.Vector3();
const _benchRight = new THREE.Vector3();
const _benchBasis = new THREE.Matrix4();
const _benchUnitY = new THREE.Vector3(0, 1, 0);
const _benchUnitX = new THREE.Vector3(1, 0, 0);
const _wreckSmokeCoords = new Float32Array(12);
const _wreckSmokeNormals = new Float32Array(12);
const _wreckSmokeIds = new Int32Array(4);
const _wreckSmokeSources = {
  count: 0,
  coords: _wreckSmokeCoords,
  normals: _wreckSmokeNormals,
  ids: _wreckSmokeIds,
};

export class FlightEngine {
  private container: HTMLElement;
  private callbacks: FlightEngineCallbacks;
  private config: SimulationConfig;

  private isSoftwareGl: boolean;
  private isMobileDevice: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private fog: THREE.FogExp2;
  private envRT: THREE.WebGLRenderTarget | null = null;

  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight | null;
  private shipModel: ShipModelHandle;
  private planetManager: PlanetTerrainManager;
  private spaceBackground: SpaceBackground;

  // Extracted engine subsystems
  private soundEngine = new SoundEngine();
  private dustFx = new DustFx();
  private readonly dustColor = new THREE.Color();
  private readonly dustBiome: BiomeSample = { biome: 'ocean', T: 0.5, M: 0.5 };
  private kickAccum = 0;
  private smokeAccum = 0;
  private sparkAccum = 0;
  private qualityScaler: QualityScaler;
  private inputController: InputController;
  private cameraRig: CameraRig;
  private scannerTool: ScannerTool;
  private physics: FlightPhysics;
  private character: CharacterController;
  private beaconController: BeaconController;
  private weaponsSystem: WeaponsSystem;
  private threatManager: ThreatManager;
  private particleSystem: ParticleSystem;
  private floraManager: FloraManager;
  private poiManager: PoiManager;
  private stationManager: SpaceStationManager;
  private playerState = new PlayerState();
  private readonly activeExplorePoiPos = new THREE.Vector3();
  private particleRatio = 1.0;
  private presetParticleRatio = 1.0;
  private reducedEffects = false;
  private floraDensityRatio = 1.0;
  private floraViewRatio = 1.0;

  // Extracted helper coordinators (Zero GC per frame)
  private readonly debugAudit = new FlightDebugAudit();
  private readonly environment = new FlightEnvironment();
  private readonly hudEmitter = new FlightHudEmitter();

  // Debug mode gate (cheap boolean checked by main loop; off by default in production)
  private debugEnabled: boolean = isDebugEnabled();

  // Mission & input state
  private playerMode: PlayerMode = 'ship';
  private waypointsCaptured = 0;
  private targetLocked = false;
  private lockedTargetKind: LockedTargetKind = 'none';
  private lockedDroneIdx = -1;
  private readonly lockedTargetPos = new THREE.Vector3();
  private readonly lockedTargetHudState: LockedTargetHudState = {
    active: false,
    kind: 'none',
    label: '',
    x: 0,
    y: 0,
    onScreen: false,
    distance: 0,
    angleDeg: 0,
  };
  private readonly _lockForward = new THREE.Vector3();
  private readonly _lockCandidatePos = new THREE.Vector3();
  private readonly _toLockCandidate = new THREE.Vector3();
  private readonly _scanOrigin = new THREE.Vector3();
  private readonly _scanDir = new THREE.Vector3();
  private scannerMode: ScannerMode = 'scan';
  private scannerTargetGroupId = -1;
  private scannerTargetMemberIdx = -1;
  private scannerTimer = 0;
  private scannerCompletedHold = false;
  private scannerFullNotifiedThisPress = false;
  private scannerHadVisible = false;
  private charCollectHeldThisFrame = false;
  private readonly floraScanQuery: FloraScanQuery = {
    found: false,
    groupId: -1,
    memberIdx: -1,
    species: 'shrub',
    label: '',
    category: 'Flora',
    distance: Infinity,
    hitX: 0,
    hitY: 0,
    hitZ: 0,
  };
  private readonly scannerHudState: ScannerHudState = {
    visible: false,
    mode: 'scan',
    hasTarget: false,
    targetLabel: '',
    targetCategory: '',
    alreadyScanned: false,
    scanReward: 0,
    harvestResourceLabel: '',
    distance: 0,
    active: false,
    progress: 0,
    inventoryFull: false,
  };
  private wantsFire = false;
  private isThrusting = false;
  private isBoosting = false;
  private sunPhaseOffset = 0;
  private titleScreenActive = true;
  private simulationPaused = false;
  private canBoardShip = false;
  private nearStationInteract = false;
  private stationInteractKiosk: StationKioskId = 'merchant';
  private stationInteractLabel = '';
  private prevStationPromptVisible = false;
  private prevStationPromptKiosk: StationKioskId = 'merchant';
  private loungeTipIdx = 0;
  private prevCollectHeld = false;

  // Gameplay loop: landing recovery, collection, POI HUD & autosave (pre-allocated Zero-GC)
  private readonly lastLandingDir = new THREE.Vector3(0, 1, 0);
  private lastLandingBody: LandingBody = 'planet';
  private readonly lastStationLocalPos = new THREE.Vector3(0, 0, 110);
  private collectTargetKind: 'poi' | 'flora' | 'none' = 'none';
  private collectTargetPoiId = -1;
  private collectTargetFloraGroupId = -1;
  private collectTargetFloraMemberIdx = -1;
  private collectTimer = 0;
  private collectCompletedHold = false;
  private collectFullNotifiedThisPress = false;
  private reserveToastShown = false;
  private readonly shipIndicator: OffScreenIndicatorState = {
    active: false,
    onScreen: false,
    x: 0,
    y: 0,
    angleDeg: 0,
    distance: 0,
    color: '#22d3ee',
  };
  private readonly stationIndicator: StationIndicatorState = {
    active: false,
    onScreen: false,
    x: 0,
    y: 0,
    angleDeg: 0,
    distance: 0,
    color: '#c084fc',
    sonarFlash: 0,
    alpha: 0,
  };
  private readonly sonarHudState: SonarHudState = {
    waveProgress: -1,
    revealAlpha: 0,
    cooldownProgress: 1,
    cooldownSec: 0,
    stationFlash: 0,
  };
  private readonly sonarMarkers: PoiHudMarkerState[] = Array.from(
    { length: SONAR_MAX_MARKERS },
    () => ({
      active: false,
      onScreen: false,
      x: 0,
      y: 0,
      angleDeg: 0,
      distance: 0,
      color: '#22d3ee',
      type: 'crystal',
      label: '',
    }),
  );
  private readonly missionMarker: OffScreenIndicatorState & { label: string } = {
    active: false,
    onScreen: false,
    x: 0,
    y: 0,
    angleDeg: 0,
    distance: 0,
    color: '#fbbf24',
    label: '',
  };
  private readonly kioskInteractQuery: StationInteractQuery = {
    inRange: false,
    kiosk: 'merchant',
    label: '',
    actionText: '',
    distance: Infinity,
  };
  private readonly stationPromptOut: StationInteractPrompt = {
    visible: false,
    kiosk: 'merchant',
    label: '',
    actionText: '',
  };
  private readonly poiQuery: PoiQueryResult = {
    found: false,
    id: -1,
    type: 'crystal',
    label: '',
    distance: Infinity,
  };
  private readonly floraHarvestQuery: FloraHarvestQuery = {
    found: false,
    groupId: -1,
    memberIdx: -1,
    species: 'shrub',
    label: '',
    distance: Infinity,
  };
  private readonly collectHudState: CollectHudState = {
    available: false,
    collecting: false,
    progress: 0,
    label: '',
    kind: 'crystal',
    inventoryFull: false,
    capacity: 40,
  };

  // Loop & lifecycle
  private timer = new THREE.Timer();
  private frameId = 0;
  private disposed = false;
  private lastViewportW = 1;
  private lastViewportH = 1;
  private avgFpsDt = 1 / 60;
  private avgCpuMs = 8.0;
  private hasFpsSample = false;
  private readonly fpsHistory1s = new Float32Array(10);
  private fpsHistoryCount = 0;
  private fpsHistoryIdx = 0;
  private fpsBucketElapsed = 0;
  private fpsBucketFrames = 0;

  private diagnostics: DiagnosticFlags = { ...DEFAULT_DIAGNOSTICS };
  private scalerPausedByHalfRes = false;
  private scalerPausedByBenchmark = false;

  private benchmarkActive = false;
  private benchmarkStepIdx = 0;
  private benchmarkStepElapsed = 0;
  private benchmarkMeasureFrames = 0;
  private benchmarkMeasureDtSum = 0;
  private benchmarkMeasureCpuSum = 0;
  private benchmarkMeasureCallsSum = 0;
  private benchmarkMeasureTrisSum = 0;
  private benchmarkMeasureHitches = 0;
  private benchmarkPoiUpdateSum = 0;
  private benchmarkPoiUpdateWorst = 0;
  private benchmarkPoiHudSum = 0;
  private benchmarkPoiHudWorst = 0;
  private benchmarkFloraUpdateSum = 0;
  private benchmarkFloraUpdateWorst = 0;
  private benchmarkFloraInstancesSum = 0;
  private benchmarkAutosaveSum = 0;
  private benchmarkAutosaveWorst = 0;
  private benchmark1sElapsed = 0;
  private benchmark1sFrames = 0;
  private benchmarkWorst1sFps = Infinity;
  private benchmarkResults: BenchmarkStepResult[] = [];
  private benchmarkLastProgressEmit = -1;

  private descentBenchmarkActive = false;
  private descentStepIdx = 0;
  private descentRuns: DescentBenchmarkRun[] = [];
  private descentInitialQualityLevel: QualityLevel = 0;
  private descentInitialAutoEnabled = true;
  private descentPhase: 'wait' | 'descent' = 'wait';
  private descentWaitElapsed = 0;
  private readonly descentOrbitPos = new THREE.Vector3();
  private readonly descentOrbitQuat = new THREE.Quaternion();
  private descentElapsed = 0;
  private descentStartAlt = 0;
  private descentBraking = false;
  private descentGroundHoverActive = false;
  private descentGroundElapsed = 0;
  private descentGroundDt = 0;
  private descentGroundFrames = 0;
  private descentStallChecked = false;
  private descentAutopilotMaxSpeed = 120;
  private descentSamples: DescentBenchmarkSample[] = [];
  private descentBucketDt = 0;
  private descentBucketFrames = 0;
  private descentBucketWorstMs = 0;
  private descentBucketWorstCulprit = '—';
  private descentBucketWorstBreakdown = '';
  private descentBucketCpuSum = 0;
  private descentBucketHitches = 0;
  private descentBucketCallsSum = 0;
  private descentBucketTrisSum = 0;
  private descentBucketParticlesSum = 0;
  private descentBucketMaxReentry = 0;
  private descentBucketGlowActive = false;
  private descentBucketBannerActive = false;
  private descentBucketParticlesActive = false;
  private descentRunWorstMs = 0;
  private descentRunWorstCulprit = '—';
  private descentLastProgressEmit = -1;
  private descentPrevCamMode: CameraMode | null = null;
  private descentStartQualityLevel: QualityLevel = 0;
  private descentStartPixelRatio = 1;
  private descentStartCanvasWidth = 1;
  private descentStartCanvasHeight = 1;
  private descentStartShadowMapEnabled = false;
  private descentStartFloraDensityRatio = 1;
  private descentStartFloraViewRatio = 1;
  private descentStartScale = 1.0;
  private descentRunMinScale = 1.0;

  private settingsPanelOpen = false;
  private descentScale = 1.0;
  private descentScaleEnabled = true;
  private descentScaleLowSpeedTimer = 0;
  private descentScaleCooldown = 0;
  private appliedPixelRatio = 1.0;

  private hasPendingDescentFrame = false;
  private pendingGroundHover = false;
  private pendingCpuMs = 0;
  private pendingCalls = 0;
  private pendingTris = 0;
  private pendingParticles = 0;
  private pendingAlt = 0;
  private pendingSpeed = 0;
  private pendingAtmoPct = 0;
  private pendingReentry = 0;
  private pendingGlowActive = false;
  private pendingBannerActive = false;
  private pendingParticlesActive = false;
  private pendingTPhysics = 0;
  private pendingTTerrain = 0;
  private pendingTFlora = 0;
  private pendingTParticles = 0;
  private pendingTCharacter = 0;
  private pendingTCamHud = 0;
  private pendingTRender = 0;
  private pendingProgBefore = 0;
  private pendingProgAfter = 0;
  private pendingQualityLevel: QualityLevel = 0;
  private pendingQualityPaused = false;
  private pendingDescentScale = 1.0;
  private pendingPixelRatio = 1;
  private pendingCanvasWidth = 1;
  private pendingCanvasHeight = 1;
  private pendingShadowMapEnabled = false;
  private pendingFloraDensityRatio = 1;
  private pendingFloraViewRatio = 1;

  private warmupActive = false;
  private warmupPromise: Promise<void> | null = null;
  private readonly warmupSavedBeaconVisibles = new Map<THREE.Object3D, boolean>();

  private readonly landingHooks: LandingHooks;
  private readonly economyCtx: EconomyActionsContext;
  private readonly envDeps: FlightEnvironmentDeps;
  private readonly envInput: FlightEnvironmentFrameInput;
  private readonly hudCtx: FlightHudContext;
  private readonly teleportCtx: FlightTeleportContext;
  private prevLandingState: LandingState = 'flying';

  private boundOnResize: () => void;
  private boundOnContextLost: (e: Event) => void;
  private boundOnContextRestored: () => void;
  private boundOnBeforeUnload: () => void;

  constructor(
    container: HTMLElement,
    initialConfig: SimulationConfig,
    callbacks: FlightEngineCallbacks,
  ) {
    this.container = container;
    this.config = structuredClone(initialConfig);
    this.callbacks = callbacks;

    this.isSoftwareGl = detectSoftwareGl();
    this.isMobileDevice =
      window.matchMedia('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    this.lastViewportW = width;
    this.lastViewportH = height;

    // 1. Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.isMobileDevice,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    const maxDpr = this.isSoftwareGl
      ? 1
      : this.isMobileDevice
        ? 1.25
        : 1.5;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.appliedPixelRatio = pixelRatio;
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);

    const enableShadowMap = !this.isSoftwareGl && !this.isMobileDevice;
    this.renderer.shadowMap.enabled = enableShadowMap;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.style.userSelect = 'none';
    container.appendChild(this.renderer.domElement);

    // 2. Scene & Dynamic Atmosphere Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1e2c3d);
    this.fog = new THREE.FogExp2(0x0e2547, 0.0017);
    this.scene.fog = this.fog;

    // 3. Studio RoomEnvironment map (desktop only; mobile uses MeshLambertMaterial across scene)
    if (!this.isSoftwareGl && !this.isMobileDevice) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      this.scene.environment = this.envRT.texture;
      pmrem.dispose();
    } else {
      this.envRT = null;
      this.scene.environment = null;
    }

    // 4. CameraRig
    this.cameraRig = new CameraRig(
      this.renderer.domElement,
      width,
      height,
      this.config.cameraMode,
      this.isSoftwareGl,
      this.config.planet.planetRadius,
    );
    this.scene.add(this.cameraRig.camera);
    this.scannerTool = new ScannerTool(this.cameraRig.camera, this.scene);

    // 5. Three-Point Solar Lighting Rig (day/night orbiting sun)
    this.hemiLight = new THREE.HemisphereLight(0xa5b4fc, 0x3b2d7a, 1.05);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1d6, 2.35);
    this.keyLight.position.set(260, 320, 180);
    this.keyLight.castShadow = enableShadowMap;
    if (enableShadowMap) {
      this.keyLight.shadow.mapSize.set(512, 512);
      this.keyLight.shadow.camera.near = 10;
      this.keyLight.shadow.camera.far = 750;
      const d = 48;
      this.keyLight.shadow.camera.left = -d;
      this.keyLight.shadow.camera.right = d;
      this.keyLight.shadow.camera.top = d;
      this.keyLight.shadow.camera.bottom = -d;
      this.keyLight.shadow.bias = -0.0005;
      this.keyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    if (!this.isSoftwareGl && !this.isMobileDevice) {
      this.rimLight = new THREE.DirectionalLight(0x6366f1, 0.25);
      this.rimLight.position.set(-240, -140, -220);
      this.scene.add(this.rimLight);
    } else {
      this.rimLight = null;
    }

    // 6. Subsystems
    const lowSpec = this.isSoftwareGl || this.isMobileDevice;
    this.spaceBackground = new SpaceBackground(this.config.backdrop);
    this.spaceBackground.root.userData.perfTag = 'fundo';
    this.spaceBackground.setPixelRatio(pixelRatio);
    this.scene.add(this.spaceBackground.root);

    this.qualityScaler = new QualityScaler({
      isSoftwareGl: this.isSoftwareGl,
      basePixelRatio: pixelRatio,
      baseShadowsEnabled: enableShadowMap,
      onLevelApplied: (preset) => this.applyQualityPreset(preset),
    });

    this.planetManager = new PlanetTerrainManager(this.config.planet);
    this.planetManager.setGrassDetail(
      this.qualityScaler.getCurrentPreset().terrainDetailRatio,
      lowSpec,
    );
    this.scene.add(this.planetManager.root);
    this.scene.add(this.dustFx.root);

    this.shipModel = createShipModel(lowSpec);
    this.physics = new FlightPhysics(this.scene, this.shipModel);
    this.character = new CharacterController(this.scene, lowSpec);
    this.character.onFootstep = (surface, sprinting) =>
      this.soundEngine.playFootstep(surface, sprinting);
    this.character.onFootLanding = (surface, intensity) =>
      this.soundEngine.playFootLanding(surface, intensity);
    this.character.root.userData.perfTag = 'nave';
    this.beaconController = new BeaconController(this.scene, lowSpec);
    this.beaconController.model.group.userData.perfTag = 'alvo';

    this.weaponsSystem = new WeaponsSystem(this.scene, this.soundEngine);
    this.threatManager = new ThreatManager(this.scene);
    this.particleSystem = new ParticleSystem(this.scene);
    this.floraManager = new FloraManager(this.scene, {
      castShadows: enableShadowMap,
      isMobileOrSoftware: lowSpec,
      horizonFogColor: this.planetManager.horizonFogColorUniform,
      horizonFogParams: this.planetManager.horizonFogParamsUniform,
    });
    this.poiManager = new PoiManager(this.scene);
    this.stationManager = new SpaceStationManager(
      this.scene,
      this.planetManager,
      this.config.planet,
    );

    this.envDeps = {
      scene: this.scene,
      fog: this.fog,
      hemiLight: this.hemiLight,
      keyLight: this.keyLight,
      rimLight: this.rimLight,
      spaceBackground: this.spaceBackground,
      planetManager: this.planetManager,
      stationManager: this.stationManager,
      cameraRig: this.cameraRig,
      physics: this.physics,
      character: this.character,
    };
    this.envInput = {
      dt: 0,
      elapsed: 0,
      focusPos: this.physics.shipRoot.position,
      sunDir: _sunDir,
      config: this.config,
      diagnostics: this.diagnostics,
      playerMode: this.playerMode,
      titleScreenActive: this.titleScreenActive,
      benchmarkActive: this.benchmarkActive,
      descentBenchmarkActive: this.descentBenchmarkActive,
      physSpeed: 0,
    };
    this.hudCtx = {
      callbacks: this.callbacks,
      config: this.config,
      diagnostics: this.diagnostics,
      renderer: this.renderer,
      cameraRig: this.cameraRig,
      beaconController: this.beaconController,
      physics: this.physics,
      character: this.character,
      planetManager: this.planetManager,
      floraManager: this.floraManager,
      poiManager: this.poiManager,
      stationManager: this.stationManager,
      playerState: this.playerState,
      qualityScaler: this.qualityScaler,
      soundEngine: this.soundEngine,
      otherBreakdown: this.debugAudit.otherBreakdown,
      viewportW: this.lastViewportW,
      viewportH: this.lastViewportH,
      playerMode: this.playerMode,
      titleScreenActive: this.titleScreenActive,
      benchmarkActive: this.benchmarkActive,
      descentBenchmarkActive: this.descentBenchmarkActive,
      settingsPanelOpen: this.settingsPanelOpen,
      isThrusting: this.isThrusting,
      isBoosting: this.isBoosting,
      targetLocked: this.targetLocked,
      lockedTargetKind: this.lockedTargetKind,
      lockedTargetPos: this.lockedTargetPos,
      lockedTargetHudState: this.lockedTargetHudState,
      scannerHudState: this.scannerHudState,
      waypointsCaptured: this.waypointsCaptured,
      avgFpsDt: this.avgFpsDt,
      avgCpuMs: this.avgCpuMs,
      fpsHistory1s: this.fpsHistory1s,
      fpsHistoryCount: this.fpsHistoryCount,
      framePhysSpeed: this.framePhysSpeed,
      collectHudState: this.collectHudState,
      canBoardShip: this.canBoardShip,
      nearStationInteract: this.nearStationInteract,
      stationInteractKiosk: this.stationInteractKiosk,
      stationInteractLabel: this.stationInteractLabel,
      sonarMarkers: this.sonarMarkers,
      sonarHudState: this.sonarHudState,
      shipIndicator: this.shipIndicator,
      stationIndicator: this.stationIndicator,
      missionMarker: this.missionMarker,
      activeExplorePoiPos: this.activeExplorePoiPos,
      resetCollectState: () => this.resetCollectState(),
    };
    this.teleportCtx = {
      playerMode: this.playerMode,
      config: this.config,
      physics: this.physics,
      character: this.character,
      shipModel: this.shipModel,
      planetManager: this.planetManager,
      poiManager: this.poiManager,
      stationManager: this.stationManager,
      cameraRig: this.cameraRig,
      elapsed: 0,
      callbacks: this.callbacks,
      onLandedFromTeleport: (prevLandingState) => {
        this.prevLandingState = prevLandingState;
        this.syncLandingClearing();
      },
    };

    if (this.debugEnabled) {
      this.debugAudit.ensure(this.scene, this.physics.shipRoot, this.shipModel);
    }

    this.landingHooks = {
      spawnDust: (pos, normal, count) => {
        // Poeira de pouso: anel colorido pelo tipo de solo (count ~10..14 = intensidade).
        this.dustFx.spawnLandingRing(
          pos,
          normal,
          this.dustColorAt(pos),
          Math.min(1, count / 14),
        );
      },
      onTouchdown: () => this.soundEngine.playTouchdown(),
      onGear: (extending) => this.soundEngine.playGear(extending),
    };

    this.inputController = new InputController(this.renderer.domElement, {
      getCameraMode: () => this.config.cameraMode,
      onUnlockAudio: () => this.soundEngine.unlock(),
      onVisibilityChange: (hidden) => this.soundEngine.setPaused(hidden),
      onLandToggle: () => this.toggleLanding(),
      onToggleJetpack: () => this.toggleJetpack(),
      onToggleDampeners: () => this.toggleDampeners(),
      onToggleCharacterCamera: () => this.toggleCharacterCamera(),
      onToggleScannerMode: () => this.toggleScannerMode(),
      onTriggerSonar: () => this.triggerSonar(),
    });

    this.landOnSurface();
    this.lastLandingDir.copy(this.physics.landing.landedDir);
    this.lastLandingBody = this.physics.landing.landedBody;
    this.poiManager.rebuildIfNeeded(this.planetManager, this.config.planet);
    this.initSunPhaseForSpot(this.physics.shipRoot.position);
    this.beaconController.relocateTarget(
      'surface',
      this.physics.shipRoot.position,
      this.config.planet,
      this.planetManager,
    );

    this.inputController.setEnabled(false);
    this.cameraRig.updateTitleShowcase(
      0.016,
      0,
      this.physics.shipRoot.position,
      this.physics.shipQuat,
      this.planetManager,
    );

    if (!this.isSoftwareGl) {
      this.planetManager.updateHorizonCulling(
        this.cameraRig.camera.position,
        this.cameraRig.camera,
        this.physics.shipRoot.position,
      );
      void this.warmupShaders();
    }

    // 7. Viewport & Context Listeners
    this.boundOnResize = this.handleResize.bind(this);
    this.boundOnContextLost = (e: Event) => {
      e.preventDefault();
      this.callbacks.onContextLostChange(true);
    };
    this.boundOnContextRestored = () => {
      this.callbacks.onContextLostChange(false);
    };
    this.boundOnBeforeUnload = () => {
      if (this.playerState.dirty) {
        this.playerState.save();
      }
    };

    window.addEventListener('resize', this.boundOnResize);
    window.addEventListener('orientationchange', this.boundOnResize);
    window.visualViewport?.addEventListener('resize', this.boundOnResize);
    window.addEventListener('beforeunload', this.boundOnBeforeUnload);
    this.renderer.domElement.addEventListener(
      'webglcontextlost',
      this.boundOnContextLost,
    );
    this.renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.boundOnContextRestored,
    );

    this.soundEngine.setThrusterVolume(this.config.audio.thrusterVolume);
    this.soundEngine.setJetpackVolume(this.config.audio.jetpackVolume);

    this.economyCtx = {
      playerState: this.playerState,
      poiManager: this.poiManager,
      soundEngine: this.soundEngine,
      emitToast: (event) => this.callbacks.onHudToast?.(event),
      emitTelemetry: () => this.emitTelemetry(),
      emitFuelHullIfChanged: () => this.emitFuelHullIfChanged(),
      clearReserveToast: () => {
        this.reserveToastShown = false;
      },
      canRefuelInField: () =>
        this.playerMode === 'ship' || this.physics.landing.state === 'landed',
      triggerHullDamageFeedback: () => {
        this.cameraRig.triggerImpactShake(0.8);
        this.soundEngine.playImpact(0.8);
      },
      handleHullFailure: () => this.handleHullFailureFlow(),
      resetWorldForNewGame: () => {
        this.dustFx.clear();
        this.reserveToastShown = false;
        this.collectTimer = 0;
        this.collectTargetKind = 'none';
        this.hudEmitter.resetSonarTimers();
        this.landOnSurface();
        this.lastLandingDir.copy(this.physics.landing.landedDir);
        this.lastLandingBody = this.physics.landing.landedBody;
      },
    };

    this.timer.connect(document);
    this.timer.reset();
    this.frameId = requestAnimationFrame(this.tick);
  }

  public updateConfig(next: SimulationConfig): void {
    const prevMode = this.config.cameraMode;
    const prevPlanet = this.config.planet;
    const planetRebuilt =
      next.planet.planetRadius !== prevPlanet.planetRadius ||
      next.planet.maxHeight !== prevPlanet.maxHeight ||
      next.planet.noiseScale !== prevPlanet.noiseScale ||
      next.planet.seaLevel !== prevPlanet.seaLevel;

    this.config = structuredClone(next);
    this.planetManager.updateParams(next.planet);
    if (planetRebuilt) {
      this.floraManager.invalidate();
      this.stationManager.placeStatic(this.planetManager, next.planet);
      if (this.beaconController.targetZone === 'moon') {
        this.beaconController.syncMoonBeaconPosition(this.planetManager);
      }
    }
    this.cameraRig.setPlanetRadius(next.planet.planetRadius);
    this.spaceBackground.updateParams(next.backdrop);
    this.soundEngine.setThrusterVolume(next.audio.thrusterVolume);
    this.soundEngine.setJetpackVolume(next.audio.jetpackVolume);

    if (prevMode !== next.cameraMode) {
      if (next.cameraMode === 'orbit') {
        this.inputController.clearFirePointers();
      }
      this.cameraRig.setMode(
        next.cameraMode,
        this.playerMode === 'character'
          ? this.character.root.position
          : this.physics.shipRoot.position,
      );
    }
  }

  public setVirtualInputs(inputs: VirtualInputs): void {
    if (this.benchmarkActive || this.descentBenchmarkActive || this.simulationPaused) return;
    this.inputController.setVirtualInputs(inputs);
  }

  public setTargetLocked(locked: boolean): void {
    if (this.benchmarkActive || this.descentBenchmarkActive || this.simulationPaused) return;
    if (!locked) {
      this.clearTargetLock(false);
      return;
    }
    if (this.playerMode !== 'ship' || this.physics.landing.isControlling) {
      this.clearTargetLock(false);
      return;
    }

    const origin = this.physics.shipRoot.position;
    this._lockForward.set(0, 0, -1).applyQuaternion(this.physics.shipQuat).normalize();
    const minCos = 0.72; // ~44° forward cone

    // 1. Check living guardian drones ahead of the ship
    const droneHit = this.threatManager.findBestTargetInCone(
      origin,
      this._lockForward,
      460,
      minCos,
      this._lockCandidatePos,
    );
    let bestKind: LockedTargetKind = 'none';
    let bestScore = -Infinity;
    let bestDroneIdx = -1;

    if (droneHit.index >= 0) {
      bestKind = 'drone';
      bestDroneIdx = droneHit.index;
      // Slight combat priority when a drone is right in front of the player
      bestScore = droneHit.score + 0.04;
      this.lockedTargetPos.copy(this._lockCandidatePos);
    }

    // 2. Check active beacon ahead of the ship
    const beaconPos = this.beaconController.position;
    this._toLockCandidate.subVectors(beaconPos, origin);
    const beaconDistSq = this._toLockCandidate.lengthSq();
    if (beaconDistSq > 9 && beaconDistSq <= 1200 * 1200) {
      const beaconDist = Math.sqrt(beaconDistSq);
      const beaconDot = this._toLockCandidate.dot(this._lockForward) / beaconDist;
      if (beaconDot >= minCos) {
        const beaconScore = beaconDot - 0.1 * (beaconDist / 1200);
        if (beaconScore > bestScore) {
          bestKind = 'beacon';
          bestDroneIdx = -1;
          bestScore = beaconScore;
          this.lockedTargetPos.copy(beaconPos);
        }
      }
    }

    // 3. Check space station ahead of the ship (no max distance limit)
    const stationPos = this.stationManager.getStationState().center;
    this._toLockCandidate.subVectors(stationPos, origin);
    const stationDistSq = this._toLockCandidate.lengthSq();
    if (stationDistSq > 45 * 45) {
      const stationDist = Math.sqrt(stationDistSq);
      const stationDot =
        this._toLockCandidate.dot(this._lockForward) / stationDist;
      if (stationDot >= minCos) {
        const stationScore = stationDot;
        if (stationScore > bestScore) {
          bestKind = 'station';
          bestDroneIdx = -1;
          bestScore = stationScore;
          this.lockedTargetPos.copy(stationPos);
        }
      }
    }

    // 4. Check planet ahead of the ship when outside its atmosphere (no max distance limit)
    const planetDist = origin.length();
    const planetAtmoEdge =
      this.config.planet.planetRadius +
      Math.max(this.config.planet.atmosphereHeight, 60);
    if (planetDist > planetAtmoEdge) {
      const planetDot =
        (-origin.x * this._lockForward.x -
          origin.y * this._lockForward.y -
          origin.z * this._lockForward.z) /
        planetDist;
      const sinRadius = THREE.MathUtils.clamp(
        this.config.planet.planetRadius / planetDist,
        0,
        1,
      );
      const planetCosLimit = Math.min(
        minCos,
        Math.sqrt(Math.max(0, 1 - sinRadius * sinRadius)),
      );
      if (planetDot >= planetCosLimit) {
        const planetScore = planetDot - 0.08;
        if (planetScore > bestScore) {
          bestKind = 'planet';
          bestDroneIdx = -1;
          bestScore = planetScore;
          this.lockedTargetPos.set(0, 0, 0);
        }
      }
    }

    if (bestKind === 'none') {
      this.clearTargetLock(false);
      this.callbacks.onHudToast?.({
        text: 'Nenhum alvo à frente',
        tone: 'info',
        durationMs: 1800,
      });
      return;
    }

    this.targetLocked = true;
    this.lockedTargetKind = bestKind;
    this.lockedDroneIdx = bestDroneIdx;
    this.callbacks.onTargetLockChange?.(true);
    this.callbacks.onHudToast?.({
      text:
        bestKind === 'drone'
          ? 'Alvo travado: Drone Guardião'
          : bestKind === 'station'
            ? 'Alvo travado: Estação Aetheris-9'
            : bestKind === 'planet'
              ? 'Alvo travado: Planeta'
              : 'Alvo travado: Beacon',
      tone: bestKind === 'drone' ? 'warn' : 'info',
      durationMs: 1800,
    });
    this.hudEmitter.lastTelemetryEmit = -1;
  }

  private clearTargetLock(notifyLost: boolean, reason?: string): void {
    const wasLocked = this.targetLocked || this.lockedTargetKind !== 'none';
    this.targetLocked = false;
    this.lockedTargetKind = 'none';
    this.lockedDroneIdx = -1;
    if (wasLocked) {
      this.callbacks.onTargetLockChange?.(false);
      this.hudEmitter.lastTelemetryEmit = -1;
      if (notifyLost) {
        this.callbacks.onHudToast?.({
          text: reason ?? 'Alvo perdido',
          tone: 'info',
          durationMs: 1800,
        });
      }
    }
  }

  private syncLockedTarget(
    isCharMode: boolean,
    landingControlled: boolean,
  ): void {
    if (!this.targetLocked) return;
    if (
      isCharMode ||
      landingControlled ||
      this.descentBenchmarkActive ||
      this.lockedTargetKind === 'none'
    ) {
      if (this.lockedTargetKind !== 'none') {
        this.clearTargetLock(false);
      }
      return;
    }
    if (this.lockedTargetKind === 'drone') {
      const alive = this.threatManager.getDroneTargetPos(
        this.lockedDroneIdx,
        this.lockedTargetPos,
      );
      if (!alive) {
        this.clearTargetLock(true, 'Alvo destruído');
      }
    } else if (this.lockedTargetKind === 'beacon') {
      this.lockedTargetPos.copy(this.beaconController.position);
    } else if (this.lockedTargetKind === 'station') {
      this.lockedTargetPos.copy(this.stationManager.getStationState().center);
    } else if (this.lockedTargetKind === 'planet') {
      this.lockedTargetPos.set(0, 0, 0);
    }
  }

  public setScannerMode(mode: ScannerMode): void {
    if (this.scannerMode === mode) return;
    this.scannerMode = mode;
    this.scannerTimer = 0;
    this.scannerCompletedHold = false;
    this.scannerFullNotifiedThisPress = false;
    this.callbacks.onScannerModeChange?.(mode);
    if (
      this.playerMode === 'character' &&
      this.config.characterCamera === 'first'
    ) {
      this.callbacks.onHudToast?.({
        text: mode === 'scan' ? 'Scanner: Modo Análise' : 'Scanner: Modo Coleta',
        tone: 'info',
        durationMs: 1400,
      });
    }
  }

  public toggleScannerMode(): void {
    if (
      this.benchmarkActive ||
      this.descentBenchmarkActive ||
      this.simulationPaused ||
      this.playerMode !== 'character' ||
      this.config.characterCamera !== 'first'
    ) {
      return;
    }
    this.setScannerMode(this.scannerMode === 'scan' ? 'mine' : 'scan');
  }

  public setMuted(muted: boolean): void {
    this.soundEngine.setMuted(muted);
  }

  public playUiSound(
    kind: 'click' | 'tab' | 'toggleOn' | 'toggleOff' | 'open' | 'close' | 'deny',
  ): void {
    this.soundEngine.playUi(kind);
  }

  public playThrusterTest(kind: 'ship' | 'jetpack'): void {
    this.soundEngine.playThrusterTest(kind === 'jetpack');
  }

  /** Acessibilidade: menos partículas, sem tremor de câmera nem FOV dinâmico. */
  public setReducedEffects(reduced: boolean): void {
    this.reducedEffects = reduced;
    this.cameraRig.setReducedMotion(reduced);
    this.refreshParticleRatio();
  }

  private refreshParticleRatio(): void {
    const ratio = this.presetParticleRatio * (this.reducedEffects ? 0.3 : 1);
    this.particleRatio = ratio;
    this.dustFx.countRatio = ratio;
  }

  public setKeyBindings(bindings: KeyBindings): void {
    this.inputController.setKeyBindings(bindings);
  }

  public setAutoQuality(enabled: boolean): void {
    this.qualityScaler.setEnabled(enabled);
  }

  /** Qualidade fixa escolhida pelo jogador (só vale com a automática desligada). */
  public setManualQuality(level: QualityLevel): void {
    if (this.qualityScaler.isEnabled()) return;
    if (this.qualityScaler.getLevel() === level) return;
    this.qualityScaler.forceLevel(level);
  }

  public setSliderDragging(dragging: boolean): void {
    this.qualityScaler.setSliderDragging(dragging);
  }

  public setSettingsPanelOpen(open: boolean): void {
    const wasOpen = this.settingsPanelOpen;
    this.settingsPanelOpen = open;
    if (open && !wasOpen) {
      this.hudEmitter.lastTelemetryEmit = -1;
    }
  }

  public setSimulationPaused(paused: boolean): void {
    if (this.simulationPaused === paused) return;
    this.simulationPaused = paused;
    this.soundEngine.setPaused(paused || document.hidden);
    if (paused) {
      this.inputController.releaseAllInputs();
      this.wantsFire = false;
      this.isThrusting = false;
      this.isBoosting = false;
    } else {
      this.timer.reset();
    }
  }

  public isTitleScreenActive(): boolean {
    return this.titleScreenActive;
  }

  public getSavedGameSummary(): SavedGameSummary | null {
    return readSavedPlayerSummary();
  }

  public startFromTitleScreen(mode: 'continue' | 'new'): void {
    this.soundEngine.unlock();
    const hadSave = Boolean(readSavedPlayerSummary());

    this.titleScreenActive = false;
    this.inputController.setEnabled(true);
    this.inputController.releaseAllInputs();
    this.wantsFire = false;
    this.isThrusting = false;
    this.isBoosting = false;

    if (mode === 'new') {
      this.resetNewGame(hadSave);
      this.playerState.save();
    } else if (this.playerState.dirty) {
      this.playerState.save();
    }

    const focusPos =
      this.playerMode === 'character'
        ? this.character.root.position
        : this.physics.shipRoot.position;
    this.cameraRig.setMode(this.config.cameraMode, focusPos);
    this.timer.reset();

    this.hudEmitter.resetFuelHullCache();
    this.hudEmitter.lastTelemetryEmit = -1;
    this.emitFuelHullIfChanged();
    this.emitTelemetry();
  }

  public enterTitleScreen(): void {
    if (this.benchmarkActive || this.descentBenchmarkActive) {
      this.cancelBenchmark();
    }
    if (this.playerState.dirty) {
      this.playerState.save();
    }
    this.titleScreenActive = true;
    this.inputController.setEnabled(false);
    this.inputController.releaseAllInputs();
    this.wantsFire = false;
    this.isThrusting = false;
    this.isBoosting = false;

    this.hudEmitter.clearTitleScreenOverlays(this.hudCtx);
    if (this.prevStationPromptVisible) {
      this.prevStationPromptVisible = false;
      this.stationPromptOut.visible = false;
      this.callbacks.onStationPromptFrame?.(this.stationPromptOut);
    }
    this.resetCollectState();
    this.callbacks.onCollectHudFrame?.(this.collectHudState);
  }

  private getTargetPixelRatio(): number {
    if (this.diagnostics.halfResolution) {
      return 0.5;
    }
    const presetPr = this.qualityScaler.getCurrentPreset().pixelRatio;
    const minAllowed = Math.min(presetPr, 0.4);
    return Math.max(minAllowed, presetPr * this.descentScale);
  }

  private applyEffectivePixelRatio(force = false): void {
    const targetPr = this.getTargetPixelRatio();
    const targetW = Math.max(1, Math.floor(this.lastViewportW * targetPr));
    const targetH = Math.max(1, Math.floor(this.lastViewportH * targetPr));
    const curW = this.renderer.domElement.width;
    const curH = this.renderer.domElement.height;
    const delta = Math.abs(targetPr - this.appliedPixelRatio);

    if (!force && curW === targetW && curH === targetH && delta < 0.004) {
      return;
    }
    this.appliedPixelRatio = targetPr;
    this.renderer.setPixelRatio(targetPr);
    this.renderer.setSize(this.lastViewportW, this.lastViewportH);
    this.spaceBackground.setPixelRatio(targetPr);
  }

  private updateDescentScale(dt: number): void {
    this.descentScaleCooldown = Math.max(0, this.descentScaleCooldown - dt);

    const presetPr = this.qualityScaler.getCurrentPreset().pixelRatio;
    const minScaleFromPr = presetPr > 0 ? Math.min(1.0, 0.4 / presetPr) : 1.0;
    const targetLowScale = Math.max(0.72, minScaleFromPr);
    const targetMidScale = (targetLowScale + 1.0) * 0.5;

    const hardDisabled =
      !this.descentScaleEnabled ||
      this.benchmarkActive ||
      this.diagnostics.halfResolution;
    if (hardDisabled) {
      this.descentScale = 1.0;
      this.descentScaleLowSpeedTimer = 0;
      this.descentScaleCooldown = 0;
      return;
    }

    const allowed =
      this.playerMode === 'ship' &&
      this.physics.landing.state === 'flying' &&
      !this.settingsPanelOpen;

    if (!allowed) {
      this.descentScaleLowSpeedTimer = 0;
      if (this.descentScale < 0.9999 && this.descentScaleCooldown <= 0) {
        if (this.descentScale < targetMidScale - 0.001) {
          this.descentScale = targetMidScale;
        } else {
          this.descentScale = 1.0;
        }
        this.descentScaleCooldown = 0.4;
      }
      return;
    }

    _localUp.copy(this.physics.shipRoot.position).normalize();
    const radialVel = this.physics.velocity.dot(_localUp);
    const alt = this.physics.shipAltitude;
    const speed = this.physics.velocity.length();
    const reentry = this.physics.reentryIntensity;

    const isDescending = radialVel < -0.8;
    const danger = (isDescending && alt < 260 && speed > 10) || reentry > 0.1;

    if (danger) {
      this.descentScaleLowSpeedTimer = 0;
      if (
        this.descentScale > targetLowScale + 0.001 &&
        this.descentScaleCooldown <= 0
      ) {
        this.descentScale = targetLowScale;
        this.descentScaleCooldown = 0.4;
      }
      return;
    }

    if (this.descentScale >= 0.9999) {
      this.descentScale = 1.0;
      this.descentScaleLowSpeedTimer = 0;
      return;
    }

    if (speed < 4.0) {
      this.descentScaleLowSpeedTimer += dt;
    } else {
      this.descentScaleLowSpeedTimer = 0;
    }

    const curFps = 1 / Math.max(this.avgFpsDt, 0.001);
    if (
      this.descentScaleLowSpeedTimer >= 1.0 &&
      curFps > 50 &&
      this.descentScaleCooldown <= 0
    ) {
      if (this.descentScale < targetMidScale - 0.001) {
        this.descentScale = targetMidScale;
      } else {
        this.descentScale = 1.0;
      }
      this.descentScaleCooldown = 0.4;
    }
  }

  private syncQualityScalerPause(): void {
    const shouldPause =
      this.scalerPausedByHalfRes || this.scalerPausedByBenchmark;
    if (shouldPause && !this.qualityScaler.isPaused()) {
      this.qualityScaler.pause();
    } else if (!shouldPause && this.qualityScaler.isPaused()) {
      this.qualityScaler.resume();
    }
  }

  public setDebugEnabled(enabled: boolean): void {
    this.debugEnabled = enabled;
    if (enabled) {
      this.debugAudit.ensure(this.scene, this.physics.shipRoot, this.shipModel);
      return;
    }
    this.fpsHistoryCount = 0;
    this.fpsBucketElapsed = 0;
    this.fpsBucketFrames = 0;
    this.debugAudit.hideAll();
    if (this.diagnostics.showStationColliders) {
      this.stationManager.setDebugCollidersVisible(false);
    }
    this.stationManager.setLightLeakMarkersVisible(false);
    if (this.benchmarkActive || this.descentBenchmarkActive) {
      this.cancelBenchmark();
    }
  }

  public setDiagnostics(flags: DiagnosticFlags): void {
    const prev = this.diagnostics;
    this.diagnostics = { ...flags };

    if (flags.simpleTerrain !== prev.simpleTerrain) {
      this.planetManager.setForceOrbitalTerrain(flags.simpleTerrain);
    }
    if (flags.noAtmosphere !== prev.noAtmosphere) {
      this.planetManager.setAtmosphereVisible(!flags.noAtmosphere);
    }
    if (
      flags.noAtmosphere !== prev.noAtmosphere ||
      flags.terrainNoSkyAtmo !== prev.terrainNoSkyAtmo
    ) {
      this.scene.fog =
        flags.noAtmosphere || flags.terrainNoSkyAtmo ? null : this.fog;
    }
    if (flags.terrainNoSkyAtmo !== prev.terrainNoSkyAtmo) {
      this.hemiLight.visible = !flags.terrainNoSkyAtmo;
      this.scene.environment = flags.terrainNoSkyAtmo
        ? null
        : (this.envRT?.texture ?? null);
    }
    if (flags.noSpaceBackdrop !== prev.noSpaceBackdrop) {
      this.spaceBackground.root.visible = !flags.noSpaceBackdrop;
    }
    if (flags.noFlora !== prev.noFlora) {
      this.floraManager.setForceDisabled(flags.noFlora);
    }
    if (flags.hideShip !== prev.hideShip) {
      this.shipModel.group.visible = !flags.hideShip;
    }
    if (flags.hideCharacter !== prev.hideCharacter) {
      this.character.setForceHidden(flags.hideCharacter);
    }
    if (flags.halfResolution !== prev.halfResolution) {
      this.scalerPausedByHalfRes = flags.halfResolution;
      this.syncQualityScalerPause();
      this.applyEffectivePixelRatio(true);
    }
    if (
      flags.noProceduralGrass !== prev.noProceduralGrass ||
      flags.noContours !== prev.noContours ||
      flags.noPixelBiomeBlend !== prev.noPixelBiomeBlend ||
      flags.noNoiseDetail !== prev.noNoiseDetail
    ) {
      this.planetManager.setTerrainShaderDiagnostics({
        noProceduralGrass: flags.noProceduralGrass,
        noContours: flags.noContours,
        noPixelBiomeBlend: flags.noPixelBiomeBlend,
        noNoiseDetail: flags.noNoiseDetail,
      });
    }
    if (
      flags.noReceiveShadow !== prev.noReceiveShadow ||
      flags.terrainNoSkyAtmo !== prev.terrainNoSkyAtmo
    ) {
      this.planetManager.setNoReceiveShadow(
        flags.noReceiveShadow || flags.terrainNoSkyAtmo,
      );
    }
    if (flags.terrainNoTexture !== prev.terrainNoTexture) {
      this.planetManager.setTerrainNoTexture(flags.terrainNoTexture);
    }
    if (flags.terrainNoLighting !== prev.terrainNoLighting) {
      this.planetManager.setTerrainNoLighting(flags.terrainNoLighting);
    }
    if (flags.terrainFewerPatches !== prev.terrainFewerPatches) {
      this.planetManager.setTerrainFewerPatches(flags.terrainFewerPatches);
    }
    if (flags.useStandardTerrain !== prev.useStandardTerrain) {
      this.planetManager.setUseStandardTerrain(flags.useStandardTerrain);
    }
    if (flags.showColliders !== prev.showColliders) {
      if (this.debugEnabled && flags.showColliders) {
        this.debugAudit.ensure(this.scene, this.physics.shipRoot, this.shipModel);
      }
      const vis = this.debugEnabled && flags.showColliders;
      this.debugAudit.setVisible(vis, vis);
    }
    if (flags.showStationColliders !== prev.showStationColliders) {
      this.stationManager.setDebugCollidersVisible(
        this.debugEnabled && flags.showStationColliders,
      );
    }
    if (flags.noPois !== prev.noPois) {
      this.poiManager.setForceDisabled(flags.noPois);
    }
    if (flags.noPoiEffects !== prev.noPoiEffects) {
      this.poiManager.setEffectsDisabled(flags.noPoiEffects);
    }
    if (flags.noStation !== prev.noStation) {
      this.stationManager.root.visible = !flags.noStation;
    }
    if (flags.noDustFx !== prev.noDustFx) {
      this.dustFx.root.visible = !flags.noDustFx;
    }
    if (flags.noAutosave && !prev.noAutosave) {
      this.playerState.cancelScheduledSave();
    }
    if (flags.noSonarCooldown) {
      this.hudEmitter.sonarCooldownRemaining = 0;
    }
    if (flags.noPois && !prev.noPois) {
      this.hudEmitter.clearSonarMarkers(this.hudCtx);
    }

    this.debugAudit.resetAuditTimer();
    this.hudEmitter.lastTelemetryEmit = -1;
  }

  public startBenchmark(): void {
    if (this.benchmarkActive || this.descentBenchmarkActive || this.disposed) return;
    this.inputController.clearFirePointers();
    this.benchmarkActive = true;
    this.descentScale = 1.0;
    this.descentScaleLowSpeedTimer = 0;
    this.descentScaleCooldown = 0;
    this.applyEffectivePixelRatio(true);
    this.scalerPausedByBenchmark = true;
    this.syncQualityScalerPause();
    this.cameraRig.setFrozen(true);
    this.benchmarkResults = [];
    this.beginBenchmarkStep(0);
  }

  private warmupShaders(): Promise<void> {
    if (this.warmupPromise) return this.warmupPromise;

    this.warmupPromise = (async () => {
      if (this.disposed) return;
      this.warmupActive = true;
      const shadowsEnabled = this.qualityScaler.getCurrentPreset().shadowsEnabled;
      const prevFog = this.scene.fog;
      const prevEnv = this.scene.environment;

      this.planetManager.prepareForShaderWarmup(shadowsEnabled);
      this.spaceBackground.prepareForShaderWarmup();
      this.floraManager.prepareForShaderWarmup(shadowsEnabled);
      this.poiManager.prepareForShaderWarmup();
      this.stationManager.prepareForShaderWarmup();
      this.particleSystem.prepareForShaderWarmup();
      this.weaponsSystem.prepareForShaderWarmup();
      this.threatManager.prepareForShaderWarmup();
      this.physics.prepareForShaderWarmup();
      this.character.prepareForShaderWarmup();
      this.warmupSavedBeaconVisibles.clear();
      this.beaconController.model.group.traverse((obj) => {
        this.warmupSavedBeaconVisibles.set(obj, obj.visible);
        obj.visible = true;
      });
      this.scene.fog = this.fog;
      this.scene.environment = this.envRT?.texture ?? null;

      try {
        if (
          typeof this.renderer.compileAsync === 'function' &&
          this.renderer.extensions.has('KHR_parallel_shader_compile')
        ) {
          await this.renderer.compileAsync(this.scene, this.cameraRig.camera);
        } else {
          this.renderer.compile(this.scene, this.cameraRig.camera);
        }
      } catch {
        if (!this.disposed) {
          this.renderer.compile(this.scene, this.cameraRig.camera);
        }
      } finally {
        this.scene.fog = prevFog;
        this.scene.environment = prevEnv;
        this.beaconController.model.group.traverse((obj) => {
          const vis = this.warmupSavedBeaconVisibles.get(obj);
          if (vis !== undefined) obj.visible = vis;
        });
        this.warmupSavedBeaconVisibles.clear();
        this.character.restoreAfterShaderWarmup();
        this.physics.restoreAfterShaderWarmup();
        this.weaponsSystem.restoreAfterShaderWarmup();
        this.threatManager.restoreAfterShaderWarmup();
        this.particleSystem.restoreAfterShaderWarmup();
        this.stationManager.restoreAfterShaderWarmup();
        this.poiManager.restoreAfterShaderWarmup();
        this.floraManager.restoreAfterShaderWarmup();
        this.spaceBackground.restoreAfterShaderWarmup();
        this.planetManager.restoreAfterShaderWarmup();
        this.warmupActive = false;
        this.warmupPromise = null;
      }
    })();

    return this.warmupPromise;
  }

  public startDescentBenchmark(): void {
    if (this.benchmarkActive || this.descentBenchmarkActive || this.disposed) return;
    this.inputController.clearFirePointers();
    this.inputController.releaseAllInputs();
    this.descentBenchmarkActive = true;
    this.descentInitialQualityLevel = this.qualityScaler.getLevel();
    this.descentInitialAutoEnabled = this.qualityScaler.isEnabled();
    this.scalerPausedByBenchmark = true;
    this.syncQualityScalerPause();

    if (this.playerMode !== 'ship') {
      this.playerMode = 'ship';
      this.shipModel.setPilotSeated(true);
      this.inputController.setPlayerMode('ship');
      this.character.setVisible(false);
    }

    this.descentPrevCamMode =
      this.config.cameraMode === 'orbit' ? 'orbit' : null;
    if (this.descentPrevCamMode) {
      this.cameraRig.setMode('chase', this.physics.shipRoot.position);
    }

    this.descentRuns = [];
    void this.runDescentBenchmarkStartup();
  }

  private async runDescentBenchmarkStartup(): Promise<void> {
    this.callbacks.onBenchmarkProgress?.({
      active: true,
      kind: 'descent',
      stepIndex: 0,
      totalSteps: DESCENT_BENCHMARK_STEPS.length,
      label: 'Aquecendo shaders',
      remainingSec: 18,
      altitude: this.physics.shipAltitude,
    });
    await this.warmupShaders();
    if (this.disposed || !this.descentBenchmarkActive) return;
    this.beginDescentStep(0);
  }

  private resetDescentRunAccumulators(): void {
    this.planetManager.consumeBuiltPatchCount();
    this.floraManager.consumeBuiltCellCount();

    this.hasPendingDescentFrame = false;
    this.descentElapsed = 0;
    this.descentBraking = false;
    this.descentGroundHoverActive = false;
    this.descentGroundElapsed = 0;
    this.descentGroundDt = 0;
    this.descentGroundFrames = 0;
    this.descentStallChecked = false;
    this.descentAutopilotMaxSpeed = 120;
    this.descentSamples = [];
    this.descentBucketDt = 0;
    this.descentBucketFrames = 0;
    this.descentBucketWorstMs = 0;
    this.descentBucketWorstCulprit = '—';
    this.descentBucketWorstBreakdown = '';
    this.descentBucketCpuSum = 0;
    this.descentBucketHitches = 0;
    this.descentBucketCallsSum = 0;
    this.descentBucketTrisSum = 0;
    this.descentBucketParticlesSum = 0;
    this.descentBucketMaxReentry = 0;
    this.descentBucketGlowActive = false;
    this.descentBucketBannerActive = false;
    this.descentBucketParticlesActive = false;
    this.descentRunWorstMs = 0;
    this.descentRunWorstCulprit = '—';
    this.descentLastProgressEmit = -1;
    this.descentRunMinScale = this.descentScale;
  }

  private snapshotDescentStartGraphicsState(): void {
    this.descentStartQualityLevel = this.qualityScaler.getLevel();
    this.descentStartPixelRatio = this.renderer.getPixelRatio();
    this.descentStartCanvasWidth = this.renderer.domElement.width;
    this.descentStartCanvasHeight = this.renderer.domElement.height;
    this.descentStartShadowMapEnabled = this.renderer.shadowMap.enabled;
    this.descentStartFloraDensityRatio = this.floraDensityRatio;
    this.descentStartFloraViewRatio = this.floraViewRatio;
    this.descentStartScale = this.descentScale;
    this.descentRunMinScale = this.descentScale;
  }

  private beginDescentStep(idx: number): void {
    this.descentStepIdx = idx;
    const stepDef = DESCENT_BENCHMARK_STEPS[idx];

    // Always pause QualityScaler during the 2s orbit wait so all runs start from identical conditions
    this.scalerPausedByBenchmark = true;
    this.syncQualityScalerPause();
    this.qualityScaler.setEnabledSilent(this.descentInitialAutoEnabled);

    this.descentScaleEnabled = stepDef.key === 'descentScale';
    this.descentScale = 1.0;
    this.descentScaleLowSpeedTimer = 0;
    this.descentScaleCooldown = 0;

    this.setDiagnostics({ ...DEFAULT_DIAGNOSTICS });
    const forceLowLevel =
      stepDef.key === 'qualityLevel3' ||
      stepDef.key === 'noAtmosphere' ||
      stepDef.key === 'noFlora' ||
      stepDef.key === 'hideShipAll';
    const targetLevel: QualityLevel = forceLowLevel
      ? 3
      : this.descentInitialQualityLevel;
    this.qualityScaler.forceLevel(targetLevel);
    this.setDiagnostics(stepDef.flags);

    const hideParticles = stepDef.key === 'hideShipAll';
    this.particleSystem.root.visible = !hideParticles;
    this.physics.setForceHideHoverShadow(hideParticles);

    if (stepDef.key === 'noShadows') {
      if (this.renderer.shadowMap.enabled) {
        this.renderer.shadowMap.enabled = false;
        this.keyLight.castShadow = false;
        this.renderer.shadowMap.needsUpdate = true;
      }
      this.floraManager.setCastShadows(false);
    }
    this.applyEffectivePixelRatio(true);

    this.prevLandingState = 'flying';
    this.floraManager.setClearing(null, 8);

    // Deterministic fixed orbit over land above the atmosphere, nose pointed at planet center
    this.planetManager.findLandDirection(0, _benchDir);
    const surfR = this.planetManager.getSurfaceRadiusAt(
      _benchDir.x,
      _benchDir.y,
      _benchDir.z,
    );
    const startAlt = Math.max(this.config.planet.atmosphereHeight + 180, 220);
    _snapLookAt.copy(_benchDir).multiplyScalar(surfR + startAlt);

    const refAxis = Math.abs(_benchDir.y) < 0.9 ? _benchUnitY : _benchUnitX;
    _benchRight.crossVectors(refAxis, _benchDir).normalize();
    _benchForward.copy(_benchDir).negate();
    _benchUp.crossVectors(_benchRight, _benchForward).normalize();
    _benchBack.copy(_benchForward).negate();
    _benchBasis.makeBasis(_benchRight, _benchUp, _benchBack);

    const targetQuat = this.physics.shipQuat.setFromRotationMatrix(_benchBasis);
    this.descentOrbitPos.copy(_snapLookAt);
    this.descentOrbitQuat.copy(targetQuat);
    this.descentStartAlt = startAlt;
    this.physics.prepareDescentState(
      this.descentOrbitPos,
      this.descentOrbitQuat,
      startAlt,
      this.config.planet.atmosphereHeight,
    );

    this.initSunPhaseForSpot(this.physics.shipRoot.position);

    _snapCamPos
      .copy(this.physics.shipRoot.position)
      .addScaledVector(_benchForward, -16)
      .addScaledVector(_benchUp, 4.2);
    _snapLookAt
      .copy(this.physics.shipRoot.position)
      .addScaledVector(_benchForward, 135);
    this.cameraRig.snapTo(_snapCamPos, _snapLookAt, _benchUp, false);

    this.descentPhase = 'wait';
    this.descentWaitElapsed = 0;
    this.resetDescentRunAccumulators();
    this.snapshotDescentStartGraphicsState();

    this.callbacks.onBenchmarkProgress?.({
      active: true,
      kind: 'descent',
      stepIndex: idx,
      totalSteps: DESCENT_BENCHMARK_STEPS.length,
      label: `${stepDef.bannerLabel} (órbita 2s)`,
      remainingSec: 18,
      altitude: startAlt,
    });
  }

  private applyDescentAutopilotInputs(): void {
    const posLen = this.physics.shipRoot.position.length();
    if (posLen > 0.001) {
      _benchDir
        .copy(this.physics.shipRoot.position)
        .divideScalar(-posLen);
    } else {
      _benchDir.set(0, -1, 0);
    }

    _benchForward.set(0, 0, -1).applyQuaternion(this.physics.shipQuat);
    _benchRight.set(1, 0, 0).applyQuaternion(this.physics.shipQuat);
    _benchUp.set(0, 1, 0).applyQuaternion(this.physics.shipQuat);

    if (this.descentGroundHoverActive) {
      // Stationary 5s ground hover at ~10m altitude: level nose horizontally and zero thrust
      const radialUpDotFwd = -_benchDir.dot(_benchForward);
      const radialUpDotUp = -_benchDir.dot(_benchUp);
      const signToSky = radialUpDotUp >= 0 ? 1 : -1;
      AUTOPILOT_INPUTS.turn = 0;
      AUTOPILOT_INPUTS.pitch = THREE.MathUtils.clamp(
        -radialUpDotFwd * 2.5 * signToSky,
        -0.8,
        0.8,
      );
      AUTOPILOT_INPUTS.thrust = 0;
      AUTOPILOT_INPUTS.isThrusting = false;
      AUTOPILOT_INPUTS.isBoosting = false;
      this.descentAutopilotMaxSpeed = 0;
      return;
    }

    // Point directly toward the planet center (0, 0, 0) using standard player pitch/yaw inputs
    const rightDot = _benchDir.dot(_benchRight);
    const upDot = _benchDir.dot(_benchUp);
    const fwdDot = _benchDir.dot(_benchForward);

    AUTOPILOT_INPUTS.turn = THREE.MathUtils.clamp(-rightDot * 3.5, -1, 1);
    AUTOPILOT_INPUTS.pitch =
      fwdDot < -0.2 && Math.abs(upDot) < 0.15
        ? 1
        : THREE.MathUtils.clamp(upDot * 3.5, -1, 1);

    const alt = this.physics.shipAltitude;
    const atmoH = Math.max(10, this.config.planet.atmosphereHeight);
    const forwardSpeed = this.physics.velocity.dot(_benchForward);

    if (!this.descentBraking && alt <= 60) {
      this.descentBraking = true;
    }

    if (this.descentBraking) {
      // Smooth braking starting from 60 m altitude down to ~10 m hover
      AUTOPILOT_INPUTS.isBoosting = false;
      AUTOPILOT_INPUTS.isThrusting = false;
      this.descentAutopilotMaxSpeed = 70;
      const frac = THREE.MathUtils.clamp((alt - 10.0) / 50.0, 0, 1);
      const targetSpeed = 6.0 + 22.0 * Math.pow(frac, 1.5);
      AUTOPILOT_INPUTS.thrust = THREE.MathUtils.clamp(
        (targetSpeed - forwardSpeed) / 10,
        -1,
        0.35,
      );
    } else if (alt > atmoH) {
      // Turbo allowed only outside atmosphere up to 120 m/s
      this.physics.turboCharge = 1.0;
      this.physics.turboExhausted = false;
      AUTOPILOT_INPUTS.thrust = 1;
      AUTOPILOT_INPUTS.isThrusting = true;
      AUTOPILOT_INPUTS.isBoosting = true;
      this.descentAutopilotMaxSpeed = 120;
    } else {
      // Inside atmosphere: cap speed at 70 m/s (smoothly tightening near top of atmosphere)
      AUTOPILOT_INPUTS.isBoosting = false;
      this.descentAutopilotMaxSpeed = THREE.MathUtils.lerp(
        70,
        120,
        THREE.MathUtils.smoothstep(alt, atmoH * 0.82, atmoH),
      );
      if (forwardSpeed > 70) {
        AUTOPILOT_INPUTS.thrust = THREE.MathUtils.clamp(
          (70 - forwardSpeed) / 14,
          -1,
          0,
        );
        AUTOPILOT_INPUTS.isThrusting = false;
      } else {
        AUTOPILOT_INPUTS.thrust = 1;
        AUTOPILOT_INPUTS.isThrusting = true;
      }
    }
  }

  private flushDescentSample(
    altOverride?: number,
    speedOverride?: number,
    atmoPctOverride?: number,
  ): void {
    const frames = Math.max(1, this.descentBucketFrames);
    const dtSum = Math.max(0.001, this.descentBucketDt);
    const reentryPeak = Math.max(
      this.descentBucketMaxReentry,
      this.physics.reentryIntensity,
    );
    this.descentSamples.push({
      second: Number(((this.descentSamples.length + 1) * 0.5).toFixed(1)),
      altitude: altOverride ?? this.physics.shipAltitude,
      speed: speedOverride ?? this.physics.velocity.length(),
      atmospherePct: atmoPctOverride ?? this.physics.atmospherePct,
      reentryIntensity: reentryPeak,
      reentryGlowActive: this.descentBucketGlowActive,
      reentryBannerActive: this.descentBucketBannerActive,
      reentryParticlesActive: this.descentBucketParticlesActive,
      fps: frames / dtSum,
      worstFrameMs: this.descentBucketWorstMs,
      cpuMs: this.descentBucketCpuSum / frames,
      culprit: this.descentBucketWorstCulprit,
      worstFrameSubsystems: this.descentBucketWorstBreakdown,
      hitches: this.descentBucketHitches,
      drawCalls: Math.round(this.descentBucketCallsSum / frames),
      triangles: Math.round(this.descentBucketTrisSum / frames),
      activeParticles: Math.round(this.descentBucketParticlesSum / frames),
      // Real counters:
      // - terrainPatchesBuilt: PlanetTerrainManager patches/orbital buffers rebuilt with needsUpdate = true
      // - floraCellsBuilt: FloraManager uncached cells built in generateGroupData() + InstancedMesh uploads (needsUpdate = true)
      terrainPatchesBuilt: this.planetManager.consumeBuiltPatchCount(),
      floraCellsBuilt: this.floraManager.consumeBuiltCellCount(),
      qualityLevel: this.pendingQualityLevel,
      qualityPaused: this.pendingQualityPaused,
      descentScale: this.pendingDescentScale,
      pixelRatio: this.pendingPixelRatio,
      canvasWidth: this.pendingCanvasWidth,
      canvasHeight: this.pendingCanvasHeight,
      shadowMapEnabled: this.pendingShadowMapEnabled,
      floraDensityRatio: this.pendingFloraDensityRatio,
      floraViewRatio: this.pendingFloraViewRatio,
    });
    this.descentBucketDt = 0;
    this.descentBucketFrames = 0;
    this.descentBucketWorstMs = 0;
    this.descentBucketWorstCulprit = '—';
    this.descentBucketWorstBreakdown = '';
    this.descentBucketCpuSum = 0;
    this.descentBucketHitches = 0;
    this.descentBucketCallsSum = 0;
    this.descentBucketTrisSum = 0;
    this.descentBucketParticlesSum = 0;
    this.descentBucketMaxReentry = 0;
    this.descentBucketGlowActive = false;
    this.descentBucketBannerActive = false;
    this.descentBucketParticlesActive = false;
  }

  private buildCurrentDescentRun(): DescentBenchmarkRun {
    const stepDef = DESCENT_BENCHMARK_STEPS[this.descentStepIdx];
    const samples = [...this.descentSamples];
    let fpsSum = 0;
    let minFps = Infinity;
    let worstFrameMs = 0;
    let cpuSum = 0;
    let totalHitches = 0;
    let peakReentry = 0;
    let totalPatchesBuilt = 0;
    let totalFloraCellsBuilt = 0;

    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      fpsSum += s.fps;
      if (s.fps < minFps) minFps = s.fps;
      if (s.worstFrameMs > worstFrameMs) worstFrameMs = s.worstFrameMs;
      cpuSum += s.cpuMs;
      totalHitches += s.hitches;
      if (s.reentryIntensity > peakReentry) peakReentry = s.reentryIntensity;
      totalPatchesBuilt += s.terrainPatchesBuilt;
      totalFloraCellsBuilt += s.floraCellsBuilt;
    }

    const avgFps = samples.length > 0 ? fpsSum / samples.length : 0;
    const groundAvgFps =
      this.descentGroundDt > 0.1 && this.descentGroundFrames > 0
        ? this.descentGroundFrames / this.descentGroundDt
        : avgFps;

    const summary: DescentBenchmarkSummary = {
      avgFps,
      minFps: Number.isFinite(minFps) ? minFps : 0,
      groundAvgFps,
      worstFrameMs,
      worstCulprit: this.descentRunWorstCulprit,
      avgCpuMs: samples.length > 0 ? cpuSum / samples.length : 0,
      totalHitches,
      peakReentry,
      totalPatchesBuilt,
      totalFloraCellsBuilt,
      durationSec: this.descentElapsed,
      qualityLevel: this.descentStartQualityLevel,
      qualityLevelEnd: this.qualityScaler.getLevel(),
      qualityPaused: this.qualityScaler.isPaused(),
      descentScaleStart: this.descentStartScale,
      descentScaleMin: this.descentRunMinScale,
      descentScaleEnd: this.descentScale,
      pixelRatio: this.descentStartPixelRatio,
      pixelRatioEnd: this.renderer.getPixelRatio(),
      canvasWidth: this.descentStartCanvasWidth,
      canvasHeight: this.descentStartCanvasHeight,
      canvasWidthEnd: this.renderer.domElement.width,
      canvasHeightEnd: this.renderer.domElement.height,
      shadowMapEnabled: this.descentStartShadowMapEnabled,
      shadowMapEnabledEnd: this.renderer.shadowMap.enabled,
      floraDensityRatio: this.descentStartFloraDensityRatio,
      floraDensityRatioEnd: this.floraDensityRatio,
      floraViewRatio: this.descentStartFloraViewRatio,
      floraViewRatioEnd: this.floraViewRatio,
    };

    return {
      id: this.descentRuns.length + 1,
      key: stepDef.key === 'warmup' ? 'default' : stepDef.key,
      label: stepDef.label,
      samples,
      summary,
    };
  }

  private finishDescentBenchmark(
    cancelled: boolean,
    errorMessage?: string,
  ): void {
    this.descentBenchmarkActive = false;
    this.hasPendingDescentFrame = false;
    this.descentScaleEnabled = true;
    this.descentScale = 1.0;
    this.descentScaleLowSpeedTimer = 0;
    this.descentScaleCooldown = 0;
    this.particleSystem.root.visible = true;
    this.physics.setForceHideHoverShadow(false);
    this.setDiagnostics({ ...DEFAULT_DIAGNOSTICS });
    this.callbacks.onDiagnosticsRestored?.({ ...DEFAULT_DIAGNOSTICS });
    this.qualityScaler.setEnabledSilent(this.descentInitialAutoEnabled);
    this.qualityScaler.forceLevel(this.descentInitialQualityLevel);
    this.scalerPausedByBenchmark = false;
    this.syncQualityScalerPause();
    this.applyEffectivePixelRatio(true);
    if (this.descentPrevCamMode) {
      this.cameraRig.setMode(
        this.descentPrevCamMode,
        this.physics.shipRoot.position,
      );
      this.descentPrevCamMode = null;
    }
    this.callbacks.onBenchmarkProgress?.(null);

    if (errorMessage) {
      this.callbacks.onDescentBenchmarkError?.(errorMessage);
    } else if (!cancelled && this.descentRuns.length > 0) {
      this.callbacks.onDescentBenchmarkComplete?.([...this.descentRuns]);
    }
    this.hudEmitter.lastTelemetryEmit = -1;
  }

  public cancelBenchmark(): void {
    if (this.descentBenchmarkActive) {
      this.finishDescentBenchmark(true);
      return;
    }
    if (!this.benchmarkActive) return;
    this.finishBenchmark(true);
  }

  private beginBenchmarkStep(idx: number): void {
    this.benchmarkStepIdx = idx;
    this.benchmarkStepElapsed = 0;
    this.benchmarkMeasureFrames = 0;
    this.benchmarkMeasureDtSum = 0;
    this.benchmarkMeasureCpuSum = 0;
    this.benchmarkMeasureCallsSum = 0;
    this.benchmarkMeasureTrisSum = 0;
    this.benchmarkMeasureHitches = 0;
    this.benchmarkPoiUpdateSum = 0;
    this.benchmarkPoiUpdateWorst = 0;
    this.benchmarkPoiHudSum = 0;
    this.benchmarkPoiHudWorst = 0;
    this.benchmarkFloraUpdateSum = 0;
    this.benchmarkFloraUpdateWorst = 0;
    this.benchmarkFloraInstancesSum = 0;
    this.benchmarkAutosaveSum = 0;
    this.benchmarkAutosaveWorst = 0;
    this.benchmark1sElapsed = 0;
    this.benchmark1sFrames = 0;
    this.benchmarkWorst1sFps = Infinity;
    this.benchmarkLastProgressEmit = -1;

    const stepDef = BENCHMARK_STEPS[idx];
    this.setDiagnostics(stepDef.flags);
    this.callbacks.onBenchmarkProgress?.({
      active: true,
      kind: 'static',
      stepIndex: idx,
      totalSteps: BENCHMARK_STEPS.length,
      label: stepDef.bannerLabel,
      remainingSec: BENCHMARK_STEP_DURATION,
    });
  }

  private finishBenchmark(cancelled: boolean): void {
    this.benchmarkActive = false;
    this.setDiagnostics({ ...DEFAULT_DIAGNOSTICS });
    this.callbacks.onDiagnosticsRestored?.({ ...DEFAULT_DIAGNOSTICS });
    this.scalerPausedByBenchmark = false;
    this.syncQualityScalerPause();
    this.cameraRig.setFrozen(false);
    this.callbacks.onBenchmarkProgress?.(null);
    if (!cancelled) {
      this.callbacks.onBenchmarkComplete?.([...this.benchmarkResults]);
    }
    this.hudEmitter.lastTelemetryEmit = -1;
  }

  private applyQualityPreset(preset: QualityPreset): void {
    if (!this.diagnostics.halfResolution) {
      this.applyEffectivePixelRatio(true);
    }
    this.spaceBackground.setStarRatio(preset.starRatio);
    if (this.renderer.shadowMap.enabled !== preset.shadowsEnabled) {
      this.renderer.shadowMap.enabled = preset.shadowsEnabled;
      this.keyLight.castShadow = preset.shadowsEnabled;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.presetParticleRatio = preset.particleRatio;
    this.refreshParticleRatio();
    this.floraDensityRatio = preset.floraDensityRatio;
    this.floraViewRatio = preset.floraViewRatio;
    this.planetManager.setGrassDetail(
      preset.terrainDetailRatio,
      this.isSoftwareGl || this.isMobileDevice,
    );
    this.floraManager.setCastShadows(preset.shadowsEnabled);
    this.emitTelemetry();
  }

  private initSunPhaseForSpot(spot: THREE.Vector3): void {
    this.sunPhaseOffset = computeSunPhaseOffset(spot.x, spot.y, spot.z);
  }

  private computeSunDir(elapsed: number, out: THREE.Vector3): THREE.Vector3 {
    return computePureSunDir(elapsed, this.sunPhaseOffset, out);
  }

  private syncLandingClearing(): void {
    const curState = this.physics.landing.state;
    if (curState === this.prevLandingState) return;
    this.prevLandingState = curState;

    if (curState === 'landed') {
      this.lastLandingDir.copy(this.physics.landing.landedDir);
      this.lastLandingBody = this.physics.landing.landedBody;
      if (this.physics.landing.landedBody === 'station') {
        this.lastStationLocalPos.copy(this.physics.landing.landedStationLocalPos);
        if (this.playerState.markStationDiscovered()) {
          this.callbacks.onHudToast?.({
            text: 'Estação Aetheris-9: comércio livre',
            tone: 'info',
          });
        }
      }
      this.exitShipToCharacter();
    } else {
      if (this.playerMode !== 'ship') {
        this.enterShipLanded();
      }
    }

    if (
      (curState === 'landing' || curState === 'landed') &&
      this.physics.landing.landedBody === 'planet'
    ) {
      const pos = this.physics.shipRoot.position;
      const lenSq = pos.lengthSq();
      if (lenSq > 0.0001) {
        _clearingPos.copy(pos).divideScalar(Math.sqrt(lenSq));
      } else {
        _clearingPos.set(0, 1, 0);
      }
      const surfR = this.planetManager.getSurfaceRadiusAt(
        _clearingPos.x,
        _clearingPos.y,
        _clearingPos.z,
      );
      _clearingPos.multiplyScalar(surfR);
      this.floraManager.setClearing(_clearingPos, 8);
    } else if (curState === 'flying') {
      this.floraManager.setClearing(null, 8);
    }
  }

  public toggleJetpack(): void {
    if (
      this.benchmarkActive ||
      this.descentBenchmarkActive ||
      this.simulationPaused ||
      this.playerMode !== 'character'
    ) {
      return;
    }
    this.soundEngine.unlock();
    this.character.toggleJetpack();
    this.hudEmitter.lastTelemetryEmit = -1;
  }

  public toggleDampeners(): void {
    if (
      this.benchmarkActive ||
      this.descentBenchmarkActive ||
      this.simulationPaused ||
      this.playerMode !== 'character'
    ) {
      return;
    }
    this.character.toggleDampeners();
    this.hudEmitter.lastTelemetryEmit = -1;
  }

  private computeDistanceToShipHull(
    pos: THREE.Vector3,
    shipWorldQuat: THREE.Quaternion,
  ): number {
    _boardShipInvQuat.copy(shipWorldQuat).invert();
    _boardShipLocalPos
      .subVectors(pos, this.physics.shipRoot.position)
      .applyQuaternion(_boardShipInvQuat);

    const colliders = this.shipModel.colliders;
    const gearActive = this.physics.landing.gearT > 0.2;
    let minDistSq = Infinity;
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      if (box.requiresGear && !gearActive) continue;
      const cx = THREE.MathUtils.clamp(_boardShipLocalPos.x, box.min.x, box.max.x);
      const cy = THREE.MathUtils.clamp(_boardShipLocalPos.y, box.min.y, box.max.y);
      const cz = THREE.MathUtils.clamp(_boardShipLocalPos.z, box.min.z, box.max.z);
      const dx = _boardShipLocalPos.x - cx;
      const dy = _boardShipLocalPos.y - cy;
      const dz = _boardShipLocalPos.z - cz;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq < minDistSq) minDistSq = distSq;
    }
    if (!Number.isFinite(minDistSq)) {
      return pos.distanceTo(this.physics.shipRoot.position);
    }
    return Math.sqrt(minDistSq);
  }

  private enterShipLanded(): void {
    this.playerMode = 'ship';
    this.canBoardShip = false;
    this.soundEngine.playShipHatch(true);
    this.shipModel.setPilotSeated(true);
    this.inputController.setPlayerMode('ship');
    this.character.setVisible(false);
    this.nearStationInteract = false;
    this.charCollectHeldThisFrame = false;
    this.prevCollectHeld = false;
    this.resetCollectState();
    if (this.prevStationPromptVisible) {
      this.prevStationPromptVisible = false;
      this.stationPromptOut.visible = false;
      this.callbacks.onStationPromptFrame?.(this.stationPromptOut);
    }
    this.cameraRig.setMode(
      this.config.cameraMode,
      this.physics.shipRoot.position,
    );
  }

  private exitShipToCharacter(): void {
    this.playerMode = 'character';
    this.soundEngine.playShipHatch(false);
    this.shipModel.setPilotSeated(false);
    this.inputController.setPlayerMode('character');
    this.character.spawnNearShip(
      this.physics.shipRoot.position,
      this.physics.shipQuat,
      this.physics.landing.landedBody,
      this.planetManager,
      this.stationManager,
    );
    _shipWorldQuat
      .copy(this.physics.shipQuat)
      .multiply(this.shipModel.group.quaternion);
    this.canBoardShip =
      this.computeDistanceToShipHull(
        this.character.root.position,
        _shipWorldQuat,
      ) <= BOARD_SHIP_MAX_DIST;
    if (this.config.cameraMode === 'orbit') {
      this.cameraRig.setMode('orbit', this.character.root.position);
    } else {
      this.cameraRig.updateCharacter(0.016, {
        shipOrbitMode: false,
        characterCamera: this.config.characterCamera,
        charPos: this.character.root.position,
        upDir: this.character.upDir,
        rightDir: this.character.rightDir,
        aimDir: this.character.aimDir,
        speed: 0,
        activeBody: this.character.activeBody,
        planetManager: this.planetManager,
        stationManager: this.stationManager,
      });
    }
  }

  public exitShip(): void {
    if (
      this.benchmarkActive ||
      this.descentBenchmarkActive ||
      this.simulationPaused ||
      this.playerMode !== 'ship' ||
      this.physics.landing.state !== 'landed'
    ) {
      return;
    }
    this.soundEngine.unlock();
    this.exitShipToCharacter();
    this.hudEmitter.lastTelemetryEmit = -1;
  }

  public toggleCharacterCamera(): void {
    if (
      this.benchmarkActive ||
      this.descentBenchmarkActive ||
      this.simulationPaused
    ) {
      return;
    }
    if (this.playerMode === 'ship') {
      const next: CameraMode =
        this.config.cameraMode === 'cockpit' ? 'chase' : 'cockpit';
      this.config.cameraMode = next;
      this.cameraRig.setMode(next, this.physics.shipRoot.position);
      this.callbacks.onCameraModeChange?.(next);
      this.hudEmitter.lastTelemetryEmit = -1;
      return;
    }
    const next: CharacterCameraMode =
      this.config.characterCamera === 'third' ? 'first' : 'third';
    this.config.characterCamera = next;
    this.callbacks.onCharacterCameraChange?.(next);
    this.hudEmitter.lastTelemetryEmit = -1;
  }

  public toggleLanding(): void {
    if (this.benchmarkActive || this.descentBenchmarkActive || this.simulationPaused) return;
    this.soundEngine.unlock();
    if (this.playerMode === 'character') {
      if (this.physics.landing.state !== 'landed') return;
      _shipWorldQuat
        .copy(this.physics.shipQuat)
        .multiply(this.shipModel.group.quaternion);
      if (
        this.computeDistanceToShipHull(
          this.character.root.position,
          _shipWorldQuat,
        ) > BOARD_SHIP_MAX_DIST
      ) {
        return;
      }
      // Enter ship without taking off immediately; press Decolar / L again to lift off
      this.enterShipLanded();
      this.hudEmitter.lastTelemetryEmit = -1;
      return;
    }
    this.physics.landing.toggle(
      this.physics.shipRoot.position,
      this.physics.velocity,
      this.planetManager,
      this.landingHooks,
      this.stationManager,
    );
    this.syncLandingClearing();
    this.hudEmitter.lastTelemetryEmit = -1;
  }

  public triggerSonar(): void {
    if (
      this.benchmarkActive ||
      this.descentBenchmarkActive ||
      this.simulationPaused
    ) {
      return;
    }
    if (
      !this.diagnostics.noSonarCooldown &&
      this.hudEmitter.sonarCooldownRemaining > 0
    ) {
      return;
    }
    this.soundEngine.unlock();
    this.soundEngine.playSonarPing();
    this.hudEmitter.sonarCooldownRemaining = this.diagnostics.noSonarCooldown
      ? 0
      : SONAR_COOLDOWN_SEC;
    this.hudEmitter.sonarRevealRemaining = SONAR_REVEAL_SEC;
    this.hudEmitter.sonarWaveElapsed = 0;
    this.poiManager.syncMoonPoiTransformsForSonar(this.planetManager);

    const focusPos =
      this.playerMode === 'character'
        ? this.character.root.position
        : this.physics.shipRoot.position;
    const sonarRange = getSonarRange(this.playerState.upgrades);
    if (
      this.diagnostics.noPois ||
      !this.poiManager.hasSonarCandidateInRange(
        focusPos,
        sonarRange,
        this.timer.getElapsed(),
      )
    ) {
      this.callbacks.onHudToast?.({
        text: 'Nada por perto',
        tone: 'info',
        durationMs: 2000,
        icon: 'sonar',
      });
    }
  }

  public landOnSurface(): void {
    if (this.benchmarkActive || this.descentBenchmarkActive) return;
    this.physics.landOnSurface(
      this.planetManager,
      _snapCamPos,
      _snapLookAt,
      _snapUp,
    );
    this.prevLandingState = 'flying';
    this.cameraRig.snapTo(_snapCamPos, _snapLookAt, _snapUp, true);
    this.syncLandingClearing();
    this.hudEmitter.lastTelemetryEmit = -1;
  }

  private syncTeleportCtx(): FlightTeleportContext {
    this.teleportCtx.playerMode = this.playerMode;
    this.teleportCtx.config = this.config;
    this.teleportCtx.elapsed = this.timer.getElapsed();
    return this.teleportCtx;
  }

  public teleportToNearestPoi(): void {
    if (this.benchmarkActive || this.descentBenchmarkActive) return;
    runTeleportToNearestPoi(this.syncTeleportCtx());
    this.hudEmitter.lastTelemetryEmit = -1;
  }

  public teleportToStationPlatform1(): void {
    if (this.benchmarkActive || this.descentBenchmarkActive) return;
    runTeleportToStationPlatform1(this.syncTeleportCtx());
    this.hudEmitter.lastTelemetryEmit = -1;
  }

  public teleportToStationConcourse(): void {
    if (this.benchmarkActive || this.descentBenchmarkActive) return;
    runTeleportToStationConcourse(this.syncTeleportCtx());
    this.hudEmitter.lastTelemetryEmit = -1;
  }

  public auditStationColliders(): StationColliderAuditReport {
    return this.stationManager.runColliderAudit();
  }

  public scanStationLightLeaks(): StationLightLeakReport {
    return this.stationManager.scanLightLeaks();
  }

  public setStationLightLeaksVisible(
    visible: boolean,
    points?: readonly StationLightLeakPoint[],
  ): void {
    this.stationManager.setLightLeakMarkersVisible(visible, points);
  }

  public teleportToStationTestSpot(spot: StationTestSpot): void {
    if (this.benchmarkActive || this.descentBenchmarkActive) return;
    runTeleportToStationTestSpot(this.syncTeleportCtx(), spot);
    this.hudEmitter.lastTelemetryEmit = -1;
  }

  public launchToOrbit(): void {
    if (this.benchmarkActive || this.descentBenchmarkActive) return;
    this.physics.launchToOrbit(
      this.config.planet,
      _snapCamPos,
      _snapLookAt,
      _snapUp,
    );
    this.prevLandingState = 'landed';
    this.cameraRig.snapTo(_snapCamPos, _snapLookAt, _snapUp, false);
    this.syncLandingClearing();
    this.hudEmitter.lastTelemetryEmit = -1;
  }

  public relocateTarget(
    mode: 'surface' | 'orbit' | 'moon' | 'alternate' = 'alternate',
  ): void {
    if (this.benchmarkActive || this.descentBenchmarkActive) return;
    this.beaconController.relocateTarget(
      mode,
      this.physics.shipRoot.position,
      this.config.planet,
      this.planetManager,
    );
  }

  private handleHullFailureFlow(): void {
    const res = this.playerState.handleHullFailure();
    this.physics.restoreToLandingSpot(
      this.lastLandingDir,
      this.lastLandingBody,
      this.planetManager,
      _snapCamPos,
      _snapLookAt,
      _snapUp,
      this.stationManager,
      this.lastStationLocalPos,
    );
    this.prevLandingState = 'flying';
    this.cameraRig.snapTo(
      _snapCamPos,
      _snapLookAt,
      _snapUp,
      this.lastLandingBody === 'planet',
    );
    this.syncLandingClearing();
    this.callbacks.onHudToast?.({
      text: `Casco destruído! Nave recuperada no último pouso (-${res.lostCredits} Créditos, casco ${Math.round(res.hullRestored)}%)`,
      tone: 'danger',
    });
    this.hudEmitter.lastTelemetryEmit = -1;
  }

  public sellResource(id: ResourceId, amount?: number): void {
    sellResourceAction(this.economyCtx, id, amount);
  }

  public sellAllResources(): void {
    sellAllResourcesAction(this.economyCtx);
  }

  public sellResourceAtStation(id: ResourceId, amount?: number): void {
    sellResourceAtStationAction(this.economyCtx, id, amount);
  }

  public sellAllResourcesAtStation(): void {
    sellAllResourcesAtStationAction(this.economyCtx);
  }

  public buyUpgrade(id: UpgradeId): void {
    buyUpgradeAction(this.economyCtx, id);
  }

  public buyRefuelService(): void {
    buyRefuelServiceAction(this.economyCtx);
  }

  public buyRepairService(): void {
    buyRepairServiceAction(this.economyCtx);
  }

  public useCrystalForFuel(): void {
    useCrystalForFuelAction(this.economyCtx);
  }

  public repairHullWithScrap(): void {
    repairHullWithScrapAction(this.economyCtx);
  }

  public resetNewGame(showToast = true): void {
    this.threatManager.reset();
    resetNewGameAction(this.economyCtx, showToast);
  }

  public debugAddCredits(amount = 100): void {
    debugAddCreditsAction(this.economyCtx, amount);
  }

  public debugFillInventory(): void {
    debugFillInventoryAction(this.economyCtx);
  }

  public getMissionOffers(): StationMission[] {
    return getMissionOffersAction(this.economyCtx);
  }

  public acceptMission(offer: StationMission): void {
    acceptMissionAction(this.economyCtx, offer);
  }

  public abandonMission(missionId: string): void {
    abandonMissionAction(this.economyCtx, missionId);
  }

  public turnInMission(missionId: string): void {
    turnInMissionAction(this.economyCtx, missionId);
  }

  public debugCompleteActiveMission(): void {
    debugCompleteActiveMissionAction(this.economyCtx);
  }

  public debugDamageHull(): void {
    debugDamageHullAction(this.economyCtx);
  }

  private resetCollectState(): void {
    this.collectTargetKind = 'none';
    this.collectTargetPoiId = -1;
    this.collectTargetFloraGroupId = -1;
    this.collectTargetFloraMemberIdx = -1;
    this.collectTimer = 0;
    this.collectHudState.available = false;
    this.collectHudState.collecting = false;
    this.collectHudState.progress = 0;
    this.collectHudState.inventoryFull = false;
    this.collectHudState.capacity = this.playerState.getCapacity();
  }

  private handleBeaconCaptured(): void {
    this.waypointsCaptured += 1;
    this.callbacks.onWaypointCaptured(this.waypointsCaptured);
    const res = this.playerState.recordBeaconCaptured();
    for (let i = 0; i < res.completed.length; i++) {
      const m = res.completed[i];
      this.soundEngine.playMissionCompleted();
      this.callbacks.onHudToast?.({
        text: `Missão concluída: ${m.title} (+${m.rewardCredits} Cr, +${m.rewardRep} Rep)`,
        tone: 'success',
      });
    }
    if (res.leveledUp) {
      this.callbacks.onHudToast?.({
        text: `Reputação elevada: ${REPUTATION_TITLES[res.newLevel]}!`,
        tone: 'success',
      });
    }
    if (res.completed.length > 0) {
      this.hudEmitter.lastTelemetryEmit = -1;
    }
    this.relocateTarget('alternate');
  }

  private triggerStationKiosk(kiosk: StationKioskId): void {
    if (kiosk === 'lounge') {
      const tip = LOUNGE_TIPS[this.loungeTipIdx % LOUNGE_TIPS.length];
      this.loungeTipIdx += 1;
      this.soundEngine.playCollect('flora');
      this.callbacks.onHudToast?.({
        text: `Visitante alienígena: "${tip}"`,
        tone: 'info',
      });
    } else {
      const initialTab =
        kiosk === 'workshop'
          ? 'upgrades'
          : kiosk === 'dispatch'
            ? 'dispatch'
            : kiosk === 'service'
              ? 'services'
              : 'sell';
      this.callbacks.onOpenStoreRequested?.(initialTab);
    }
  }

  public interactCurrentStationKiosk(): void {
    if (
      this.benchmarkActive ||
      this.descentBenchmarkActive ||
      this.playerMode !== 'character' ||
      !this.nearStationInteract
    ) {
      return;
    }
    this.triggerStationKiosk(this.stationInteractKiosk);
  }

  private updateOnFootCollection(
    dt: number,
    elapsed: number,
    collectHeld: boolean,
  ): void {
    const charPos = this.character.root.position;
    if (this.character.activeBody === 'station') {
      this.stationManager.queryKioskInteract(charPos, this.kioskInteractQuery);
    } else {
      this.kioskInteractQuery.inRange = false;
      this.kioskInteractQuery.distance = Infinity;
    }

    const inKioskRange = this.kioskInteractQuery.inRange;
    this.nearStationInteract = inKioskRange;
    if (inKioskRange) {
      this.stationInteractKiosk = this.kioskInteractQuery.kiosk;
      this.stationInteractLabel = this.kioskInteractQuery.label;
    }
    if (
      inKioskRange !== this.prevStationPromptVisible ||
      (inKioskRange && this.kioskInteractQuery.kiosk !== this.prevStationPromptKiosk)
    ) {
      this.prevStationPromptVisible = inKioskRange;
      this.prevStationPromptKiosk = this.kioskInteractQuery.kiosk;
      this.stationPromptOut.visible = inKioskRange;
      this.stationPromptOut.kiosk = this.kioskInteractQuery.kiosk;
      this.stationPromptOut.label = this.kioskInteractQuery.label;
      this.stationPromptOut.actionText = this.kioskInteractQuery.actionText;
      this.callbacks.onStationPromptFrame?.(this.stationPromptOut);
      this.hudEmitter.lastTelemetryEmit = -1;
    }

    if (inKioskRange) {
      this.resetCollectState();
      if (collectHeld && !this.prevCollectHeld) {
        this.triggerStationKiosk(this.kioskInteractQuery.kiosk);
      }
      this.prevCollectHeld = collectHeld;
      return;
    }
    this.prevCollectHeld = collectHeld;

    if (!collectHeld) {
      this.collectCompletedHold = false;
      this.collectFullNotifiedThisPress = false;
      this.collectTimer = 0;
    }

    const collectorBonus = getCollectorRadiusBonus(this.playerState.upgrades);
    const cap = this.playerState.getCapacity();
    this.collectHudState.capacity = cap;

    this.poiManager.queryNearestCollectible(
      charPos,
      POI_INTERACT_RADIUS + collectorBonus,
      elapsed,
      this.poiQuery,
    );

    if (this.poiQuery.found) {
      if (
        this.collectTargetKind !== 'poi' ||
        this.collectTargetPoiId !== this.poiQuery.id
      ) {
        this.collectTargetKind = 'poi';
        this.collectTargetPoiId = this.poiQuery.id;
        this.collectTimer = 0;
      }

      const full = this.playerState.getInventoryCount() >= cap;
      this.collectHudState.available = true;
      this.collectHudState.label = this.poiQuery.label;
      this.collectHudState.kind = this.poiQuery.type;
      this.collectHudState.inventoryFull = full;

      if (full) {
        this.collectHudState.collecting = false;
        this.collectHudState.progress = 0;
        if (collectHeld && !this.collectFullNotifiedThisPress) {
          this.collectFullNotifiedThisPress = true;
          this.callbacks.onHudToast?.({
            text: `Inventário cheio (${cap}/${cap})`,
            tone: 'warn',
          });
        }
        return;
      }

      if (collectHeld && !this.collectCompletedHold) {
        this.collectTimer += dt;
        const progress = Math.min(1, this.collectTimer / POI_COLLECT_DURATION_SEC);
        this.collectHudState.collecting = true;
        this.collectHudState.progress = progress;

        if (this.collectTimer >= POI_COLLECT_DURATION_SEC) {
          this.collectCompletedHold = true;
          this.collectTimer = 0;
          const yielded = this.poiManager.collectPoi(this.poiQuery.id, elapsed);
          if (yielded) {
            this.soundEngine.playCollect(this.poiQuery.type);
            let overflowed = false;
            const parts: string[] = [];

            if (yielded.crystal > 0) {
              const r = this.playerState.addResource('crystal', yielded.crystal);
              if (r.added > 0) parts.push(`+${r.added} Cristal`);
              if (r.overflow > 0) overflowed = true;
            }
            if (yielded.scrap > 0) {
              const r = this.playerState.addResource('scrap', yielded.scrap);
              if (r.added > 0) parts.push(`+${r.added} Sucata`);
              if (r.overflow > 0) overflowed = true;
            }
            if (yielded.relic > 0) {
              const r = this.playerState.addResource('relic', yielded.relic);
              if (r.added > 0) parts.push(`+${r.added} Relíquia`);
              if (r.overflow > 0) overflowed = true;
            }

            if (parts.length > 0) {
              this.callbacks.onHudToast?.({
                text: overflowed
                  ? `${parts.join(' · ')} (Mochila cheia!)`
                  : parts.join(' · '),
                tone: overflowed ? 'warn' : 'success',
              });
            } else if (overflowed) {
              this.callbacks.onHudToast?.({
                text: `Inventário cheio (${cap}/${cap})`,
                tone: 'warn',
              });
            }
            this.hudEmitter.lastTelemetryEmit = -1;
          }
        }
      } else {
        this.collectHudState.collecting = false;
        this.collectHudState.progress = 0;
      }
      return;
    }

    if (this.config.characterCamera === 'first') {
      // 1st-person handheld scanner handles flora & rock targeting with ray aim
      this.resetCollectState();
      return;
    }

    if (
      this.character.activeBody === 'planet' &&
      this.config.flora.enabled &&
      !this.diagnostics.noFlora
    ) {
      this.floraManager.queryNearestHarvestableFlora(
        charPos,
        FLORA_INTERACT_RADIUS + collectorBonus,
        this.floraHarvestQuery,
      );
    } else {
      this.floraHarvestQuery.found = false;
    }

    if (this.floraHarvestQuery.found) {
      if (
        this.collectTargetKind !== 'flora' ||
        this.collectTargetFloraGroupId !== this.floraHarvestQuery.groupId ||
        this.collectTargetFloraMemberIdx !== this.floraHarvestQuery.memberIdx
      ) {
        this.collectTargetKind = 'flora';
        this.collectTargetFloraGroupId = this.floraHarvestQuery.groupId;
        this.collectTargetFloraMemberIdx = this.floraHarvestQuery.memberIdx;
        this.collectTimer = 0;
      }

      const full = this.playerState.getInventoryCount() >= cap;
      this.collectHudState.available = true;
      this.collectHudState.label = `${this.floraHarvestQuery.label} (Fibra)`;
      this.collectHudState.kind = 'flora';
      this.collectHudState.inventoryFull = full;

      if (full) {
        this.collectHudState.collecting = false;
        this.collectHudState.progress = 0;
        if (collectHeld && !this.collectFullNotifiedThisPress) {
          this.collectFullNotifiedThisPress = true;
          this.callbacks.onHudToast?.({
            text: `Inventário cheio (${cap}/${cap})`,
            tone: 'warn',
          });
        }
        return;
      }

      if (collectHeld && !this.collectCompletedHold) {
        this.collectTimer += dt;
        const progress = Math.min(1, this.collectTimer / FLORA_COLLECT_DURATION_SEC);
        this.collectHudState.collecting = true;
        this.collectHudState.progress = progress;

        if (this.collectTimer >= FLORA_COLLECT_DURATION_SEC) {
          this.collectCompletedHold = true;
          this.collectTimer = 0;
          const harvested = this.floraManager.harvestMember(
            this.floraHarvestQuery.groupId,
            this.floraHarvestQuery.memberIdx,
          );
          if (harvested) {
            const r = this.playerState.addResource('fiber', 1);
            this.soundEngine.playCollect('flora');
            if (r.added > 0) {
              this.callbacks.onHudToast?.({
                text: r.isFull
                  ? `+1 Fibra Vegetal (Mochila ${cap}/${cap})`
                  : '+1 Fibra Vegetal',
                tone: r.isFull ? 'warn' : 'success',
              });
            }
            this.hudEmitter.lastTelemetryEmit = -1;
          }
        }
      } else {
        this.collectHudState.collecting = false;
        this.collectHudState.progress = 0;
      }
      return;
    }

    this.resetCollectState();
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.lastViewportW = w;
    this.lastViewportH = h;
    this.cameraRig.setAspect(w, h);
    this.applyEffectivePixelRatio(true);
  }

  private afterDraw(cb: FrameRequestCallback): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(() => cb(performance.now()), 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private formatWorstFrameCulprit(): string {
    return formatWorstFrameCulprit(
      this.pendingTPhysics,
      this.pendingTTerrain,
      this.pendingTFlora,
      this.pendingTParticles,
      this.pendingTCharacter,
      this.pendingTCamHud,
      this.pendingTRender,
      this.pendingProgBefore,
      this.pendingProgAfter,
    );
  }

  private commitPendingDescentFrame(rawDt: number): void {
    this.hasPendingDescentFrame = false;
    this.descentElapsed += rawDt;
    const frameMs = rawDt * 1000;
    this.descentBucketDt += rawDt;
    this.descentBucketFrames += 1;
    this.descentBucketCpuSum += this.pendingCpuMs;
    if (frameMs > 40) {
      this.descentBucketHitches += 1;
    }
    this.descentBucketCallsSum += this.pendingCalls;
    this.descentBucketTrisSum += this.pendingTris;
    this.descentBucketParticlesSum += this.pendingParticles;

    if (this.pendingGroundHover) {
      this.descentGroundElapsed += rawDt;
      this.descentGroundDt += rawDt;
      this.descentGroundFrames += 1;
    }

    if (this.pendingDescentScale < this.descentRunMinScale) {
      this.descentRunMinScale = this.pendingDescentScale;
    }

    if (this.pendingReentry > this.descentBucketMaxReentry) {
      this.descentBucketMaxReentry = this.pendingReentry;
    }
    if (this.pendingGlowActive) {
      this.descentBucketGlowActive = true;
    }
    if (this.pendingBannerActive) {
      this.descentBucketBannerActive = true;
    }
    if (this.pendingParticlesActive) {
      this.descentBucketParticlesActive = true;
    }

    if (frameMs >= this.descentBucketWorstMs) {
      this.descentBucketWorstMs = frameMs;
      const culprit = this.formatWorstFrameCulprit();
      this.descentBucketWorstCulprit = culprit;
      this.descentBucketWorstBreakdown = `fís ${this.pendingTPhysics.toFixed(1)}ms | ter ${this.pendingTTerrain.toFixed(1)}ms | flo ${this.pendingTFlora.toFixed(1)}ms | part ${this.pendingTParticles.toFixed(1)}ms | pers ${this.pendingTCharacter.toFixed(1)}ms | cam ${this.pendingTCamHud.toFixed(1)}ms | ren ${this.pendingTRender.toFixed(1)}ms (prog ${this.pendingProgBefore}->${this.pendingProgAfter})`;
      if (frameMs >= this.descentRunWorstMs) {
        this.descentRunWorstMs = frameMs;
        this.descentRunWorstCulprit = culprit;
      }
    }

    if (this.descentBucketDt >= 0.5) {
      this.flushDescentSample(
        this.pendingAlt,
        this.pendingSpeed,
        this.pendingAtmoPct,
      );
    }

    if (
      !this.descentStallChecked &&
      !this.descentGroundHoverActive &&
      this.descentElapsed >= 3.0
    ) {
      this.descentStallChecked = true;
      const altDrop = this.descentStartAlt - this.pendingAlt;
      if (altDrop < 20) {
        this.finishDescentBenchmark(
          true,
          `Piloto automático não conseguiu descer: altitude ${Math.round(this.pendingAlt)} m, velocidade ${Math.round(this.pendingSpeed)} m/s`,
        );
        return;
      }
    }

    const stepDone =
      (this.descentGroundHoverActive &&
        this.descentGroundElapsed >= DESCENT_GROUND_HOVER_SECONDS &&
        this.descentElapsed >= 10.0) ||
      this.descentElapsed >= 25.0;
    if (stepDone) {
      if (this.descentBucketDt >= 0.15 && this.descentBucketFrames > 0) {
        this.flushDescentSample(
          this.pendingAlt,
          this.pendingSpeed,
          this.pendingAtmoPct,
        );
      }
      const stepDef = DESCENT_BENCHMARK_STEPS[this.descentStepIdx];
      if (!stepDef.isWarmup) {
        this.descentRuns.push(this.buildCurrentDescentRun());
      }
      if (this.descentStepIdx + 1 < DESCENT_BENCHMARK_STEPS.length) {
        this.beginDescentStep(this.descentStepIdx + 1);
      } else {
        this.finishDescentBenchmark(false);
      }
    } else if (
      this.descentLastProgressEmit < 0 ||
      this.descentElapsed - this.descentLastProgressEmit >= 0.25
    ) {
      this.descentLastProgressEmit = this.descentElapsed;
      const stepDef = DESCENT_BENCHMARK_STEPS[this.descentStepIdx];
      const phaseSuffix = this.descentGroundHoverActive ? ' · chão 5s' : '';
      this.callbacks.onBenchmarkProgress?.({
        active: true,
        kind: 'descent',
        stepIndex: this.descentStepIdx,
        totalSteps: DESCENT_BENCHMARK_STEPS.length,
        label: `${stepDef.bannerLabel}${phaseSuffix}`,
        remainingSec: Math.max(0, 18 - this.descentElapsed),
        altitude: this.pendingAlt,
      });
    }
  }

  private framePhysSpeed = 0;
  private framePhysThrustPower = 0;
  private framePhysAtmoRatio = 0;
  private frameIsThrustInput = false;
  private frameTTerrain = 0;
  private frameTPhysics = 0;
  private frameTCharacter = 0;
  private frameTParticles = 0;
  private frameTFlora = 0;
  private frameTFloraOnly = 0;
  private frameTCamHud = 0;
  private frameTRender = 0;
  private frameTPoiUpdate = 0;
  private frameProgBefore = 0;
  private frameProgAfter = 0;

  private tick = (timestamp: number): void => {
    if (this.disposed) return;
    const measureDebug = this.debugEnabled;
    const cpuStart = measureDebug ? performance.now() : 0;

    this.timer.update(timestamp);
    const rawDt = this.timer.getDelta();

    if (this.warmupActive || this.simulationPaused) {
      if (this.simulationPaused) {
        this.renderer.render(this.scene, this.cameraRig.camera);
      }
      if (this.isSoftwareGl) {
        this.frameId = window.setTimeout(() => this.tick(performance.now()), 16);
      } else {
        this.frameId = requestAnimationFrame(this.tick);
      }
      return;
    }

    this.qualityScaler.update(rawDt, document.hidden);
    const validFrameSample =
      Number.isFinite(rawDt) && rawDt > 0 && rawDt < 0.5 && !document.hidden;

    if (validFrameSample && this.descentBenchmarkActive) {
      if (this.stepDescentBenchmarkWaitOrCommit(rawDt)) return;
    }

    if (measureDebug && validFrameSample) {
      this.stepDebugFpsBucket(rawDt);
    }
    const dt = Math.min(rawDt, 0.05);
    const elapsed = this.timer.getElapsed();

    this.frameTTerrain = 0;
    this.frameTPhysics = 0;
    this.frameTCharacter = 0;
    this.frameTParticles = 0;
    this.frameTFlora = 0;
    this.frameTFloraOnly = 0;
    this.frameTCamHud = 0;
    this.frameTPoiUpdate = 0;
    this.hudEmitter.frameTPoiHud = 0;
    this.hudEmitter.frameTAutosave = 0;

    if (measureDebug) {
      this.stationManager.beginCollisionStatsFrame();
    }
    let tMark = measureDebug ? performance.now() : 0;
    this.computeSunDir(elapsed, _sunDir);
    this.planetManager.update(elapsed, _sunDir);
    if (measureDebug) this.frameTTerrain += performance.now() - tMark;

    const isCharMode = this.playerMode === 'character';
    this.updatePhysicsAndCharacter(dt, elapsed, isCharMode, measureDebug);

    const focusPos = this.titleScreenActive
      ? this.physics.shipRoot.position
      : this.playerMode === 'character'
        ? this.character.root.position
        : this.physics.shipRoot.position;

    this.updateAudioAndParticles(dt, elapsed, focusPos, isCharMode, measureDebug);
    this.updateShipFx(dt);
    this.updateWorldSystems(dt, elapsed, focusPos, isCharMode, measureDebug);
    this.updateLightingAndCamera(dt, elapsed, focusPos, measureDebug);
    this.updateFirstPersonScanner(dt, elapsed, isCharMode);
    this.updateHorizonAndCulling(dt, elapsed, focusPos, measureDebug);

    if (measureDebug) {
      this.updateDebugColliders(elapsed, focusPos);
    }

    this.updateDescentScale(dt);
    this.applyEffectivePixelRatio();

    this.frameProgBefore = this.renderer.info.programs
      ? this.renderer.info.programs.length
      : 0;
    tMark = measureDebug ? performance.now() : 0;
    this.renderer.render(this.scene, this.cameraRig.camera);
    this.frameTRender = measureDebug ? performance.now() - tMark : 0;
    this.frameProgAfter = this.renderer.info.programs
      ? this.renderer.info.programs.length
      : 0;

    tMark = measureDebug ? performance.now() : 0;
    if (!this.titleScreenActive) {
      this.updateHudFrame(dt, elapsed, focusPos, measureDebug);
    }

    if (measureDebug) {
      this.stationManager.endCollisionStatsFrame(rawDt);
      this.frameTCamHud += performance.now() - tMark;
    }

    const cpuMs = measureDebug ? performance.now() - cpuStart : 0;
    this.recordFrameStatsAndBenchmarks(rawDt, validFrameSample, cpuMs);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private stepDescentBenchmarkWaitOrCommit(rawDt: number): boolean {
    if (this.descentPhase === 'wait') {
      this.descentWaitElapsed += rawDt;
      if (this.descentWaitElapsed >= DESCENT_ORBIT_WAIT_SECONDS) {
        this.descentPhase = 'descent';
        this.resetDescentRunAccumulators();
        const stepDef = DESCENT_BENCHMARK_STEPS[this.descentStepIdx];
        if (stepDef.key === 'autoQuality') {
          this.qualityScaler.setEnabledSilent(true);
          this.qualityScaler.prepareForAutoBenchmark();
          this.scalerPausedByBenchmark = false;
          this.syncQualityScalerPause();
        }
        this.snapshotDescentStartGraphicsState();
        this.callbacks.onBenchmarkProgress?.({
          active: true,
          kind: 'descent',
          stepIndex: this.descentStepIdx,
          totalSteps: DESCENT_BENCHMARK_STEPS.length,
          label: stepDef.bannerLabel,
          remainingSec: 16,
          altitude: this.physics.shipAltitude,
        });
      } else if (
        this.descentLastProgressEmit < 0 ||
        this.descentWaitElapsed - this.descentLastProgressEmit >= 0.25
      ) {
        this.descentLastProgressEmit = this.descentWaitElapsed;
        const stepDef = DESCENT_BENCHMARK_STEPS[this.descentStepIdx];
        this.callbacks.onBenchmarkProgress?.({
          active: true,
          kind: 'descent',
          stepIndex: this.descentStepIdx,
          totalSteps: DESCENT_BENCHMARK_STEPS.length,
          label: `${stepDef.bannerLabel} (órbita ${(DESCENT_ORBIT_WAIT_SECONDS - this.descentWaitElapsed).toFixed(1)}s)`,
          remainingSec: 18 - this.descentWaitElapsed,
          altitude: this.descentStartAlt,
        });
      }
      return false;
    }
    if (this.hasPendingDescentFrame) {
      // Commit previous frame now that its exact wall-clock rawDt is known
      this.commitPendingDescentFrame(rawDt);
      if (this.disposed) return true;
    }
    return false;
  }

  private stepDebugFpsBucket(rawDt: number): void {
    this.fpsBucketElapsed += rawDt;
    this.fpsBucketFrames += 1;
    if (this.fpsBucketElapsed >= 1.0) {
      const bucketFps = this.fpsBucketFrames / this.fpsBucketElapsed;
      this.fpsHistory1s[this.fpsHistoryIdx] = bucketFps;
      this.fpsHistoryIdx = (this.fpsHistoryIdx + 1) % 10;
      if (this.fpsHistoryCount < 10) {
        this.fpsHistoryCount++;
      }
      this.fpsBucketElapsed = 0;
      this.fpsBucketFrames = 0;
    }
  }

  private updatePhysicsAndCharacter(
    dt: number,
    elapsed: number,
    isCharMode: boolean,
    measureDebug: boolean,
  ): void {
    this.framePhysSpeed = this.physics.velocity.length();
    this.framePhysThrustPower = 0;
    this.framePhysAtmoRatio = this.physics.atmospherePct / 100;
    this.frameIsThrustInput = false;

    if (this.titleScreenActive) {
      this.wantsFire = false;
      this.isThrusting = false;
      this.isBoosting = false;
      this.frameIsThrustInput = false;
      this.framePhysSpeed = 0;
      this.framePhysThrustPower = 0;
      return;
    }
    if (this.benchmarkActive) {
      this.wantsFire = false;
      this.isThrusting = false;
      this.isBoosting = false;
      this.frameIsThrustInput = false;
      return;
    }
    if (this.descentBenchmarkActive && this.descentPhase === 'wait') {
      // Hold ship stationary at exact initial orbit pose while rendering 2s settle frames
      const tMark = measureDebug ? performance.now() : 0;
      this.physics.prepareDescentState(
        this.descentOrbitPos,
        this.descentOrbitQuat,
        this.descentStartAlt,
        this.config.planet.atmosphereHeight,
      );
      const physOut = this.physics.step(dt, elapsed, {
        inputs: IDLE_FLIGHT_INPUTS,
        ship: this.config.ship,
        planet: this.config.planet,
        planetManager: this.planetManager,
        beaconPos: this.beaconController.position,
        targetLocked: false,
        shadowMapEnabled: this.renderer.shadowMap.enabled,
        landingHooks: this.landingHooks,
        floraManager: this.floraManager,
        floraEnabled: this.config.flora.enabled,
        cameraMode:
          this.config.cameraMode === 'orbit' ? 'chase' : this.config.cameraMode,
        disableHorizonLeveling: true,
        autopilotMaxSpeed: 0,
      });
      this.physics.prepareDescentState(
        this.descentOrbitPos,
        this.descentOrbitQuat,
        this.descentStartAlt,
        this.config.planet.atmosphereHeight,
      );
      if (measureDebug) this.frameTPhysics += performance.now() - tMark;
      this.framePhysSpeed = 0;
      this.framePhysThrustPower = 0;
      this.framePhysAtmoRatio = physOut.atmoRatio;
      this.wantsFire = false;
      this.isThrusting = false;
      this.isBoosting = false;
      this.frameIsThrustInput = false;
      return;
    }

    let tMark = measureDebug ? performance.now() : 0;
    let shipInputs: FlightInputSample;
    if (this.descentBenchmarkActive) {
      this.applyDescentAutopilotInputs();
      shipInputs = AUTOPILOT_INPUTS;
    } else {
      shipInputs = isCharMode
        ? IDLE_FLIGHT_INPUTS
        : this.inputController.sampleFlightInputs(
            this.config.ship.invertPitch,
          );
    }
    const landingControlled = this.physics.landing.isControlling;
    this.syncLockedTarget(isCharMode, landingControlled);

    const physOut = this.physics.step(dt, elapsed, {
      inputs: shipInputs,
      ship: this.config.ship,
      planet: this.config.planet,
      planetManager: this.planetManager,
      stationManager: this.stationManager,
      upgrades: this.playerState.upgrades,
      beaconPos: this.beaconController.position,
      lockTargetPos:
        this.targetLocked && this.lockedTargetKind !== 'none'
          ? this.lockedTargetPos
          : undefined,
      targetLocked:
        isCharMode || landingControlled || this.descentBenchmarkActive
          ? false
          : this.targetLocked && this.lockedTargetKind !== 'none',
      shadowMapEnabled: this.renderer.shadowMap.enabled,
      landingHooks: this.landingHooks,
      floraManager: this.floraManager,
      floraEnabled: this.config.flora.enabled,
      cameraMode: isCharMode
        ? 'chase'
        : this.descentBenchmarkActive && this.config.cameraMode === 'orbit'
          ? 'chase'
          : this.config.cameraMode,
      disableHorizonLeveling:
        this.descentBenchmarkActive && !this.descentGroundHoverActive,
      autopilotMaxSpeed: this.descentBenchmarkActive
        ? this.descentAutopilotMaxSpeed
        : undefined,
      reserveMode: this.descentBenchmarkActive
        ? false
        : this.playerState.isReserveMode(),
      fuelRatio: this.descentBenchmarkActive
        ? 1
        : this.playerState.fuel / Math.max(1, this.playerState.getMaxFuel()),
      hullRatio: this.playerState.hull / MAX_HULL,
    });
    this.syncLandingClearing();

    if (!this.descentBenchmarkActive) {
      if (!landingControlled && !isCharMode) {
        const prevFuel = this.playerState.fuel;
        const turboDurationMult = getTurboDurationMultiplier(
          this.playerState.upgrades,
        );
        this.playerState.consumeFuel(
          dt,
          shipInputs.isThrusting,
          physOut.isBoosting,
          turboDurationMult,
        );
        if (this.playerState.fuel > 0.001) {
          this.reserveToastShown = false;
        } else if (prevFuel > 0 && !this.reserveToastShown) {
          this.reserveToastShown = true;
          this.callbacks.onHudToast?.({
            text: 'Combustível do turbo esgotado',
            tone: 'warn',
          });
          this.hudEmitter.lastTelemetryEmit = -1;
        }
      }

      if (physOut.impactDamage > 0) {
        this.cameraRig.triggerImpactShake(physOut.impactSeverity);
        this.soundEngine.playImpact(physOut.impactSeverity);
        this.spawnImpactFx();
        const dmgRes = this.playerState.applyHullDamage(physOut.impactDamage);
        if (dmgRes.failed) {
          this.handleHullFailureFlow();
        } else {
          this.callbacks.onHudToast?.({
            text: `Impacto no casco (-${Math.round(physOut.impactDamage)}%)`,
            tone: 'warn',
          });
          this.hudEmitter.lastTelemetryEmit = -1;
        }
      }
      this.emitFuelHullIfChanged();
    }

    if (
      this.descentBenchmarkActive &&
      this.descentPhase === 'descent' &&
      !this.descentGroundHoverActive &&
      this.descentBraking &&
      this.physics.shipAltitude <= 10.5
    ) {
      this.descentGroundHoverActive = true;
      this.descentGroundElapsed = 0;
      this.descentGroundDt = 0;
      this.descentGroundFrames = 0;
    }

    if (this.descentBenchmarkActive && this.descentGroundHoverActive) {
      _localUp.copy(this.physics.shipRoot.position).normalize();
      const hoverSurfR = this.planetManager.getRenderedSurfaceRadiusAt(
        _localUp.x,
        _localUp.y,
        _localUp.z,
      );
      this.physics.shipRoot.position
        .copy(_localUp)
        .multiplyScalar(hoverSurfR + 10.0);
      this.physics.velocity.set(0, 0, 0);
      this.physics.shipAltitude = 10.0;
      this.physics.reentryIntensity = 0;
      physOut.speed = 0;
    }
    if (measureDebug) this.frameTPhysics += performance.now() - tMark;

    this.framePhysSpeed = physOut.speed;
    this.framePhysThrustPower = physOut.thrustPower;
    this.framePhysAtmoRatio = physOut.atmoRatio;
    this.wantsFire =
      isCharMode || landingControlled || this.descentBenchmarkActive
        ? false
        : shipInputs.wantsFire;
    this.isThrusting =
      isCharMode || landingControlled ? false : shipInputs.isThrusting;
    this.isBoosting =
      isCharMode || landingControlled ? false : physOut.isBoosting;
    this.frameIsThrustInput =
      isCharMode || landingControlled ? false : shipInputs.thrust > 0.05;

    if (this.playerMode === 'character' && !this.descentBenchmarkActive) {
      tMark = measureDebug ? performance.now() : 0;
      const charInputs = this.inputController.sampleCharacterInputs();
      _shipWorldQuat
        .copy(this.physics.shipQuat)
        .multiply(this.shipModel.group.quaternion);
      this.character.step(dt, elapsed, {
        inputs: charInputs,
        cameraMode: this.config.characterCamera,
        planet: this.config.planet,
        planetManager: this.planetManager,
        stationManager: this.stationManager,
        floraManager: this.floraManager,
        floraEnabled: this.config.flora.enabled,
        shipPos: this.physics.shipRoot.position,
        shipQuat: _shipWorldQuat,
        shipColliders: this.shipModel.colliders,
        shipGearActive: this.physics.landing.gearT > 0.2,
      });
      this.charCollectHeldThisFrame = charInputs.collectHeld;
      this.canBoardShip =
        this.physics.landing.state === 'landed' &&
        this.computeDistanceToShipHull(
          this.character.root.position,
          _shipWorldQuat,
        ) <= BOARD_SHIP_MAX_DIST;
      this.updateOnFootCollection(dt, elapsed, charInputs.collectHeld);
      if (measureDebug) this.frameTCharacter += performance.now() - tMark;
    } else {
      this.canBoardShip = false;
      this.charCollectHeldThisFrame = false;
      this.nearStationInteract = false;
      if (this.prevStationPromptVisible) {
        this.prevStationPromptVisible = false;
        this.stationPromptOut.visible = false;
        this.callbacks.onStationPromptFrame?.(this.stationPromptOut);
      }
      this.prevCollectHeld = false;
      this.resetCollectState();
    }
  }

  private updateFirstPersonScanner(
    dt: number,
    elapsed: number,
    isCharMode: boolean,
  ): void {
    const active =
      isCharMode &&
      this.config.characterCamera === 'first' &&
      !this.titleScreenActive &&
      !this.benchmarkActive &&
      !this.descentBenchmarkActive &&
      !this.nearStationInteract;

    if (!active) {
      this.scannerTool.update(dt, elapsed, false, this.scannerMode, 0, false, 0, 0, 0);
      this.scannerTimer = 0;
      this.scannerTargetGroupId = -1;
      this.scannerTargetMemberIdx = -1;
      if (this.scannerHadVisible) {
        this.scannerHudState.visible = false;
        this.scannerHudState.hasTarget = false;
        this.scannerHudState.active = false;
        this.scannerHudState.progress = 0;
        this.callbacks.onScannerHudFrame?.(this.scannerHudState);
        this.scannerHadVisible = false;
      }
      return;
    }

    const cam = this.cameraRig.camera;
    cam.updateMatrixWorld(false);
    this._scanOrigin.copy(cam.position);
    cam.getWorldDirection(this._scanDir).normalize();

    const collectorBonus = getCollectorRadiusBonus(this.playerState.upgrades);
    const maxDist =
      this.scannerMode === 'scan'
        ? 24 + collectorBonus * 4
        : 15 + collectorBonus * 2.5;

    if (
      this.character.activeBody === 'planet' &&
      this.config.flora.enabled &&
      !this.diagnostics.noFlora
    ) {
      this.floraManager.queryAimTarget(
        this._scanOrigin,
        this._scanDir,
        maxDist,
        this.floraScanQuery,
      );
    } else {
      this.floraScanQuery.found = false;
    }

    const held = this.charCollectHeldThisFrame;
    if (!held) {
      this.scannerCompletedHold = false;
      this.scannerFullNotifiedThisPress = false;
      this.scannerTimer = 0;
    }

    const hud = this.scannerHudState;
    hud.visible = true;
    hud.mode = this.scannerMode;
    hud.active = false;
    hud.progress = 0;
    hud.inventoryFull = false;

    let beamActive = false;
    let hitX = 0;
    let hitY = 0;
    let hitZ = 0;

    if (this.floraScanQuery.found) {
      const q = this.floraScanQuery;
      const meta = FLORA_SPECIES_META[q.species];
      const alreadyScanned = this.playerState.hasScannedSpecies(q.species);
      const cap = this.playerState.getCapacity();
      const invFull =
        this.scannerMode === 'mine' &&
        this.playerState.getInventoryCount() >= cap;

      if (
        this.scannerTargetGroupId !== q.groupId ||
        this.scannerTargetMemberIdx !== q.memberIdx
      ) {
        this.scannerTargetGroupId = q.groupId;
        this.scannerTargetMemberIdx = q.memberIdx;
        this.scannerTimer = 0;
      }

      hud.hasTarget = true;
      hud.targetLabel = meta.label;
      hud.targetCategory = meta.category;
      hud.alreadyScanned = alreadyScanned;
      hud.scanReward = meta.scanReward;
      hud.harvestResourceLabel = meta.harvestResourceLabel;
      hud.distance = q.distance;
      hud.inventoryFull = invFull;
      hitX = q.hitX;
      hitY = q.hitY;
      hitZ = q.hitZ;

      if (this.scannerMode === 'scan') {
        if (held && !this.scannerCompletedHold) {
          this.scannerTimer += dt;
          const prog = Math.min(1, this.scannerTimer / meta.scanDuration);
          hud.active = true;
          hud.progress = prog;
          beamActive = true;
          if (this.scannerTimer >= meta.scanDuration) {
            this.scannerCompletedHold = true;
            this.scannerTimer = 0;
            const isNew = this.playerState.recordScannedSpecies(q.species);
            this.soundEngine.playCollect('flora');
            if (isNew) {
              this.playerState.addCredits(meta.scanReward);
              const total = this.playerState.getScannedSpeciesCount();
              this.callbacks.onHudToast?.({
                text: `Catalogado: ${meta.label} (+${meta.scanReward} cr · ${total}/${SPECIES_LIST.length})`,
                tone: 'success',
              });
              this.hudEmitter.lastTelemetryEmit = -1;
            } else {
              this.callbacks.onHudToast?.({
                text: `${meta.label} já catalogado`,
                tone: 'info',
                durationMs: 1600,
              });
            }
          }
        }
      } else {
        // Mine / Collect mode
        if (invFull) {
          if (held && !this.scannerFullNotifiedThisPress) {
            this.scannerFullNotifiedThisPress = true;
            this.callbacks.onHudToast?.({
              text: `Inventário cheio (${cap}/${cap})`,
              tone: 'warn',
            });
          }
        } else if (held && !this.scannerCompletedHold) {
          this.scannerTimer += dt;
          const prog = Math.min(1, this.scannerTimer / meta.harvestDuration);
          hud.active = true;
          hud.progress = prog;
          beamActive = true;
          if (this.scannerTimer >= meta.harvestDuration) {
            this.scannerCompletedHold = true;
            this.scannerTimer = 0;
            const harvested = this.floraManager.harvestMember(
              q.groupId,
              q.memberIdx,
            );
            if (harvested) {
              const res = this.playerState.addResource(
                meta.harvestResource,
                meta.harvestYield,
              );
              this.soundEngine.playCollect(
                meta.harvestResource === 'scrap' ? 'wreck' : 'flora',
              );
              const parts: string[] = [];
              if (res.added > 0) {
                parts.push(`+${res.added} ${meta.harvestResourceLabel}`);
              }
              let overflowed = res.overflow > 0;
              // Deterministic bonus crystal on every 3rd mined rock
              if (
                q.species === 'rock' &&
                (q.groupId + q.memberIdx) % 3 === 0
              ) {
                const cRes = this.playerState.addResource('crystal', 1);
                if (cRes.added > 0) parts.push(`+${cRes.added} Cristal`);
                if (cRes.overflow > 0) overflowed = true;
              }
              if (parts.length > 0) {
                this.callbacks.onHudToast?.({
                  text: overflowed
                    ? `${parts.join(' · ')} (Mochila cheia!)`
                    : parts.join(' · '),
                  tone: overflowed ? 'warn' : 'success',
                });
              }
              this.hudEmitter.lastTelemetryEmit = -1;
            }
          }
        }
      }
    } else {
      hud.hasTarget = false;
      hud.targetLabel = '';
      hud.targetCategory = '';
      hud.distance = 0;
      this.scannerTargetGroupId = -1;
      this.scannerTargetMemberIdx = -1;
      this.scannerTimer = 0;
    }

    const moveSpeed = Math.hypot(
      this.character.velocity.x,
      this.character.velocity.z,
    );
    this.scannerTool.update(
      dt,
      elapsed,
      true,
      this.scannerMode,
      moveSpeed,
      beamActive,
      hitX,
      hitY,
      hitZ,
    );
    this.callbacks.onScannerHudFrame?.(hud);
    this.scannerHadVisible = true;
  }

  private updateAudioAndParticles(
    dt: number,
    elapsed: number,
    focusPos: THREE.Vector3,
    isCharMode: boolean,
    measureDebug: boolean,
  ): void {
    _wreckSmokeSources.count =
      this.descentBenchmarkActive || this.titleScreenActive
        ? 0
        : this.poiManager.fillNearbyWreckSmokeSources(
            focusPos,
            elapsed,
            150,
            _wreckSmokeCoords,
            _wreckSmokeNormals,
            _wreckSmokeIds,
            4,
          );

    const tMark = measureDebug ? performance.now() : 0;
    this.soundEngine.updateAtmosphereEntry(
      this.titleScreenActive ? 0 : this.physics.reentryIntensity,
    );
    this.updateAmbienceSound(focusPos);
    if (this.titleScreenActive) {
      this.soundEngine.updateThrusters(0, false, false);
    } else if (isCharMode) {
      this.soundEngine.updateThrusters(
        this.character.jetpackEnabled ? this.character.jetpackThrust : 0,
        false,
        true,
      );
    } else {
      this.soundEngine.updateThrusters(
        this.frameIsThrustInput || this.isBoosting
          ? this.framePhysThrustPower
          : 0,
        this.isBoosting,
        false,
      );
    }
    this.particleSystem.update(dt, {
      shipPos: this.physics.shipRoot.position,
      shipQuat: this.physics.shipQuat,
      shipVisualQuat: this.shipModel.group.quaternion,
      shipVelocity: this.physics.velocity,
      isThrusting: this.frameIsThrustInput,
      isBoosting: this.isBoosting,
      thrustPower: this.framePhysThrustPower,
      atmoRatio: this.framePhysAtmoRatio,
      speed: this.framePhysSpeed,
      reentryIntensity: this.titleScreenActive
        ? 0
        : this.physics.reentryIntensity,
      particleRatio: this.particleRatio,
      disableReentryParticles: this.diagnostics.noReentryParticles,
      wreckSmoke: _wreckSmokeSources,
    });
    if (measureDebug) this.frameTParticles += performance.now() - tMark;
  }

  /** Cor da poeira conforme o solo (bioma do planeta ou deck da estação). */
  private dustColorAt(pos: THREE.Vector3): THREE.Color {
    if (this.stationManager.isNearStation(pos, 30)) {
      return this.dustColor.copy(DUST_COLOR_STATION);
    }
    const planet = this.config.planet;
    const r = pos.length();
    if (r < 0.001 || Math.abs(r - planet.planetRadius) > planet.maxHeight + 60) {
      return this.dustColor.copy(DUST_COLOR_DEFAULT);
    }
    sampleBiome(
      pos.x / r,
      pos.y / r,
      pos.z / r,
      (r - planet.planetRadius) / Math.max(planet.maxHeight, 0.001),
      planet.seaLevel,
      this.dustBiome,
    );
    switch (this.dustBiome.biome) {
      case 'ice':
        return this.dustColor.set(0xeaf3ff);
      case 'desert':
      case 'beach':
        return this.dustColor.set(0xdcc08e);
      case 'forest':
      case 'grassland':
      case 'taiga':
        return this.dustColor.set(0x887f5a);
      case 'mountain':
      case 'tundra':
        return this.dustColor.set(0x9aa0a6);
      default:
        return this.dustColor.copy(DUST_COLOR_DEFAULT);
    }
  }

  /** Poeira dos propulsores, fumaça e faíscas do casco danificado. */
  private updateShipFx(dt: number): void {
    if (this.diagnostics.noDustFx) return;
    this.dustFx.update(dt);
    if (this.titleScreenActive || this.descentBenchmarkActive) return;
    const phys = this.physics;
    const shipPos = phys.shipRoot.position;

    // Poeira levantada pelos propulsores perto do chão (planeta)
    if (
      this.playerMode === 'ship' &&
      this.isThrusting &&
      phys.landing.state === 'flying' &&
      phys.shipAltitude < 18 &&
      phys.shipAltitude > 1 &&
      !this.stationManager.isNearStation(shipPos, 60)
    ) {
      this.kickAccum += dt;
      if (this.kickAccum >= 0.07) {
        this.kickAccum = 0;
        _fxNormal.copy(shipPos).normalize();
        _fxGround.copy(shipPos).addScaledVector(_fxNormal, -phys.shipAltitude);
        this.dustFx.spawnThrusterKick(
          _fxGround,
          _fxNormal,
          this.dustColorAt(_fxGround),
          1 - phys.shipAltitude / 18,
        );
      }
    } else {
      this.kickAccum = 0;
    }

    // Dano visível: fumaça (casco < 60%) e faíscas (casco < 30%)
    const hull = this.playerState.hull;
    if (hull < 60) {
      const severity = Math.min(1, (60 - hull) / 50);
      this.smokeAccum += dt;
      const interval = 0.32 - severity * 0.24;
      if (this.smokeAccum >= interval) {
        this.smokeAccum = 0;
        _fxUp.set(0, 1, 0).applyQuaternion(phys.shipQuat);
        _fxRight.set(1, 0, 0).applyQuaternion(phys.shipQuat);
        _fxFwd.set(0, 0, -1).applyQuaternion(phys.shipQuat);
        _fxPos
          .copy(shipPos)
          .addScaledVector(_fxUp, 0.5)
          .addScaledVector(_fxRight, (Math.random() - 0.5) * 1.2)
          .addScaledVector(_fxFwd, -0.2 - Math.random() * 0.5);
        this.dustFx.spawnSmoke(_fxPos, _fxUp, severity);
      }
      if (hull < 30) {
        this.sparkAccum += dt;
        if (this.sparkAccum >= 1.4 - severity * 0.7) {
          this.sparkAccum = -Math.random() * 0.6;
          _fxRight.set(1, 0, 0).applyQuaternion(phys.shipQuat);
          _fxPos
            .copy(shipPos)
            .addScaledVector(_fxRight, (Math.random() - 0.5) * 1.6);
          this.dustFx.spawnSparks(_fxPos, 5);
        }
      }
    }
  }

  /** Faíscas e estilhaços num impacto no casco. */
  private spawnImpactFx(): void {
    this.dustFx.spawnSparks(this.physics.shipRoot.position, 10);
  }

  /** Zumbido da estação. */
  private updateAmbienceSound(focusPos: THREE.Vector3): void {
    if (this.titleScreenActive) {
      this.soundEngine.updateAmbience(0);
      return;
    }
    const inStation = this.stationManager.isInsideGravityZone(focusPos);
    const nearStation = inStation || this.stationManager.isNearStation(focusPos, 60);
    this.soundEngine.updateAmbience(inStation ? 1 : nearStation ? 0.35 : 0);
  }

  private updateWorldSystems(
    dt: number,
    elapsed: number,
    focusPos: THREE.Vector3,
    isCharMode: boolean,
    measureDebug: boolean,
  ): void {
    // Global rotating Sun DirectionalLight anchored around focusPos for crisp shadows & planetary/lunar day-night cycle
    this.keyLight.position.copy(focusPos).addScaledVector(_sunDir, 320);
    this.keyLight.target.position.copy(focusPos);

    const focusAlt =
      this.titleScreenActive || this.playerMode !== 'character'
        ? this.physics.shipAltitude
        : this.character.altitude;

    const isLandingOrLanded =
      this.titleScreenActive ||
      this.playerMode === 'character' ||
      this.physics.landing.state !== 'flying';

    const measureFlora = measureDebug || this.benchmarkActive;
    const tMark = measureFlora ? performance.now() : 0;
    this.floraManager.update(
      dt,
      focusPos,
      focusAlt,
      this.planetManager,
      this.config.planet,
      this.config.flora,
      {
        floraDensityRatio: this.floraDensityRatio,
        floraViewRatio: this.floraViewRatio,
        qualityLevel: this.qualityScaler.getLevel(),
      },
      _sunDir,
      this.cameraRig.camera,
      isLandingOrLanded,
      !this.titleScreenActive && this.playerMode === 'ship'
        ? this.physics.velocity
        : undefined,
    );
    if (measureFlora) {
      const floraMs = performance.now() - tMark;
      this.frameTFloraOnly = floraMs;
      if (measureDebug) this.frameTFlora += floraMs;
    }

    const tPoiStart = measureDebug ? performance.now() : 0;
    this.poiManager.update(
      elapsed,
      focusPos,
      this.planetManager,
      this.config.planet,
    );
    this.stationManager.update(
      dt,
      elapsed,
      focusPos,
      !this.titleScreenActive && isCharMode ? this.character.root.position : null,
      this.cameraRig.camera.position,
      (opening) => this.soundEngine.playStationDoor(opening),
    );
    if (
      !this.titleScreenActive &&
      !this.benchmarkActive &&
      !this.descentBenchmarkActive &&
      this.stationManager.isInsideGravityZone(focusPos) &&
      this.playerState.markStationDiscovered()
    ) {
      this.callbacks.onHudToast?.({
        text: 'Estação Aetheris-9: comércio e despacho abertos',
        tone: 'info',
      });
    }
    this.frameTPoiUpdate = measureDebug ? performance.now() - tPoiStart : 0;
    if (measureDebug) this.frameTFlora += this.frameTPoiUpdate;

    if (
      !this.titleScreenActive &&
      !this.benchmarkActive &&
      !this.descentBenchmarkActive &&
      focusPos.distanceTo(this.beaconController.position) <
        (this.playerMode === 'character' ? 5.5 : 8.5)
    ) {
      this.handleBeaconCaptured();
    }

    if (
      !this.titleScreenActive &&
      !this.benchmarkActive &&
      !this.descentBenchmarkActive
    ) {
      const stationCenter = this.stationManager.getStationState().center;
      const playerInShip =
        !isCharMode && this.physics.landing.state === 'flying';

      this.threatManager.update(dt, elapsed, {
        active: true,
        playerInShip,
        playerPos: this.physics.shipRoot.position,
        stationCenter,
        planetManager: this.planetManager,
        onPlayerHit: this.boundOnDroneHitPlayer,
      });

      this.weaponsSystem.update(dt, {
        wantsFire: this.wantsFire,
        targetLocked:
          isCharMode || this.physics.landing.isControlling
            ? false
            : this.targetLocked &&
              (this.lockedTargetKind === 'drone' ||
                this.lockedTargetKind === 'beacon'),
        cameraMode: this.config.cameraMode,
        camera: this.cameraRig.camera,
        shipPos: this.physics.shipRoot.position,
        shipQuat: this.physics.shipQuat,
        shipVelocityLen: this.framePhysSpeed,
        beaconPos: this.beaconController.position,
        lockTargetPos:
          this.targetLocked &&
          (this.lockedTargetKind === 'drone' ||
            this.lockedTargetKind === 'beacon')
            ? this.lockedTargetPos
            : undefined,
        planetManager: this.planetManager,
        onBeaconHit: this.boundOnBeaconHit,
        onHitmarker: this.callbacks.onHitmarker,
        checkDroneHit: this.boundCheckDroneHit,
        onDroneDestroyed: this.boundOnDroneDestroyed,
      });

      this.beaconController.update(elapsed, dt, this.planetManager);
    } else {
      this.threatManager.update(dt, elapsed, {
        active: false,
        playerInShip: false,
        playerPos: this.physics.shipRoot.position,
        stationCenter: this.stationManager.getStationState().center,
        planetManager: this.planetManager,
        onPlayerHit: this.boundOnDroneHitPlayer,
      });
    }
  }

  private readonly boundOnBeaconHit = (): void => {
    this.handleBeaconCaptured();
  };

  private readonly boundCheckDroneHit = (
    prevPos: THREE.Vector3,
    currPos: THREE.Vector3,
    hitPosOut: THREE.Vector3,
  ): 'none' | 'hit' | 'destroyed' => {
    return this.threatManager.checkPlayerBoltHit(prevPos, currPos, hitPosOut);
  };

  private readonly boundOnDroneDestroyed = (): void => {
    this.soundEngine.playImpact(0.75);
    this.playerState.addCredits(DRONE_REWARD_CREDITS);
    const scrapRes = this.playerState.addResource('scrap', 1);
    const text =
      scrapRes.added > 0
        ? `Drone destruído · +${DRONE_REWARD_CREDITS} cr, +1 Sucata`
        : `Drone destruído · +${DRONE_REWARD_CREDITS} cr (mochila cheia)`;
    this.callbacks.onHudToast?.({
      text,
      tone: 'success',
    });
    this.hudEmitter.lastTelemetryEmit = -1;
  };

  private readonly boundOnDroneHitPlayer = (damage: number): void => {
    if (
      this.titleScreenActive ||
      this.benchmarkActive ||
      this.descentBenchmarkActive
    ) {
      return;
    }
    this.cameraRig.triggerImpactShake(0.45);
    this.soundEngine.playImpact(0.5);
    this.spawnImpactFx();
    const dmgRes = this.playerState.applyHullDamage(damage);
    if (dmgRes.failed) {
      this.handleHullFailureFlow();
    } else {
      this.callbacks.onHudToast?.({
        text: `Ataque de drone (-${Math.round(damage)}%)`,
        tone: 'warn',
      });
      this.hudEmitter.lastTelemetryEmit = -1;
    }
    this.emitFuelHullIfChanged();
  };

  private syncEnvInput(
    dt: number,
    elapsed: number,
    focusPos: THREE.Vector3,
  ): FlightEnvironmentFrameInput {
    this.envInput.dt = dt;
    this.envInput.elapsed = elapsed;
    this.envInput.focusPos = focusPos;
    this.envInput.config = this.config;
    this.envInput.diagnostics = this.diagnostics;
    this.envInput.playerMode = this.playerMode;
    this.envInput.titleScreenActive = this.titleScreenActive;
    this.envInput.benchmarkActive = this.benchmarkActive;
    this.envInput.descentBenchmarkActive = this.descentBenchmarkActive;
    this.envInput.physSpeed = this.framePhysSpeed;
    return this.envInput;
  }

  private syncHudCtx(): FlightHudContext {
    this.hudCtx.config = this.config;
    this.hudCtx.diagnostics = this.diagnostics;
    this.hudCtx.viewportW = this.lastViewportW;
    this.hudCtx.viewportH = this.lastViewportH;
    this.hudCtx.playerMode = this.playerMode;
    this.hudCtx.titleScreenActive = this.titleScreenActive;
    this.hudCtx.benchmarkActive = this.benchmarkActive;
    this.hudCtx.descentBenchmarkActive = this.descentBenchmarkActive;
    this.hudCtx.settingsPanelOpen = this.settingsPanelOpen;
    this.hudCtx.isThrusting = this.isThrusting;
    this.hudCtx.isBoosting = this.isBoosting;
    this.hudCtx.targetLocked = this.targetLocked;
    this.hudCtx.lockedTargetKind = this.lockedTargetKind;
    this.hudCtx.waypointsCaptured = this.waypointsCaptured;
    this.hudCtx.avgFpsDt = this.avgFpsDt;
    this.hudCtx.avgCpuMs = this.avgCpuMs;
    this.hudCtx.fpsHistoryCount = this.fpsHistoryCount;
    this.hudCtx.framePhysSpeed = this.framePhysSpeed;
    this.hudCtx.canBoardShip = this.canBoardShip;
    this.hudCtx.nearStationInteract = this.nearStationInteract;
    this.hudCtx.stationInteractKiosk = this.stationInteractKiosk;
    this.hudCtx.stationInteractLabel = this.stationInteractLabel;
    return this.hudCtx;
  }

  private updateLightingAndCamera(
    dt: number,
    elapsed: number,
    focusPos: THREE.Vector3,
    measureDebug: boolean,
  ): void {
    const tMark = measureDebug ? performance.now() : 0;
    this.environment.updateLightingAndCamera(
      this.envDeps,
      this.syncEnvInput(dt, elapsed, focusPos),
    );
    if (measureDebug) this.frameTCamHud += performance.now() - tMark;
  }

  private updateHorizonAndCulling(
    dt: number,
    elapsed: number,
    focusPos: THREE.Vector3,
    measureDebug: boolean,
  ): void {
    const tMark = measureDebug ? performance.now() : 0;
    this.environment.updateHorizonAndCulling(
      this.envDeps,
      this.syncEnvInput(dt, elapsed, focusPos),
    );
    if (measureDebug) this.frameTTerrain += performance.now() - tMark;
  }

  private updateDebugColliders(elapsed: number, focusPos: THREE.Vector3): void {
    this.debugAudit.update(
      this.scene,
      elapsed,
      focusPos,
      this.diagnostics.showColliders,
      this.shipModel.group.quaternion,
      this.physics.landing.gearT,
      this.config.flora.enabled && !this.diagnostics.noFlora
        ? (pos, out) => this.floraManager.queryTrees(pos, out)
        : null,
    );
  }

  private updateHudFrame(
    dt: number,
    elapsed: number,
    focusPos: THREE.Vector3,
    measureDebug: boolean,
  ): void {
    this.hudEmitter.updateHudFrame(
      this.syncHudCtx(),
      dt,
      elapsed,
      focusPos,
      measureDebug,
    );
  }

  private recordFrameStatsAndBenchmarks(
    rawDt: number,
    validFrameSample: boolean,
    cpuMs: number,
  ): void {
    if (validFrameSample) {
      if (!this.hasFpsSample) {
        this.avgFpsDt = rawDt;
        this.avgCpuMs = cpuMs;
        this.hasFpsSample = true;
      } else {
        const fpsAlpha = 1 - Math.exp(-rawDt / 1.0);
        this.avgFpsDt += (rawDt - this.avgFpsDt) * fpsAlpha;
        this.avgCpuMs += (cpuMs - this.avgCpuMs) * fpsAlpha;
      }

      if (this.benchmarkActive) {
        this.benchmarkStepElapsed += rawDt;
        if (this.benchmarkStepElapsed >= BENCHMARK_WARMUP) {
          this.benchmarkMeasureFrames += 1;
          this.benchmarkMeasureDtSum += rawDt;
          this.benchmarkMeasureCpuSum += cpuMs;
          this.benchmarkMeasureCallsSum += this.renderer.info.render.calls;
          this.benchmarkMeasureTrisSum += this.renderer.info.render.triangles;
          this.benchmarkPoiUpdateSum += this.frameTPoiUpdate;
          if (this.frameTPoiUpdate > this.benchmarkPoiUpdateWorst) {
            this.benchmarkPoiUpdateWorst = this.frameTPoiUpdate;
          }
          this.benchmarkPoiHudSum += this.hudEmitter.frameTPoiHud;
          if (this.hudEmitter.frameTPoiHud > this.benchmarkPoiHudWorst) {
            this.benchmarkPoiHudWorst = this.hudEmitter.frameTPoiHud;
          }
          this.benchmarkFloraUpdateSum += this.frameTFloraOnly;
          if (this.frameTFloraOnly > this.benchmarkFloraUpdateWorst) {
            this.benchmarkFloraUpdateWorst = this.frameTFloraOnly;
          }
          this.benchmarkFloraInstancesSum +=
            this.floraManager.getActiveInstanceCount();
          this.benchmarkAutosaveSum += this.hudEmitter.frameTAutosave;
          if (this.hudEmitter.frameTAutosave > this.benchmarkAutosaveWorst) {
            this.benchmarkAutosaveWorst = this.hudEmitter.frameTAutosave;
          }
          if (rawDt * 1000 > 40) {
            this.benchmarkMeasureHitches += 1;
          }
          this.benchmark1sElapsed += rawDt;
          this.benchmark1sFrames += 1;
          if (this.benchmark1sElapsed >= 1.0) {
            const fps1s = this.benchmark1sFrames / this.benchmark1sElapsed;
            if (fps1s < this.benchmarkWorst1sFps) {
              this.benchmarkWorst1sFps = fps1s;
            }
            this.benchmark1sElapsed = 0;
            this.benchmark1sFrames = 0;
          }
        }

        if (this.benchmarkStepElapsed >= BENCHMARK_STEP_DURATION) {
          if (
            this.benchmark1sElapsed >= 0.4 &&
            this.benchmark1sFrames > 0
          ) {
            const tailFps = this.benchmark1sFrames / this.benchmark1sElapsed;
            if (tailFps < this.benchmarkWorst1sFps) {
              this.benchmarkWorst1sFps = tailFps;
            }
          }
          const avgFps =
            this.benchmarkMeasureDtSum > 0
              ? this.benchmarkMeasureFrames / this.benchmarkMeasureDtSum
              : 0;
          const worstFps = Number.isFinite(this.benchmarkWorst1sFps)
            ? this.benchmarkWorst1sFps
            : avgFps;
          const frames = Math.max(1, this.benchmarkMeasureFrames);
          const stepDef = BENCHMARK_STEPS[this.benchmarkStepIdx];
          const stepLabel =
            stepDef.key === 'base2'
              ? `Base (${BENCHMARK_STEPS.length})`
              : stepDef.label;
          this.benchmarkResults.push({
            stepNumber: this.benchmarkStepIdx + 1,
            key: stepDef.key,
            label: stepLabel,
            avgFps,
            worstFps,
            avgCpuMs: this.benchmarkMeasureCpuSum / frames,
            poiUpdateAvgMs: this.benchmarkPoiUpdateSum / frames,
            poiUpdateWorstMs: this.benchmarkPoiUpdateWorst,
            poiHudAvgMs: this.benchmarkPoiHudSum / frames,
            poiHudWorstMs: this.benchmarkPoiHudWorst,
            floraUpdateAvgMs: this.benchmarkFloraUpdateSum / frames,
            floraUpdateWorstMs: this.benchmarkFloraUpdateWorst,
            floraInstances: Math.round(
              this.benchmarkFloraInstancesSum / frames,
            ),
            autosaveAvgMs: this.benchmarkAutosaveSum / frames,
            autosaveWorstMs: this.benchmarkAutosaveWorst,
            drawCalls: Math.round(this.benchmarkMeasureCallsSum / frames),
            triangles: Math.round(this.benchmarkMeasureTrisSum / frames),
            hitches: this.benchmarkMeasureHitches,
            qualityLevel: this.qualityScaler.getLevel(),
            qualityPaused: this.qualityScaler.isPaused(),
            descentScale: this.descentScale,
            pixelRatio: this.renderer.getPixelRatio(),
            canvasWidth: this.renderer.domElement.width,
            canvasHeight: this.renderer.domElement.height,
            shadowMapEnabled: this.renderer.shadowMap.enabled,
            floraDensityRatio: this.floraDensityRatio,
            floraViewRatio: this.floraViewRatio,
          });
          if (this.benchmarkStepIdx + 1 < BENCHMARK_STEPS.length) {
            this.beginBenchmarkStep(this.benchmarkStepIdx + 1);
          } else {
            this.finishBenchmark(false);
          }
        } else if (
          this.benchmarkLastProgressEmit < 0 ||
          this.benchmarkStepElapsed - this.benchmarkLastProgressEmit >= 0.25
        ) {
          this.benchmarkLastProgressEmit = this.benchmarkStepElapsed;
          const stepDef = BENCHMARK_STEPS[this.benchmarkStepIdx];
          this.callbacks.onBenchmarkProgress?.({
            active: true,
            kind: 'static',
            stepIndex: this.benchmarkStepIdx,
            totalSteps: BENCHMARK_STEPS.length,
            label: stepDef.bannerLabel,
            remainingSec: Math.max(
              0,
              BENCHMARK_STEP_DURATION - this.benchmarkStepElapsed,
            ),
          });
        }
      }
    }

    if (
      this.descentBenchmarkActive &&
      this.descentPhase === 'descent' &&
      !document.hidden
    ) {
      const reentryVal = this.physics.reentryIntensity;
      this.hasPendingDescentFrame = true;
      this.pendingGroundHover = this.descentGroundHoverActive;
      this.pendingCpuMs = cpuMs;
      this.pendingCalls = this.renderer.info.render.calls;
      this.pendingTris = this.renderer.info.render.triangles;
      this.pendingParticles = this.particleSystem.getActiveCount();
      this.pendingAlt = this.physics.shipAltitude;
      this.pendingSpeed = this.framePhysSpeed;
      this.pendingAtmoPct = this.physics.atmospherePct;
      this.pendingReentry = reentryVal;
      this.pendingGlowActive = !this.diagnostics.noReentryGlow && reentryVal >= 0.08;
      this.pendingBannerActive = reentryVal > 0.2;
      this.pendingParticlesActive =
        !this.diagnostics.noReentryParticles &&
        reentryVal > 0.14 &&
        this.particleRatio > 0;
      this.pendingTPhysics = this.frameTPhysics;
      this.pendingTTerrain = this.frameTTerrain;
      this.pendingTFlora = this.frameTFlora;
      this.pendingTParticles = this.frameTParticles;
      this.pendingTCharacter = this.frameTCharacter;
      this.pendingTCamHud = this.frameTCamHud;
      this.pendingTRender = this.frameTRender;
      this.pendingProgBefore = this.frameProgBefore;
      this.pendingProgAfter = this.frameProgAfter;
      this.pendingQualityLevel = this.qualityScaler.getLevel();
      this.pendingQualityPaused = this.qualityScaler.isPaused();
      this.pendingDescentScale = this.descentScale;
      this.pendingPixelRatio = this.renderer.getPixelRatio();
      this.pendingCanvasWidth = this.renderer.domElement.width;
      this.pendingCanvasHeight = this.renderer.domElement.height;
      this.pendingShadowMapEnabled = this.renderer.shadowMap.enabled;
      this.pendingFloraDensityRatio = this.floraDensityRatio;
      this.pendingFloraViewRatio = this.floraViewRatio;
    }
  }

  private emitFuelHullIfChanged(): void {
    this.hudEmitter.emitFuelHullIfChanged(this.syncHudCtx());
  }

  private emitTelemetry(): void {
    this.hudEmitter.emitTelemetry(this.syncHudCtx());
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.timer.disconnect();
    this.timer.dispose();

    window.removeEventListener('resize', this.boundOnResize);
    window.removeEventListener('orientationchange', this.boundOnResize);
    window.visualViewport?.removeEventListener('resize', this.boundOnResize);
    window.removeEventListener('beforeunload', this.boundOnBeforeUnload);
    this.renderer.domElement.removeEventListener(
      'webglcontextlost',
      this.boundOnContextLost,
    );
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.boundOnContextRestored,
    );

    this.debugAudit.dispose(this.scene, this.physics.shipRoot);

    this.playerState.cancelScheduledSave();
    if (this.playerState.dirty) {
      this.playerState.save();
    }
    this.inputController.dispose();
    this.weaponsSystem.dispose();
    this.dustFx.dispose();
    this.threatManager.dispose();
    this.particleSystem.dispose();
    this.stationManager.dispose();
    this.poiManager.dispose();
    this.floraManager.dispose();
    this.character.dispose();
    this.physics.dispose();
    this.beaconController.dispose();
    this.scannerTool.dispose();
    this.cameraRig.dispose();
    this.soundEngine.dispose();
    this.planetManager.dispose();
    this.spaceBackground.dispose();
    this.shipModel.dispose();
    this.envRT?.dispose();
    this.envRT = null;
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
