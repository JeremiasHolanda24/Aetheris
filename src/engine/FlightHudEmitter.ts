import * as THREE from 'three';
import {
  CharacterCameraMode,
  CollectHudState,
  DiagnosticFlags,
  LandingState,
  LockedTargetHudState,
  LockedTargetKind,
  OffScreenIndicatorState,
  OtherDrawBreakdown,
  PlayerMode,
  PoiHudMarkerState,
  QualityLevel,
  ScannerHudState,
  SimulationConfig,
  SonarHudState,
  StationColliderStats,
  StationIndicatorState,
  StationKioskId,
} from '../types/simulation';
import { BeaconController } from './BeaconController';
import { getBiomeName } from './biomes';
import { CameraRig } from './CameraRig';
import { CharacterController } from './CharacterController';
import {
  getSonarRange,
  SONAR_COOLDOWN_SEC,
  SONAR_FADE_SEC,
  StationMission,
} from './economy';
import { FlightEngineCallbacks } from './flightEngineTypes';
import { FlightPhysics } from './FlightPhysics';
import { FloraManager } from './FloraManager';
import {
  computeHorizonHud,
  computeOffScreenIndicator,
  computeOffScreenIndicatorInto,
} from './OffScreenIndicator';
import { PlanetTerrainManager } from './PlanetTerrainManager';
import { PlayerState } from './playerState';
import { POI_COLORS, POI_LABELS, PoiManager } from './PoiManager';
import { QualityScaler } from './QualityScaler';
import { SoundEngine } from './SoundEngine';
import { SpaceStationManager } from './SpaceStationManager';
import { getPlanetTerrainHeight } from './terrainMath';

// Pre-allocated scratch helpers (Zero GC per frame)
const _shipForward = new THREE.Vector3();
const _shipDir = new THREE.Vector3();
const _poiPos = new THREE.Vector3();
const _cmpFwd = new THREE.Vector3();
const _cmpRight = new THREE.Vector3();
const _cmpUp = new THREE.Vector3();
const _cmpNorth = new THREE.Vector3();
const _cmpEast = new THREE.Vector3();
const _cmpHorizFwd = new THREE.Vector3();
const _cmpToTarget = new THREE.Vector3();
const _cmpWorldY = new THREE.Vector3(0, 1, 0);
const _cmpWorldZ = new THREE.Vector3(0, 0, -1);

export interface FlightHudContext {
  callbacks: FlightEngineCallbacks;
  config: SimulationConfig;
  diagnostics: DiagnosticFlags;
  renderer: THREE.WebGLRenderer;
  cameraRig: CameraRig;
  beaconController: BeaconController;
  physics: FlightPhysics;
  character: CharacterController;
  planetManager: PlanetTerrainManager;
  floraManager: FloraManager;
  poiManager: PoiManager;
  stationManager: SpaceStationManager;
  playerState: PlayerState;
  qualityScaler: QualityScaler;
  soundEngine: SoundEngine;
  otherBreakdown: OtherDrawBreakdown;
  viewportW: number;
  viewportH: number;
  playerMode: PlayerMode;
  titleScreenActive: boolean;
  benchmarkActive: boolean;
  descentBenchmarkActive: boolean;
  settingsPanelOpen: boolean;
  isThrusting: boolean;
  isBoosting: boolean;
  targetLocked: boolean;
  lockedTargetKind: LockedTargetKind;
  lockedTargetPos: THREE.Vector3;
  lockedTargetHudState: LockedTargetHudState;
  scannerHudState: ScannerHudState;
  waypointsCaptured: number;
  avgFpsDt: number;
  avgCpuMs: number;
  fpsHistory1s: Float32Array;
  fpsHistoryCount: number;
  framePhysSpeed: number;
  collectHudState: CollectHudState;
  canBoardShip: boolean;
  nearStationInteract: boolean;
  stationInteractKiosk: StationKioskId;
  stationInteractLabel: string;
  sonarMarkers: PoiHudMarkerState[];
  sonarHudState: SonarHudState;
  shipIndicator: OffScreenIndicatorState;
  stationIndicator: StationIndicatorState;
  missionMarker: OffScreenIndicatorState & { label: string };
  activeExplorePoiPos: THREE.Vector3;
  resetCollectState: () => void;
}

/**
 * Coordinates imperative HUD updates (indicators, sonar, compass, fuel/hull)
 * and throttled React telemetry snapshots with zero per-frame allocations.
 */
export class FlightHudEmitter {
  public lastIndicator: OffScreenIndicatorState | null = null;
  public lastTelemetryEmit = -1;
  private lastFastTelemetryEmit = -1;
  private lastEmittedFuelPct = -1;
  private lastEmittedHullPct = -1;
  private lastEmittedReserve = false;

