import * as THREE from 'three';
import { CharacterCameraMode, PlanetParams } from '../types/simulation';
import { CharacterModelHandle, createCharacterModel } from './CharacterModel';
import { FloraManager, TreeCollider } from './FloraManager';
import { CharacterInputSample } from './InputController';
import {
  GravitySurfaceSample,
  LandingBody,
  sampleDominantGravitySurface,
} from './GravitySurface';
import type { FootstepSurface } from './SoundEngine';
import { PlanetTerrainManager } from './PlanetTerrainManager';
import { BiomeSample, sampleBiome } from './biomes';
import { ShipColliderBox } from './proceduralModels';
import { SpaceStationManager } from './SpaceStationManager';
import { StationCollider } from './StationLayout';

const CHAR_COLLIDER_RADIUS = 0.35;
const CHAR_COLLIDER_HEIGHT = 1.66;
const SHIP_STEP_HEIGHT = 0.4;
const CHAR_PUFF_COUNT = 24;
const _puffMat4 = new THREE.Matrix4();
const _puffQuat = new THREE.Quaternion();
const _puffPos = new THREE.Vector3();
const _puffScale = new THREE.Vector3();
const _puffColPlanet = new THREE.Color(0xcab897);
const _puffColSnow = new THREE.Color(0xeaf3ff);
const _puffColSand = new THREE.Color(0xdcc08e);
const _puffColForest = new THREE.Color(0x887f5a);
const _puffColStone = new THREE.Color(0x9aa0a6);
const _puffColMoon = new THREE.Color(0xd1d5db);
const _puffColStation = new THREE.Color(0x93c5fd);
const _puffColJet = new THREE.Color(0x38bdf8);
const _puffBiomeSample: BiomeSample = { biome: 'ocean', T: 0.5, M: 0.5 };

// Pre-allocated scratch helpers (Zero GC)
const _shipFwd = new THREE.Vector3();
const _shipRight = new THREE.Vector3();
const _bodyCenter = new THREE.Vector3();
const _radial = new THREE.Vector3();
const _delta = new THREE.Vector3();
const _wishDir = new THREE.Vector3();
const _relVel = new THREE.Vector3();
const _vertVel = new THREE.Vector3();
const _horizVel = new THREE.Vector3();
const _yawQuat = new THREE.Quaternion();
const _rotDelta = new THREE.Quaternion();
const _invPrevQuat = new THREE.Quaternion();
const _invShipQuat = new THREE.Quaternion();
const _basisMat = new THREE.Matrix4();
const _backDir = new THREE.Vector3();
const _localPos = new THREE.Vector3();
const _localVel = new THREE.Vector3();
const _stationLocalPos = new THREE.Vector3();
const _treeDiff = new THREE.Vector3();
const _treeAxis = new THREE.Vector3();
const _treeRadial = new THREE.Vector3();
const _unitX = new THREE.Vector3(1, 0, 0);
const _unitY = new THREE.Vector3(0, 1, 0);

const _gravSample: GravitySurfaceSample = {
  body: 'planet',
  gravityAccel: 15.5,
  surfacePoint: new THREE.Vector3(),
  surfaceNormal: new THREE.Vector3(0, 1, 0),
  surfaceVelocity: new THREE.Vector3(),
  altitude: 0,
  slopeDeg: 0,
  isWater: false,
  insideStationBay: false,
  platformIndex: -1,
};

function resolveCylinderObbColliders(
  localPos: THREE.Vector3,
  localVel: THREE.Vector3,
  colliders: readonly ShipColliderBox[],
  applyGearCheck: boolean,
  shipGearActive: boolean,
  wasGrounded: boolean,
  jetpackEnabled: boolean,
): boolean {
  let landedOnBox = false;
  const radSqLimit = CHAR_COLLIDER_RADIUS * CHAR_COLLIDER_RADIUS;

  for (let iter = 0; iter < 2; iter++) {
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      if (applyGearCheck && box.requiresGear && !shipGearActive) continue;

      let px = localPos.x;
      let pz = localPos.z;
      let minX = box.min.x;
      let maxX = box.max.x;
      let minZ = box.min.z;
      let maxZ = box.max.z;
      let cosY = 1;
      let sinY = 0;
      const rotated =
        Boolean(box.hasYaw) &&
        box.cx !== undefined &&
        box.cz !== undefined &&
        box.hx !== undefined &&
        box.hz !== undefined &&
        box.cosYaw !== undefined &&
        box.sinYaw !== undefined;

      if (rotated) {
        const dx0 = localPos.x - box.cx!;
        const dz0 = localPos.z - box.cz!;
        cosY = box.cosYaw!;
        sinY = box.sinYaw!;
        px = dx0 * cosY - dz0 * sinY;
        pz = dx0 * sinY + dz0 * cosY;
        minX = -box.hx!;
        maxX = box.hx!;
        minZ = -box.hz!;
        maxZ = box.hz!;
      }

      const cx = THREE.MathUtils.clamp(px, minX, maxX);
      const cz = THREE.MathUtils.clamp(pz, minZ, maxZ);
      const dx = px - cx;
      const dz = pz - cz;
      const distXZSq = dx * dx + dz * dz;
      if (distXZSq >= radSqLimit) continue;

      const charMinY = localPos.y;
      const charMaxY = charMinY + CHAR_COLLIDER_HEIGHT;

      const stepDiff = box.max.y - charMinY;
      if (
        charMinY >= box.max.y - 0.04 &&
        charMinY <= box.max.y + 0.03 &&
        localVel.y <= 0.1
      ) {
        localPos.y = box.max.y;
        if (localVel.y < 0) localVel.y = 0;
        landedOnBox = true;
        continue;
      }

      let penXZ: number;
      let pushLocalX = 0;
      let pushLocalZ = 0;
      if (distXZSq > 1e-10) {
        const distXZ = Math.sqrt(distXZSq);
        penXZ = CHAR_COLLIDER_RADIUS - distXZ;
        pushLocalX = dx / distXZ;
        pushLocalZ = dz / distXZ;
      } else {
        const toMinX = px - minX + CHAR_COLLIDER_RADIUS;
        const toMaxX = maxX - px + CHAR_COLLIDER_RADIUS;
        const toMinZ = pz - minZ + CHAR_COLLIDER_RADIUS;
        const toMaxZ = maxZ - pz + CHAR_COLLIDER_RADIUS;
        penXZ = toMinX;
        pushLocalX = -1;
        pushLocalZ = 0;
        if (toMaxX < penXZ) {
          penXZ = toMaxX;
          pushLocalX = 1;
          pushLocalZ = 0;
        }
        if (toMinZ < penXZ) {
          penXZ = toMinZ;
          pushLocalX = 0;
          pushLocalZ = -1;
        }
        if (toMaxZ < penXZ) {
          penXZ = toMaxZ;
          pushLocalX = 0;
          pushLocalZ = 1;
        }
      }

      if (
        stepDiff > 0 &&
        stepDiff < SHIP_STEP_HEIGHT &&
        charMinY >= box.min.y - 0.05 &&
        (wasGrounded ||
          (!jetpackEnabled && localVel.y <= 1.2) ||
          penXZ >= stepDiff)
      ) {
        localPos.y = box.max.y;
        if (localVel.y < 0) localVel.y = 0;
        landedOnBox = true;
        continue;
      }

      if (charMaxY <= box.min.y || charMinY >= box.max.y) continue;

      const penDown = charMaxY - box.min.y;
      if (
        charMinY < box.min.y &&
        penDown < penXZ &&
        (localVel.y > 0.05 || penDown < 0.35)
      ) {
        localPos.y -= penDown;
        if (localVel.y > 0) localVel.y = 0;
      } else {
        const pushX = rotated
          ? pushLocalX * cosY + pushLocalZ * sinY
          : pushLocalX;
        const pushZ = rotated
          ? -pushLocalX * sinY + pushLocalZ * cosY
          : pushLocalZ;
        localPos.x += pushX * penXZ;
        localPos.z += pushZ * penXZ;
        const inward = localVel.x * pushX + localVel.z * pushZ;
        if (inward < 0) {
          localVel.x -= pushX * inward;
          localVel.z -= pushZ * inward;
        }
      }
    }
  }

  return landedOnBox;
}

