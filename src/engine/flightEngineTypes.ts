import {
  BenchmarkProgress,
  BenchmarkStepResult,
  CameraMode,
  CharacterCameraMode,
  CollectHudState,
  DEFAULT_DIAGNOSTICS,
  DescentBenchmarkRun,
  DescentRunKey,
  DiagnosticFlags,
  HorizonHudState,
  LockedTargetHudState,
  OffScreenIndicatorState,
  PlayerMode,
  PoiHudMarkerState,
  ScannerHudState,
  ScannerMode,
  SonarHudState,
  StationIndicatorState,
  StationInteractPrompt,
  TelemetrySnapshot,
} from '../types/simulation';
import { FlightInputSample, VirtualInputs } from './InputController';
import { SavedGameSummary } from './playerState';
import { StationTestSpot } from './SpaceStationManager';

export type { SavedGameSummary, StationTestSpot, VirtualInputs };

export const BENCHMARK_STEP_DURATION = 8.0;
export const BENCHMARK_WARMUP = 2.0;

export interface BenchmarkStepDef {
  key: string;
  label: string;
  bannerLabel: string;
  flags: DiagnosticFlags;
}

export const BENCHMARK_STEPS: BenchmarkStepDef[] = [
  {
    key: 'base1',
    label: 'Base (1)',
    bannerLabel: 'Base',
    flags: { ...DEFAULT_DIAGNOSTICS },
  },
  {
    key: 'simpleTerrain',
    label: 'Terreno simples',
    bannerLabel: 'Terreno simples',
    flags: { ...DEFAULT_DIAGNOSTICS, simpleTerrain: true },
  },
  {
    key: 'noAtmosphere',
    label: 'Sem atmosfera',
    bannerLabel: 'Sem atmosfera',
    flags: { ...DEFAULT_DIAGNOSTICS, noAtmosphere: true },
  },
  {
    key: 'noSpaceBackdrop',
    label: 'Sem estrelas e nebulosa',
    bannerLabel: 'Sem estrelas',
    flags: { ...DEFAULT_DIAGNOSTICS, noSpaceBackdrop: true },
  },
  {
    key: 'noFlora',
    label: 'Sem flora',
    bannerLabel: 'Sem flora',
    flags: { ...DEFAULT_DIAGNOSTICS, noFlora: true },
  },
  {
    key: 'hideShip',
    label: 'Esconder nave',
    bannerLabel: 'Esconder nave',
    flags: { ...DEFAULT_DIAGNOSTICS, hideShip: true },
  },
  {
    key: 'hideCharacter',
    label: 'Esconder personagem',
    bannerLabel: 'Esconder personagem',
    flags: { ...DEFAULT_DIAGNOSTICS, hideCharacter: true },
  },
  {
    key: 'halfResolution',
    label: 'Resolução 0.5x',
    bannerLabel: 'Resolução 0.5x',
    flags: { ...DEFAULT_DIAGNOSTICS, halfResolution: true },
  },
  {
    key: 'noProceduralGrass',
    label: 'Sem grama procedural',
    bannerLabel: 'Sem grama',
    flags: { ...DEFAULT_DIAGNOSTICS, noProceduralGrass: true },
  },
  {
    key: 'noContours',
    label: 'Sem contornos',
    bannerLabel: 'Sem contornos',
    flags: { ...DEFAULT_DIAGNOSTICS, noContours: true },
  },
  {
    key: 'noPixelBiomeBlend',
    label: 'Sem mistura de bioma por pixel',
    bannerLabel: 'Sem mistura bioma',
    flags: { ...DEFAULT_DIAGNOSTICS, noPixelBiomeBlend: true },
  },
  {
    key: 'noReceiveShadow',
    label: 'Sem receber sombra',
    bannerLabel: 'Sem sombra terreno',
    flags: { ...DEFAULT_DIAGNOSTICS, noReceiveShadow: true },
  },
  {
    key: 'noNoiseDetail',
    label: 'Sem detalhe de ruído',
    bannerLabel: 'Sem ruído',
    flags: { ...DEFAULT_DIAGNOSTICS, noNoiseDetail: true },
  },
  {
    key: 'terrainNoTexture',
    label: 'Terreno sem textura',
    bannerLabel: 'Sem textura terreno',
    flags: { ...DEFAULT_DIAGNOSTICS, terrainNoTexture: true },
  },
  {
    key: 'terrainNoLighting',
    label: 'Terreno sem luz/normal',
    bannerLabel: 'Sem luz terreno',
    flags: { ...DEFAULT_DIAGNOSTICS, terrainNoLighting: true },
  },
  {
    key: 'terrainNoSkyAtmo',
    label: 'Terreno sem sombra do ceu/atmosfera',
    bannerLabel: 'Sem ceu/atmo terreno',
    flags: { ...DEFAULT_DIAGNOSTICS, terrainNoSkyAtmo: true },
  },
  {
    key: 'terrainFewerPatches',
    label: 'Terreno com menos patches',
    bannerLabel: 'Menos patches',
    flags: { ...DEFAULT_DIAGNOSTICS, terrainFewerPatches: true },
  },
  {
    key: 'noPois',
    label: 'Sem POIs',
    bannerLabel: 'Sem POIs',
    flags: { ...DEFAULT_DIAGNOSTICS, noPois: true },
  },
  {
    key: 'noPoiEffects',
    label: 'Sem fumaça/efeitos de POI',
    bannerLabel: 'Sem fumaça POI',
    flags: { ...DEFAULT_DIAGNOSTICS, noPoiEffects: true },
  },
  {
    key: 'noStation',
    label: 'Sem estação espacial',
    bannerLabel: 'Sem estação',
    flags: { ...DEFAULT_DIAGNOSTICS, noStation: true },
  },
  {
    key: 'noDustFx',
    label: 'Sem poeira e faíscas',
    bannerLabel: 'Sem poeira/FX',
    flags: { ...DEFAULT_DIAGNOSTICS, noDustFx: true },
  },
  {
    key: 'noFuelHullBars',
    label: 'Sem barras de combustível e casco',
    bannerLabel: 'Sem barras comb/casco',
    flags: { ...DEFAULT_DIAGNOSTICS, noFuelHullBars: true },
  },
  {
    key: 'noAutosave',
    label: 'Sem salvar progresso',
    bannerLabel: 'Sem autosave',
    flags: { ...DEFAULT_DIAGNOSTICS, noAutosave: true },
  },
  {
    key: 'base2',
    label: 'Base (final)',
    bannerLabel: 'Base',
    flags: { ...DEFAULT_DIAGNOSTICS },
  },
];

