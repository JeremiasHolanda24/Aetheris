import * as THREE from 'three';
import { CameraMode } from '../types/simulation';
import { PlanetTerrainManager } from './PlanetTerrainManager';
import { SoundEngine } from './SoundEngine';

// Pre-allocated math helpers outside render loop (Zero GC)
const _shipForward = new THREE.Vector3();
const _shipUp = new THREE.Vector3();
const _shipRight = new THREE.Vector3();
const _radialUp = new THREE.Vector3();
const _unitY = new THREE.Vector3(0, 1, 0);
const _aimPoint = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _boltStart = new THREE.Vector3();
const _boltVel = new THREE.Vector3();
const _segVec = new THREE.Vector3();
const _toTarget = new THREE.Vector3();
const _closestPt = new THREE.Vector3();
const _dustT1 = new THREE.Vector3();
const _dustT2 = new THREE.Vector3();
const _dustPos = new THREE.Vector3();
const _dustVel = new THREE.Vector3();
const _zeroVec = new THREE.Vector3();

const MAX_BOLTS = 24;
const MAX_BURSTS = 16;

interface LaserBolt {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  active: boolean;
}

interface ImpactBurst {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  maxScale: number;
  baseOpacity: number;
  active: boolean;
}

export interface WeaponsStepParams {
  wantsFire: boolean;
  targetLocked: boolean;
  cameraMode: CameraMode;
  camera: THREE.Camera;
  shipPos: THREE.Vector3;
  shipQuat: THREE.Quaternion;
  shipVelocityLen: number;
  beaconPos: THREE.Vector3;
  lockTargetPos?: THREE.Vector3;
  planetManager: PlanetTerrainManager;
  onBeaconHit: () => void;
  onHitmarker?: (kind: 'beacon' | 'terrain' | 'drone') => void;
  checkDroneHit?: (
    prevPos: THREE.Vector3,
    currPos: THREE.Vector3,
    hitPosOut: THREE.Vector3,
  ) => 'none' | 'hit' | 'destroyed';
  onDroneDestroyed?: (worldPos: THREE.Vector3) => void;
}

/**
 * Pooled laser projectile and impact-burst system with homing target lock
 * and collision checks against beacon, planet terrain, and moon.
 */
export class WeaponsSystem {
  public readonly root = new THREE.Group();
  private readonly scene: THREE.Scene;
  private readonly soundEngine: SoundEngine;

  private readonly boltGeo: THREE.CylinderGeometry;
  private readonly boltCyanMat: THREE.MeshBasicMaterial;
  private readonly boltVioletMat: THREE.MeshBasicMaterial;
  private readonly bolts: LaserBolt[] = [];
  private readonly burstGeo: THREE.SphereGeometry;
  private readonly bursts: ImpactBurst[] = [];

  private fireCooldown = 0;
  private fireAlternator = 0;