function resolveCharStationColliders(
  localPos: THREE.Vector3,
  localVel: THREE.Vector3,
  colliders: readonly StationCollider[],
  wasGrounded: boolean,
  jetpackEnabled: boolean,
): boolean {
  let landed = false;
  const radSqLimit = CHAR_COLLIDER_RADIUS * CHAR_COLLIDER_RADIUS;

  for (let iter = 0; iter < 2; iter++) {
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];

      if (c.kind === 'obb') {
        let px = localPos.x;
        let pz = localPos.z;
        let minX = c.minX;
        let maxX = c.maxX;
        let minZ = c.minZ;
        let maxZ = c.maxZ;
        if (c.hasYaw) {
          const dx0 = localPos.x - c.cx;
          const dz0 = localPos.z - c.cz;
          px = dx0 * c.cosYaw - dz0 * c.sinYaw;
          pz = dx0 * c.sinYaw + dz0 * c.cosYaw;
          minX = -c.hx;
          maxX = c.hx;
          minZ = -c.hz;
          maxZ = c.hz;
        }

        const clx = THREE.MathUtils.clamp(px, minX, maxX);
        const clz = THREE.MathUtils.clamp(pz, minZ, maxZ);
        const dx = px - clx;
        const dz = pz - clz;
        const distXZSq = dx * dx + dz * dz;
        if (distXZSq >= radSqLimit) continue;

        const charMinY = localPos.y;
        const charMaxY = charMinY + CHAR_COLLIDER_HEIGHT;

        if (
          charMinY >= c.maxY - 0.04 &&
          charMinY <= c.maxY + 0.03 &&
          localVel.y <= 0.1
        ) {
          localPos.y = c.maxY;
          if (localVel.y < 0) localVel.y = 0;
          landed = true;
          continue;
        }

        let penXZ: number;
        let pushLocalX = 0;
        let pushLocalZ = 0;
        if (distXZSq > 1e-10) {
          const distXZ = Math.sqrt(distXZSq);
          penXZ = CHAR_COLLIDER_RADIUS - distXZ;
          pushLocalX = dx / distXZ;
          pushLocalZ = dz / distXZ;
        } else {
          const toMinX = px - minX + CHAR_COLLIDER_RADIUS;
          const toMaxX = maxX - px + CHAR_COLLIDER_RADIUS;
          const toMinZ = pz - minZ + CHAR_COLLIDER_RADIUS;
          const toMaxZ = maxZ - pz + CHAR_COLLIDER_RADIUS;
          penXZ = toMinX;
          pushLocalX = -1;
          pushLocalZ = 0;
          if (toMaxX < penXZ) {
            penXZ = toMaxX;
            pushLocalX = 1;
            pushLocalZ = 0;
          }
          if (toMinZ < penXZ) {
            penXZ = toMinZ;
            pushLocalX = 0;
            pushLocalZ = -1;
          }
          if (toMaxZ < penXZ) {
            penXZ = toMaxZ;
            pushLocalX = 0;
            pushLocalZ = 1;
          }
        }

        const stepDiff = c.maxY - charMinY;
        if (
          stepDiff > 0 &&
          stepDiff < SHIP_STEP_HEIGHT &&
          charMinY >= c.minY - 0.05 &&
          (wasGrounded ||
            (!jetpackEnabled && localVel.y <= 1.2) ||
            penXZ >= stepDiff)
        ) {
          localPos.y = c.maxY;
          if (localVel.y < 0) localVel.y = 0;
          landed = true;
          continue;
        }

        if (charMaxY <= c.minY || charMinY >= c.maxY) continue;

        const penDown = charMaxY - c.minY;
        if (
          charMinY < c.minY &&
          penDown < penXZ &&
          (localVel.y > 0.05 || penDown < 0.35)
        ) {
          localPos.y -= penDown;
          if (localVel.y > 0) localVel.y = 0;
        } else {
          const pushX = c.hasYaw
            ? pushLocalX * c.cosYaw + pushLocalZ * c.sinYaw
            : pushLocalX;
          const pushZ = c.hasYaw
            ? -pushLocalX * c.sinYaw + pushLocalZ * c.cosYaw
            : pushLocalZ;
          localPos.x += pushX * penXZ;
          localPos.z += pushZ * penXZ;
          const inward = localVel.x * pushX + localVel.z * pushZ;
          if (inward < 0) {
            localVel.x -= pushX * inward;
            localVel.z -= pushZ * inward;
          }
        }
      } else if (c.kind === 'cyl') {
        const dx = localPos.x - c.cx;
        const dz = localPos.z - c.cz;
        const sumR = c.radius + CHAR_COLLIDER_RADIUS;
        const distXZSq = dx * dx + dz * dz;
        if (distXZSq >= sumR * sumR) continue;

        const charMinY = localPos.y;
        const charMaxY = charMinY + CHAR_COLLIDER_HEIGHT;

        if (
          charMinY >= c.y1 - 0.04 &&
          charMinY <= c.y1 + 0.03 &&
          localVel.y <= 0.1
        ) {
          localPos.y = c.y1;
          if (localVel.y < 0) localVel.y = 0;
          landed = true;
          continue;
        }

        const distXZ = Math.sqrt(distXZSq);
        const penXZ = sumR - distXZ;
        const stepDiff = c.y1 - charMinY;
        if (
          stepDiff > 0 &&
          stepDiff < SHIP_STEP_HEIGHT &&
          charMinY >= c.y0 - 0.05 &&
          (wasGrounded ||
            (!jetpackEnabled && localVel.y <= 1.2) ||
            penXZ >= stepDiff)
        ) {
          localPos.y = c.y1;
          if (localVel.y < 0) localVel.y = 0;
          landed = true;
          continue;
        }

        if (charMaxY <= c.y0 || charMinY >= c.y1) continue;

        const penDown = charMaxY - c.y0;
        if (
          charMinY < c.y0 &&
          penDown < penXZ &&
          (localVel.y > 0.05 || penDown < 0.35)
        ) {
          localPos.y -= penDown;
          if (localVel.y > 0) localVel.y = 0;
        } else {
          const pushX = distXZ > 1e-4 ? dx / distXZ : 1;
          const pushZ = distXZ > 1e-4 ? dz / distXZ : 0;
          localPos.x += pushX * penXZ;
          localPos.z += pushZ * penXZ;
          const inward = localVel.x * pushX + localVel.z * pushZ;
          if (inward < 0) {
            localVel.x -= pushX * inward;
            localVel.z -= pushZ * inward;
          }
        }
      } else {
        const capSegMinY = localPos.y + CHAR_COLLIDER_RADIUS;
        const capSegMaxY = localPos.y + CHAR_COLLIDER_HEIGHT - CHAR_COLLIDER_RADIUS;
        const segY = THREE.MathUtils.clamp(c.cy, capSegMinY, capSegMaxY);
        const dx = localPos.x - c.cx;
        const dy = segY - c.cy;
        const dz = localPos.z - c.cz;
        const sumR = c.radius + CHAR_COLLIDER_RADIUS;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq >= sumR * sumR) continue;
        const dist = Math.sqrt(distSq);
        const inv = dist > 1e-5 ? 1 / dist : 0;
        const nx = inv > 0 ? dx * inv : 0;
        const ny = inv > 0 ? dy * inv : 1;
        const nz = inv > 0 ? dz * inv : 0;
        const pen = sumR - dist;
        localPos.x += nx * pen;
        localPos.y += ny * pen;
        localPos.z += nz * pen;
        const inward = localVel.x * nx + localVel.y * ny + localVel.z * nz;
        if (inward < 0) {
          localVel.x -= nx * inward;
          localVel.y -= ny * inward;
          localVel.z -= nz * inward;
        }
        if (ny > 0.55 && localVel.y <= 0.1) {
          landed = true;
        }
      }
    }
  }

  return landed;
}

