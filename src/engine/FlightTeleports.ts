import * as THREE from 'three';
import {
  LandingState,
  PlayerMode,
  SimulationConfig,
} from '../types/simulation';
import { CameraRig } from './CameraRig';
import { CharacterController } from './CharacterController';
import { FlightEngineCallbacks } from './flightEngineTypes';
import { FlightPhysics } from './FlightPhysics';
import { PlanetTerrainManager } from './PlanetTerrainManager';
import { PoiManager } from './PoiManager';
import { ShipModelHandle } from './proceduralModels';
import {
  AIRLOCK_R,
  SpaceStationManager,
  StationTestSpot,
} from './SpaceStationManager';

// Pre-allocated scratch helpers (Zero GC)
const _poiPos = new THREE.Vector3();
const _poiNormal = new THREE.Vector3();
const _poiLandDir = new THREE.Vector3();
const _poiTangA = new THREE.Vector3();
const _poiTangB = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _back = new THREE.Vector3();
const _right = new THREE.Vector3();
const _basis = new THREE.Matrix4();
const _snapCamPos = new THREE.Vector3();
const _snapLookAt = new THREE.Vector3();
const _snapUp = new THREE.Vector3();

export interface FlightTeleportContext {
  playerMode: PlayerMode;
  config: SimulationConfig;
  physics: FlightPhysics;
  character: CharacterController;
  shipModel: ShipModelHandle;
  planetManager: PlanetTerrainManager;
  poiManager: PoiManager;
  stationManager: SpaceStationManager;
  cameraRig: CameraRig;
  elapsed: number;
  callbacks: FlightEngineCallbacks;
  onLandedFromTeleport: (prevLandingState: LandingState) => void;
}

export function runTeleportToNearestPoi(ctx: FlightTeleportContext): void {
  const focusPos =
    ctx.playerMode === 'character'
      ? ctx.character.root.position
      : ctx.physics.shipRoot.position;
  const refPos =
    focusPos.length() > ctx.config.planet.planetRadius + 120
      ? _poiPos.set(0, ctx.config.planet.planetRadius, 0)
      : focusPos;

  const hit = ctx.poiManager.getNearestPlanetPoi(refPos, _poiPos, _poiNormal);
  if (!hit.found) {
    ctx.callbacks.onHudToast?.({
      text: 'Nenhum POI disponível no planeta',
      tone: 'warn',
    });
    return;
  }

  const poiLen = _poiPos.length();
  if (poiLen > 0.001) {
    _poiLandDir.copy(_poiPos).divideScalar(poiLen);
  } else {
    _poiLandDir.set(0, 1, 0);
  }

  if (Math.abs(_poiLandDir.y) < 0.9) {
    _poiTangA.set(0, 1, 0);
  } else {
    _poiTangA.set(1, 0, 0);
  }
  _poiTangA.crossVectors(_poiTangA, _poiLandDir).normalize();
  _poiTangB.crossVectors(_poiLandDir, _poiTangA).normalize();

  const theta = 18 / Math.max(ctx.config.planet.planetRadius, 30);
  let chosenDirSet = false;
  for (let k = 0; k < 8; k++) {
    const ang = (k / 8) * Math.PI * 2;
    _dir
      .copy(_poiLandDir)
      .multiplyScalar(Math.cos(theta))
      .addScaledVector(_poiTangA, Math.sin(theta) * Math.cos(ang))
      .addScaledVector(_poiTangB, Math.sin(theta) * Math.sin(ang))
      .normalize();
    const rawNorm = ctx.planetManager.getRawHeightNormAt(
      _dir.x,
      _dir.y,
      _dir.z,
    );
    if (rawNorm > ctx.planetManager.getSeaLevel() + 0.02) {
      chosenDirSet = true;
      break;
    }
  }
  if (!chosenDirSet) {
    _dir
      .copy(_poiLandDir)
      .multiplyScalar(Math.cos(theta))
      .addScaledVector(_poiTangA, Math.sin(theta))
      .normalize();
  }

  ctx.physics.restoreToLandingSpot(
    _dir,
    'planet',
    ctx.planetManager,
    _snapCamPos,
    _snapLookAt,
    _snapUp,
  );
  ctx.onLandedFromTeleport('flying');

  // Aim astronaut & camera directly toward the POI so POI + smoke + HUD marker are centered on screen
  if (ctx.playerMode === 'character') {
    _forward
      .subVectors(_poiPos, ctx.character.root.position)
      .addScaledVector(ctx.character.upDir, 0.8);
    const radialPart = _forward.dot(ctx.character.upDir);
    _forward.addScaledVector(ctx.character.upDir, -radialPart);
    if (_forward.lengthSq() > 0.0001) {
      _forward.normalize();
      ctx.character.forwardDir.copy(_forward);
      ctx.character.rightDir
        .crossVectors(_forward, ctx.character.upDir)
        .normalize();
      ctx.character.aimDir.copy(_forward);
      ctx.character.lookPitchRad = -0.05;
      _back.copy(_forward).negate();
      _basis.makeBasis(
        ctx.character.rightDir,
        ctx.character.upDir,
        _back,
      );
      ctx.character.model.group.quaternion.setFromRotationMatrix(_basis);
    }
    _snapCamPos
      .copy(ctx.character.root.position)
      .addScaledVector(ctx.character.upDir, 2.2)
      .addScaledVector(ctx.character.forwardDir, -4.6)
      .addScaledVector(ctx.character.rightDir, 0.75);
    _snapLookAt.copy(_poiPos).addScaledVector(_poiNormal, 0.9);
    ctx.cameraRig.snapTo(
      _snapCamPos,
      _snapLookAt,
      ctx.character.upDir,
      true,
    );
  }

  ctx.callbacks.onHudToast?.({
    text: `Teleportado próximo a ${hit.label}`,
    tone: 'info',
  });
}

