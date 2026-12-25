import * as THREE from 'three';
import { PlanetTerrainManager } from './PlanetTerrainManager';

const DRONE_COUNT = 6;
const DRONE_MAX_HP = 3;
const DRONE_HIT_RADIUS_SQ = 6.8 * 6.8;
const DRONE_RESPAWN_SEC = 50;
const DRONE_AGGRO_RANGE_SQ = 175 * 175;
const DRONE_DISENGAGE_RANGE_SQ = 230 * 230;
const DRONE_MIN_STATION_DIST_SQ = 140 * 140;

const MAX_ENEMY_BOLTS = 12;
const ENEMY_BOLT_SPEED = 94;
const ENEMY_BOLT_LIFE = 3.2;
const ENEMY_BOLT_DAMAGE = 8;
const SHIP_HIT_RADIUS_SQ = 5.4 * 5.4;

export const DRONE_REWARD_CREDITS = 35;

// Pre-allocated scratch helpers (Zero GC)
const _dir = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _seg = new THREE.Vector3();
const _toPt = new THREE.Vector3();
const _closest = new THREE.Vector3();
const _boltDir = new THREE.Vector3();

interface DroneSeed {
  axisX: number;
  axisY: number;
  axisZ: number;
  altAboveSurface: number;
  orbitSpeed: number;
  phase: number;
  bobAmp: number;
  bobFreq: number;
  fireCooldownBase: number;
}

const DRONE_SEEDS: readonly DroneSeed[] = [
  { axisX: 0.92, axisY: 0.35, axisZ: 0.16, altAboveSurface: 46, orbitSpeed: 0.055, phase: 0.4, bobAmp: 4.5, bobFreq: 1.3, fireCooldownBase: 2.6 },
  { axisX: -0.84, axisY: 0.28, axisZ: 0.46, altAboveSurface: 54, orbitSpeed: 0.048, phase: 1.9, bobAmp: 5.5, bobFreq: 1.1, fireCooldownBase: 2.9 },
  { axisX: 0.18, axisY: -0.45, axisZ: 0.87, altAboveSurface: 42, orbitSpeed: 0.062, phase: 3.1, bobAmp: 4.0, bobFreq: 1.5, fireCooldownBase: 2.7 },
  { axisX: -0.32, axisY: 0.62, axisZ: -0.71, altAboveSurface: 62, orbitSpeed: 0.044, phase: 4.5, bobAmp: 6.0, bobFreq: 1.0, fireCooldownBase: 3.1 },
  { axisX: 0.65, axisY: -0.25, axisZ: -0.71, altAboveSurface: 118, orbitSpeed: 0.036, phase: 2.3, bobAmp: 7.0, bobFreq: 0.9, fireCooldownBase: 3.0 },
  { axisX: -0.58, axisY: -0.55, axisZ: 0.60, altAboveSurface: 140, orbitSpeed: 0.032, phase: 5.2, bobAmp: 8.0, bobFreq: 0.85, fireCooldownBase: 3.2 },
];

interface DroneUnit {
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  coreMesh: THREE.Mesh;
  pos: THREE.Vector3;
  baseDir: THREE.Vector3;
  tangA: THREE.Vector3;
  tangB: THREE.Vector3;
  seed: DroneSeed;
  angle: number;
  hp: number;
  alive: boolean;
  respawnTimer: number;
  flashTimer: number;
  fireTimer: number;
  engaged: boolean;
}

interface EnemyBolt {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  active: boolean;
}

export interface ThreatUpdateParams {
  active: boolean;
  playerInShip: boolean;
  playerPos: THREE.Vector3;
  stationCenter: THREE.Vector3;
  planetManager: PlanetTerrainManager;
  onPlayerHit: (damage: number, hitPos: THREE.Vector3) => void;
}

export type DroneHitResult = 'none' | 'hit' | 'destroyed';

/**
 * Lightweight pooled guardian drones patrolling low/mid orbit around the planet.
 * Shared geometries and materials keep draw cost low on mobile hardware.
 */
export class ThreatManager {
  public readonly root = new THREE.Group();
  private readonly scene: THREE.Scene;

  private readonly hullGeo: THREE.OctahedronGeometry;
  private readonly ringGeo: THREE.TorusGeometry;
  private readonly coreGeo: THREE.SphereGeometry;
  private readonly enemyBoltGeo: THREE.SphereGeometry;