export class CharacterController {
  public readonly root = new THREE.Group();
  public readonly model: CharacterModelHandle;

  public readonly velocity = new THREE.Vector3();
  public readonly forwardDir = new THREE.Vector3(0, 0, -1);
  public readonly upDir = new THREE.Vector3(0, 1, 0);
  public readonly rightDir = new THREE.Vector3(1, 0, 0);
  public readonly aimDir = new THREE.Vector3(0, 0, -1);

  public activeBody: LandingBody = 'planet';
  public lookPitchRad = -0.05;
  public jetpackEnabled = false;
  public dampenersEnabled = true;
  public grounded = true;
  public jetpackThrust = 0;
  public speed = 0;
  public altitude = 0;

  private readonly scene: THREE.Scene;
  private readonly nearbyTrees: TreeCollider[] = [];
  private readonly stationColliderScratch: StationCollider[] = [];
  private readonly prevMoonPos = new THREE.Vector3();
  private readonly prevMoonQuat = new THREE.Quaternion();
  private hasMoonTrack = false;
  private isVisible = false;
  private forceHidden = false;
  private airTime = 0;
  private prevAirTime = 0;
  private readonly lastTreeQueryPos = new THREE.Vector3(1e9, 1e9, 1e9);
  private standingOnRock = false;
  private readonly animParams = {
    moveSpeed: 0,
    grounded: true,
    jetpackActive: false,
    thrustStrength: 0,
    crouching: false,
    lookPitchRad: 0,
    forwardSpeed: 0,
    strafeSpeed: 0,
    vertSpeed: 0,
    landingImpact: 0,
  };

  // Lightweight zero-alloc opaque footstep dust / jetpack puff pool (1 draw call only when active)
  private readonly puffGeo: THREE.IcosahedronGeometry;
  private readonly puffMat: THREE.MeshBasicMaterial;
  private readonly puffMesh: THREE.InstancedMesh;
  private readonly puffPx = new Float32Array(CHAR_PUFF_COUNT);
  private readonly puffPy = new Float32Array(CHAR_PUFF_COUNT);
  private readonly puffPz = new Float32Array(CHAR_PUFF_COUNT);
  private readonly puffVx = new Float32Array(CHAR_PUFF_COUNT);
  private readonly puffVy = new Float32Array(CHAR_PUFF_COUNT);
  private readonly puffVz = new Float32Array(CHAR_PUFF_COUNT);
  private readonly puffAge = new Float32Array(CHAR_PUFF_COUNT);
  private readonly puffLife = new Float32Array(CHAR_PUFF_COUNT);
  private readonly puffBaseScale = new Float32Array(CHAR_PUFF_COUNT);
  private puffCursor = 0;
  private puffStepAccum = 0;
  private puffStepSide = 1;
  private puffJetAccum = 0;
  private stepSoundAccum = 0;

  /** Ganchos de áudio (definidos pelo FlightEngine). */
  public onFootstep: ((surface: FootstepSurface, sprinting: boolean) => void) | null = null;
  public onFootLanding: ((surface: FootstepSurface, intensity: number) => void) | null = null;

