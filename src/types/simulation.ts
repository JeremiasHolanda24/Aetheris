import type { PlayerStateSnapshot } from '../engine/playerState';
import type { PoiType } from '../engine/PoiManager';
import type {
  StationCharHorizLeakItem,
  StationColliderAuditReport,
  StationColliderGapItem,
  StationPieceAuditItem,
  StationWatertightLeakItem,
  StationWatertightReport,
} from '../engine/StationLayout';

export type CameraMode = 'chase' | 'cockpit' | 'orbit';
export type PlayerMode = 'ship' | 'character';
export type CharacterCameraMode = 'third' | 'first';
export type QualityLevel = 0 | 1 | 2 | 3;

/** Escala do texto da interface: normal, grande, muito grande. */
export type HudTextScale = 1 | 1.15 | 1.3;
export const HUD_TEXT_SCALES: ReadonlyArray<HudTextScale> = [1, 1.15, 1.3];
export type LandingState = 'flying' | 'landing' | 'landed' | 'takeoff';
export type {
  PoiType,
  StationCharHorizLeakItem,
  StationColliderAuditReport,
  StationColliderGapItem,
  StationPieceAuditItem,
  StationWatertightLeakItem,
  StationWatertightReport,
};

export interface StationColliderStats {
  obb: number;
  cyl: number;
  sphere: number;
  shipTests: number;
  charTests: number;
  avgMs: number;
  worstMs: number;
}

export interface StationLightLeakPoint {
  module: string;
  localPos: [number, number, number];
  originPos: [number, number, number];
  reason: string;
}

export interface StationLightLeakReport {
  totalRays: number;
  effectiveRays: number;
  leakedRays: number;
  leakPct: number;
  interiorRays: number;
  interiorLeakedRays: number;
  interiorLeakPct: number;
  excludedIntentionalRays: number;
  excludedIds: string[];
  topLeaks: StationLightLeakPoint[];
  allLeakPoints: StationLightLeakPoint[];
  drawCallsNear: number;
  trianglesNear: number;
  trianglesTotal: number;
  formattedText: string;
}

export interface ShipParams {
  rotationSpeed: number; // deg/s (default 110)
  thrustForce: number;   // units/s^2 (default 34)
  maxSpeed: number;      // units/s (default 58)
  drag: number;          // damping factor normalized to 60fps (default 0.985)
  invertPitch: boolean;
}

/** Raio mínimo e máximo permitido para planetas (m). */
export const PLANET_RADIUS_MIN = 5000;
export const PLANET_RADIUS_MAX = 10000;

/** Altura padrão da atmosfera (m). Antes: 70 (LEGACY_ATMOSPHERE_HEIGHT). */
export const DEFAULT_ATMOSPHERE_HEIGHT = 220;
/** Valor padrão antigo; configurações salvas com ele migram para o novo padrão. */
export const LEGACY_ATMOSPHERE_HEIGHT = 70;
export const ATMOSPHERE_HEIGHT_MIN = 25;
export const ATMOSPHERE_HEIGHT_MAX = 600;

export interface PlanetParams {
  planetRadius: number;     // default PLANET_RADIUS_MIN (5000)
  maxHeight: number;        // default 85
  noiseScale: number;       // default 0.045
  atmosphereHeight: number; // default DEFAULT_ATMOSPHERE_HEIGHT (220)
  seaLevel: number;         // default -0.15 (normalized -1..1)
  wireframe: boolean;
  showContours: boolean;
}

export interface BackdropParams {
  starCount: number;       // default 1600
  minStarSize: number;     // default 1.5
  maxStarSize: number;     // default 4.5
  nebulaOpacity: number;   // default 0.52
  indicatorMargin: number; // default 0.1
}

export interface FloraParams {
  enabled: boolean; // default true
  density: number;  // default 1 (0..1.5)
}

/** Multiplicador máximo dos sliders de volume dos propulsores (150%, sendo 100% o antigo 300%). */
export const AUDIO_VOLUME_MAX = 1.5;

export interface AudioParams {
  thrusterVolume: number; // 0..AUDIO_VOLUME_MAX (default 1.0)
  jetpackVolume: number;  // 0..AUDIO_VOLUME_MAX (default 1.0)
}

export interface DiagnosticFlags {
  simpleTerrain: boolean;
  noAtmosphere: boolean;
  noSpaceBackdrop: boolean;
  noFlora: boolean;
  hideShip: boolean;
  hideCharacter: boolean;
  halfResolution: boolean;
  noProceduralGrass: boolean;
  noContours: boolean;
  noPixelBiomeBlend: boolean;
  noReceiveShadow: boolean;
  noNoiseDetail: boolean;
  terrainNoTexture: boolean;
  terrainNoLighting: boolean;
  terrainNoSkyAtmo: boolean;
  terrainFewerPatches: boolean;
  useStandardTerrain: boolean;
  showColliders: boolean;
  showStationColliders: boolean;
  noReentryGlow: boolean;
  noReentryParticles: boolean;
  noPois: boolean;
  noPoiEffects: boolean;
  noStation: boolean;
  noDustFx: boolean;
  noFuelHullBars: boolean;
  noAutosave: boolean;
  noSonarCooldown: boolean;
}