export function runTeleportToStationPlatform1(
  ctx: FlightTeleportContext,
): void {
  ctx.physics.landOnStation(
    ctx.stationManager,
    ctx.planetManager,
    _snapCamPos,
    _snapLookAt,
    _snapUp,
    undefined,
    0,
  );
  ctx.onLandedFromTeleport('flying');

  const st = ctx.stationManager.getStationState();
  if (ctx.playerMode === 'character') {
    // Face inward (-Z in station local for Platform 1 along +Z) toward Airlock 1
    _forward.copy(st.back).negate().normalize();
    ctx.character.forwardDir.copy(_forward);
    ctx.character.rightDir
      .crossVectors(_forward, ctx.character.upDir)
      .normalize();
    ctx.character.aimDir.copy(_forward);
    ctx.character.lookPitchRad = -0.04;
    _back.copy(_forward).negate();
    _basis.makeBasis(ctx.character.rightDir, ctx.character.upDir, _back);
    ctx.character.model.group.quaternion.setFromRotationMatrix(_basis);

    _snapCamPos
      .copy(ctx.character.root.position)
      .addScaledVector(ctx.character.upDir, 2.2)
      .addScaledVector(ctx.character.forwardDir, -4.6)
      .addScaledVector(ctx.character.rightDir, 0.75);
    _poiPos.set(0, 1.8, AIRLOCK_R);
    ctx.stationManager.localToWorld(_poiPos, _snapLookAt);
    ctx.cameraRig.snapTo(
      _snapCamPos,
      _snapLookAt,
      ctx.character.upDir,
      false,
    );
    ctx.stationManager.update(
      0.016,
      ctx.elapsed,
      ctx.character.root.position,
      ctx.character.root.position,
      ctx.cameraRig.camera.position,
    );
  }

  ctx.callbacks.onHudToast?.({
    text: 'Teleportado para a Plataforma 1 (Estação Aetheris-9)',
    tone: 'info',
  });
}

export function runTeleportToStationConcourse(
  ctx: FlightTeleportContext,
): void {
  ctx.physics.landOnStation(
    ctx.stationManager,
    ctx.planetManager,
    _snapCamPos,
    _snapLookAt,
    _snapUp,
    undefined,
    0,
  );
  ctx.onLandedFromTeleport('flying');

  const st = ctx.stationManager.getStationState();
  if (ctx.playerMode === 'character') {
    const mercRad = THREE.MathUtils.degToRad(22.5);
    const mercX = Math.sin(mercRad) * 33.4;
    const mercZ = Math.cos(mercRad) * 33.4;
    _poiPos.set(5.5, 0, 26.5);
    ctx.stationManager.localToWorld(_poiPos, ctx.character.root.position);
    _forward
      .copy(st.right)
      .multiplyScalar(mercX - 5.5)
      .addScaledVector(st.back, mercZ - 26.5)
      .normalize();
    ctx.character.forwardDir.copy(_forward);
    ctx.character.rightDir
      .crossVectors(_forward, ctx.character.upDir)
      .normalize();
    ctx.character.aimDir.copy(_forward);
    ctx.character.lookPitchRad = -0.02;
    _back.copy(_forward).negate();
    _basis.makeBasis(ctx.character.rightDir, ctx.character.upDir, _back);
    ctx.character.model.group.quaternion.setFromRotationMatrix(_basis);
    ctx.character.root.quaternion.setFromRotationMatrix(_basis);
    ctx.character.velocity.set(0, 0, 0);

    _snapCamPos
      .copy(ctx.character.root.position)
      .addScaledVector(ctx.character.upDir, 2.0)
      .addScaledVector(ctx.character.forwardDir, -3.8)
      .addScaledVector(ctx.character.rightDir, 0.55);
    _poiPos.set(mercX, 1.8, mercZ);
    ctx.stationManager.localToWorld(_poiPos, _snapLookAt);
    ctx.cameraRig.snapTo(
      _snapCamPos,
      _snapLookAt,
      ctx.character.upDir,
      false,
    );
    ctx.stationManager.update(
      0.016,
      ctx.elapsed,
      ctx.character.root.position,
      ctx.character.root.position,
      ctx.cameraRig.camera.position,
    );
  }

  ctx.callbacks.onHudToast?.({
    text: 'Teleportado para o saguão comercial',
    tone: 'info',
  });
}