  constructor(scene: THREE.Scene, isMobileOrSoftware: boolean) {
    this.scene = scene;
    this.model = createCharacterModel(isMobileOrSoftware);
    this.root.add(this.model.group);
    this.root.visible = false;
    this.scene.add(this.root);

    this.puffGeo = new THREE.IcosahedronGeometry(0.11, 0);
    this.puffMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.puffMesh = new THREE.InstancedMesh(
      this.puffGeo,
      this.puffMat,
      CHAR_PUFF_COUNT,
    );
    this.puffMesh.name = 'CharacterDustPuffs';
    this.puffMesh.frustumCulled = false;
    this.puffMesh.castShadow = false;
    this.puffMesh.receiveShadow = false;
    this.puffMesh.count = 0;
    this.puffMesh.visible = false;
    this.puffMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Pre-allocate instanceColor buffer once
    for (let i = 0; i < CHAR_PUFF_COUNT; i++) {
      this.puffMesh.setColorAt(i, _puffColPlanet);
    }
    this.scene.add(this.puffMesh);
  }

  public get visible(): boolean {
    return this.isVisible;
  }

  public setForceHidden(hidden: boolean): void {
    this.forceHidden = hidden;
    this.root.visible = this.isVisible && !this.forceHidden;
  }

  private readonly warmupSavedVisibles = new Map<THREE.Object3D, boolean>();

  public prepareForShaderWarmup(): void {
    this.warmupSavedVisibles.clear();
    this.root.traverse((obj) => {
      this.warmupSavedVisibles.set(obj, obj.visible);
      obj.visible = true;
    });
  }

  public restoreAfterShaderWarmup(): void {
    this.warmupSavedVisibles.forEach((vis, obj) => {
      obj.visible = vis;
    });
    this.warmupSavedVisibles.clear();
  }

  public setVisible(visible: boolean): void {
    this.isVisible = visible;
    this.root.visible = visible && !this.forceHidden;
    if (!visible) {
      this.hasMoonTrack = false;
      this.airTime = 0;
      this.prevAirTime = 0;
      this.jetpackThrust = 0;
      this.standingOnRock = false;
      this.velocity.set(0, 0, 0);
      this.clearPuffs();
    }
  }

  private clearPuffs(): void {
    this.puffLife.fill(0);
    this.puffAge.fill(0);
    this.puffMesh.count = 0;
    this.puffMesh.visible = false;
    this.puffStepAccum = 0;
    this.puffJetAccum = 0;
  }

  private spawnPuff(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    scale: number,
    color: THREE.Color,
  ): void {
    const i = this.puffCursor;
    this.puffCursor = (i + 1) % CHAR_PUFF_COUNT;
    this.puffPx[i] = x;
    this.puffPy[i] = y;
    this.puffPz[i] = z;
    this.puffVx[i] = vx;
    this.puffVy[i] = vy;
    this.puffVz[i] = vz;
    this.puffAge[i] = 0;
    this.puffLife[i] = life;
    this.puffBaseScale[i] = scale;
    this.puffMesh.setColorAt(i, color);
    if (this.puffMesh.instanceColor) {
      this.puffMesh.instanceColor.needsUpdate = true;
    }
  }

  /** Tipo de piso sob o personagem, para escolher o som dos passos. */
  private classifyFootSurface(planet: PlanetParams): FootstepSurface {
    if (this.activeBody === 'station') return 'metal';
    if (this.activeBody === 'moon') return 'sand';
    const px = this.root.position.x;
    const py = this.root.position.y;
    const pz = this.root.position.z;
    const r = Math.hypot(px, py, pz);
    if (r <= 0.001) return 'dirt';
    const rawNorm = (r - planet.planetRadius) / Math.max(planet.maxHeight, 0.001);
    sampleBiome(px / r, py / r, pz / r, rawNorm, planet.seaLevel, _puffBiomeSample);
    switch (_puffBiomeSample.biome) {
      case 'ice':
        return 'snow';
      case 'desert':
      case 'beach':
      case 'ocean':
        return 'sand';
      case 'forest':
      case 'grassland':
      case 'taiga':
        return 'grass';
      case 'mountain':
      case 'tundra':
        return 'stone';
      default:
        return 'dirt';
    }
  }

  private updateFootstepSound(dt: number, wasGrounded: boolean, planet: PlanetParams): void {
    if (this.forceHidden || (!this.onFootstep && !this.onFootLanding)) return;
    if (!wasGrounded && this.grounded && this.prevAirTime >= 0.22) {
      this.stepSoundAccum = 0;
      this.onFootLanding?.(
        this.classifyFootSurface(planet),
        Math.min(1, this.prevAirTime / 1.6),
      );
      return;
    }
    if (this.grounded && this.speed > 1.8) {
      const sprinting = this.speed > 6.5;
      this.stepSoundAccum += dt;
      if (this.stepSoundAccum >= (sprinting ? 0.22 : 0.36)) {
        this.stepSoundAccum = 0;
        this.onFootstep?.(this.classifyFootSurface(planet), sprinting);
      }
    } else {
      // Primeiro passo sai rápido ao começar a andar
      this.stepSoundAccum = this.grounded ? 0.18 : 0;
    }
  }

