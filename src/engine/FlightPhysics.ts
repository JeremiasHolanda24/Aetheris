import * as THREE from 'three';
import { CameraMode, PlanetParams, ShipParams } from '../types/simulation';
import {
  getArmorDamageMultiplier,
  getEngineMultiplier,
  getTurboDurationMultiplier,
  IMPACT_DAMAGE_SCALE,
  IMPACT_MAX_DAMAGE,
  IMPACT_MIN_SPEED,
  PlayerUpgrades,
} from './economy';
import { FloraManager, TreeCollider } from './FloraManager';
import { FlightInputSample } from './InputController';
import {
  GEAR_REST_HEIGHT,
  LandingBody,
  LandingController,
  LandingHooks,
} from './LandingController';
import { PlanetTerrainManager } from './PlanetTerrainManager';
import { ShipModelHandle } from './proceduralModels';
import { SpaceStationManager } from './SpaceStationManager';
import { StationCollider } from './StationLayout';

// Pre-allocated math helpers outside render loop (Zero GC)
const _shipForward = new THREE.Vector3();
const _shipUp = new THREE.Vector3();
const _shipRight = new THREE.Vector3();
const _radialUp = new THREE.Vector3();
const _surfNormal = new THREE.Vector3();
const _targetRight = new THREE.Vector3();
const _targetUp = new THREE.Vector3();
const _rotQuat = new THREE.Quaternion();
const _alignQuat = new THREE.Quaternion();
const _visualQuat = new THREE.Quaternion();
const _bankQuat = new THREE.Quaternion();
const _pitchQuat = new THREE.Quaternion();
const _unitY = new THREE.Vector3(0, 1, 0);
const _unitZ = new THREE.Vector3(0, 0, 1);
const _unitX = new THREE.Vector3(1, 0, 0);
const _toTarget = new THREE.Vector3();
const _moonToShip = new THREE.Vector3();
const _stationLocalPos = new THREE.Vector3();
const _stationLocalVel = new THREE.Vector3();
const _stationShadowLocal = new THREE.Vector3();
const _shipBack = new THREE.Vector3();
const _basisMat = new THREE.Matrix4();
const _treeDiff = new THREE.Vector3();
const _treeAxis = new THREE.Vector3();
const _treeRadial = new THREE.Vector3();
const _shipWorldQuat = new THREE.Quaternion();
const _shipToStationQuat = new THREE.Quaternion();
const _sphereOffset = new THREE.Vector3();

// 5 ship-local collision spheres matching ShipModelHandle geometry (wingtips +-3.6m, nose -4.1m, tail +3.7m)
const SHIP_COLLISION_SPHERES: ReadonlyArray<{
  x: number;
  y: number;
  z: number;
  r: number;
}> = [
  { x: 0, y: 0.05, z: -2.6, r: 1.5 },
  { x: 0, y: 0.1, z: 0.0, r: 1.5 },
  { x: 0, y: 0.05, z: 2.2, r: 1.5 },
  { x: -2.7, y: 0.0, z: 1.85, r: 0.9 },
  { x: 2.7, y: 0.0, z: 1.85, r: 0.9 },
];
const SHIP_BROADPHASE_RADIUS = 4.5;

function createSoftShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      2,
      size / 2,
      size / 2,
      size / 2,
    );
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.25)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export interface PhysicsStepResult {
  speed: number;
  atmoRatio: number;
  thrustPower: number;
  isBoosting: boolean;
  impactDamage: number;
  impactSeverity: number;
}

/**
 * Handles 3D quaternion flight dynamics, atmospheric horizon leveling,
 * planet/moon/station collision, fallback contact shadow, and re-entry heating.
 */
export class FlightPhysics {
  public readonly shipRoot = new THREE.Group();
  public readonly shipQuat = new THREE.Quaternion();
  public readonly velocity = new THREE.Vector3(0, 0, 0);
  public readonly landing = new LandingController();

  public shipAltitude = 12;
  public atmospherePct = 100;
  public inSpace = false;
  public inMoonZone = false;
  public altitudeActive = true;
  public reentryIntensity = 0;
  public turboCharge = 1.0;
  public turboExhausted = false;
  private turboRechargeDelay = 0;
  private impactCooldown = 0;

  private readonly scene: THREE.Scene;
  private readonly shipModel: ShipModelHandle;
  private readonly hoverShadowMesh: THREE.Mesh;
  private readonly hoverShadowGeo: THREE.PlaneGeometry;
  private readonly hoverShadowMat: THREE.MeshBasicMaterial;
  private readonly hoverShadowTex: THREE.CanvasTexture;

  private bankRad = 0;
  private pitchVisualRad = 0;
  private readonly nearbyTrees: TreeCollider[] = [];
  private readonly stationColliderScratch: StationCollider[] = [];

  private readonly stepOut: PhysicsStepResult = {
    speed: 0,
    atmoRatio: 1,
    thrustPower: 0,
    isBoosting: false,
    impactDamage: 0,
    impactSeverity: 0,
  };

  constructor(scene: THREE.Scene, shipModel: ShipModelHandle) {
    this.scene = scene;
    this.shipModel = shipModel;
    this.shipRoot.userData.perfTag = 'nave';
    this.shipRoot.add(this.shipModel.group);
    this.scene.add(this.shipRoot);

    this.hoverShadowTex = createSoftShadowTexture();
    this.hoverShadowGeo = new THREE.PlaneGeometry(8.5, 8.5);
    this.hoverShadowMat = new THREE.MeshBasicMaterial({
      map: this.hoverShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.45,
    });
    this.hoverShadowMesh = new THREE.Mesh(
      this.hoverShadowGeo,
      this.hoverShadowMat,
    );
    this.hoverShadowMesh.userData.perfTag = 'nave';
    this.scene.add(this.hoverShadowMesh);
  }

  private warmupSavedHoverShadowVisible = false;
  private forceHideHoverShadow = false;
  private readonly warmupSavedShipVisibles = new Map<THREE.Object3D, boolean>();

  public setForceHideHoverShadow(hidden: boolean): void {
    this.forceHideHoverShadow = hidden;
    if (hidden) {
      this.hoverShadowMesh.visible = false;
    }
  }