export const IDLE_FLIGHT_INPUTS: FlightInputSample = {
  turn: 0,
  pitch: 0,
  thrust: 0,
  isThrusting: false,
  isBoosting: false,
  wantsFire: false,
};

export const AUTOPILOT_INPUTS: FlightInputSample = {
  turn: 0,
  pitch: 0,
  thrust: 1,
  isThrusting: true,
  isBoosting: true,
  wantsFire: false,
};

export const DESCENT_ORBIT_WAIT_SECONDS = 2.0;
export const DESCENT_GROUND_HOVER_SECONDS = 5.0;

export interface DescentStepDef {
  key: 'warmup' | DescentRunKey;
  label: string;
  bannerLabel: string;
  flags: DiagnosticFlags;
  isWarmup?: boolean;
}

export const DESCENT_BENCHMARK_STEPS: DescentStepDef[] = [
  {
    key: 'warmup',
    label: 'Aquecimento (descartado)',
    bannerLabel: 'Aquecimento',
    flags: { ...DEFAULT_DIAGNOSTICS },
    isWarmup: true,
  },
  {
    key: 'default',
    label: 'a) Padrão (qualidade pausada)',
    bannerLabel: 'a) Padrão',
    flags: { ...DEFAULT_DIAGNOSTICS },
  },
  {
    key: 'autoQuality',
    label: 'b) Qualidade automática ativa',
    bannerLabel: 'b) Qualidade auto',
    flags: { ...DEFAULT_DIAGNOSTICS },
  },
  {
    key: 'halfResolution',
    label: 'c) Resolução 0.5x (pausada)',
    bannerLabel: 'c) Resolução 0.5x',
    flags: { ...DEFAULT_DIAGNOSTICS, halfResolution: true },
  },
  {
    key: 'noShadows',
    label: 'd) Sem sombras (pausada)',
    bannerLabel: 'd) Sem sombras',
    flags: { ...DEFAULT_DIAGNOSTICS },
  },
  {
    key: 'qualityLevel3',
    label: 'e) Qualidade nível 3 (pausada)',
    bannerLabel: 'e) Nível 3',
    flags: { ...DEFAULT_DIAGNOSTICS },
  },
  {
    key: 'noAtmosphere',
    label: 'f) Sem atmosfera (nível 3)',
    bannerLabel: 'f) Sem atmosfera',
    flags: { ...DEFAULT_DIAGNOSTICS, noAtmosphere: true },
  },
  {
    key: 'noFlora',
    label: 'g) Sem flora (nível 3)',
    bannerLabel: 'g) Sem flora',
    flags: { ...DEFAULT_DIAGNOSTICS, noFlora: true },
  },
  {
    key: 'hideShipAll',
    label: 'h) Esconder nave + FX (nível 3)',
    bannerLabel: 'h) Esconder nave',
    flags: { ...DEFAULT_DIAGNOSTICS, hideShip: true },
  },
  {
    key: 'descentScale',
    label: 'i) Padrão (descentScale ativo)',
    bannerLabel: 'i) descentScale',
    flags: { ...DEFAULT_DIAGNOSTICS },
  },
];