  constructor(scene: THREE.Scene, soundEngine: SoundEngine) {
    this.scene = scene;
    this.soundEngine = soundEngine;
    this.root.userData.perfTag = 'fx';
    this.scene.add(this.root);

    this.boltGeo = new THREE.CylinderGeometry(0.11, 0.14, 3.6, 6);
    this.boltGeo.rotateX(Math.PI / 2);
    this.boltCyanMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    this.boltVioletMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });

    for (let i = 0; i < MAX_BOLTS; i++) {
      const mesh = new THREE.Mesh(
        this.boltGeo,
        i % 2 === 0 ? this.boltCyanMat : this.boltVioletMat,
      );
      mesh.visible = false;
      this.root.add(mesh);
      this.bolts.push({
        mesh,
        pos: new THREE.Vector3(),
        prevPos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        active: false,
      });
    }

    this.burstGeo = new THREE.SphereGeometry(1, 10, 8);
    for (let i = 0; i < MAX_BURSTS; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.burstGeo, material);
      mesh.visible = false;
      this.root.add(mesh);
      this.bursts.push({
        mesh,
        material,
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 0.25,
        maxScale: 4,
        baseOpacity: 0.95,
        active: false,
      });
    }
  }

  private warmupSavedBolt0Visible = false;
  private warmupSavedBolt1Visible = false;
  private warmupSavedBurst0Visible = false;
  private warmupSavedBurst0Opacity = 0;

  public prepareForShaderWarmup(): void {
    if (this.bolts.length > 0) {
      this.warmupSavedBolt0Visible = this.bolts[0].mesh.visible;
      this.bolts[0].mesh.visible = true;
    }
    if (this.bolts.length > 1) {
      this.warmupSavedBolt1Visible = this.bolts[1].mesh.visible;
      this.bolts[1].mesh.visible = true;
    }
    if (this.bursts.length > 0) {
      this.warmupSavedBurst0Visible = this.bursts[0].mesh.visible;
      this.warmupSavedBurst0Opacity = this.bursts[0].material.opacity;
      this.bursts[0].material.opacity = 0.5;
      this.bursts[0].mesh.visible = true;
    }
  }

  public restoreAfterShaderWarmup(): void {
    if (this.bolts.length > 0) {
      this.bolts[0].mesh.visible = this.warmupSavedBolt0Visible;
    }
    if (this.bolts.length > 1) {
      this.bolts[1].mesh.visible = this.warmupSavedBolt1Visible;
    }
    if (this.bursts.length > 0) {
      this.bursts[0].mesh.visible = this.warmupSavedBurst0Visible;
      this.bursts[0].material.opacity = this.warmupSavedBurst0Opacity;
    }
  }

  public update(dt: number, params: WeaponsStepParams): void {
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);

    if (params.wantsFire && this.fireCooldown <= 0) {
      this.fireCooldown = 0.13;
      this.spawnWingBolt(params);
    }

    const beaconPos = params.beaconPos;
    const beaconHitRadiusSq = 10.5 * 10.5;
    const { center: moonCenter, radius: moonRadius } =
      params.planetManager.getMoonState();
    const moonHitRadiusSq = moonRadius * moonRadius;

    for (let i = 0; i < this.bolts.length; i++) {
      const bolt = this.bolts[i];
      if (!bolt.active) continue;

      bolt.life -= dt;
      if (bolt.life <= 0) {
        bolt.active = false;
        bolt.mesh.visible = false;
        continue;
      }

      // Guided homing trajectory when Target Lock is active
      if (params.targetLocked) {
        const homingPos = params.lockTargetPos ?? beaconPos;
        _toTarget.subVectors(homingPos, bolt.pos);
        const dist = _toTarget.length();
        if (dist > 1 && dist < 480) {
          _toTarget.divideScalar(dist);
          const boltSpeed = bolt.vel.length();
          _boltVel.copy(bolt.vel).divideScalar(Math.max(boltSpeed, 0.001));
          if (_boltVel.dot(_toTarget) > 0.15) {
            _boltVel
              .lerp(_toTarget, THREE.MathUtils.clamp(dt * 8.5, 0, 1))
              .normalize();
            bolt.vel.copy(_boltVel).multiplyScalar(boltSpeed);
            _aimPoint.copy(bolt.pos).add(_boltVel);
            bolt.mesh.lookAt(_aimPoint);
          }
        }
      }

      bolt.prevPos.copy(bolt.pos);
      bolt.pos.addScaledVector(bolt.vel, dt);
      bolt.mesh.position.copy(bolt.pos);

      // Segment-to-beacon distance check so fast lasers never tunnel through target
      _segVec.subVectors(bolt.pos, bolt.prevPos);
      const segLenSq = _segVec.lengthSq();
      let projT = 0;
      if (segLenSq > 0.0001) {
        _toTarget.subVectors(beaconPos, bolt.prevPos);
        projT = THREE.MathUtils.clamp(_toTarget.dot(_segVec) / segLenSq, 0, 1);
      }
      _closestPt.copy(bolt.prevPos).addScaledVector(_segVec, projT);

      if (_closestPt.distanceToSquared(beaconPos) <= beaconHitRadiusSq) {
        bolt.active = false;
        bolt.mesh.visible = false;
        this.spawnBurst(beaconPos, 0xfacc15, 11);
        params.onHitmarker?.('beacon');
        params.onBeaconHit();
        continue;
      }

      if (params.checkDroneHit) {
        const droneRes = params.checkDroneHit(bolt.prevPos, bolt.pos, _closestPt);
        if (droneRes !== 'none') {
          bolt.active = false;
          bolt.mesh.visible = false;
          if (droneRes === 'destroyed') {
            this.spawnBurst(_closestPt, 0xf97316, 13, _zeroVec, 0.42, 0.96);
            params.onDroneDestroyed?.(_closestPt);
          } else {
            this.spawnBurst(_closestPt, 0xfb7185, 6.2, _zeroVec, 0.22, 0.9);
          }
          params.onHitmarker?.('drone');
          continue;
        }
      }

      // Check planet surface collision
      const distFromCenter = bolt.pos.length();
      if (distFromCenter > 1) {
        _radialUp.copy(bolt.pos).divideScalar(distFromCenter);
        const surfR = params.planetManager.getSurfaceRadiusAt(
          _radialUp.x,
          _radialUp.y,
          _radialUp.z,
        );
        if (distFromCenter <= surfR) {
          bolt.active = false;
          bolt.mesh.visible = false;
          _closestPt.copy(_radialUp).multiplyScalar(surfR + 0.35);
          this.spawnBurst(_closestPt, 0x38bdf8, 5.5);
          params.onHitmarker?.('terrain');
          continue;
        }
      }

      // Check moon surface collision
      _toTarget.subVectors(bolt.pos, moonCenter);
      const moonDistSq = _toTarget.lengthSq();
      if (moonDistSq <= moonHitRadiusSq) {
        bolt.active = false;
        bolt.mesh.visible = false;
        const moonDist = Math.sqrt(moonDistSq);
        if (moonDist > 0.0001) {
          _toTarget.divideScalar(moonDist);
        } else {
          _toTarget.copy(_unitY);
        }
        _closestPt.copy(moonCenter).addScaledVector(_toTarget, moonRadius + 0.35);
        this.spawnBurst(_closestPt, 0x38bdf8, 5.5);
        params.onHitmarker?.('terrain');
      }
    }

    for (let i = 0; i < this.bursts.length; i++) {
      const burst = this.bursts[i];
      if (!burst.active) continue;
      burst.age += dt;
      const t = burst.age / burst.maxAge;
      if (t >= 1) {
        burst.active = false;
        burst.mesh.visible = false;
        continue;
      }
      burst.mesh.position.addScaledVector(burst.vel, dt);
      const scale = THREE.MathUtils.lerp(0.8, burst.maxScale, t);
      burst.mesh.scale.setScalar(scale);
      burst.material.opacity = (1 - t) * burst.baseOpacity;
    }
  }

  public spawnDust(
    pos: THREE.Vector3,
    normal: THREE.Vector3,
    count: number,
  ): void {
    if (Math.abs(normal.y) < 0.9) {
      _dustT1.set(0, 1, 0);
    } else {
      _dustT1.set(1, 0, 0);
    }
    _dustT1.crossVectors(_dustT1, normal).normalize();
    _dustT2.crossVectors(normal, _dustT1).normalize();

    const n = Math.min(Math.max(1, count), MAX_BURSTS);
    for (let i = 0; i < n; i++) {
      const angle = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const startOffset = 1.4 + Math.random() * 1.4;
      const speed = 5.5 + Math.random() * 5.0;

      _dustPos
        .copy(pos)
        .addScaledVector(normal, -1.2)
        .addScaledVector(_dustT1, cosA * startOffset)
        .addScaledVector(_dustT2, sinA * startOffset);

      _dustVel
        .copy(_dustT1)
        .multiplyScalar(cosA * speed)
        .addScaledVector(_dustT2, sinA * speed)
        .addScaledVector(normal, 0.8 + Math.random() * 1.2);

      this.spawnBurst(
        _dustPos,
        0xcbb89a,
        2.0 + Math.random() * 1.4,
        _dustVel,
        0.55,
        0.52,
      );
    }
  }

  private spawnWingBolt(params: WeaponsStepParams): void {
    let slot: LaserBolt | null = null;
    for (let i = 0; i < this.bolts.length; i++) {
      if (!this.bolts[i].active) {
        slot = this.bolts[i];
        break;
      }
    }
    if (!slot) {
      slot = this.bolts[0];
    }

    this.soundEngine.playLaser();

    this.fireAlternator = (this.fireAlternator + 1) % 2;
    const wingSide = this.fireAlternator === 0 ? -1 : 1;

    _shipForward.set(0, 0, -1).applyQuaternion(params.shipQuat);
    _shipUp.set(0, 1, 0).applyQuaternion(params.shipQuat);
    _shipRight.set(1, 0, 0).applyQuaternion(params.shipQuat);

    if (params.targetLocked) {
      _toTarget.subVectors(params.beaconPos, params.shipPos);
      if (
        _toTarget.lengthSq() > 4 &&
        _toTarget.normalize().dot(_shipForward) > 0.35
      ) {
        _aimPoint.copy(params.beaconPos);
      } else if (
        params.cameraMode === 'chase' ||
        params.cameraMode === 'cockpit'
      ) {
        params.camera.getWorldDirection(_camDir);
        _aimPoint.copy(params.camera.position).addScaledVector(_camDir, 145);
      } else {
        _aimPoint.copy(params.shipPos).addScaledVector(_shipForward, 145);
      }
    } else if (
      params.cameraMode === 'chase' ||
      params.cameraMode === 'cockpit'
    ) {
      params.camera.getWorldDirection(_camDir);
      _aimPoint.copy(params.camera.position).addScaledVector(_camDir, 145);
    } else {
      _aimPoint.copy(params.shipPos).addScaledVector(_shipForward, 145);
    }

    _boltStart
      .copy(params.shipPos)
      .addScaledVector(_shipRight, wingSide * 2.65)
      .addScaledVector(_shipUp, -0.15)
      .addScaledVector(_shipForward, -0.22);

    _boltVel.subVectors(_aimPoint, _boltStart).normalize();
    const speed = 290 + params.shipVelocityLen;

    slot.active = true;
    slot.life = 1.6;
    slot.pos.copy(_boltStart);
    slot.prevPos.copy(_boltStart);
    slot.vel.copy(_boltVel).multiplyScalar(speed);

    slot.mesh.position.copy(_boltStart);
    slot.mesh.lookAt(_aimPoint);
    slot.mesh.visible = true;
  }

  private spawnBurst(
    pos: THREE.Vector3,
    colorHex: number,
    maxScale: number,
    vel: THREE.Vector3 = _zeroVec,
    maxAge = 0.28,
    baseOpacity = 0.92,
  ): void {
    let slot: ImpactBurst | null = null;
    for (let i = 0; i < this.bursts.length; i++) {
      if (!this.bursts[i].active) {
        slot = this.bursts[i];
        break;
      }
    }
    if (!slot) {
      slot = this.bursts[0];
    }
    slot.active = true;
    slot.age = 0;
    slot.maxAge = maxAge;
    slot.maxScale = maxScale;
    slot.baseOpacity = baseOpacity;
    slot.vel.copy(vel);
    slot.material.color.setHex(colorHex);
    slot.material.opacity = baseOpacity;
    slot.mesh.position.copy(pos);
    slot.mesh.scale.setScalar(0.8);
    slot.mesh.visible = true;
  }

  public dispose(): void {
    for (const bolt of this.bolts) {
      this.root.remove(bolt.mesh);
    }
    for (const burst of this.bursts) {
      this.root.remove(burst.mesh);
      burst.material.dispose();
    }
    this.scene.remove(this.root);
    this.boltGeo.dispose();
    this.boltCyanMat.dispose();
    this.boltVioletMat.dispose();
    this.burstGeo.dispose();
  }
}