  public prepareForShaderWarmup(): void {
    this.warmupSavedHoverShadowVisible = this.hoverShadowMesh.visible;
    this.hoverShadowMesh.visible = true;
    this.warmupSavedShipVisibles.clear();
    this.shipRoot.traverse((obj) => {
      this.warmupSavedShipVisibles.set(obj, obj.visible);
      obj.visible = true;
    });
  }

  public restoreAfterShaderWarmup(): void {
    this.hoverShadowMesh.visible = this.warmupSavedHoverShadowVisible;
    this.warmupSavedShipVisibles.forEach((vis, obj) => {
      obj.visible = vis;
    });
    this.warmupSavedShipVisibles.clear();
  }

  public landOnSurface(
    planetManager: PlanetTerrainManager,
    outCamPos: THREE.Vector3,
    outLookAt: THREE.Vector3,
    outUp: THREE.Vector3,
  ): void {
    planetManager.findLandDirection(0, _radialUp);
    const surfR = planetManager.getRenderedSupportRadiusAt(
      _radialUp.x,
      _radialUp.y,
      _radialUp.z,
    );
    this.shipRoot.position
      .copy(_radialUp)
      .multiplyScalar(surfR + GEAR_REST_HEIGHT);

    planetManager.getSurfaceNormalAt(
      _radialUp.x,
      _radialUp.y,
      _radialUp.z,
      _surfNormal,
    );
    _shipRight.crossVectors(_unitY, _surfNormal);
    if (_shipRight.lengthSq() < 0.0001) {
      _shipRight.set(1, 0, 0);
    } else {
      _shipRight.normalize();
    }
    _shipForward.crossVectors(_surfNormal, _shipRight).normalize();
    _shipBack.copy(_shipForward).negate();
    _basisMat.makeBasis(_shipRight, _surfNormal, _shipBack);

    this.shipQuat.setFromRotationMatrix(_basisMat).normalize();
    this.shipRoot.quaternion.copy(this.shipQuat);
    this.shipModel.group.quaternion.identity();
    this.velocity.set(0, 0, 0);
    this.bankRad = 0;
    this.pitchVisualRad = 0;
    this.reentryIntensity = 0;
    this.turboCharge = 1.0;
    this.turboExhausted = false;
    this.turboRechargeDelay = 0;

    this.inSpace = false;
    this.inMoonZone = false;
    this.altitudeActive = true;
    this.landing.forceLanded(_radialUp, planetManager);
    this.shipModel.setGearExtension(this.landing.gearT);
    this.shipModel.updateCockpit(
      0.1,
      0,
      GEAR_REST_HEIGHT,
      false,
      false,
      0,
      0,
      0,
      0,
      0,
      0,
      undefined,
      undefined,
      true,
    );

    outUp.copy(_surfNormal);
    outCamPos
      .copy(this.shipRoot.position)
      .addScaledVector(_shipForward, -20.0)
      .addScaledVector(_surfNormal, 5.7);
    outLookAt
      .copy(this.shipRoot.position)
      .addScaledVector(_shipForward, 5)
      .addScaledVector(_surfNormal, 0.7);
  }

  public landOnStation(
    stationManager: SpaceStationManager,
    planetManager: PlanetTerrainManager,
    outCamPos: THREE.Vector3,
    outLookAt: THREE.Vector3,
    outUp: THREE.Vector3,
    localPos?: THREE.Vector3,
    platformIndex = 0,
  ): void {
    const st = stationManager.getStationState();
    const chosenPlatform = localPos
      ? stationManager.getNearestPlatformIndexLocal(localPos.x, localPos.z)
      : platformIndex;
    stationManager.getPlatformPoseLocal(
      chosenPlatform,
      _stationLocalPos,
      _shipForward,
    );
    const lx = localPos ? localPos.x : _stationLocalPos.x;
    const lz = localPos ? localPos.z : _stationLocalPos.z;

    _stationLocalPos.set(lx, GEAR_REST_HEIGHT, lz);
    stationManager.localToWorld(_stationLocalPos, this.shipRoot.position);

    _surfNormal.copy(st.up);
    _shipRight.crossVectors(_shipForward, _surfNormal).normalize();
    _shipBack.copy(_shipForward).negate();
    _basisMat.makeBasis(_shipRight, _surfNormal, _shipBack);

    this.shipQuat.setFromRotationMatrix(_basisMat).normalize();
    this.shipRoot.quaternion.copy(this.shipQuat);
    this.shipModel.group.quaternion.identity();
    this.velocity.set(0, 0, 0);
    this.bankRad = 0;
    this.pitchVisualRad = 0;
    this.reentryIntensity = 0;
    this.turboCharge = 1.0;
    this.turboExhausted = false;
    this.turboRechargeDelay = 0;
    this.inSpace = true;
    this.inMoonZone = false;
    this.altitudeActive = false;
    this.atmospherePct = 0;
    this.shipAltitude = GEAR_REST_HEIGHT;

    _stationLocalPos.set(lx, 0, lz);
    this.landing.forceLanded(
      st.up,
      planetManager,
      'station',
      _stationLocalPos,
      _shipForward,
    );
    this.shipModel.setGearExtension(this.landing.gearT);
    this.shipModel.updateCockpit(
      0.1,
      0,
      GEAR_REST_HEIGHT,
      true,
      false,
      0,
      0,
      0,
      0,
      0,
      0,
      undefined,
      undefined,
      false,
    );

    outUp.copy(_surfNormal);
    outCamPos
      .copy(this.shipRoot.position)
      .addScaledVector(_shipForward, -16.0)
      .addScaledVector(_surfNormal, 5.2);
    outLookAt
      .copy(this.shipRoot.position)
      .addScaledVector(_shipForward, 10)
      .addScaledVector(_surfNormal, 1.0);
  }