  public sonarCooldownRemaining = 0;
  public sonarRevealRemaining = 0;
  public sonarWaveElapsed = -1;
  private sonarHudWasBusy = false;
  private sonarMarkersHadActive = false;
  private shipIndicatorVisible = false;
  private shipIndicatorHadActive = false;
  private stationIndicatorHadActive = false;
  private missionMarkerHadActive = false;
  private lockedTargetHadActive = false;
  private readonly lockedTargetScratch: OffScreenIndicatorState = {
    active: false,
    x: 0,
    y: 0,
    angleDeg: 0,
    distance: 0,
    color: '#fbbf24',
    onScreen: false,
  };
  public hasActiveExplorePoi = false;

  public frameTPoiHud = 0;
  public frameTAutosave = 0;

  private lastTelePlayerMode: PlayerMode | '' = '';
  private lastTeleCharCam: CharacterCameraMode | '' = '';
  private lastTeleJetpack = false;
  private lastTeleDampeners = true;
  private lastTeleLandingState: LandingState | '' = '';
  private lastTeleCanLand = false;
  private lastTeleCanBoardShip = false;
  private lastTeleCollectAvail = false;
  private lastTeleCollectLabel = '';
  private lastTeleNearStation = false;
  private lastTeleStationKiosk = '';
  private lastTeleStationLabel = '';
  private lastTeleWaypoints = -1;
  private lastTeleQuality: QualityLevel | -1 = -1;
  private lastTeleTargetLocked = false;
  private lastTeleCredits = -1;
  private lastTeleInvCount = -1;
  private lastTeleMissionSeed = -1;
  private lastTeleCompletedCount = -1;

  private readonly stationColliderStatsOut: StationColliderStats = {
    obb: 0,
    cyl: 0,
    sphere: 0,
    shipTests: 0,
    charTests: 0,
    avgMs: 0,
    worstMs: 0,
  };

  public resetFuelHullCache(): void {
    this.lastEmittedFuelPct = -1;
    this.lastEmittedHullPct = -1;
    this.lastEmittedReserve = false;
  }

  public resetSonarTimers(): void {
    this.sonarCooldownRemaining = 0;
    this.sonarRevealRemaining = 0;
    this.sonarWaveElapsed = -1;
  }

  public clearSonarMarkers(ctx: FlightHudContext): void {
    if (!this.sonarMarkersHadActive) return;
    for (let i = 0; i < ctx.sonarMarkers.length; i++) {
      ctx.sonarMarkers[i].active = false;
    }
    ctx.callbacks.onSonarMarkersFrame?.(ctx.sonarMarkers, 0);
    this.sonarMarkersHadActive = false;
  }

  public clearTitleScreenOverlays(ctx: FlightHudContext): void {
    if (this.shipIndicatorHadActive) {
      ctx.shipIndicator.active = false;
      ctx.callbacks.onShipIndicatorFrame?.(ctx.shipIndicator);
      this.shipIndicatorHadActive = false;
    }
    if (this.stationIndicatorHadActive) {
      ctx.stationIndicator.active = false;
      ctx.stationIndicator.sonarFlash = 0;
      ctx.stationIndicator.alpha = 0;
      ctx.callbacks.onStationIndicatorFrame?.(ctx.stationIndicator);
      this.stationIndicatorHadActive = false;
    }
    this.clearSonarMarkers(ctx);
    if (this.missionMarkerHadActive) {
      ctx.missionMarker.active = false;
      ctx.callbacks.onMissionMarkerFrame?.(ctx.missionMarker);
      this.missionMarkerHadActive = false;
    }
  }

  public emitFuelHullIfChanged(ctx: FlightHudContext): void {
    const snap = ctx.playerState;
    const maxFuel = Math.max(snap.getMaxFuel(), 1);
    const fuelPct = Math.round(
      Math.min(100, Math.max(0, (snap.fuel / maxFuel) * 100)),
    );
    const hullPct = Math.round(Math.min(100, Math.max(0, snap.hull)));
    const reserve = snap.isReserveMode();
    if (
      fuelPct !== this.lastEmittedFuelPct ||
      hullPct !== this.lastEmittedHullPct ||
      reserve !== this.lastEmittedReserve
    ) {
      this.lastEmittedFuelPct = fuelPct;
      this.lastEmittedHullPct = hullPct;
      this.lastEmittedReserve = reserve;
      ctx.callbacks.onFuelHullFrame?.(
        snap.fuel,
        maxFuel,
        snap.hull,
        100,
        reserve,
      );
    }
  }