  private updatePuffs(
    dt: number,
    wasGrounded: boolean,
    thrustStrength: number,
    cameraMode: CharacterCameraMode,
    planet: PlanetParams,
  ): void {
    const showFx = !this.forceHidden && cameraMode === 'third';
    const px = this.root.position.x;
    const py = this.root.position.y;
    const pz = this.root.position.z;
    const ux = this.upDir.x;
    const uy = this.upDir.y;
    const uz = this.upDir.z;

    if (showFx) {
      let surfaceCol = _puffColPlanet;
      if (this.activeBody === 'moon') {
        surfaceCol = _puffColMoon;
      } else if (this.activeBody === 'station') {
        surfaceCol = _puffColStation;
      } else {
        const r = Math.hypot(px, py, pz);
        if (r > 0.001) {
          const rawNorm = (r - planet.planetRadius) / Math.max(planet.maxHeight, 0.001);
          sampleBiome(px / r, py / r, pz / r, rawNorm, planet.seaLevel, _puffBiomeSample);
          const b = _puffBiomeSample.biome;
          if (b === 'ice') {
            surfaceCol = _puffColSnow;
          } else if (b === 'desert' || b === 'beach') {
            surfaceCol = _puffColSand;
          } else if (b === 'forest' || b === 'grassland' || b === 'taiga') {
            surfaceCol = _puffColForest;
          } else if (b === 'mountain' || b === 'tundra') {
            surfaceCol = _puffColStone;
          }
        }
      }

      if (!wasGrounded && this.grounded && this.prevAirTime >= 0.22) {
        // Landing burst around boots (ignore micro terrain hops)
        for (let k = 0; k < 5; k++) {
          const ang = (k / 5) * Math.PI * 2 + this.puffCursor * 0.7;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const dx = this.rightDir.x * ca + this.forwardDir.x * sa;
          const dy = this.rightDir.y * ca + this.forwardDir.y * sa;
          const dz = this.rightDir.z * ca + this.forwardDir.z * sa;
          this.spawnPuff(
            px + dx * 0.22 + ux * 0.08,
            py + dy * 0.22 + uy * 0.08,
            pz + dz * 0.22 + uz * 0.08,
            dx * 1.4 + ux * 0.65,
            dy * 1.4 + uy * 0.65,
            dz * 1.4 + uz * 0.65,
            0.42,
            0.85,
            surfaceCol,
          );
        }
      } else if (this.grounded && this.speed > 1.8) {
        const sprinting = this.speed > 6.5;
        const interval = sprinting ? 0.14 : 0.26;
        this.puffStepAccum += dt;
        if (this.puffStepAccum >= interval) {
          this.puffStepAccum = 0;
          this.puffStepSide = -this.puffStepSide;
          const side = this.puffStepSide * 0.16;
          this.spawnPuff(
            px + this.rightDir.x * side - this.forwardDir.x * 0.14 + ux * 0.06,
            py + this.rightDir.y * side - this.forwardDir.y * 0.14 + uy * 0.06,
            pz + this.rightDir.z * side - this.forwardDir.z * 0.14 + uz * 0.06,
            -this.forwardDir.x * 0.45 + ux * 0.55 + this.rightDir.x * (side * 0.8),
            -this.forwardDir.y * 0.45 + uy * 0.55 + this.rightDir.y * (side * 0.8),
            -this.forwardDir.z * 0.45 + uz * 0.55 + this.rightDir.z * (side * 0.8),
            sprinting ? 0.40 : 0.34,
            sprinting ? 0.82 : 0.56,
            surfaceCol,
          );
        }
      } else {
        this.puffStepAccum = 0;
      }

      if (this.jetpackEnabled && thrustStrength > 0.1) {
        this.puffJetAccum += dt;
        if (this.puffJetAccum >= 0.085) {
          this.puffJetAccum = 0;
          this.puffStepSide = -this.puffStepSide;
          const side = this.puffStepSide * 0.12;
          this.spawnPuff(
            px + this.rightDir.x * side - this.forwardDir.x * 0.28 + ux * 0.96,
            py + this.rightDir.y * side - this.forwardDir.y * 0.28 + uy * 0.96,
            pz + this.rightDir.z * side - this.forwardDir.z * 0.28 + uz * 0.96,
            -this.forwardDir.x * 0.5 - ux * 1.4,
            -this.forwardDir.y * 0.5 - uy * 1.4,
            -this.forwardDir.z * 0.5 - uz * 1.4,
            0.28,
            0.68 * thrustStrength,
            _puffColJet,
          );
        }
      } else {
        this.puffJetAccum = 0;
      }
    }

    let activeCount = 0;
    const damp = Math.exp(-3.2 * dt);
    for (let i = 0; i < CHAR_PUFF_COUNT; i++) {
      const life = this.puffLife[i];
      if (life > 0) {
        const age = this.puffAge[i] + dt;
        if (age >= life) {
          this.puffLife[i] = 0;
          _puffScale.set(0, 0, 0);
          _puffPos.set(px, py, pz);
        } else {
          this.puffAge[i] = age;
          this.puffVx[i] *= damp;
          this.puffVy[i] *= damp;
          this.puffVz[i] *= damp;
          this.puffPx[i] += this.puffVx[i] * dt;
          this.puffPy[i] += this.puffVy[i] * dt;
          this.puffPz[i] += this.puffVz[i] * dt;

          const t = age / life;
          const s = this.puffBaseScale[i] * (0.45 + 0.75 * t) * (1 - t);
          _puffPos.set(this.puffPx[i], this.puffPy[i], this.puffPz[i]);
          _puffScale.set(s, s, s);
          activeCount++;
        }
      } else {
        _puffScale.set(0, 0, 0);
        _puffPos.set(px, py, pz);
      }
      _puffMat4.compose(_puffPos, _puffQuat, _puffScale);
      this.puffMesh.setMatrixAt(i, _puffMat4);
    }

    if (activeCount === 0) {
      if (this.puffMesh.visible) {
        this.puffMesh.count = 0;
        this.puffMesh.visible = false;
      }
      return;
    }

    this.puffMesh.count = CHAR_PUFF_COUNT;
    this.puffMesh.visible = true;
    this.puffMesh.instanceMatrix.needsUpdate = true;
  }

  public toggleJetpack(): boolean {
    this.jetpackEnabled = !this.jetpackEnabled;
    if (this.jetpackEnabled && this.grounded) {
      // Gentle liftoff kick like Space Engineers
      this.velocity.addScaledVector(this.upDir, 1.8);
      this.grounded = false;
      this.airTime = 1.0;
    }
    return this.jetpackEnabled;
  }

  public toggleDampeners(): boolean {
    this.dampenersEnabled = !this.dampenersEnabled;
    return this.dampenersEnabled;
  }