  public restoreToLandingSpot(
    dir: THREE.Vector3,
    body: LandingBody,
    planetManager: PlanetTerrainManager,
    outCamPos: THREE.Vector3,
    outLookAt: THREE.Vector3,
    outUp: THREE.Vector3,
    stationManager?: SpaceStationManager,
    stationLocalPos?: THREE.Vector3,
  ): void {
    if (body === 'station' && stationManager) {
      this.landOnStation(
        stationManager,
        planetManager,
        outCamPos,
        outLookAt,
        outUp,
        stationLocalPos,
      );
      this.impactCooldown = 0.8;
      return;
    }

    if (body === 'moon') {
      const moon = planetManager.getMoonState();
      _radialUp.copy(dir).applyQuaternion(moon.moonQuat).normalize();
      this.shipRoot.position
        .copy(moon.center)
        .addScaledVector(_radialUp, moon.radius + GEAR_REST_HEIGHT);
      _surfNormal.copy(_radialUp);
    } else {
      _radialUp.copy(dir).normalize();
      const surfR = planetManager.getRenderedSupportRadiusAt(
        _radialUp.x,
        _radialUp.y,
        _radialUp.z,
      );
      this.shipRoot.position
        .copy(_radialUp)
        .multiplyScalar(surfR + GEAR_REST_HEIGHT);
      planetManager.getSurfaceNormalAt(
        _radialUp.x,
        _radialUp.y,
        _radialUp.z,
        _surfNormal,
      );
    }

    _shipRight.crossVectors(_unitY, _surfNormal);
    if (_shipRight.lengthSq() < 0.0001) {
      _shipRight.set(1, 0, 0);
    } else {
      _shipRight.normalize();
    }
    _shipForward.crossVectors(_surfNormal, _shipRight).normalize();
    _shipBack.copy(_shipForward).negate();
    _basisMat.makeBasis(_shipRight, _surfNormal, _shipBack);

    this.shipQuat.setFromRotationMatrix(_basisMat).normalize();
    this.shipRoot.quaternion.copy(this.shipQuat);
    this.shipModel.group.quaternion.identity();
    this.velocity.set(0, 0, 0);
    this.bankRad = 0;
    this.pitchVisualRad = 0;
    this.reentryIntensity = 0;
    this.impactCooldown = 0.8;

    this.inSpace = body === 'moon';
    this.inMoonZone = body === 'moon';
    this.altitudeActive = true;
    this.landing.forceLanded(dir, planetManager, body);
    this.shipModel.setGearExtension(this.landing.gearT);
    this.shipModel.updateCockpit(
      0.1,
      0,
      GEAR_REST_HEIGHT,
      body === 'moon',
      false,
      0,
      0,
      0,
      0,
      0,
      0,
      undefined,
      undefined,
      true,
    );

    outUp.copy(_surfNormal);
    outCamPos
      .copy(this.shipRoot.position)
      .addScaledVector(_shipForward, -20.0)
      .addScaledVector(_surfNormal, 5.7);
    outLookAt
      .copy(this.shipRoot.position)
      .addScaledVector(_shipForward, 5)
      .addScaledVector(_surfNormal, 0.7);
  }

  public launchToOrbit(
    planetParams: PlanetParams,
    outCamPos: THREE.Vector3,
    outLookAt: THREE.Vector3,
    outUp: THREE.Vector3,
  ): void {
    const { planetRadius, atmosphereHeight } = planetParams;
    const orbitDist = planetRadius + atmosphereHeight + 135;
    this.shipRoot.position.set(0, orbitDist * 0.68, orbitDist * 0.74);

    outLookAt.set(0, planetRadius * 0.35, 0);
    const m = new THREE.Matrix4().lookAt(
      this.shipRoot.position,
      outLookAt,
      _unitY,
    );
    this.shipQuat.setFromRotationMatrix(m);
    this.shipRoot.quaternion.copy(this.shipQuat);
    this.shipModel.group.quaternion.identity();
    this.velocity.set(0, 0, 0);
    this.bankRad = 0;
    this.pitchVisualRad = 0;
    this.reentryIntensity = 0;
    this.turboCharge = 1.0;
    this.turboExhausted = false;
    this.turboRechargeDelay = 0;

    this.inSpace = true;
    this.inMoonZone = false;
    this.altitudeActive = false;
    this.landing.forceFlying();
    this.shipModel.setGearExtension(0);
    this.shipModel.updateCockpit(
      0.1,
      0,
      atmosphereHeight + 135,
      true,
      false,
      0,
      0,
      0,
      0,
      0,
      0,
      undefined,
      undefined,
      false,
    );

    _shipForward.set(0, 0, -1).applyQuaternion(this.shipQuat);
    outUp.set(0, 1, 0).applyQuaternion(this.shipQuat);
    outCamPos
      .copy(this.shipRoot.position)
      .addScaledVector(_shipForward, -16.0)
      .addScaledVector(outUp, 4.2);
    outLookAt.copy(this.shipRoot.position).addScaledVector(_shipForward, 135);
  }

  public prepareDescentState(
    position: THREE.Vector3,
    quaternion: THREE.Quaternion,
    startAltitude: number,
    atmosphereHeight: number,
  ): void {
    this.landing.forceFlying();
    this.shipModel.setGearExtension(0);

    this.shipRoot.position.copy(position);
    this.shipQuat.copy(quaternion).normalize();
    this.shipRoot.quaternion.copy(this.shipQuat);
    this.shipModel.group.quaternion.identity();

    this.velocity.set(0, 0, 0);
    this.bankRad = 0;
    this.pitchVisualRad = 0;
    this.reentryIntensity = 0;
    this.turboCharge = 1.0;
    this.turboExhausted = false;
    this.turboRechargeDelay = 0;
    this.shipAltitude = startAltitude;
    this.inSpace = startAltitude > atmosphereHeight;
    this.inMoonZone = false;
    this.altitudeActive = !this.inSpace;
    this.atmospherePct = Math.round(
      (1 - THREE.MathUtils.smoothstep(startAltitude, 0, atmosphereHeight)) * 100,
    );
  }