export function runTeleportToStationTestSpot(
  ctx: FlightTeleportContext,
  spot: StationTestSpot,
): void {
  const spec = ctx.stationManager.getTestSpotPoseLocal(
    spot,
    _poiPos,
    _poiNormal,
  );
  const st = ctx.stationManager.getStationState();

  if (spec.mode === 'ship') {
    ctx.physics.landing.forceFlying();
    ctx.onLandedFromTeleport('landed');

    ctx.stationManager.localToWorld(_poiPos, ctx.physics.shipRoot.position);
    ctx.stationManager.localToWorld(_poiNormal, _snapLookAt);
    _forward
      .subVectors(_snapLookAt, ctx.physics.shipRoot.position)
      .normalize();
    _right.crossVectors(_forward, st.up);
    if (_right.lengthSq() < 1e-4) {
      _right.copy(st.right);
    } else {
      _right.normalize();
    }
    _up.crossVectors(_right, _forward).normalize();
    _back.copy(_forward).negate();
    _basis.makeBasis(_right, _up, _back);

    ctx.physics.shipQuat.setFromRotationMatrix(_basis).normalize();
    ctx.physics.shipRoot.quaternion.copy(ctx.physics.shipQuat);
    ctx.shipModel.group.quaternion.identity();
    ctx.physics.velocity.set(0, 0, 0);
    ctx.physics.reentryIntensity = 0;
    ctx.physics.inSpace = true;
    ctx.physics.atmospherePct = 0;

    _snapCamPos
      .copy(ctx.physics.shipRoot.position)
      .addScaledVector(_forward, -16.0)
      .addScaledVector(_up, 4.5);
    ctx.cameraRig.snapTo(_snapCamPos, _snapLookAt, st.up, false);
    ctx.stationManager.update(
      0.016,
      ctx.elapsed,
      ctx.physics.shipRoot.position,
      null,
      ctx.cameraRig.camera.position,
    );
  } else {
    ctx.physics.landOnStation(
      ctx.stationManager,
      ctx.planetManager,
      _snapCamPos,
      _snapLookAt,
      _snapUp,
      undefined,
      spec.padIndex,
    );
    ctx.onLandedFromTeleport('flying');

    if (ctx.playerMode === 'character') {
      ctx.stationManager.localToWorld(_poiPos, ctx.character.root.position);
      ctx.stationManager.localToWorld(_poiNormal, _snapLookAt);
      _forward.subVectors(_snapLookAt, ctx.character.root.position);
      _forward.addScaledVector(st.up, -_forward.dot(st.up));
      if (_forward.lengthSq() < 1e-4) {
        _forward.copy(st.back).negate();
      }
      _forward.normalize();

      ctx.character.upDir.copy(st.up);
      ctx.character.forwardDir.copy(_forward);
      ctx.character.rightDir
        .crossVectors(_forward, ctx.character.upDir)
        .normalize();
      ctx.character.aimDir.copy(_forward);
      ctx.character.lookPitchRad = -0.04;
      ctx.character.jetpackEnabled = false;
      ctx.character.grounded = true;
      ctx.character.velocity.set(0, 0, 0);

      _back.copy(_forward).negate();
      _basis.makeBasis(ctx.character.rightDir, ctx.character.upDir, _back);
      ctx.character.root.quaternion.setFromRotationMatrix(_basis);
      ctx.character.model.group.quaternion.identity();

      _snapCamPos
        .copy(ctx.character.root.position)
        .addScaledVector(ctx.character.upDir, 2.0)
        .addScaledVector(ctx.character.forwardDir, -4.2)
        .addScaledVector(ctx.character.rightDir, 0.65);
      ctx.cameraRig.snapTo(
        _snapCamPos,
        _snapLookAt,
        ctx.character.upDir,
        false,
      );
      ctx.stationManager.update(
        0.016,
        ctx.elapsed,
        ctx.character.root.position,
        ctx.character.root.position,
        ctx.cameraRig.camera.position,
      );
    }
  }

  ctx.callbacks.onHudToast?.({
    text: `Teleportado: ${spec.label}`,
    tone: 'info',
  });
}