export interface FlightEngineCallbacks {
  onTelemetry: (snapshot: TelemetrySnapshot) => void;
  onFastTelemetry?: (
    speed: number,
    altitude: number,
    inSpace: boolean,
    atmospherePct: number,
    isBoosting: boolean,
    turboCharge: number,
    turboExhausted: boolean,
    fps: number,
    playerMode: PlayerMode,
    altitudeActive?: boolean,
  ) => void;
  onFuelHullFrame?: (
    fuel: number,
    maxFuel: number,
    hull: number,
    maxHull: number,
    reserveMode: boolean,
  ) => void;
  onCharacterCameraChange?: (mode: CharacterCameraMode) => void;
  onCameraModeChange?: (mode: CameraMode) => void;
  onIndicatorFrame?: (indicator: OffScreenIndicatorState) => void;
  onShipIndicatorFrame?: (indicator: OffScreenIndicatorState) => void;
  onStationIndicatorFrame?: (indicator: StationIndicatorState) => void;
  onMissionMarkerFrame?: (
    marker: OffScreenIndicatorState & { label: string },
  ) => void;
  onStationPromptFrame?: (prompt: StationInteractPrompt) => void;
  onOpenStoreRequested?: (
    initialTab: 'sell' | 'upgrades' | 'dispatch' | 'services',
  ) => void;
  onSonarMarkersFrame?: (
    markers: readonly PoiHudMarkerState[],
    alpha: number,
  ) => void;
  onSonarHudFrame?: (sonar: SonarHudState) => void;
  onCollectHudFrame?: (state: CollectHudState) => void;
  onLockedTargetFrame?: (target: LockedTargetHudState) => void;
  onTargetLockChange?: (locked: boolean) => void;
  onScannerHudFrame?: (state: ScannerHudState) => void;
  onScannerModeChange?: (mode: ScannerMode) => void;
  onHudToast?: (toast: {
    text: string;
    tone: 'info' | 'warn' | 'danger' | 'success';
    durationMs?: number;
    icon?: 'sonar';
  }) => void;
  onCompassFrame?: (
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
  onHorizonFrame?: (horizon: HorizonHudState) => void;
  onReentryFrame?: (intensity: number, hideGlow: boolean) => void;
  onWaypointCaptured: (count: number) => void;
  onHitmarker?: (kind: 'beacon' | 'terrain' | 'drone') => void;
  onContextLostChange: (lost: boolean) => void;
  onBenchmarkProgress?: (progress: BenchmarkProgress | null) => void;
  onBenchmarkComplete?: (results: BenchmarkStepResult[]) => void;
  onDescentBenchmarkComplete?: (results: DescentBenchmarkRun[]) => void;
  onDescentBenchmarkError?: (message: string) => void;
  onDiagnosticsRestored?: (flags: DiagnosticFlags) => void;
}