export const DEFAULT_DIAGNOSTICS: DiagnosticFlags = {
  simpleTerrain: false,
  noAtmosphere: false,
  noSpaceBackdrop: false,
  noFlora: false,
  hideShip: false,
  hideCharacter: false,
  halfResolution: false,
  noProceduralGrass: false,
  noContours: false,
  noPixelBiomeBlend: false,
  noReceiveShadow: false,
  noNoiseDetail: false,
  terrainNoTexture: false,
  terrainNoLighting: false,
  terrainNoSkyAtmo: false,
  terrainFewerPatches: false,
  useStandardTerrain: false,
  showColliders: false,
  showStationColliders: false,
  noReentryGlow: false,
  noReentryParticles: false,
  noPois: false,
  noPoiEffects: false,
  noStation: false,
  noDustFx: false,
  noFuelHullBars: false,
  noAutosave: false,
  noSonarCooldown: false,
};

export interface BenchmarkStepResult {
  stepNumber: number;
  key: string;
  label: string;
  avgFps: number;
  worstFps: number;
  avgCpuMs: number;
  poiUpdateAvgMs: number;
  poiUpdateWorstMs: number;
  poiHudAvgMs: number;
  poiHudWorstMs: number;
  floraUpdateAvgMs: number;
  floraUpdateWorstMs: number;
  floraInstances: number;
  autosaveAvgMs: number;
  autosaveWorstMs: number;
  hitches: number;
  drawCalls: number;
  triangles: number;
  qualityLevel: QualityLevel;
  qualityPaused: boolean;
  descentScale: number;
  pixelRatio: number;
  canvasWidth: number;
  canvasHeight: number;
  shadowMapEnabled: boolean;
  floraDensityRatio: number;
  floraViewRatio: number;
}

export interface DescentBenchmarkSample {
  second: number;
  altitude: number;
  speed: number;
  atmospherePct: number;
  reentryIntensity: number;
  reentryGlowActive: boolean;
  reentryBannerActive: boolean;
  reentryParticlesActive: boolean;
  fps: number;
  worstFrameMs: number;
  cpuMs: number;
  culprit: string;
  worstFrameSubsystems?: string;
  hitches: number;
  drawCalls: number;
  triangles: number;
  activeParticles: number;
  terrainPatchesBuilt: number;
  floraCellsBuilt: number;
  qualityLevel: QualityLevel;
  qualityPaused: boolean;
  descentScale: number;
  pixelRatio: number;
  canvasWidth: number;
  canvasHeight: number;
  shadowMapEnabled: boolean;
  floraDensityRatio: number;
  floraViewRatio: number;
}

export interface DescentBenchmarkSummary {
  avgFps: number;
  minFps: number;
  groundAvgFps: number;
  worstFrameMs: number;
  worstCulprit: string;
  avgCpuMs: number;
  totalHitches: number;
  peakReentry: number;
  totalPatchesBuilt: number;
  totalFloraCellsBuilt: number;
  durationSec: number;
  qualityLevel: QualityLevel;
  qualityLevelEnd: QualityLevel;
  qualityPaused: boolean;
  descentScaleStart: number;
  descentScaleMin: number;
  descentScaleEnd: number;
  pixelRatio: number;
  pixelRatioEnd: number;
  canvasWidth: number;
  canvasHeight: number;
  canvasWidthEnd: number;
  canvasHeightEnd: number;
  shadowMapEnabled: boolean;
  shadowMapEnabledEnd: boolean;
  floraDensityRatio: number;
  floraDensityRatioEnd: number;
  floraViewRatio: number;
  floraViewRatioEnd: number;
}

export type DescentRunKey =
  | 'default'
  | 'autoQuality'
  | 'halfResolution'
  | 'noShadows'
  | 'qualityLevel3'
  | 'noAtmosphere'
  | 'noFlora'
  | 'hideShipAll'
  | 'descentScale';

export interface DescentBenchmarkRun {
  id: number;
  key: DescentRunKey;
  label: string;
  samples: DescentBenchmarkSample[];
  summary: DescentBenchmarkSummary;
}

export interface BenchmarkProgress {
  active: boolean;
  kind?: 'static' | 'descent';
  stepIndex: number;
  totalSteps: number;
  label: string;
  remainingSec: number;
  altitude?: number;
}