  public spawnNearShip(
    shipPos: THREE.Vector3,
    shipQuat: THREE.Quaternion,
    body: LandingBody,
    planetManager: PlanetTerrainManager,
    stationManager?: SpaceStationManager,
  ): void {
    this.activeBody = body;
    this.jetpackEnabled = false;
    this.dampenersEnabled = true;
    this.grounded = true;
    this.standingOnRock = false;
    this.airTime = 0;
    this.prevAirTime = 0;
    this.lookPitchRad = -0.06;

    _shipFwd.set(0, 0, -1).applyQuaternion(shipQuat);
    _shipRight.set(1, 0, 0).applyQuaternion(shipQuat);

    // Spawn on port side of the 1.6x landed starfighter
    this.root.position
      .copy(shipPos)
      .addScaledVector(_shipRight, -3.6)
      .addScaledVector(_shipFwd, 0.3);

    if (body === 'station' && stationManager) {
      const st = stationManager.getStationState();
      this.hasMoonTrack = false;
      stationManager.worldToLocal(this.root.position, _stationLocalPos);
      const platIdx = stationManager.getNearestPlatformIndexLocal(
        _stationLocalPos.x,
        _stationLocalPos.z,
      );
      _stationLocalPos.y = 0;
      stationManager.clampToPlatformSafeLocal(
        platIdx,
        _stationLocalPos.x,
        _stationLocalPos.z,
        1.2,
        _stationLocalPos,
      );
      stationManager.localToWorld(_stationLocalPos, this.root.position);
      this.upDir.copy(st.up);
      this.velocity.set(0, 0, 0);
    } else if (body === 'moon') {
      const moon = planetManager.getMoonState();
      this.prevMoonPos.copy(moon.center);
      this.prevMoonQuat.copy(moon.moonQuat);
      this.hasMoonTrack = true;

      _radial.subVectors(this.root.position, moon.center).normalize();
      this.root.position
        .copy(moon.center)
        .addScaledVector(_radial, moon.radius);
      this.upDir.copy(_radial);
      this.velocity.copy(moon.moonVelocity);
    } else {
      this.hasMoonTrack = false;
      const dist = this.root.position.length();
      if (dist > 0.0001) {
        _radial.copy(this.root.position).divideScalar(dist);
      } else {
        _radial.copy(_unitY);
      }
      const surfR = planetManager.getRenderedSurfaceRadiusAt(
        _radial.x,
        _radial.y,
        _radial.z,
      );
      this.root.position.copy(_radial).multiplyScalar(surfR);
      this.upDir.copy(_radial);
      this.velocity.set(0, 0, 0);
    }

    this.forwardDir
      .copy(_shipFwd)
      .addScaledVector(this.upDir, -_shipFwd.dot(this.upDir));
    if (this.forwardDir.lengthSq() < 0.0001) {
      this.forwardDir
        .crossVectors(Math.abs(this.upDir.y) < 0.9 ? _unitY : _unitX, this.upDir)
        .normalize();
    } else {
      this.forwardDir.normalize();
    }

    this.rightDir.crossVectors(this.forwardDir, this.upDir).normalize();
    this.aimDir
      .copy(this.forwardDir)
      .multiplyScalar(Math.cos(this.lookPitchRad))
      .addScaledVector(this.upDir, Math.sin(this.lookPitchRad))
      .normalize();

    _backDir.copy(this.forwardDir).negate();
    _basisMat.makeBasis(this.rightDir, this.upDir, _backDir);
    this.root.quaternion.setFromRotationMatrix(_basisMat).normalize();

    this.speed = 0;
    this.altitude = 0;
    this.setVisible(true);
  }