  public step(
    dt: number,
    elapsed: number,
    params: {
      inputs: FlightInputSample;
      ship: ShipParams;
      planet: PlanetParams;
      planetManager: PlanetTerrainManager;
      stationManager?: SpaceStationManager;
      upgrades?: PlayerUpgrades;
      beaconPos: THREE.Vector3;
      lockTargetPos?: THREE.Vector3;
      targetLocked: boolean;
      shadowMapEnabled: boolean;
      landingHooks: LandingHooks;
      floraManager?: FloraManager;
      floraEnabled?: boolean;
      cameraMode?: CameraMode;
      disableHorizonLeveling?: boolean;
      autopilotMaxSpeed?: number;
      reserveMode?: boolean;
      fuelRatio?: number;
      hullRatio?: number;
    },
  ): PhysicsStepResult {
    const {
      inputs,
      ship,
      planet,
      planetManager,
      stationManager,
      upgrades,
      beaconPos,
      lockTargetPos,
      targetLocked,
      shadowMapEnabled,
      landingHooks,
      floraManager,
      floraEnabled,
      cameraMode,
      disableHorizonLeveling,
      reserveMode = false,
      fuelRatio,
      hullRatio = 1,
    } = params;
    const { rotationSpeed, thrustForce, maxSpeed, drag } = ship;
    const { planetRadius, atmosphereHeight } = planet;

    const turboDurationMult = upgrades ? getTurboDurationMultiplier(upgrades) : 1;
    const engineMult = upgrades ? getEngineMultiplier(upgrades) : 1;
    const armorMult = upgrades ? getArmorDamageMultiplier(upgrades) : 1;

    this.impactCooldown = Math.max(0, this.impactCooldown - dt);

    const turnInput = inputs.turn;
    const pitchInput = inputs.pitch;
    const thrustInput = inputs.thrust;

    const hasTurboFuel =
      fuelRatio !== undefined ? fuelRatio > 0.001 : !reserveMode;
    const wantsBoost =
      hasTurboFuel &&
      !reserveMode &&
      inputs.isBoosting &&
      thrustInput > 0.05 &&
      !this.landing.isControlling;
    let effectiveBoosting = false;
    if (fuelRatio !== undefined) {
      const clampedFuel = THREE.MathUtils.clamp(fuelRatio, 0, 1);
      this.turboCharge = clampedFuel;
      this.turboExhausted = !hasTurboFuel;
      this.turboRechargeDelay = 0;
      effectiveBoosting = wantsBoost;
    } else if (wantsBoost && !this.turboExhausted && this.turboCharge > 0.001) {
      effectiveBoosting = true;
      this.turboCharge = Math.max(
        0,
        this.turboCharge - (0.26 / turboDurationMult) * dt,
      );
      this.turboRechargeDelay = 0.55;
      if (this.turboCharge <= 0.001) {
        this.turboCharge = 0;
        this.turboExhausted = true;
      }
    } else {
      if (this.turboRechargeDelay > 0) {
        this.turboRechargeDelay = Math.max(0, this.turboRechargeDelay - dt);
      } else {
        this.turboCharge = Math.min(1, this.turboCharge + 0.18 * dt);
      }
      if (this.turboExhausted && this.turboCharge >= 0.22) {
        this.turboExhausted = false;
      }
    }

    const boostMult = effectiveBoosting ? 1.85 : 1.0;
    // Fuel powers the turbo only; normal flight always retains full thrust and speed
    const reserveScale = 1.0;

    // Radial normal & atmosphere ratio
    _radialUp.copy(this.shipRoot.position).normalize();
    const distFromCenter = this.shipRoot.position.length();
    const altitude = distFromCenter - planetRadius;
    const atmoRatio =
      1 - THREE.MathUtils.smoothstep(altitude, 0, atmosphereHeight);
    this.atmospherePct = Math.round(atmoRatio * 100);
    this.inSpace = altitude > atmosphereHeight;

    let maxImpactSpeed = 0;

    if (this.landing.isControlling) {
      this.landing.update(
        dt,
        {
          root: this.shipRoot,
          quat: this.shipQuat,
          velocity: this.velocity,
        },
        planetManager,
        { turn: turnInput, pitch: pitchInput, thrust: thrustInput },
        landingHooks,
        stationManager,
      );
    } else {
      this.landing.stepFlyingGear(dt);

      // 3D Quaternion Yaw & Pitch
      const rotStep = THREE.MathUtils.degToRad(rotationSpeed) * dt;

      if (Math.abs(turnInput) > 0.005) {
        _shipUp.set(0, 1, 0).applyQuaternion(this.shipQuat);
        _rotQuat.setFromAxisAngle(_shipUp, turnInput * rotStep);
        this.shipQuat.premultiply(_rotQuat);
      }

      if (Math.abs(pitchInput) > 0.005) {
        _shipRight.set(1, 0, 0).applyQuaternion(this.shipQuat);
        _rotQuat.setFromAxisAngle(_shipRight, pitchInput * rotStep * 0.85);
        this.shipQuat.premultiply(_rotQuat);
      }

      // Target Lock (Travar Alvo)
      if (targetLocked) {
        const steerTarget = lockTargetPos ?? beaconPos;
        _toTarget.subVectors(steerTarget, this.shipRoot.position);
        const distToTargetLock = _toTarget.length();
        if (distToTargetLock > 4) {
          _toTarget.divideScalar(distToTargetLock);
          if (this.shipAltitude < 34 && _toTarget.dot(_radialUp) < 0.1) {
            _toTarget.addScaledVector(_radialUp, 0.42).normalize();
          }
          _shipForward.set(0, 0, -1).applyQuaternion(this.shipQuat);
          const manualMag = Math.min(1, Math.hypot(turnInput, pitchInput));
          const lockBlend =
            (1 - manualMag * 0.65) * THREE.MathUtils.clamp(dt * 3.4, 0, 1);
          _alignQuat.setFromUnitVectors(_shipForward, _toTarget);
          _rotQuat.copy(_alignQuat).multiply(this.shipQuat);
          this.shipQuat.slerp(_rotQuat, lockBlend);
        }
      }

      // Gentle planetary horizon roll-leveling inside atmosphere when not near vertical
      _shipForward.set(0, 0, -1).applyQuaternion(this.shipQuat);
      _shipUp.set(0, 1, 0).applyQuaternion(this.shipQuat);
      if (
        !disableHorizonLeveling &&
        atmoRatio > 0.08 &&
        Math.abs(_shipForward.dot(_radialUp)) < 0.85
      ) {
        _targetRight.crossVectors(_shipForward, _radialUp).normalize();
        _targetUp.crossVectors(_targetRight, _shipForward).normalize();
        _alignQuat.setFromUnitVectors(_shipUp, _targetUp);
        this.shipQuat.slerp(
          _alignQuat.multiply(this.shipQuat),
          THREE.MathUtils.clamp(dt * 2.4 * atmoRatio, 0, 1),
        );
      }
      this.shipQuat.normalize();
      this.shipRoot.quaternion.copy(this.shipQuat);

      // Moon proximity zone (share 100 m/s planetary cap while inside atmosphere or near the moon)
      const { center: moonCenter, radius: moonRadius, moonVelocity } =
        planetManager.getMoonState();
      const moonAlt = this.shipRoot.position.distanceTo(moonCenter) - moonRadius;
      const moonZoneRatio =
        1 - THREE.MathUtils.smoothstep(moonAlt, 0, 90);
      const inBodyZone = Math.max(atmoRatio, moonZoneRatio);

      // Speed limits: 100 m/s inside planets/moons, 300 m/s in space, 400 m/s with turbo in space
      const PLANET_MAX_SPEED = 100;
      const SPACE_MAX_SPEED = 300;
      const SPACE_TURBO_MAX_SPEED = 400;
      const spaceTargetMax = effectiveBoosting
        ? SPACE_TURBO_MAX_SPEED
        : SPACE_MAX_SPEED;
      let effectiveMax = THREE.MathUtils.lerp(
        spaceTargetMax,
        PLANET_MAX_SPEED,
        inBodyZone,
      );
      if (params.autopilotMaxSpeed !== undefined) {
        effectiveMax = Math.min(effectiveMax, params.autopilotMaxSpeed);
      }

      // Forward thrust or true velocity-opposing brake (never accelerates backward)
      _shipForward.set(0, 0, -1).applyQuaternion(this.shipQuat);
      if (thrustInput < -0.05) {
        const speedNow = this.velocity.length();
        if (speedNow > 0.001) {
          const brakeStrength = Math.abs(thrustInput);
          const decel = (inBodyZone > 0.25 ? 160 : 260) * brakeStrength * dt;
          const expDamp = Math.exp(-3.4 * brakeStrength * dt);
          const nextSpeed = Math.max(
            0,
            Math.min(speedNow - decel, speedNow * expDamp),
          );
          if (nextSpeed <= 0.35) {
            this.velocity.set(0, 0, 0);
          } else {
            this.velocity.multiplyScalar(nextSpeed / speedNow);
          }
        }
      } else if (thrustInput > 0.01) {
        const accelBase = THREE.MathUtils.lerp(145, 115, inBodyZone);
        const thrustRatio = Math.max(0.25, thrustForce / 34);
        const accelMult =
          (effectiveBoosting ? 1.5 : 1.0) * engineMult * reserveScale;
        this.velocity.addScaledVector(
          _shipForward,
          thrustInput * accelBase * thrustRatio * accelMult * dt,
        );
      }

      const effectiveDrag = THREE.MathUtils.lerp(0.994, drag, atmoRatio);
      const dragFactor = Math.pow(
        THREE.MathUtils.clamp(effectiveDrag, 0.88, 0.998),
        dt * 60,
      );
      this.velocity.multiplyScalar(dragFactor);

      const speedAfterDrag = this.velocity.length();
      if (speedAfterDrag > effectiveMax) {
        // Bleed smoothly when entering atmosphere or dropping turbo; clamp tightly while under thrust
        const bleedSpeed = Math.max(effectiveMax, speedAfterDrag - 200 * dt);
        this.velocity.setLength(bleedSpeed);
      }
      this.shipRoot.position.addScaledVector(this.velocity, dt);

      // Spherical Terrain Collision Floor
      _radialUp.copy(this.shipRoot.position).normalize();
      const newDist = this.shipRoot.position.length();
      const newSurfR = planetManager.getRenderedSurfaceRadiusAt(
        _radialUp.x,
        _radialUp.y,
        _radialUp.z,
      );
      const minFlightR = newSurfR + 3.8;
      if (newDist < minFlightR) {
        this.shipRoot.position.copy(_radialUp).multiplyScalar(minFlightR);
        const inward = this.velocity.dot(_radialUp);
        if (inward < 0) {
          if (-inward > maxImpactSpeed) maxImpactSpeed = -inward;
          this.velocity.addScaledVector(_radialUp, -inward);
        }
      }

      // Moon Collision Sphere
      _moonToShip.subVectors(this.shipRoot.position, moonCenter);
      const moonDist = _moonToShip.length();
      const minMoonR = moonRadius + 3.8;
      if (moonDist < minMoonR) {
        if (moonDist > 0.0001) {
          _moonToShip.divideScalar(moonDist);
        } else {
          _moonToShip.copy(_unitY);
        }
        this.shipRoot.position
          .copy(moonCenter)
          .addScaledVector(_moonToShip, minMoonR);
        const relVx = this.velocity.x - moonVelocity.x;
        const relVy = this.velocity.y - moonVelocity.y;
        const relVz = this.velocity.z - moonVelocity.z;
        const relInward =
          relVx * _moonToShip.x + relVy * _moonToShip.y + relVz * _moonToShip.z;
        if (relInward < 0) {
          if (-relInward > maxImpactSpeed) maxImpactSpeed = -relInward;
        }
        const inwardMoon = this.velocity.dot(_moonToShip);
        if (inwardMoon < 0) {
          this.velocity.addScaledVector(_moonToShip, -inwardMoon);
        }
      }

      // Space Station Broadphase + 5-Sphere Multi-Shape Collisions (OBB, Cylinder, Sphere)
      if (stationManager) {
        const st = stationManager.getStationState();
        const bounds = stationManager.getBounds();
        const originCullR =
          bounds.sphereRadius +
          Math.hypot(
            bounds.sphereCenterX,
            bounds.sphereCenterY,
            bounds.sphereCenterZ,
          ) +
          SHIP_BROADPHASE_RADIUS;
        if (this.shipRoot.position.distanceToSquared(st.center) <= originCullR * originCullR) {
          const tColStart = performance.now();
          let colTests = 0;
          stationManager.worldToLocal(this.shipRoot.position, _stationLocalPos);
          const dbx = _stationLocalPos.x - bounds.sphereCenterX;
          const dby = _stationLocalPos.y - bounds.sphereCenterY;
          const dbz = _stationLocalPos.z - bounds.sphereCenterZ;
          const broadR = bounds.sphereRadius + SHIP_BROADPHASE_RADIUS;

          if (dbx * dbx + dby * dby + dbz * dbz <= broadR * broadR) {
            const colCount = stationManager.queryShipColliders(
              _stationLocalPos.x,
              _stationLocalPos.y,
              _stationLocalPos.z,
              SHIP_BROADPHASE_RADIUS,
              this.stationColliderScratch,
            );

            if (colCount > 0) {
              _stationLocalVel.copy(this.velocity).applyQuaternion(st.invQuaternion);
              _shipWorldQuat
                .copy(this.shipQuat)
                .multiply(this.shipModel.group.quaternion);
              _shipToStationQuat.copy(st.invQuaternion).multiply(_shipWorldQuat);

              for (let iter = 0; iter < 2; iter++) {
                for (let s = 0; s < SHIP_COLLISION_SPHERES.length; s++) {
                  const sp = SHIP_COLLISION_SPHERES[s];
                  _sphereOffset
                    .set(sp.x, sp.y, sp.z)
                    .applyQuaternion(_shipToStationQuat);
                  let px = _stationLocalPos.x + _sphereOffset.x;
                  let py = _stationLocalPos.y + _sphereOffset.y;
                  let pz = _stationLocalPos.z + _sphereOffset.z;
                  const r = sp.r;
                  const rSq = r * r;

                  for (let i = 0; i < colCount; i++) {
                    const c = this.stationColliderScratch[i];
                    colTests++;
                    if (
                      px + r < c.minX ||
                      px - r > c.maxX ||
                      py + r < c.minY ||
                      py - r > c.maxY ||
                      pz + r < c.minZ ||
                      pz - r > c.maxZ
                    ) {
                      continue;
                    }

                    let nx = 0;
                    let ny = 0;
                    let nz = 0;
                    let pen = 0;
                    let hit = false;

                    if (c.kind === 'obb') {
                      let bx = px - c.cx;
                      const by = py - c.cy;
                      let bz = pz - c.cz;
                      if (c.hasYaw) {
                        const dx0 = bx;
                        const dz0 = bz;
                        bx = dx0 * c.cosYaw - dz0 * c.sinYaw;
                        bz = dx0 * c.sinYaw + dz0 * c.cosYaw;
                      }
                      const clx = THREE.MathUtils.clamp(bx, -c.hx, c.hx);
                      const cly = THREE.MathUtils.clamp(by, -c.hy, c.hy);
                      const clz = THREE.MathUtils.clamp(bz, -c.hz, c.hz);
                      const dx = bx - clx;
                      const dy = by - cly;
                      const dz = bz - clz;
                      const distSq = dx * dx + dy * dy + dz * dz;
                      if (distSq < rSq) {
                        let nlx = 0;
                        let nlz = 0;
                        if (distSq > 1e-8) {
                          const d = Math.sqrt(distSq);
                          nlx = dx / d;
                          ny = dy / d;
                          nlz = dz / d;
                          pen = r - d;
                        } else {
                          const pxPen = c.hx - Math.abs(bx);
                          const pyPen = c.hy - Math.abs(by);
                          const pzPen = c.hz - Math.abs(bz);
                          if (pyPen <= pxPen && pyPen <= pzPen) {
                            nlx = 0;
                            ny = by >= 0 ? 1 : -1;
                            nlz = 0;
                            pen = pyPen + r;
                          } else if (pxPen <= pzPen) {
                            nlx = bx >= 0 ? 1 : -1;
                            ny = 0;
                            nlz = 0;
                            pen = pxPen + r;
                          } else {
                            nlx = 0;
                            ny = 0;
                            nlz = bz >= 0 ? 1 : -1;
                            pen = pzPen + r;
                          }
                        }
                        if (c.hasYaw) {
                          nx = nlx * c.cosYaw + nlz * c.sinYaw;
                          nz = -nlx * c.sinYaw + nlz * c.cosYaw;
                        } else {
                          nx = nlx;
                          nz = nlz;
                        }
                        hit = true;
                      }
                    } else if (c.kind === 'cyl') {
                      const dx = px - c.cx;
                      const dz = pz - c.cz;
                      const rHorizSq = dx * dx + dz * dz;
                      const rHoriz = Math.sqrt(rHorizSq);
                      const clampedY = THREE.MathUtils.clamp(py, c.y0, c.y1);
                      const dy = py - clampedY;

                      if (rHoriz <= c.radius) {
                        if (py >= c.y0 && py <= c.y1) {
                          const penSide = c.radius - rHoriz;
                          const penTop = c.y1 - py;
                          const penBot = py - c.y0;
                          if (penSide <= penTop && penSide <= penBot) {
                            if (rHoriz > 1e-5) {
                              nx = dx / rHoriz;
                              nz = dz / rHoriz;
                            } else {
                              nx = 1;
                              nz = 0;
                            }
                            ny = 0;
                            pen = penSide + r;
                          } else if (penTop <= penBot) {
                            nx = 0;
                            ny = 1;
                            nz = 0;
                            pen = penTop + r;
                          } else {
                            nx = 0;
                            ny = -1;
                            nz = 0;
                            pen = penBot + r;
                          }
                          hit = true;
                        } else {
                          const dist = Math.abs(dy);
                          if (dist < r) {
                            nx = 0;
                            ny = dy >= 0 ? 1 : -1;
                            nz = 0;
                            pen = r - dist;
                            hit = true;
                          }
                        }
                      } else {
                        const dr = rHoriz - c.radius;
                        const distSq = dr * dr + dy * dy;
                        if (distSq < rSq) {
                          const dist = Math.sqrt(distSq);
                          if (dist > 1e-6) {
                            const inv = 1 / dist;
                            const ux = dx / rHoriz;
                            const uz = dz / rHoriz;
                            nx = dr * inv * ux;
                            ny = dy * inv;
                            nz = dr * inv * uz;
                            pen = r - dist;
                            hit = true;
                          }
                        }
                      }
                    } else {
                      const dx = px - c.cx;
                      const dy = py - c.cy;
                      const dz = pz - c.cz;
                      const sumR = c.radius + r;
                      const distSq = dx * dx + dy * dy + dz * dz;
                      if (distSq < sumR * sumR) {
                        const dist = Math.sqrt(distSq);
                        if (dist > 1e-5) {
                          const inv = 1 / dist;
                          nx = dx * inv;
                          ny = dy * inv;
                          nz = dz * inv;
                        } else {
                          nx = 0;
                          ny = 1;
                          nz = 0;
                        }
                        pen = sumR - dist;
                        hit = true;
                      }
                    }

                    if (!hit || pen <= 0) continue;

                    _stationLocalPos.x += nx * pen;
                    _stationLocalPos.y += ny * pen;
                    _stationLocalPos.z += nz * pen;
                    px += nx * pen;
                    py += ny * pen;
                    pz += nz * pen;

                    const inward =
                      _stationLocalVel.x * nx +
                      _stationLocalVel.y * ny +
                      _stationLocalVel.z * nz;
                    if (inward < 0) {
                      if (-inward > maxImpactSpeed) maxImpactSpeed = -inward;
                      _stationLocalVel.x -= nx * inward;
                      _stationLocalVel.y -= ny * inward;
                      _stationLocalVel.z -= nz * inward;
                    }
                  }
                }
              }

              stationManager.localToWorld(_stationLocalPos, this.shipRoot.position);
              this.velocity.copy(_stationLocalVel).applyQuaternion(st.quaternion);
            }
          }
          stationManager.recordShipCollisionSample(
            performance.now() - tColStart,
            colTests,
          );
        }
      }

      // Cylindrical Tree Collision (only when flying near planet ground)
      if (floraManager && floraEnabled && altitude <= 40) {
        const treeCount = floraManager.queryTrees(
          this.shipRoot.position,
          this.nearbyTrees,
        );
        const minTreeDist = 2.8;
        const minTreeDistSq = minTreeDist * minTreeDist;
        for (let t = 0; t < treeCount; t++) {
          const tree = this.nearbyTrees[t];
          _treeDiff.set(
            this.shipRoot.position.x - tree.x,
            this.shipRoot.position.y - tree.y,
            this.shipRoot.position.z - tree.z,
          );
          _treeAxis.set(tree.nx, tree.ny, tree.nz);
          const axial = _treeDiff.dot(_treeAxis);
          if (axial < -1.5 || axial >= tree.height) continue;

          _treeRadial.copy(_treeDiff).addScaledVector(_treeAxis, -axial);
          const radSq = _treeRadial.lengthSq();
          if (radSq >= minTreeDistSq) continue;

          const radDist = Math.sqrt(radSq);
          if (radDist > 0.0001) {
            _treeRadial.divideScalar(radDist);
          } else {
            _treeRadial.crossVectors(
              Math.abs(_treeAxis.y) < 0.9 ? _unitY : _unitX,
              _treeAxis,
            ).normalize();
          }

          this.shipRoot.position.addScaledVector(
            _treeRadial,
            minTreeDist - radDist,
          );
          const inwardTree = this.velocity.dot(_treeRadial);
          if (inwardTree < 0) {
            if (-inwardTree > maxImpactSpeed) maxImpactSpeed = -inwardTree;
            this.velocity.addScaledVector(_treeRadial, -inwardTree);
          }
        }
      }
    }

    _radialUp.copy(this.shipRoot.position).normalize();
    const curSurfR = planetManager.getRenderedSurfaceRadiusAt(
      _radialUp.x,
      _radialUp.y,
      _radialUp.z,
    );
    const curPlanetAlt = this.shipRoot.position.length() - curSurfR;

    const { center: curMoonCenter, radius: curMoonRadius } =
      planetManager.getMoonState();
    _moonToShip.subVectors(this.shipRoot.position, curMoonCenter);
    const curMoonDist = _moonToShip.length();
    const curMoonAlt = curMoonDist - curMoonRadius;
    const moonClosest = curMoonAlt < curPlanetAlt;

    let stationBayShadow = false;
    if (stationManager && stationManager.isInsideGravityZone(this.shipRoot.position)) {
      stationManager.worldToLocal(this.shipRoot.position, _stationLocalPos);
      if (
        stationManager.getPlatformIndexLocal(
          _stationLocalPos.x,
          _stationLocalPos.z,
        ) >= 0
      ) {
        stationBayShadow = true;
        this.shipAltitude = Math.max(0.5, _stationLocalPos.y);
      } else {
        this.shipAltitude = Math.max(0.5, moonClosest ? curMoonAlt : curPlanetAlt);
      }
    } else {
      this.shipAltitude = Math.max(0.5, moonClosest ? curMoonAlt : curPlanetAlt);
    }

    this.inMoonZone = curMoonAlt <= 90 || this.landing.landedBody === 'moon';
    this.altitudeActive =
      (!this.inSpace || this.inMoonZone) &&
      !stationBayShadow &&
      this.landing.landedBody !== 'station';

    // Spherical / Station Bay Ground Contact Shadow (fallback for mobile/software GPUs without shadowMap)
    const showShadow =
      !this.forceHideHoverShadow && !shadowMapEnabled && this.shipAltitude < 32;
    this.hoverShadowMesh.visible = showShadow;
    if (showShadow) {
      if (stationBayShadow && stationManager) {
        const st = stationManager.getStationState();
        _stationShadowLocal.set(_stationLocalPos.x, 0.08, _stationLocalPos.z);
        stationManager.localToWorld(_stationShadowLocal, this.hoverShadowMesh.position);
        this.hoverShadowMesh.quaternion.setFromUnitVectors(_unitY, st.up);
      } else if (moonClosest) {
        if (curMoonDist > 0.0001) {
          _moonToShip.divideScalar(curMoonDist);
        } else {
          _moonToShip.copy(_unitY);
        }
        this.hoverShadowMesh.position
          .copy(curMoonCenter)
          .addScaledVector(_moonToShip, curMoonRadius + 0.18);
        this.hoverShadowMesh.quaternion.setFromUnitVectors(_unitY, _moonToShip);
      } else {
        this.hoverShadowMesh.position
          .copy(_radialUp)
          .multiplyScalar(curSurfR + 0.18);
        this.hoverShadowMesh.quaternion.setFromUnitVectors(_unitY, _radialUp);
      }
      this.hoverShadowMesh.rotateX(-Math.PI / 2);
      const shadowScale = THREE.MathUtils.clamp(
        1.35 - this.shipAltitude * 0.03,
        0.5,
        1.35,
      );
      this.hoverShadowMesh.scale.setScalar(shadowScale);
      this.hoverShadowMat.opacity = THREE.MathUtils.clamp(
        0.52 - this.shipAltitude * 0.015,
        0.04,
        0.48,
      );
    }

    // Landing gear animation
    this.shipModel.setGearExtension(this.landing.gearT);

    // Visual Banking & Pitch Tilt on Ship Mesh (keep level in cockpit mode so interior stays aligned with pilot POV)
    const landingControlled = this.landing.isControlling;
    if (cameraMode === 'cockpit') {
      this.bankRad = 0;
      this.pitchVisualRad = 0;
    } else {
      const visualTurn = landingControlled ? 0 : turnInput;
      const visualPitch = landingControlled ? 0 : pitchInput;
      this.bankRad = THREE.MathUtils.damp(this.bankRad, visualTurn * 0.48, 8, dt);
      this.pitchVisualRad = THREE.MathUtils.damp(
        this.pitchVisualRad,
        visualPitch * 0.14,
        8,
        dt,
      );
    }
    _bankQuat.setFromAxisAngle(_unitZ, this.bankRad);
    _pitchQuat.setFromAxisAngle(_unitX, this.pitchVisualRad);
    _visualQuat.copy(_pitchQuat).multiply(_bankQuat);
    this.shipModel.group.quaternion.copy(_visualQuat);

    // Thruster Plumes & Atmospheric Re-Entry Intensity
    const speed = this.velocity.length();
    const speedNorm = THREE.MathUtils.clamp(
      speed / Math.max(maxSpeed, 1),
      0,
      1.3,
    );
    let thrustPower = 0;
    if (landingControlled) {
      this.shipModel.leftFlame.visible = false;
      this.shipModel.rightFlame.visible = false;
      this.shipModel.flameMaterial.opacity = 0;
      if (this.shipModel.thrusterLight) {
        this.shipModel.thrusterLight.color.setHex(0x38bdf8);
        this.shipModel.thrusterLight.intensity = 0.2;
      }
    } else {
      this.shipModel.leftFlame.visible = true;
      this.shipModel.rightFlame.visible = true;
      thrustPower =
        thrustInput > 0.05
          ? THREE.MathUtils.clamp(
              (0.55 + thrustInput * 0.45) * (effectiveBoosting ? 1.45 : 1),
              0,
              1.5,
            )
          : speedNorm * 0.3;

      const flameTarget =
        thrustInput > 0.05
          ? (0.78 + 0.55 * Math.sin(elapsed * 38) * 0.14) * boostMult
          : 0.18 + speedNorm * 0.22;
      this.shipModel.leftFlame.scale.set(
        0.85 + thrustPower * 0.22,
        0.85 + thrustPower * 0.22,
        flameTarget,
      );
      this.shipModel.rightFlame.scale.set(
        0.85 + thrustPower * 0.22,
        0.85 + thrustPower * 0.22,
        flameTarget,
      );
      this.shipModel.flameMaterial.opacity = thrustInput > 0.05 ? 0.94 : 0.38;
      if (this.shipModel.thrusterLight) {
        this.shipModel.thrusterLight.color.setHex(
          effectiveBoosting ? 0xf59e0b : 0x38bdf8,
        );
        this.shipModel.thrusterLight.intensity =
          thrustInput > 0.05 ? 3.5 * boostMult : 0.95;
      }
    }

    const radialSpeedInward = -this.velocity.dot(_radialUp);
    const atmoEntryBand =
      THREE.MathUtils.smoothstep(altitude, 6, atmosphereHeight * 0.42) *
      (1 -
        THREE.MathUtils.smoothstep(
          altitude,
          atmosphereHeight * 0.88,
          atmosphereHeight * 1.25,
        ));
    const diveHeat = THREE.MathUtils.clamp((radialSpeedInward - 2.5) / 18, 0, 1);
    const speedHeat = THREE.MathUtils.clamp((speed - 22) / 30, 0, 1);
    const descending = THREE.MathUtils.clamp(radialSpeedInward / 6, 0, 1);
    const targetReentry = landingControlled
      ? 0
      : atmoEntryBand * Math.max(diveHeat, speedHeat * 0.65 * descending);
    this.reentryIntensity = THREE.MathUtils.damp(
      this.reentryIntensity,
      targetReentry,
      4.8,
      dt,
    );

    const isCockpit = cameraMode === 'cockpit';
    this.shipModel.setCockpitView(isCockpit);
    this.shipModel.updateEffects(
      elapsed,
      thrustPower,
      effectiveBoosting,
      this.reentryIntensity,
    );

    _shipForward.set(0, 0, -1).applyQuaternion(this.shipQuat);
    _shipRight.set(1, 0, 0).applyQuaternion(this.shipQuat);
    const cockpitPitchRad = Math.asin(
      THREE.MathUtils.clamp(_shipForward.dot(_radialUp), -1, 1),
    );
    const cockpitRollRad = Math.asin(
      THREE.MathUtils.clamp(-_shipRight.dot(_radialUp), -1, 1),
    );
    const cockpitHeadingDeg =
      ((THREE.MathUtils.radToDeg(Math.atan2(_shipForward.x, -_shipForward.z)) %
        360) +
        360) %
      360;
    _toTarget.subVectors(beaconPos, this.shipRoot.position);
    const targetBearingDeg =
      ((THREE.MathUtils.radToDeg(Math.atan2(_toTarget.x, -_toTarget.z)) % 360) +
        360) %
      360;

    this.shipModel.updateCockpit(
      dt,
      speed,
      this.shipAltitude,
      this.inSpace,
      effectiveBoosting,
      landingControlled ? 0 : turnInput,
      landingControlled ? 0 : pitchInput,
      cockpitPitchRad,
      cockpitRollRad,
      cockpitHeadingDeg,
      targetBearingDeg,
      fuelRatio ?? this.turboCharge,
      hullRatio,
      this.altitudeActive,
    );

    let impactDamage = 0;
    let impactSeverity = 0;
    if (maxImpactSpeed > IMPACT_MIN_SPEED && this.impactCooldown <= 0) {
      impactDamage = Math.min(
        IMPACT_MAX_DAMAGE,
        (maxImpactSpeed - IMPACT_MIN_SPEED) * IMPACT_DAMAGE_SCALE * armorMult,
      );
      impactSeverity = THREE.MathUtils.clamp(
        (maxImpactSpeed - IMPACT_MIN_SPEED) / 25,
        0.25,
        1,
      );
      this.impactCooldown = 0.45;
    }

    this.stepOut.speed = speed;
    this.stepOut.atmoRatio = atmoRatio;
    this.stepOut.thrustPower = thrustPower;
    this.stepOut.isBoosting = effectiveBoosting;
    this.stepOut.impactDamage = impactDamage;
    this.stepOut.impactSeverity = impactSeverity;
    return this.stepOut;
  }

  public dispose(): void {
    this.scene.remove(this.shipRoot);
    this.scene.remove(this.hoverShadowMesh);
    this.hoverShadowGeo.dispose();
    this.hoverShadowMat.dispose();
    this.hoverShadowTex.dispose();
  }
}