  public updateHudFrame(
    ctx: FlightHudContext,
    dt: number,
    elapsed: number,
    focusPos: THREE.Vector3,
    measureDebug: boolean,
  ): void {
    this.lastIndicator = computeOffScreenIndicator(
      ctx.cameraRig.camera,
      ctx.beaconController.position,
      ctx.viewportW,
      ctx.viewportH,
      ctx.config.backdrop.indicatorMargin,
    );
    ctx.callbacks.onIndicatorFrame?.(this.lastIndicator);

    if (
      ctx.targetLocked &&
      ctx.lockedTargetKind !== 'none' &&
      !ctx.titleScreenActive &&
      !ctx.benchmarkActive &&
      !ctx.descentBenchmarkActive &&
      ctx.playerMode === 'ship'
    ) {
      const targetColor =
        ctx.lockedTargetKind === 'drone'
          ? '#fb7185'
          : ctx.lockedTargetKind === 'station'
            ? '#38bdf8'
            : ctx.lockedTargetKind === 'planet'
              ? '#34d399'
              : '#fbbf24';
      computeOffScreenIndicatorInto(
        ctx.cameraRig.camera,
        ctx.lockedTargetPos,
        ctx.viewportW,
        ctx.viewportH,
        ctx.config.backdrop.indicatorMargin,
        this.lockedTargetScratch,
        targetColor,
      );
      ctx.lockedTargetHudState.active = true;
      ctx.lockedTargetHudState.kind = ctx.lockedTargetKind;
      ctx.lockedTargetHudState.label =
        ctx.lockedTargetKind === 'drone'
          ? 'Drone Guardião'
          : ctx.lockedTargetKind === 'station'
            ? 'Estação Aetheris-9'
            : ctx.lockedTargetKind === 'planet'
              ? 'Planeta'
              : 'Beacon';
      ctx.lockedTargetHudState.x = this.lockedTargetScratch.x;
      ctx.lockedTargetHudState.y = this.lockedTargetScratch.y;
      ctx.lockedTargetHudState.onScreen = this.lockedTargetScratch.onScreen;
      ctx.lockedTargetHudState.distance =
        ctx.lockedTargetKind === 'planet'
          ? Math.max(
              0,
              this.lockedTargetScratch.distance -
                ctx.config.planet.planetRadius,
            )
          : this.lockedTargetScratch.distance;
      ctx.lockedTargetHudState.angleDeg = this.lockedTargetScratch.angleDeg;
      ctx.callbacks.onLockedTargetFrame?.(ctx.lockedTargetHudState);
      this.lockedTargetHadActive = true;
    } else if (this.lockedTargetHadActive) {
      ctx.lockedTargetHudState.active = false;
      ctx.lockedTargetHudState.kind = 'none';
      ctx.callbacks.onLockedTargetFrame?.(ctx.lockedTargetHudState);
      this.lockedTargetHadActive = false;
    }

    // Sonar cooldown, wave pulse & reveal timer
    if (ctx.diagnostics.noSonarCooldown) {
      this.sonarCooldownRemaining = 0;
    } else if (this.sonarCooldownRemaining > 0) {
      this.sonarCooldownRemaining = Math.max(
        0,
        this.sonarCooldownRemaining - dt,
      );
    }
    if (this.sonarRevealRemaining > 0) {
      this.sonarRevealRemaining = Math.max(0, this.sonarRevealRemaining - dt);
    }
    if (this.sonarWaveElapsed >= 0) {
      this.sonarWaveElapsed += dt;
      if (this.sonarWaveElapsed >= 1.2) {
        this.sonarWaveElapsed = -1;
      }
    }

    const sonarWaveProg =
      this.sonarWaveElapsed >= 0
        ? Math.min(1, this.sonarWaveElapsed / 1.2)
        : -1;
    const sonarRevealAlpha =
      this.sonarRevealRemaining <= 0
        ? 0
        : this.sonarRevealRemaining < SONAR_FADE_SEC
          ? this.sonarRevealRemaining / SONAR_FADE_SEC
          : 1;
    const sonarCooldownProg =
      ctx.diagnostics.noSonarCooldown || this.sonarCooldownRemaining <= 0
        ? 1
        : 1 - this.sonarCooldownRemaining / SONAR_COOLDOWN_SEC;
    const sonarStationFlash =
      sonarWaveProg >= 0 ? Math.sin(sonarWaveProg * Math.PI) : 0;

    const sonarBusyNow =
      sonarWaveProg >= 0 ||
      this.sonarCooldownRemaining > 0 ||
      this.sonarRevealRemaining > 0;
    if (sonarBusyNow || this.sonarHudWasBusy) {
      ctx.sonarHudState.waveProgress = sonarWaveProg;
      ctx.sonarHudState.revealAlpha = sonarRevealAlpha;
      ctx.sonarHudState.cooldownProgress = sonarCooldownProg;
      ctx.sonarHudState.cooldownSec = this.sonarCooldownRemaining;
      ctx.sonarHudState.stationFlash = sonarStationFlash;
      ctx.callbacks.onSonarHudFrame?.(ctx.sonarHudState);
      this.sonarHudWasBusy = sonarBusyNow;
    }

    if (!ctx.descentBenchmarkActive) {
      // Ship indicator (character mode only, > 60 m show, < 40 m hide)
      if (ctx.playerMode === 'character') {
        const shipDist = ctx.character.root.position.distanceTo(
          ctx.physics.shipRoot.position,
        );
        if (shipDist > 60) {
          this.shipIndicatorVisible = true;
        } else if (shipDist < 40) {
          this.shipIndicatorVisible = false;
        }
        if (this.shipIndicatorVisible) {
          computeOffScreenIndicatorInto(
            ctx.cameraRig.camera,
            ctx.physics.shipRoot.position,
            ctx.viewportW,
            ctx.viewportH,
            ctx.config.backdrop.indicatorMargin,
            ctx.shipIndicator,
            '#22d3ee',
          );
          ctx.callbacks.onShipIndicatorFrame?.(ctx.shipIndicator);
          this.shipIndicatorHadActive = true;
        } else if (this.shipIndicatorHadActive) {
          ctx.shipIndicator.active = false;
          ctx.callbacks.onShipIndicatorFrame?.(ctx.shipIndicator);
          this.shipIndicatorHadActive = false;
        }
      } else {
        this.shipIndicatorVisible = false;
        if (this.shipIndicatorHadActive) {
          ctx.shipIndicator.active = false;
          ctx.callbacks.onShipIndicatorFrame?.(ctx.shipIndicator);
          this.shipIndicatorHadActive = false;
        }
      }

      // Station indicator (sonar-only at any distance, hidden inside gravity zone)
      const inStationGravity =
        (ctx.playerMode === 'character' &&
          ctx.character.activeBody === 'station') ||
        ctx.stationManager.isInsideGravityZone(focusPos);
      if (this.sonarRevealRemaining > 0 && !inStationGravity) {
        const stationState = ctx.stationManager.getStationState();
        computeOffScreenIndicatorInto(
          ctx.cameraRig.camera,
          stationState.center,
          ctx.viewportW,
          ctx.viewportH,
          ctx.config.backdrop.indicatorMargin,
          ctx.stationIndicator,
          '#c084fc',
        );
        ctx.stationIndicator.sonarFlash = sonarStationFlash;
        ctx.stationIndicator.alpha = sonarRevealAlpha;
        ctx.callbacks.onStationIndicatorFrame?.(ctx.stationIndicator);
        this.stationIndicatorHadActive = true;
      } else if (this.stationIndicatorHadActive) {
        ctx.stationIndicator.active = false;
        ctx.stationIndicator.sonarFlash = 0;
        ctx.stationIndicator.alpha = 0;
        ctx.callbacks.onStationIndicatorFrame?.(ctx.stationIndicator);
        this.stationIndicatorHadActive = false;
      }
    } else {
      this.shipIndicatorVisible = false;
      if (this.shipIndicatorHadActive) {
        ctx.shipIndicator.active = false;
        ctx.callbacks.onShipIndicatorFrame?.(ctx.shipIndicator);
        this.shipIndicatorHadActive = false;
      }
      if (this.stationIndicatorHadActive) {
        ctx.stationIndicator.active = false;
        ctx.stationIndicator.sonarFlash = 0;
        ctx.stationIndicator.alpha = 0;
        ctx.callbacks.onStationIndicatorFrame?.(ctx.stationIndicator);
        this.stationIndicatorHadActive = false;
      }
    }

    if (!ctx.descentBenchmarkActive) {
      const tPoiHudStart = measureDebug ? performance.now() : 0;
      if (!ctx.diagnostics.noPois && this.sonarRevealRemaining > 0) {
        const sonarRange = getSonarRange(ctx.playerState.upgrades);
        const sonarCands = ctx.poiManager.fillSonarCandidates(
          focusPos,
          sonarRange,
          elapsed,
        );
        let anySonarActive = false;
        for (let i = 0; i < ctx.sonarMarkers.length; i++) {
          const cand = sonarCands[i];
          const marker = ctx.sonarMarkers[i];
          if (cand && cand.id >= 0) {
            computeOffScreenIndicatorInto(
              ctx.cameraRig.camera,
              cand.worldPos,
              ctx.viewportW,
              ctx.viewportH,
              ctx.config.backdrop.indicatorMargin,
              marker,
              POI_COLORS[cand.type],
            );
            marker.type = cand.type;
            marker.label = POI_LABELS[cand.type];
            anySonarActive = true;
          } else {
            marker.active = false;
          }
        }
        if (anySonarActive || this.sonarMarkersHadActive) {
          ctx.callbacks.onSonarMarkersFrame?.(
            ctx.sonarMarkers,
            sonarRevealAlpha,
          );
          this.sonarMarkersHadActive = anySonarActive;
        }
      } else if (this.sonarMarkersHadActive) {
        for (let i = 0; i < ctx.sonarMarkers.length; i++) {
          ctx.sonarMarkers[i].active = false;
        }
        ctx.callbacks.onSonarMarkersFrame?.(ctx.sonarMarkers, 0);
        this.sonarMarkersHadActive = false;
      }
      if (measureDebug) this.frameTPoiHud = performance.now() - tPoiHudStart;

      if (!ctx.benchmarkActive) {
        ctx.callbacks.onCollectHudFrame?.(ctx.collectHudState);
      } else {
        ctx.resetCollectState();
        ctx.callbacks.onCollectHudFrame?.(ctx.collectHudState);
      }

      const tSaveStart = performance.now();
      if (!ctx.diagnostics.noAutosave && ctx.playerState.dirty) {
        const fastFlight =
          ctx.playerMode === 'ship' &&
          ctx.physics.landing.state === 'flying' &&
          ctx.framePhysSpeed > 12;
        if (!fastFlight) {
          ctx.playerState.requestSave(tSaveStart, true);
        }
      }
      this.frameTAutosave = performance.now() - tSaveStart;

      // Active explore mission target check + dedicated HUD marker
      if (ctx.playerState.syncMissionHour()) {
        this.lastTelemetryEmit = -1;
      }
      let activeExploreMission: StationMission | null = null;
      const missions = ctx.playerState.activeMissions;
      for (let i = 0; i < missions.length; i++) {
        const m = missions[i];
        if (m.type === 'explore' && !m.visited && m.poiId !== undefined) {
          if (ctx.poiManager.getPoiWorldPos(m.poiId, _poiPos)) {
            if (focusPos.distanceToSquared(_poiPos) <= 35 * 35) {
              if (ctx.playerState.markExplorePoiVisited(m.poiId)) {
                ctx.soundEngine.playCollect('ruin');
                ctx.callbacks.onHudToast?.({
                  text: 'Ruínas exploradas! Volte ao Despacho para entregar.',
                  tone: 'success',
                });
                this.lastTelemetryEmit = -1;
              }
            } else if (!activeExploreMission) {
              activeExploreMission = m;
            }
          }
        }
      }
      if (
        activeExploreMission &&
        activeExploreMission.poiId !== undefined &&
        ctx.poiManager.getPoiWorldPos(activeExploreMission.poiId, _poiPos)
      ) {
        ctx.activeExplorePoiPos.copy(_poiPos);
        this.hasActiveExplorePoi = true;
        computeOffScreenIndicatorInto(
          ctx.cameraRig.camera,
          _poiPos,
          ctx.viewportW,
          ctx.viewportH,
          ctx.config.backdrop.indicatorMargin,
          ctx.missionMarker,
          '#fbbf24',
        );
        ctx.missionMarker.label =
          activeExploreMission.poiSectorLabel ?? 'Ruínas (Missão)';
        ctx.callbacks.onMissionMarkerFrame?.(ctx.missionMarker);
        this.missionMarkerHadActive = true;
      } else {
        this.hasActiveExplorePoi = false;
        if (this.missionMarkerHadActive) {
          ctx.missionMarker.active = false;
          ctx.callbacks.onMissionMarkerFrame?.(ctx.missionMarker);
          this.missionMarkerHadActive = false;
        }
      }
    } else {
      this.hasActiveExplorePoi = false;
      if (this.sonarMarkersHadActive) {
        for (let i = 0; i < ctx.sonarMarkers.length; i++) {
          ctx.sonarMarkers[i].active = false;
        }
        ctx.callbacks.onSonarMarkersFrame?.(ctx.sonarMarkers, 0);
        this.sonarMarkersHadActive = false;
      }
      if (this.missionMarkerHadActive) {
        ctx.missionMarker.active = false;
        ctx.callbacks.onMissionMarkerFrame?.(ctx.missionMarker);
        this.missionMarkerHadActive = false;
      }
      ctx.resetCollectState();
      ctx.callbacks.onCollectHudFrame?.(ctx.collectHudState);
    }

    ctx.callbacks.onReentryFrame?.(
      ctx.physics.reentryIntensity,
      ctx.diagnostics.noReentryGlow,
    );

    if (ctx.callbacks.onHorizonFrame) {
      const camPos = ctx.cameraRig.camera.position;
      const camDist2 = camPos.length();
      let groundR = ctx.config.planet.planetRadius;
      if (camDist2 > 0.001 && camDist2 < ctx.config.planet.planetRadius + 25) {
        _shipDir.copy(camPos).divideScalar(camDist2);
        groundR = ctx.planetManager.getRenderedSurfaceRadiusAt(
          _shipDir.x,
          _shipDir.y,
          _shipDir.z,
        );
      }
      ctx.callbacks.onHorizonFrame(
        computeHorizonHud(
          ctx.cameraRig.camera,
          ctx.config.planet.planetRadius,
          groundR,
          ctx.config.planet.atmosphereHeight,
          ctx.playerMode === 'character' ? 'chase' : ctx.config.cameraMode,
          ctx.viewportW,
          ctx.viewportH,
        ),
      );
    }

    if (ctx.callbacks.onCompassFrame && !ctx.titleScreenActive) {
      const cam = ctx.cameraRig.camera;
      cam.getWorldDirection(_cmpFwd);
      _cmpRight.set(1, 0, 0).applyQuaternion(cam.quaternion).normalize();
      const focusLenSq = focusPos.lengthSq();
      if (focusLenSq > 1) {
        _cmpUp.copy(focusPos).divideScalar(Math.sqrt(focusLenSq));
      } else {
        _cmpUp.copy(_cmpWorldY);
      }
      // Build local tangent north/east vectors without polar singularity
      const refDot = Math.abs(_cmpUp.dot(_cmpWorldY));
      _cmpNorth
        .copy(refDot < 0.9 ? _cmpWorldY : _cmpWorldZ)
        .addScaledVector(_cmpUp, -(refDot < 0.9 ? _cmpUp.y : -_cmpUp.z))
        .normalize();
      _cmpEast.crossVectors(_cmpNorth, _cmpUp).normalize();
      _cmpHorizFwd
        .copy(_cmpFwd)
        .addScaledVector(_cmpUp, -_cmpFwd.dot(_cmpUp));
      let headingDeg = 0;
      if (_cmpHorizFwd.lengthSq() > 0.0001) {
        _cmpHorizFwd.normalize();
        const rad = Math.atan2(
          _cmpHorizFwd.dot(_cmpEast),
          _cmpHorizFwd.dot(_cmpNorth),
        );
        headingDeg = ((rad * 180) / Math.PI + 360) % 360;
      }

      const camPos = cam.position;
      const radToDeg = 180 / Math.PI;

      const stationCenter = ctx.stationManager.getStationState().center;
      _cmpToTarget.subVectors(stationCenter, camPos);
      const stationActive = _cmpToTarget.lengthSq() > 16;
      const stationAngle = stationActive
        ? Math.atan2(_cmpToTarget.dot(_cmpRight), _cmpToTarget.dot(_cmpFwd)) *
          radToDeg
        : 0;

      const shipActive = ctx.playerMode === 'character';
      let shipAngle = 0;
      if (shipActive) {
        _cmpToTarget.subVectors(ctx.physics.shipRoot.position, camPos);
        if (_cmpToTarget.lengthSq() > 4) {
          shipAngle =
            Math.atan2(_cmpToTarget.dot(_cmpRight), _cmpToTarget.dot(_cmpFwd)) *
            radToDeg;
        }
      }

      _cmpToTarget.subVectors(ctx.beaconController.position, camPos);
      const beaconActive = _cmpToTarget.lengthSq() > 1;
      const beaconAngle = beaconActive
        ? Math.atan2(_cmpToTarget.dot(_cmpRight), _cmpToTarget.dot(_cmpFwd)) *
          radToDeg
        : 0;

      let missionAngle = 0;
      if (this.hasActiveExplorePoi) {
        _cmpToTarget.subVectors(ctx.activeExplorePoiPos, camPos);
        if (_cmpToTarget.lengthSq() > 1) {
          missionAngle =
            Math.atan2(_cmpToTarget.dot(_cmpRight), _cmpToTarget.dot(_cmpFwd)) *
            radToDeg;
        }
      }

      ctx.callbacks.onCompassFrame(
        headingDeg,
        stationAngle,
        stationActive,
        shipAngle,
        shipActive,
        beaconAngle,
        beaconActive,
        missionAngle,
        this.hasActiveExplorePoi,
      );
    }

    if (
      elapsed - this.lastFastTelemetryEmit >= 0.12 ||
      this.lastTelemetryEmit < 0
    ) {
      this.lastFastTelemetryEmit = elapsed;

      const charOffPlanet =
        ctx.playerMode === 'character' &&
        (ctx.character.activeBody === 'moon' ||
          ctx.character.activeBody === 'station');
      const fastSpeed =
        ctx.playerMode === 'character'
          ? ctx.character.speed
          : ctx.physics.velocity.length();
      const fastAlt =
        ctx.playerMode === 'character'
          ? ctx.character.altitude
          : ctx.physics.shipAltitude;
      const fastInSpace = charOffPlanet ? true : ctx.physics.inSpace;
      const fastAtmoPct = charOffPlanet ? 0 : ctx.physics.atmospherePct;
      const fastAltitudeActive =
        ctx.playerMode === 'character'
          ? ctx.character.activeBody === 'planet' ||
            ctx.character.activeBody === 'moon'
          : ctx.physics.altitudeActive;
      const fastFps = Math.round(1 / Math.max(ctx.avgFpsDt, 0.001));

      ctx.callbacks.onFastTelemetry?.(
        fastSpeed,
        fastAlt,
        fastInSpace,
        fastAtmoPct,
        ctx.isBoosting,
        ctx.physics.turboCharge,
        ctx.physics.turboExhausted,
        fastFps,
        ctx.playerMode,
        fastAltitudeActive,
      );

      const curLandingState = ctx.physics.landing.state;
      let curCanLand = this.lastTeleCanLand;
      if (ctx.playerMode === 'ship' && curLandingState === 'flying') {
        if (
          ctx.physics.shipAltitude < 45 ||
          ctx.stationManager.isNearStation(ctx.physics.shipRoot.position, 60)
        ) {
          curCanLand = ctx.physics.landing.evaluate(
            ctx.physics.shipRoot.position,
            ctx.physics.velocity,
            ctx.planetManager,
            ctx.stationManager,
          ).canLand;
        } else {
          curCanLand = false;
        }
      } else {
        curCanLand = false;
      }

      const invCount = ctx.playerState.getInventoryCount();
      const completedCount = ctx.playerState.completedOfferIds.length;
      const discreteChanged =
        ctx.playerMode !== this.lastTelePlayerMode ||
        ctx.config.characterCamera !== this.lastTeleCharCam ||
        ctx.character.jetpackEnabled !== this.lastTeleJetpack ||
        ctx.character.dampenersEnabled !== this.lastTeleDampeners ||
        curLandingState !== this.lastTeleLandingState ||
        curCanLand !== this.lastTeleCanLand ||
        ctx.canBoardShip !== this.lastTeleCanBoardShip ||
        ctx.collectHudState.available !== this.lastTeleCollectAvail ||
        ctx.collectHudState.label !== this.lastTeleCollectLabel ||
        ctx.nearStationInteract !== this.lastTeleNearStation ||
        (ctx.stationInteractKiosk ?? '') !== this.lastTeleStationKiosk ||
        ctx.stationInteractLabel !== this.lastTeleStationLabel ||
        ctx.waypointsCaptured !== this.lastTeleWaypoints ||
        ctx.qualityScaler.getLevel() !== this.lastTeleQuality ||
        ctx.targetLocked !== this.lastTeleTargetLocked ||
        ctx.playerState.credits !== this.lastTeleCredits ||
        invCount !== this.lastTeleInvCount ||
        ctx.playerState.missionRefreshSeed !== this.lastTeleMissionSeed ||
        completedCount !== this.lastTeleCompletedCount;

      if (
        this.lastTelemetryEmit < 0 ||
        discreteChanged ||
        (ctx.settingsPanelOpen && elapsed - this.lastTelemetryEmit >= 0.5)
      ) {
        this.lastTelemetryEmit = elapsed;
        this.emitTelemetry(ctx);
      }
    }
  }