  public step(
    dt: number,
    elapsed: number,
    params: {
      inputs: CharacterInputSample;
      cameraMode: CharacterCameraMode;
      planet: PlanetParams;
      planetManager: PlanetTerrainManager;
      stationManager?: SpaceStationManager;
      floraManager?: FloraManager;
      floraEnabled?: boolean;
      shipPos: THREE.Vector3;
      shipQuat: THREE.Quaternion;
      shipColliders: readonly ShipColliderBox[];
      shipGearActive: boolean;
    },
  ): void {
    if (!this.isVisible) return;

    const {
      inputs,
      cameraMode,
      planetManager,
      stationManager,
      floraManager,
      floraEnabled,
      shipPos,
      shipQuat,
      shipColliders,
      shipGearActive,
    } = params;

    const wasGrounded = this.grounded;
    let jumped = false;
    this.prevAirTime = this.airTime;
    const moon = planetManager.getMoonState();

    // Determine dominant gravitational body (planet vs moon vs station)
    sampleDominantGravitySurface(
      this.root.position,
      planetManager,
      stationManager,
      _gravSample,
    );
    this.activeBody = _gravSample.body;
    const onMoon = this.activeBody === 'moon';
    const onStation = this.activeBody === 'station' && Boolean(stationManager);

    if (onMoon) {
      if (this.hasMoonTrack) {
        // Carry character along with moon orbital translation & rotation when grounded or hovering with dampeners
        if (this.grounded || (this.jetpackEnabled && this.dampenersEnabled)) {
          _delta.subVectors(this.root.position, this.prevMoonPos);
          _invPrevQuat.copy(this.prevMoonQuat).invert();
          _rotDelta.copy(moon.moonQuat).multiply(_invPrevQuat);
          _delta.applyQuaternion(_rotDelta);
          this.root.position.copy(moon.center).add(_delta);
          this.forwardDir.applyQuaternion(_rotDelta);
        }
      }
      this.prevMoonPos.copy(moon.center);
      this.prevMoonQuat.copy(moon.moonQuat);
      this.hasMoonTrack = true;
      _bodyCenter.copy(moon.center);
    } else {
      this.hasMoonTrack = false;
      _bodyCenter.set(0, 0, 0);
    }

    // Update local up basis
    if (onStation && stationManager) {
      this.upDir.copy(stationManager.getStationState().up);
    } else {
      this.upDir.subVectors(this.root.position, _bodyCenter);
      const bodyDist = this.upDir.length();
      if (bodyDist > 0.0001) {
        this.upDir.divideScalar(bodyDist);
      } else {
        this.upDir.copy(_unitY);
      }
    }

    // Look yaw & pitch (mouse/touch drag + optional arrow keys)
    const deltaYaw = -inputs.lookDeltaX * 0.0045 + inputs.keyYaw * 2.1 * dt;
    const deltaPitch = -inputs.lookDeltaY * 0.004 + inputs.keyPitch * 1.6 * dt;

    this.lookPitchRad = THREE.MathUtils.clamp(
      this.lookPitchRad + deltaPitch,
      -1.32,
      1.32,
    );

    if (Math.abs(deltaYaw) > 1e-6) {
      _yawQuat.setFromAxisAngle(this.upDir, deltaYaw);
      this.forwardDir.applyQuaternion(_yawQuat);
    }

    // Parallel-transport forwardDir onto local tangent plane
    this.forwardDir.addScaledVector(
      this.upDir,
      -this.forwardDir.dot(this.upDir),
    );
    if (this.forwardDir.lengthSq() < 0.0001) {
      this.forwardDir
        .crossVectors(Math.abs(this.upDir.y) < 0.9 ? _unitY : _unitX, this.upDir)
        .normalize();
    } else {
      this.forwardDir.normalize();
    }
    this.rightDir.crossVectors(this.forwardDir, this.upDir).normalize();
    this.aimDir
      .copy(this.forwardDir)
      .multiplyScalar(Math.cos(this.lookPitchRad))
      .addScaledVector(this.upDir, Math.sin(this.lookPitchRad))
      .normalize();

    // Surface-relative velocity
    if (onMoon) {
      _relVel.subVectors(this.velocity, moon.moonVelocity);
    } else {
      _relVel.copy(this.velocity);
    }

    let thrustStrength = 0;

    if (this.jetpackEnabled) {
      // Space Engineers 6-DOF Jetpack
      const accel = inputs.sprint ? 34 : 20;
      const maxJetSpeed = inputs.sprint ? 30 : 18;

      _wishDir.set(0, 0, 0);
      if (Math.abs(inputs.forward) > 0.01) {
        _wishDir.addScaledVector(this.aimDir, inputs.forward);
      }
      if (Math.abs(inputs.strafe) > 0.01) {
        _wishDir.addScaledVector(this.rightDir, inputs.strafe);
      }
      if (inputs.up) {
        _wishDir.addScaledVector(this.upDir, 1);
      }
      if (inputs.down) {
        _wishDir.addScaledVector(this.upDir, -1);
      }

      const wishLen = _wishDir.length();
      if (wishLen > 0.01) {
        _wishDir.divideScalar(wishLen);
        _relVel.addScaledVector(_wishDir, accel * dt);
        thrustStrength = inputs.sprint ? 1.0 : 0.72;
      }

      if (this.dampenersEnabled) {
        // Space Engineers inertial dampeners brake motion cleanly when no input on an axis
        const dampRate = wishLen > 0.01 ? 1.8 : 5.2;
        _relVel.multiplyScalar(Math.exp(-dampRate * dt));
        if (wishLen <= 0.01 && _relVel.lengthSq() < 0.0025) {
          _relVel.set(0, 0, 0);
        }
      } else {
        // Dampeners off: planetary/station gravity pulls character while coasting
        const grav = onStation ? 8.7 : onMoon ? 5.6 : 14.5;
        _relVel.addScaledVector(this.upDir, -grav * dt);
        _relVel.multiplyScalar(Math.exp(-0.08 * dt));
      }

      const relSpeed = _relVel.length();
      if (relSpeed > maxJetSpeed) {
        _relVel.multiplyScalar(maxJetSpeed / relSpeed);
      }
    } else {
      // Ground / Walking mode
      const vRadial = _relVel.dot(this.upDir);
      _vertVel.copy(this.upDir).multiplyScalar(vRadial);
      _horizVel.copy(_relVel).sub(_vertVel);

      _wishDir.set(0, 0, 0);
      if (Math.abs(inputs.forward) > 0.01) {
        _wishDir.addScaledVector(this.forwardDir, inputs.forward);
      }
      if (Math.abs(inputs.strafe) > 0.01) {
        _wishDir.addScaledVector(this.rightDir, inputs.strafe);
      }

      const targetSpeed = inputs.down
        ? 2.8
        : inputs.sprint
          ? 9.4
          : 5.2;
      const wishLen = _wishDir.length();
      if (wishLen > 0.01) {
        _wishDir.divideScalar(wishLen);
        const accel = this.grounded ? 42 : 12;
        _horizVel.addScaledVector(_wishDir, accel * dt);
        const hLen = _horizVel.length();
        if (hLen > targetSpeed * Math.min(1, wishLen)) {
          _horizVel.multiplyScalar((targetSpeed * Math.min(1, wishLen)) / hLen);
        }
      } else {
        const friction = this.grounded ? 14 : 1.5;
        _horizVel.multiplyScalar(Math.exp(-friction * dt));
      }

      if (inputs.jumpEdge && this.grounded) {
        const jumpImpulse = onStation ? 6.6 : onMoon ? 6.2 : 7.8;
        _vertVel.copy(this.upDir).multiplyScalar(jumpImpulse);
        this.grounded = false;
        jumped = true;
        this.airTime = 1.0;
      }

      const grav = onStation ? _gravSample.gravityAccel : onMoon ? 5.8 : 15.5;
      _vertVel.addScaledVector(this.upDir, -grav * dt);
      _relVel.copy(_horizVel).add(_vertVel);
    }

    if (onMoon) {
      this.velocity.copy(moon.moonVelocity).add(_relVel);
      this.root.position.addScaledVector(_relVel, dt);
    } else {
      this.velocity.copy(_relVel);
      this.root.position.addScaledVector(this.velocity, dt);
    }

    // Ground & Station Structure Collision
    if (onStation && stationManager) {
      const tColStart = performance.now();
      const st = stationManager.getStationState();
      this.upDir.copy(st.up);
      stationManager.worldToLocal(this.root.position, _localPos);
      _localVel.copy(_relVel).applyQuaternion(st.invQuaternion);

      const colCount = stationManager.queryCharColliders(
        _localPos.x,
        _localPos.y,
        _localPos.z,
        CHAR_COLLIDER_RADIUS,
        CHAR_COLLIDER_HEIGHT,
        this.stationColliderScratch,
      );

      const landedOnStation =
        colCount > 0
          ? resolveCharStationColliders(
              _localPos,
              _localVel,
              this.stationColliderScratch,
              wasGrounded,
              this.jetpackEnabled,
            )
          : false;

      stationManager.localToWorld(_localPos, this.root.position);
      _relVel.copy(_localVel).applyQuaternion(st.quaternion);
      this.grounded = landedOnStation;
      this.altitude = Math.max(0, _localPos.y);
      stationManager.recordCharCollisionSample(
        performance.now() - tColStart,
        colCount * 2,
      );
    } else {
      // Terrain / Moon ground collision
      this.upDir.subVectors(this.root.position, _bodyCenter);
      const newDist = this.upDir.length();
      if (newDist > 0.0001) {
        this.upDir.divideScalar(newDist);
      } else {
        this.upDir.copy(_unitY);
      }

      const groundR = onMoon
        ? moon.radius
        : planetManager.getRenderedSurfaceRadiusAt(
            this.upDir.x,
            this.upDir.y,
            this.upDir.z,
          );
      const alt = newDist - groundR;
      const radialVel = _relVel.dot(this.upDir);

      // Keep character glued to steep downhill slopes when walking/sprinting without jumping
      let snapDist = 0.02;
      if (
        wasGrounded &&
        !this.standingOnRock &&
        !this.jetpackEnabled &&
        !jumped &&
        radialVel <= 0.5
      ) {
        const horizSpeedSq = Math.max(
          0,
          _relVel.lengthSq() - radialVel * radialVel,
        );
        const hDist = Math.sqrt(horizSpeedSq) * dt;
        snapDist = Math.min(0.55, Math.max(0.08, hDist * 1.45 + 0.04));
      }

      if (alt <= snapDist) {
        this.root.position.copy(_bodyCenter).addScaledVector(this.upDir, groundR);
        if (radialVel < 0) {
          _relVel.addScaledVector(this.upDir, -radialVel);
        }
        this.grounded = true;
        this.altitude = 0;
      } else {
        this.grounded = false;
        this.altitude = alt;
      }
    }

    // Ship local-space OBB collisions (cylinder radius 0.35, height 1.66 + 0.40 step-up)
    if (
      shipColliders.length > 0 &&
      this.root.position.distanceToSquared(shipPos) < 81
    ) {
      _invShipQuat.copy(shipQuat).invert();
      _localPos
        .subVectors(this.root.position, shipPos)
        .applyQuaternion(_invShipQuat);
      _localVel.copy(_relVel).applyQuaternion(_invShipQuat);

      const landedOnShip = resolveCylinderObbColliders(
        _localPos,
        _localVel,
        shipColliders,
        true,
        shipGearActive,
        wasGrounded,
        this.jetpackEnabled,
      );

      this.root.position.copy(_localPos).applyQuaternion(shipQuat).add(shipPos);
      _relVel.copy(_localVel).applyQuaternion(shipQuat);

      if (landedOnShip) {
        this.grounded = true;
        if (onStation && stationManager) {
          stationManager.worldToLocal(this.root.position, _stationLocalPos);
          this.altitude = Math.max(0, _stationLocalPos.y);
        } else {
          this.upDir.subVectors(this.root.position, _bodyCenter);
          const shipSurfDist = this.upDir.length();
          if (shipSurfDist > 0.0001) {
            this.upDir.divideScalar(shipSurfDist);
          } else {
            this.upDir.copy(_unitY);
          }
          const localGroundR = onMoon
            ? moon.radius
            : planetManager.getRenderedSurfaceRadiusAt(
                this.upDir.x,
                this.upDir.y,
                this.upDir.z,
              );
          this.altitude = Math.max(0, shipSurfDist - localGroundR);
        }
      }
    }

    // Tree trunk & rock collisions on planet ONLY (tight 10m radius; skip when completely idle off-rock)
    let onRockNow = false;
    if (
      this.activeBody === 'planet' &&
      floraManager &&
      floraEnabled &&
      this.altitude < 24 &&
      (this.speed > 0.02 ||
        this.standingOnRock ||
        !this.grounded ||
        this.root.position.distanceToSquared(this.lastTreeQueryPos) > 0.0025)
    ) {
      this.lastTreeQueryPos.copy(this.root.position);
      const colCount = floraManager.queryTrees(
        this.root.position,
        this.nearbyTrees,
        10,
        true,
      );
      for (let iter = 0; iter < 2; iter++) {
        let pushedRock = false;
        for (let t = 0; t < colCount; t++) {
          const item = this.nearbyTrees[t];
          _treeDiff.set(
            this.root.position.x - item.x,
            this.root.position.y - item.y,
            this.root.position.z - item.z,
          );
          _treeAxis.set(item.nx, item.ny, item.nz);
          const axial = _treeDiff.dot(_treeAxis);
          if (axial < -1.0 || axial > item.height + 0.08) continue;

          _treeRadial.copy(_treeDiff).addScaledVector(_treeAxis, -axial);
          const radSq = _treeRadial.lengthSq();
          const minDist = item.isRock
            ? item.radius + CHAR_COLLIDER_RADIUS
            : Math.max(0.72, item.radius + CHAR_COLLIDER_RADIUS);
          if (radSq >= minDist * minDist) continue;

          const radDist = Math.sqrt(radSq);
          if (
            item.isRock &&
            !jumped &&
            axial >= item.height - 0.38 &&
            radDist < item.radius + CHAR_COLLIDER_RADIUS * 0.6 &&
            _relVel.dot(_treeAxis) <= 0.6
          ) {
            const lift = item.height - axial;
            if (lift > 0) {
              this.root.position.addScaledVector(_treeAxis, lift);
            }
            const downVel = _relVel.dot(_treeAxis);
            if (downVel < 0) {
              _relVel.addScaledVector(_treeAxis, -downVel);
            }
            onRockNow = true;
            this.grounded = true;
            continue;
          }

          if (axial >= item.height) continue;

          if (radDist > 0.0001) {
            _treeRadial.divideScalar(radDist);
          } else {
            _treeRadial.copy(this.rightDir);
          }
          this.root.position.addScaledVector(_treeRadial, minDist - radDist);
          const inward = _relVel.dot(_treeRadial);
          if (inward < 0) {
            _relVel.addScaledVector(_treeRadial, -inward);
          }
          if (item.isRock) pushedRock = true;
        }
        if (!pushedRock) break;
      }
    }
    this.standingOnRock = onRockNow;

    if (onMoon) {
      this.velocity.copy(moon.moonVelocity).add(_relVel);
    } else {
      this.velocity.copy(_relVel);
    }

    // Re-sync orientation basis
    this.forwardDir.addScaledVector(
      this.upDir,
      -this.forwardDir.dot(this.upDir),
    );
    if (this.forwardDir.lengthSq() < 0.0001) {
      this.forwardDir
        .crossVectors(Math.abs(this.upDir.y) < 0.9 ? _unitY : _unitX, this.upDir)
        .normalize();
    } else {
      this.forwardDir.normalize();
    }
    this.rightDir.crossVectors(this.forwardDir, this.upDir).normalize();
    this.aimDir
      .copy(this.forwardDir)
      .multiplyScalar(Math.cos(this.lookPitchRad))
      .addScaledVector(this.upDir, Math.sin(this.lookPitchRad))
      .normalize();

    _backDir.copy(this.forwardDir).negate();
    _basisMat.makeBasis(this.rightDir, this.upDir, _backDir);
    this.root.quaternion.setFromRotationMatrix(_basisMat).normalize();

    this.speed = _relVel.length();

    if (this.grounded) {
      this.airTime = 0;
    } else if (!jumped) {
      this.airTime += dt;
    }

    const animGrounded =
      this.grounded ||
      (!this.jetpackEnabled && this.airTime < 0.16 && this.altitude < 0.75);

    this.model.setFirstPerson(cameraMode === 'first');
    const ap = this.animParams;
    ap.moveSpeed = this.speed;
    ap.grounded = animGrounded;
    ap.jetpackActive = this.jetpackEnabled;
    this.jetpackThrust = thrustStrength;
    ap.thrustStrength = thrustStrength;
    ap.crouching = !this.jetpackEnabled && inputs.down;
    ap.lookPitchRad = this.lookPitchRad;
    ap.forwardSpeed = _relVel.dot(this.forwardDir);
    ap.strafeSpeed = _relVel.dot(this.rightDir);
    ap.vertSpeed = _relVel.dot(this.upDir);
    ap.landingImpact = 0;
    this.model.animate(dt, elapsed, ap);

    this.updateFootstepSound(dt, wasGrounded, params.planet);
    this.updatePuffs(dt, wasGrounded, thrustStrength, cameraMode, params.planet);
  }

  public dispose(): void {
    this.scene.remove(this.root);
    this.scene.remove(this.puffMesh);
    this.puffGeo.dispose();
    this.puffMat.dispose();
    this.model.dispose();
  }
}