export interface OtherDrawBreakdown {
  nave: number;
  alvo: number;
  fundo: number;
  atmLua: number;
  fx: number;
}

export interface SimulationConfig {
  ship: ShipParams;
  planet: PlanetParams;
  backdrop: BackdropParams;
  flora: FloraParams;
  audio: AudioParams;
  cameraMode: CameraMode;
  characterCamera: CharacterCameraMode;
  showFps: boolean;
}

export interface OffScreenIndicatorState {
  active: boolean;
  onScreen: boolean;
  x: number;
  y: number;
  angleDeg: number;
  distance: number;
  color: string;
}

export interface PoiHudMarkerState {
  active: boolean;
  onScreen: boolean;
  x: number;
  y: number;
  angleDeg: number;
  distance: number;
  color: string;
  type: PoiType;
  label: string;
}

export type LockedTargetKind = 'none' | 'drone' | 'beacon' | 'station' | 'planet';

export interface LockedTargetHudState {
  active: boolean;
  kind: LockedTargetKind;
  label: string;
  x: number;
  y: number;
  onScreen: boolean;
  distance: number;
  angleDeg: number;
}

export type ScannerMode = 'scan' | 'mine';

export interface ScannerHudState {
  visible: boolean;
  mode: ScannerMode;
  hasTarget: boolean;
  targetLabel: string;
  targetCategory: 'Flora' | 'Mineral' | '';
  alreadyScanned: boolean;
  scanReward: number;
  harvestResourceLabel: string;
  distance: number;
  active: boolean;
  progress: number;
  inventoryFull: boolean;
}

export interface CollectHudState {
  available: boolean;
  collecting: boolean;
  progress: number;
  label: string;
  kind: PoiType | 'flora';
  inventoryFull: boolean;
  capacity?: number;
}

export interface HudToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'warn' | 'danger' | 'success';
  icon?: 'sonar';
}

export interface HorizonHudState {
  visible: boolean;
  pathD: string;
  opacity: number;
  color: string;
  viewportW: number;
  viewportH: number;
}

export type StationKioskId =
  | 'merchant'
  | 'workshop'
  | 'dispatch'
  | 'service'
  | 'lounge';

export interface StationInteractPrompt {
  visible: boolean;
  kiosk: StationKioskId;
  label: string;
  actionText: string;
}

export interface StationIndicatorState extends OffScreenIndicatorState {
  sonarFlash: number;
  alpha: number;
}

export interface SonarHudState {
  waveProgress: number; // -1 inactive, 0..1 expanding wave
  revealAlpha: number; // 0..1 fade alpha for revealed markers
  cooldownProgress: number; // 0..1 (1 = ready)
  cooldownSec: number; // remaining seconds
  stationFlash: number; // 0..1 wave pulse on station indicator
}

export interface TelemetrySnapshot {
  speed: number;
  altitude: number;
  altitudeActive: boolean;
  headingDeg: number;
  inSpace: boolean;
  atmospherePct: number;
  biome: string;
  planetPatches: number;
  targetDistance: number;
  targetZone: 'surface' | 'orbit' | 'moon';
  waypointsCaptured: number;
  targetLocked: boolean;
  reentryIntensity: number;
  isThrusting: boolean;
  isBoosting: boolean;
  turboCharge: number;
  turboExhausted: boolean;
  playerMode: PlayerMode;
  characterCamera: CharacterCameraMode;
  jetpackEnabled: boolean;
  dampenersEnabled: boolean;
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
  landingState: LandingState;
  canLand: boolean;
  canBoardShip: boolean;
  landHint: string;
  collectAvailable: boolean;
  collectLabel: string;
  nearStationInteract: boolean;
  stationInteractKiosk: StationKioskId;
  stationInteractLabel: string;
  stationColliderStats: StationColliderStats;
  player: PlayerStateSnapshot;
  indicator: OffScreenIndicatorState;
}

export const DEFAULT_CONFIG: SimulationConfig = {
  ship: {
    rotationSpeed: 110,
    thrustForce: 34,
    maxSpeed: 58,
    drag: 0.985,
    invertPitch: false,
  },
  planet: {
    planetRadius: PLANET_RADIUS_MIN,
    maxHeight: 85,
    noiseScale: 0.045,
    atmosphereHeight: DEFAULT_ATMOSPHERE_HEIGHT,
    seaLevel: -0.15,
    wireframe: false,
    showContours: false,
  },
  backdrop: {
    starCount: 1600,
    minStarSize: 1.5,
    maxStarSize: 4.5,
    nebulaOpacity: 0.52,
    indicatorMargin: 0.1,
  },
  flora: {
    enabled: true,
    density: 1,
  },
  audio: {
    thrusterVolume: 1,
    jetpackVolume: 1,
  },
  cameraMode: 'chase',
  characterCamera: 'third',
  showFps: true,
};