  public emitTelemetry(ctx: FlightHudContext): void {
    const focusPos =
      ctx.playerMode === 'character'
        ? ctx.character.root.position
        : ctx.physics.shipRoot.position;
    const targetDist = focusPos.distanceTo(ctx.beaconController.position);
    if (ctx.playerMode === 'character') {
      _shipForward.copy(ctx.character.forwardDir);
    } else {
      _shipForward.set(0, 0, -1).applyQuaternion(ctx.physics.shipQuat);
    }
    const heading =
      ((THREE.MathUtils.radToDeg(Math.atan2(_shipForward.x, -_shipForward.z)) %
        360) +
        360) %
      360;

    let biome = '';
    if (!ctx.physics.inSpace) {
      const lenSq = focusPos.lengthSq();
      if (lenSq > 0.0001) {
        _shipDir.copy(focusPos).divideScalar(Math.sqrt(lenSq));
        const rawH = getPlanetTerrainHeight(
          _shipDir.x,
          _shipDir.y,
          _shipDir.z,
          ctx.config.planet.planetRadius,
          ctx.config.planet.noiseScale,
          ctx.config.planet.maxHeight,
        );
        const safeMaxH = Math.max(ctx.config.planet.maxHeight, 0.001);
        biome = getBiomeName(
          _shipDir.x,
          _shipDir.y,
          _shipDir.z,
          THREE.MathUtils.clamp(rawH / safeMaxH, -1, 1),
          ctx.config.planet.seaLevel,
        );
      }
    }

    const landingState = ctx.physics.landing.state;
    let canLand = false;
    let landHint = '';
    if (landingState === 'flying') {
      const evalRes = ctx.physics.landing.evaluate(
        ctx.physics.shipRoot.position,
        ctx.physics.velocity,
        ctx.planetManager,
        ctx.stationManager,
      );
      canLand = evalRes.canLand;
      landHint = evalRes.hint;
    }

    const floraStats = ctx.floraManager.getStats();
    const renderCalls = ctx.renderer.info.render.calls;
    const terrainDraws = ctx.planetManager.getVisiblePatchCount();
    const floraDraws = floraStats.activeMeshes;
    const otherDraws = Math.max(0, renderCalls - terrainDraws - floraDraws);
    const fps = Math.round(1 / Math.max(ctx.avgFpsDt, 0.001));
    let worstFps = fps;
    if (ctx.fpsHistoryCount > 0) {
      let minFps1s = Infinity;
      for (let i = 0; i < ctx.fpsHistoryCount; i++) {
        if (ctx.fpsHistory1s[i] < minFps1s) {
          minFps1s = ctx.fpsHistory1s[i];
        }
      }
      if (Number.isFinite(minFps1s)) {
        worstFps = Math.round(minFps1s);
      }
    }
    const cpuFrameMs = ctx.avgCpuMs;

    const speed =
      ctx.playerMode === 'character'
        ? ctx.character.speed
        : ctx.physics.velocity.length();
    const altitude =
      ctx.playerMode === 'character'
        ? ctx.character.altitude
        : ctx.physics.shipAltitude;
    const charOffPlanet =
      ctx.playerMode === 'character' &&
      (ctx.character.activeBody === 'moon' ||
        ctx.character.activeBody === 'station');

    this.lastTelePlayerMode = ctx.playerMode;
    this.lastTeleCharCam = ctx.config.characterCamera;
    this.lastTeleJetpack = ctx.character.jetpackEnabled;
    this.lastTeleDampeners = ctx.character.dampenersEnabled;
    this.lastTeleLandingState = landingState;
    this.lastTeleCanLand = canLand;
    this.lastTeleCanBoardShip = ctx.canBoardShip;
    this.lastTeleCollectAvail = ctx.collectHudState.available;
    this.lastTeleCollectLabel = ctx.collectHudState.label;
    this.lastTeleNearStation = ctx.nearStationInteract;
    this.lastTeleStationKiosk = ctx.stationInteractKiosk ?? '';
    this.lastTeleStationLabel = ctx.stationInteractLabel;
    this.lastTeleWaypoints = ctx.waypointsCaptured;
    this.lastTeleQuality = ctx.qualityScaler.getLevel();
    this.lastTeleTargetLocked = ctx.targetLocked;
    this.lastTeleCredits = ctx.playerState.credits;
    this.lastTeleInvCount = ctx.playerState.getInventoryCount();
    this.lastTeleMissionSeed = ctx.playerState.missionRefreshSeed;
    this.lastTeleCompletedCount = ctx.playerState.completedOfferIds.length;

    ctx.stationManager.getColliderStats(this.stationColliderStatsOut);

    const altitudeActive =
      ctx.playerMode === 'character'
        ? ctx.character.activeBody === 'planet' ||
          ctx.character.activeBody === 'moon'
        : ctx.physics.altitudeActive;

    ctx.callbacks.onTelemetry({
      speed,
      altitude,
      altitudeActive,
      headingDeg: heading,
      inSpace: charOffPlanet ? true : ctx.physics.inSpace,
      atmospherePct: charOffPlanet ? 0 : ctx.physics.atmospherePct,
      biome,
      planetPatches: ctx.planetManager.patchCount,
      targetDistance: targetDist,
      targetZone: ctx.beaconController.targetZone,
      waypointsCaptured: ctx.waypointsCaptured,
      targetLocked: ctx.targetLocked,
      reentryIntensity: ctx.physics.reentryIntensity,
      isThrusting: ctx.isThrusting,
      isBoosting: ctx.isBoosting,
      turboCharge: ctx.physics.turboCharge,
      turboExhausted: ctx.physics.turboExhausted,
      playerMode: ctx.playerMode,
      characterCamera: ctx.config.characterCamera,
      jetpackEnabled: ctx.character.jetpackEnabled,
      dampenersEnabled: ctx.character.dampenersEnabled,
      qualityLevel: ctx.qualityScaler.getLevel(),
      fps,
      worstFps,
      cpuFrameMs,
      floraInstances: floraStats.instancesDrawn,
      floraGroups: floraStats.groupsActive,
      renderCalls,
      terrainDraws,
      floraDraws,
      otherDraws,
      otherBreakdown: { ...ctx.otherBreakdown },
      landingState,
      canLand,
      canBoardShip: ctx.canBoardShip,
      landHint,
      collectAvailable: ctx.collectHudState.available,
      collectLabel: ctx.collectHudState.label,
      nearStationInteract: ctx.nearStationInteract,
      stationInteractKiosk: ctx.stationInteractKiosk,
      stationInteractLabel: ctx.stationInteractLabel,
      stationColliderStats: { ...this.stationColliderStatsOut },
      player: ctx.playerState.createSnapshot(),
      indicator:
        this.lastIndicator ??
        computeOffScreenIndicator(
          ctx.cameraRig.camera,
          ctx.beaconController.position,
          ctx.viewportW,
          ctx.viewportH,
          ctx.config.backdrop.indicatorMargin,
        ),
    });
  }
}