  private readonly hullMat: THREE.MeshStandardMaterial;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly ringFlashMat: THREE.MeshBasicMaterial;
  private readonly coreMat: THREE.MeshBasicMaterial;
  private readonly enemyBoltMat: THREE.MeshBasicMaterial;

  private readonly drones: DroneUnit[] = [];
  private readonly bolts: EnemyBolt[] = [];

  private warmupSavedDrone0Vis = false;
  private warmupSavedBolt0Vis = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root.userData.perfTag = 'ameacas';
    this.scene.add(this.root);

    this.hullGeo = new THREE.OctahedronGeometry(2.8, 0);
    this.ringGeo = new THREE.TorusGeometry(4.1, 0.28, 6, 16);
    this.coreGeo = new THREE.SphereGeometry(0.95, 8, 6);
    this.enemyBoltGeo = new THREE.SphereGeometry(0.7, 6, 5);

    this.hullMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.45,
      metalness: 0.72,
    });
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.88,
    });
    this.ringFlashMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 1,
    });
    this.coreMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
    });
    this.enemyBoltMat = new THREE.MeshBasicMaterial({
      color: 0xfb7185,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const refUp = new THREE.Vector3(0, 1, 0);
    const altUp = new THREE.Vector3(1, 0, 0);

    for (let i = 0; i < DRONE_COUNT; i++) {
      const seed = DRONE_SEEDS[i];
      const baseDir = new THREE.Vector3(seed.axisX, seed.axisY, seed.axisZ).normalize();
      const tangA = new THREE.Vector3();
      const tangB = new THREE.Vector3();
      const ref = Math.abs(baseDir.y) < 0.85 ? refUp : altUp;
      tangA.crossVectors(baseDir, ref).normalize();
      tangB.crossVectors(baseDir, tangA).normalize();

      const group = new THREE.Group();
      const hullMesh = new THREE.Mesh(this.hullGeo, this.hullMat);
      hullMesh.scale.set(1.15, 0.75, 1.15);
      const ringMesh = new THREE.Mesh(this.ringGeo, this.ringMat);
      ringMesh.rotation.x = Math.PI * 0.5;
      const coreMesh = new THREE.Mesh(this.coreGeo, this.coreMat);
      coreMesh.position.set(0, 0, 2.35);

      group.add(hullMesh, ringMesh, coreMesh);
      group.visible = false;
      this.root.add(group);

      this.drones.push({
        group,
        ringMesh,
        coreMesh,
        pos: new THREE.Vector3(),
        baseDir,
        tangA,
        tangB,
        seed,
        angle: seed.phase,
        hp: DRONE_MAX_HP,
        alive: true,
        respawnTimer: 0,
        flashTimer: 0,
        fireTimer: seed.fireCooldownBase * 0.65,
        engaged: false,
      });
    }

    for (let i = 0; i < MAX_ENEMY_BOLTS; i++) {
      const mesh = new THREE.Mesh(this.enemyBoltGeo, this.enemyBoltMat);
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
  }

  public prepareForShaderWarmup(): void {
    if (this.drones.length > 0) {
      this.warmupSavedDrone0Vis = this.drones[0].group.visible;
      this.drones[0].group.visible = true;
    }
    if (this.bolts.length > 0) {
      this.warmupSavedBolt0Vis = this.bolts[0].mesh.visible;
      this.bolts[0].mesh.visible = true;
    }
  }

  public restoreAfterShaderWarmup(): void {
    if (this.drones.length > 0) {
      this.drones[0].group.visible = this.warmupSavedDrone0Vis;
    }
    if (this.bolts.length > 0) {
      this.bolts[0].mesh.visible = this.warmupSavedBolt0Vis;
    }
  }

  public reset(): void {
    for (let i = 0; i < this.drones.length; i++) {
      const d = this.drones[i];
      d.alive = true;
      d.hp = DRONE_MAX_HP;
      d.respawnTimer = 0;
      d.flashTimer = 0;
      d.engaged = false;
      d.angle = d.seed.phase;
      d.fireTimer = d.seed.fireCooldownBase * 0.65;
      d.ringMesh.material = this.ringMat;
    }
    for (let i = 0; i < this.bolts.length; i++) {
      this.bolts[i].active = false;
      this.bolts[i].mesh.visible = false;
    }
  }

  public update(dt: number, elapsed: number, params: ThreatUpdateParams): void {
    if (!params.active) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;

    const planet = params.planetManager;
    const playerPos = params.playerPos;
    const stationCenter = params.stationCenter;

    for (let i = 0; i < this.drones.length; i++) {
      const d = this.drones[i];
      if (!d.alive) {
        d.respawnTimer -= dt;
        if (d.respawnTimer <= 0) {
          d.alive = true;
          d.hp = DRONE_MAX_HP;
          d.flashTimer = 0;
          d.engaged = false;
          d.angle = d.seed.phase + elapsed * 0.03;
          d.fireTimer = d.seed.fireCooldownBase;
          d.ringMesh.material = this.ringMat;
        } else {
          d.group.visible = false;
          continue;
        }
      }

      d.angle += d.seed.orbitSpeed * dt;
      const cosA = Math.cos(d.angle);
      const sinA = Math.sin(d.angle);
      // Orbit in a wide patrol arc around the drone's hemisphere
      _dir
        .copy(d.baseDir)
        .multiplyScalar(0.72)
        .addScaledVector(d.tangA, cosA * 0.69)
        .addScaledVector(d.tangB, sinA * 0.25)
        .normalize();

      const surfR = planet.getSurfaceRadiusAt(_dir.x, _dir.y, _dir.z);
      const bob = Math.sin(elapsed * d.seed.bobFreq + d.seed.phase) * d.seed.bobAmp;
      d.pos.copy(_dir).multiplyScalar(surfR + d.seed.altAboveSurface + bob);

      // Keep clear of station perimeter so drones don't harass docked ships
      if (d.pos.distanceToSquared(stationCenter) < DRONE_MIN_STATION_DIST_SQ) {
        d.engaged = false;
        d.group.visible = false;
        continue;
      }

      d.group.position.copy(d.pos);
      d.group.visible = true;

      if (d.flashTimer > 0) {
        d.flashTimer = Math.max(0, d.flashTimer - dt);
        if (d.flashTimer <= 0) {
          d.ringMesh.material = this.ringMat;
        }
      }

      d.ringMesh.rotation.z += dt * (d.engaged ? 3.2 : 1.1);

      if (params.playerInShip) {
        const distSq = d.pos.distanceToSquared(playerPos);
        if (!d.engaged && distSq <= DRONE_AGGRO_RANGE_SQ) {
          d.engaged = true;
          d.fireTimer = Math.min(d.fireTimer, 1.35);
        } else if (d.engaged && distSq > DRONE_DISENGAGE_RANGE_SQ) {
          d.engaged = false;
        }
      } else {
        d.engaged = false;
      }

      if (d.engaged) {
        d.group.lookAt(playerPos);
        d.coreMesh.scale.setScalar(1.22);
        d.fireTimer -= dt;
        if (d.fireTimer <= 0) {
          d.fireTimer = d.seed.fireCooldownBase;
          this.spawnEnemyBolt(d.pos, playerPos);
        }
      } else {
        // Slowly face patrol tangent
        _targetPos.copy(d.pos).addScaledVector(d.tangA, -sinA * 10);
        d.group.lookAt(_targetPos);
        d.coreMesh.scale.setScalar(1.0);
      }
    }

    // Update enemy projectiles
    for (let i = 0; i < this.bolts.length; i++) {
      const bolt = this.bolts[i];
      if (!bolt.active) continue;

      bolt.life -= dt;
      if (bolt.life <= 0) {
        bolt.active = false;
        bolt.mesh.visible = false;
        continue;
      }

      bolt.prevPos.copy(bolt.pos);
      bolt.pos.addScaledVector(bolt.vel, dt);
      bolt.mesh.position.copy(bolt.pos);

      if (!params.playerInShip) continue;

      // Segment-to-ship collision test
      _seg.subVectors(bolt.pos, bolt.prevPos);
      const segLenSq = _seg.lengthSq();
      let projT = 0;
      if (segLenSq > 0.0001) {
        _toPt.subVectors(playerPos, bolt.prevPos);
        projT = THREE.MathUtils.clamp(_toPt.dot(_seg) / segLenSq, 0, 1);
      }
      _closest.copy(bolt.prevPos).addScaledVector(_seg, projT);
      if (_closest.distanceToSquared(playerPos) <= SHIP_HIT_RADIUS_SQ) {
        bolt.active = false;
        bolt.mesh.visible = false;
        params.onPlayerHit(ENEMY_BOLT_DAMAGE, _closest);
      }
    }
  }

  private spawnEnemyBolt(origin: THREE.Vector3, target: THREE.Vector3): void {
    let slot: EnemyBolt | null = null;
    for (let i = 0; i < this.bolts.length; i++) {
      if (!this.bolts[i].active) {
        slot = this.bolts[i];
        break;
      }
    }
    if (!slot) {
      slot = this.bolts[0];
    }

    _boltDir.subVectors(target, origin);
    const lenSq = _boltDir.lengthSq();
    if (lenSq < 1) return;
    _boltDir.divideScalar(Math.sqrt(lenSq));

    slot.active = true;
    slot.life = ENEMY_BOLT_LIFE;
    slot.pos.copy(origin).addScaledVector(_boltDir, 4.2);
    slot.prevPos.copy(slot.pos);
    slot.vel.copy(_boltDir).multiplyScalar(ENEMY_BOLT_SPEED);
    slot.mesh.position.copy(slot.pos);
    slot.mesh.visible = true;
  }

  /**
   * Checks a player laser segment against all living drones without allocating.
   */
  public checkPlayerBoltHit(
    prevPos: THREE.Vector3,
    currPos: THREE.Vector3,
    hitPosOut: THREE.Vector3,
  ): DroneHitResult {
    _seg.subVectors(currPos, prevPos);
    const segLenSq = _seg.lengthSq();

    for (let i = 0; i < this.drones.length; i++) {
      const d = this.drones[i];
      if (!d.alive || !d.group.visible) continue;

      let projT = 0;
      if (segLenSq > 0.0001) {
        _toPt.subVectors(d.pos, prevPos);
        projT = THREE.MathUtils.clamp(_toPt.dot(_seg) / segLenSq, 0, 1);
      }
      _closest.copy(prevPos).addScaledVector(_seg, projT);

      if (_closest.distanceToSquared(d.pos) <= DRONE_HIT_RADIUS_SQ) {
        hitPosOut.copy(d.pos);
        d.hp -= 1;
        d.engaged = true;
        if (d.hp <= 0) {
          d.alive = false;
          d.respawnTimer = DRONE_RESPAWN_SEC;
          d.group.visible = false;
          d.ringMesh.material = this.ringMat;
          return 'destroyed';
        }
        d.flashTimer = 0.14;
        d.ringMesh.material = this.ringFlashMat;
        return 'hit';
      }
    }
    return 'none';
  }

  /**
   * Finds the best living, visible drone inside a forward cone from origin along forwardDir.
   * Writes the winning drone's position into outPos and returns its index, or -1 if none match.
   */
  public findBestTargetInCone(
    origin: THREE.Vector3,
    forwardDir: THREE.Vector3,
    maxRange: number,
    minCos: number,
    outPos: THREE.Vector3,
  ): { index: number; score: number } {
    const maxRangeSq = maxRange * maxRange;
    let bestIdx = -1;
    let bestScore = -Infinity;

    for (let i = 0; i < this.drones.length; i++) {
      const d = this.drones[i];
      if (!d.alive || !d.group.visible) continue;

      _toPt.subVectors(d.pos, origin);
      const distSq = _toPt.lengthSq();
      if (distSq < 4 || distSq > maxRangeSq) continue;

      const dist = Math.sqrt(distSq);
      const dot =
        (_toPt.x * forwardDir.x +
          _toPt.y * forwardDir.y +
          _toPt.z * forwardDir.z) /
        dist;
      if (dot < minCos) continue;

      const score = dot - 0.14 * (dist / maxRange);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
        outPos.copy(d.pos);
      }
    }

    return { index: bestIdx, score: bestScore };
  }

  /**
   * Writes the live world position of a drone into outPos if it is valid, alive, and visible.
   */
  public getDroneTargetPos(index: number, outPos: THREE.Vector3): boolean {
    if (index < 0 || index >= this.drones.length) return false;
    const d = this.drones[index];
    if (!d.alive || !d.group.visible) return false;
    outPos.copy(d.pos);
    return true;
  }

  public dispose(): void {
    for (let i = 0; i < this.drones.length; i++) {
      this.root.remove(this.drones[i].group);
    }
    for (let i = 0; i < this.bolts.length; i++) {
      this.root.remove(this.bolts[i].mesh);
    }
    this.scene.remove(this.root);
    this.hullGeo.dispose();
    this.ringGeo.dispose();
    this.coreGeo.dispose();
    this.enemyBoltGeo.dispose();
    this.hullMat.dispose();
    this.ringMat.dispose();
    this.ringFlashMat.dispose();
    this.coreMat.dispose();
    this.enemyBoltMat.dispose();
  }
}
