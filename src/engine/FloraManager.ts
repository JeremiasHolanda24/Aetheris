import * as THREE from 'three';
import { PlanetParams, FloraParams, QualityLevel } from '../types/simulation';
import { sampleBiome } from './biomes';
import { CUBE_FACES, PlanetTerrainManager } from './PlanetTerrainManager';
import { getPlanetTerrainHeight, simplex3, spherifyCubePoint } from './terrainMath';
import {
  _baseTintColor,
  _biomeSample,
  _camDir,
  _camForward,
  _camPos,
  _candDir,
  _candNormal,
  _cullCamera,
  _eligibleIndices,
  _eligibleMaxNorm,
  _eligibleWeights,
  _frustum,
  _groupSphere,
  _instColor,
  _instMatrix,
  _meshPt,
  _projScreenMatrix,
  _shipDir,
  _toGroup,
  _trajDir,
  _velDir,
  BIOME_FLORA_TABLE,
  COS_32_DEG,
  COS_8_DEG,
  FLORA_SPECIES_META,
  FloraGroupRecord,
  FloraHarvestQuery,
  FloraScanQuery,
  FloraStats,
  GeneratedGroup,
  GROUP_CACHE_LIMIT,
  hashCell,
  MAX_BIOME_DENSITY,
  mulberry32,
  SEED_FIXA,
  smoothstep,
  SPECIES_GROUP_SPEC,
  SPECIES_INDEX,
  SPECIES_LIST,
  SpeciesId,
  TIME_BUDGET_MS,
  TreeCollider,
  uploadAttribute,
  VARIANTS_PER_SPECIES,
  VisibleGroupEntry,
} from './floraTypes';
import {
  buildSimpleTreeLodGeometry,
  buildSpeciesGeometry,
  buildTreeImpostorGeometry,
  createFloraMaterial,
  getSpeciesTrunkRadius,
} from './floraMeshes';
import { generateFloraGroupData } from './floraGeneration';

export type { FloraHarvestQuery, FloraScanQuery, FloraStats, TreeCollider };

export const FLORA_CELL_STRIDE = 16384;
export const MAX_STREAMED_CELLS = 900;
/** Raio de busca máximo estimado (m) para dimensionar o cache de células. */
const FLORA_SEARCH_RADIUS_EST_M = 560;

export function makeFloraCellKey(
  faceIdx: number,
  i: number,
  j: number,
): number {
  return (faceIdx * FLORA_CELL_STRIDE + j) * FLORA_CELL_STRIDE + i;
}

interface FloraCellEntry {
  key: number;
  cx: number;
  cy: number;
  cz: number;
  angRadius: number;
  group: FloraGroupRecord | null;
}

const _capT1 = new THREE.Vector3();
const _capT2 = new THREE.Vector3();
const _capSample = new THREE.Vector3();
const _invS0 = new THREE.Vector3();
const _invSu = new THREE.Vector3();
const _invSv = new THREE.Vector3();
const _invRes = new THREE.Vector3();
const _uvOut = { u: 0, v: 0 };

function evalFaceDir(
  face: (typeof CUBE_FACES)[number],
  u: number,
  v: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const p = spherifyCubePoint(
    face.normal[0] + u * face.uAxis[0] + v * face.vAxis[0],
    face.normal[1] + u * face.uAxis[1] + v * face.vAxis[1],
    face.normal[2] + u * face.uAxis[2] + v * face.vAxis[2],
  );
  return out.set(p.nx, p.ny, p.nz).normalize();
}

function projectDirToFaceUV(
  face: (typeof CUBE_FACES)[number],
  dir: THREE.Vector3,
  out: { u: number; v: number },
): boolean {
  const dn =
    dir.x * face.normal[0] + dir.y * face.normal[1] + dir.z * face.normal[2];
  if (dn <= 0.05) return false;
  const du =
    dir.x * face.uAxis[0] + dir.y * face.uAxis[1] + dir.z * face.uAxis[2];
  const dv =
    dir.x * face.vAxis[0] + dir.y * face.vAxis[1] + dir.z * face.vAxis[2];

  let u = THREE.MathUtils.clamp(du / dn, -1.25, 1.25);
  let v = THREE.MathUtils.clamp(dv / dn, -1.25, 1.25);
  const eps = 1e-3;
  const invEps = 1 / eps;
  for (let iter = 0; iter < 3; iter++) {
    evalFaceDir(face, u, v, _invS0);
    evalFaceDir(face, u + eps, v, _invSu);
    evalFaceDir(face, u, v + eps, _invSv);
    _invSu.sub(_invS0).multiplyScalar(invEps);
    _invSv.sub(_invS0).multiplyScalar(invEps);
    _invRes.subVectors(_invS0, dir);
    const j00 = _invSu.dot(_invSu);
    const j01 = _invSu.dot(_invSv);
    const j11 = _invSv.dot(_invSv);
    const det = j00 * j11 - j01 * j01;
    if (Math.abs(det) < 1e-12) break;
    const rhs0 = -_invSu.dot(_invRes);
    const rhs1 = -_invSv.dot(_invRes);
    u = THREE.MathUtils.clamp(u + (rhs0 * j11 - rhs1 * j01) / det, -1.25, 1.25);
    v = THREE.MathUtils.clamp(v + (j00 * rhs1 - j01 * rhs0) / det, -1.25, 1.25);
  }
  out.u = u;
  out.v = v;
  return true;
}

/**
 * Deterministic Cube-Sphere procedural horde-based flora system with lazy
 * Poisson-sampled groups, precomputed matrix/color buffers, expanded frustum +
 * horizon culling, LOD hysteresis, 2ms time-budget queue, and LRU cache.
 */
export class FloraManager {
  private readonly scene: THREE.Scene;
  private readonly isMobileOrSoftware: boolean;
  private castShadows: boolean;

  private readonly uTime = { value: 0 };
  private readonly uWind = { value: 1 };
  private readonly uSunDir = { value: new THREE.Vector3(0.58, 0.71, 0.4) };
  private readonly uTreeFadeStart = { value: 230 * 0.82 };
  private readonly uTreeFadeEnd = { value: 230 };
  private readonly uTreeLod2FadeStart = { value: 390 * 0.78 };
  private readonly uTreeLod2FadeEnd = { value: 390 };
  private readonly uSmallFadeStart = { value: 150 * 0.82 };
  private readonly uSmallFadeEnd = { value: 150 };
  private readonly uSnowParams = { value: new THREE.Vector2(360, 1 / 28) };

  private readonly treeMat: THREE.MeshLambertMaterial;
  private readonly treeImpostorMat: THREE.MeshLambertMaterial;
  private readonly smallPlantMat: THREE.MeshLambertMaterial;
  private readonly rockMat: THREE.MeshLambertMaterial;
  private readonly mushroomMat: THREE.MeshLambertMaterial;

  // Primary meshes [speciesIdx * 3 + variantIdx] (trees here are LOD0 shadow-eligible)
  private readonly primaryMeshes: THREE.InstancedMesh[] = [];
  private readonly primaryCapacities: number[] = [];
  private readonly primaryCounts = new Int32Array(
    SPECIES_LIST.length * VARIANTS_PER_SPECIES,
  );

  // Simplified merged opaque LOD1 meshes per tree species [0..2]
  private readonly treeLod1Meshes: THREE.InstancedMesh[] = [];
  private readonly treeLod1Capacities: number[] = [];
  private readonly treeLod1Counts = new Int32Array(3);

  // Ultra-lightweight opaque cross-silhouette LOD2 impostors per tree species [0..2]
  private readonly treeLod2Meshes: THREE.InstancedMesh[] = [];
  private readonly treeLod2Capacities: number[] = [];
  private readonly treeLod2Counts = new Int32Array(3);

  private readonly allMeshes: THREE.InstancedMesh[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly meshHeights: number[] = [];
  private readonly meshRadii: number[] = [];
  private readonly speciesMaxHeights = new Float32Array(SPECIES_LIST.length);
  private lastEffectiveDensityRatio = 1.0;

  // Sparse LRU cube-sphere cell registry (O(1) memory even at 50,000+ m planet radius)
  private cachedPlanetSig = '';
  private cachedPlanetRadius = -1;
  private cellGridN = 0;
  private readonly cellCache = new Map<number, FloraCellEntry>();
  private readonly localCellsScratch: FloraCellEntry[] = [];
  private streamCellsPending = false;
  private registryDensitySqrt = 1;
  private maxGroupRadius = 24;
  private registryInvalidated = true;

  // Lazy group cache (LRU up to 400 generated groups) & 2ms budget queue
  private readonly groupCache = new Map<number, GeneratedGroup>();
  private readonly visibleGroups: VisibleGroupEntry[] = [];
  private readonly activeCellList: number[] = [];
  private readonly genQueue: FloraGroupRecord[] = [];
  private readonly queuedSet = new Set<number>();

  // Landing clearing state & plant harvesting
  private clearingActive = false;
  private readonly clearingPos = new THREE.Vector3();
  private clearingRadiusSq = 0;
  private clearingDirty = false;
  private harvestVersion = 0;
  private harvestDirty = false;

  // Pending staggered GPU buffer uploads (avoids uploading 20+ InstancedMeshes in 1 frame)
  private readonly primaryDirty = new Uint8Array(
    SPECIES_LIST.length * VARIANTS_PER_SPECIES,
  );
  private readonly treeLod1Dirty = new Uint8Array(3);
  private readonly treeLod2Dirty = new Uint8Array(3);
  private readonly speciesSigs = new Uint32Array(SPECIES_LIST.length);
  private readonly prevSpeciesSigs = new Uint32Array(SPECIES_LIST.length);
  private readonly speciesDirty = new Uint8Array(SPECIES_LIST.length);
  private lastFillGlobalSig = 0;
  private hasPendingUploads = false;
  private readonly lastPrewarmDir = new THREE.Vector3(0, 1, 0);
  private prewarmCompletedForSpot = false;

  // Visibility, stats & rebuild throttling
  private activeInstanceCount = 0;
  private activeMeshCount = 0;
  private statsGroupsActive = 0;
  private statsGroupsLod0 = 0;
  private statsGroupsLod1 = 0;
  private wasVisible = false;
  private timeSinceFill = 99;
  private lastFillSignature = 0;
  private readonly lastEvalShipPos = new THREE.Vector3(1e9, 1e9, 1e9);
  private readonly lastEvalCamForward = new THREE.Vector3(0, 0, -1);
  private lastUserDensity = -1;
  private lastFadeViewRatio = -1;
  private lastHighAltMode = false;
  private lastLowDetailMode = false;
  private lastFadeSpeedFloor = 0;
  private appliedTreeShadows: boolean;
  private forceDisabled = false;
  // Counts real flora work performed since last sample:
  // +1 per uncached cell generated by generateGroupData(),
  // +1 per InstancedMesh whose instanceMatrix/instanceColor buffers are uploaded with needsUpdate = true.
  private builtCellCounter = 0;

  public consumeBuiltCellCount(): number {
    const count = this.builtCellCounter;
    this.builtCellCounter = 0;
    return count;
  }

  private readonly warmupSavedVisible: boolean[] = [];
  private readonly warmupSavedCount: number[] = [];
  private readonly warmupSavedCastShadow: boolean[] = [];
  private readonly warmupDummyMat = new THREE.Matrix4();

  public prepareForShaderWarmup(shadowsEnabled: boolean): void {
    this.warmupSavedVisible.length = 0;
    this.warmupSavedCount.length = 0;
    this.warmupSavedCastShadow.length = 0;

    for (let i = 0; i < this.allMeshes.length; i++) {
      const mesh = this.allMeshes[i];
      this.warmupSavedVisible.push(mesh.visible);
      this.warmupSavedCount.push(mesh.count);
      this.warmupSavedCastShadow.push(mesh.castShadow);

      if (mesh.count === 0) {
        mesh.setMatrixAt(0, this.warmupDummyMat);
        mesh.setColorAt(0, _instColor.setHex(0xffffff));
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.count = 1;
      }
      mesh.visible = true;
    }

    for (let s = 0; s < 3; s++) {
      for (let v = 0; v < VARIANTS_PER_SPECIES; v++) {
        this.primaryMeshes[s * VARIANTS_PER_SPECIES + v].castShadow = shadowsEnabled;
      }
    }
  }

  public restoreAfterShaderWarmup(): void {
    for (let i = 0; i < this.allMeshes.length; i++) {
      const mesh = this.allMeshes[i];
      if (i < this.warmupSavedVisible.length) {
        mesh.visible = this.warmupSavedVisible[i];
        mesh.count = this.warmupSavedCount[i];
        mesh.castShadow = this.warmupSavedCastShadow[i];
      }
    }
  }

  constructor(
    scene: THREE.Scene,
    options: {
      castShadows: boolean;
      isMobileOrSoftware: boolean;
      horizonFogColor: { value: THREE.Color };
      horizonFogParams: { value: THREE.Vector3 };
    },
  ) {
    this.scene = scene;
    this.castShadows = options.castShadows;
    this.appliedTreeShadows = options.castShadows;
    this.isMobileOrSoftware = options.isMobileOrSoftware;

    this.treeMat = createFloraMaterial({
      cacheKey: 'flora-tree',
      windAmplitude: 0.04,
      snowEnabled: true,
      snowMinH: 0.1,
      uTime: this.uTime,
      uWind: this.uWind,
      uSunDir: this.uSunDir,
      uFadeStart: this.uTreeFadeStart,
      uFadeEnd: this.uTreeFadeEnd,
      uSnowParams: this.uSnowParams,
      uHorizonFogColor: options.horizonFogColor,
      uHorizonFogParams: options.horizonFogParams,
    });
    this.treeImpostorMat = createFloraMaterial({
      cacheKey: 'flora-tree-impostor',
      windAmplitude: 0,
      doubleSide: true,
      snowEnabled: true,
      snowMinH: 0.1,
      uTime: this.uTime,
      uWind: this.uWind,
      uSunDir: this.uSunDir,
      uFadeStart: this.uTreeLod2FadeStart,
      uFadeEnd: this.uTreeLod2FadeEnd,
      uSnowParams: this.uSnowParams,
      uHorizonFogColor: options.horizonFogColor,
      uHorizonFogParams: options.horizonFogParams,
    });
    this.smallPlantMat = createFloraMaterial({
      cacheKey: 'flora-small',
      windAmplitude: 0.07,
      snowEnabled: true,
      snowMinH: 0,
      uTime: this.uTime,
      uWind: this.uWind,
      uSunDir: this.uSunDir,
      uFadeStart: this.uSmallFadeStart,
      uFadeEnd: this.uSmallFadeEnd,
      uSnowParams: this.uSnowParams,
      uHorizonFogColor: options.horizonFogColor,
      uHorizonFogParams: options.horizonFogParams,
    });
    this.rockMat = createFloraMaterial({
      cacheKey: 'flora-rock',
      windAmplitude: 0,
      snowEnabled: true,
      snowMinH: 0,
      uTime: this.uTime,
      uWind: this.uWind,
      uSunDir: this.uSunDir,
      uFadeStart: this.uSmallFadeStart,
      uFadeEnd: this.uSmallFadeEnd,
      uSnowParams: this.uSnowParams,
      uHorizonFogColor: options.horizonFogColor,
      uHorizonFogParams: options.horizonFogParams,
    });
    this.mushroomMat = createFloraMaterial({
      cacheKey: 'flora-mushroom',
      windAmplitude: 0.06,
      glowing: true,
      uTime: this.uTime,
      uWind: this.uWind,
      uSunDir: this.uSunDir,
      uFadeStart: this.uSmallFadeStart,
      uFadeEnd: this.uSmallFadeEnd,
      uSnowParams: this.uSnowParams,
      uHorizonFogColor: options.horizonFogColor,
      uHorizonFogParams: options.horizonFogParams,
    });

    for (let s = 0; s < SPECIES_LIST.length; s++) {
      const spec = SPECIES_LIST[s];
      const mat =
        spec.id === 'mushroom'
          ? this.mushroomMat
          : spec.id === 'rock'
            ? this.rockMat
            : spec.category === 'tree'
              ? this.treeMat
              : this.smallPlantMat;

      const capacity =
        spec.category === 'tree'
          ? this.isMobileOrSoftware
            ? 2500
            : 6000
          : this.isMobileOrSoftware
            ? 5000
            : 6000;

      let spMaxH = 0.5;
      for (let v = 0; v < VARIANTS_PER_SPECIES; v++) {
        const geo = buildSpeciesGeometry(spec.id, v);
        const height = Math.max(geo.boundingBox?.max.y ?? 1, 0.1);
        if (height > spMaxH) spMaxH = height;

        const mesh = new THREE.InstancedMesh(geo, mat, capacity);
        mesh.frustumCulled = false;
        mesh.castShadow = spec.category === 'tree' ? this.castShadows : false;
        mesh.receiveShadow = false;
        mesh.count = 0;
        mesh.visible = false;
        mesh.userData.perfTag = 'flora';
        mesh.setColorAt(0, _instColor.setHex(0xffffff));

        this.scene.add(mesh);
        this.geometries.push(geo);
        this.primaryMeshes.push(mesh);
        this.primaryCapacities.push(capacity);
        this.allMeshes.push(mesh);
        this.meshHeights.push(height);

        let horizRadius = getSpeciesTrunkRadius(spec.id, v);
        if (spec.id === 'rock') {
          const posAttr = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
          let minX = Infinity;
          let maxX = -Infinity;
          let minZ = Infinity;
          let maxZ = -Infinity;
          if (posAttr) {
            for (let i = 0; i < posAttr.count; i++) {
              if (posAttr.getY(i) < -0.25) continue;
              const vx = posAttr.getX(i);
              const vz = posAttr.getZ(i);
              if (vx < minX) minX = vx;
              if (vx > maxX) maxX = vx;
              if (vz < minZ) minZ = vz;
              if (vz > maxZ) maxZ = vz;
            }
          }
          if (minX <= maxX && minZ <= maxZ) {
            horizRadius = ((maxX - minX) + (maxZ - minZ)) * 0.25 * 0.88;
          } else if (geo.boundingBox) {
            const bb = geo.boundingBox;
            horizRadius = ((bb.max.x - bb.min.x) + (bb.max.z - bb.min.z)) * 0.25 * 0.88;
          } else {
            horizRadius = 0.85 + v * 0.42;
          }
        }
        this.meshRadii.push(horizRadius);
      }

      if (spec.category === 'tree') {
        const treeId = spec.id as 'conifer' | 'broadleaf' | 'palm';
        const lodGeo = buildSimpleTreeLodGeometry(treeId);
        const lodCapacity = this.isMobileOrSoftware ? 3500 : 8000;
        const lod1Mesh = new THREE.InstancedMesh(lodGeo, mat, lodCapacity);
        lod1Mesh.frustumCulled = false;
        lod1Mesh.castShadow = false;
        lod1Mesh.receiveShadow = false;
        lod1Mesh.count = 0;
        lod1Mesh.visible = false;
        lod1Mesh.userData.perfTag = 'flora';
        lod1Mesh.setColorAt(0, _instColor.setHex(0xffffff));

        this.scene.add(lod1Mesh);
        this.geometries.push(lodGeo);
        this.treeLod1Meshes.push(lod1Mesh);
        this.treeLod1Capacities.push(lodCapacity);
        this.allMeshes.push(lod1Mesh);

        const impGeo = buildTreeImpostorGeometry(treeId);
        const impCapacity = this.isMobileOrSoftware ? 2800 : 6000;
        const lod2Mesh = new THREE.InstancedMesh(
          impGeo,
          this.treeImpostorMat,
          impCapacity,
        );
        lod2Mesh.frustumCulled = false;
        lod2Mesh.castShadow = false;
        lod2Mesh.receiveShadow = false;
        lod2Mesh.count = 0;
        lod2Mesh.visible = false;
        lod2Mesh.userData.perfTag = 'flora';
        lod2Mesh.setColorAt(0, _instColor.setHex(0xffffff));

        this.scene.add(lod2Mesh);
        this.geometries.push(impGeo);
        this.treeLod2Meshes.push(lod2Mesh);
        this.treeLod2Capacities.push(impCapacity);
        this.allMeshes.push(lod2Mesh);
      }
      this.speciesMaxHeights[s] = spMaxH * 1.25;
    }
  }

  public getActiveInstanceCount(): number {
    return this.activeInstanceCount;
  }

  public getStats(): FloraStats {
    if (this.forceDisabled) {
      return {
        groupsActive: 0,
        groupsLod0: 0,
        groupsLod1: 0,
        instancesDrawn: 0,
        activeMeshes: 0,
      };
    }
    return {
      groupsActive: this.statsGroupsActive,
      groupsLod0: this.statsGroupsLod0,
      groupsLod1: this.statsGroupsLod1,
      instancesDrawn: this.activeInstanceCount,
      activeMeshes: this.activeMeshCount,
    };
  }

  public setClearing(position: THREE.Vector3 | null, radius = 8): void {
    if (position === null) {
      if (this.clearingActive) {
        this.clearingActive = false;
        this.clearingRadiusSq = 0;
        this.clearingDirty = true;
      }
      return;
    }
    this.clearingActive = true;
    this.clearingPos.copy(position);
    this.clearingRadiusSq = radius * radius;
    this.clearingDirty = true;
  }

  public setCastShadows(enabled: boolean): void {
    this.castShadows = enabled;
    this.syncTreeCastShadows(enabled && !this.lastHighAltMode);
  }

  private syncTreeCastShadows(enabled: boolean): void {
    if (this.appliedTreeShadows === enabled) return;
    this.appliedTreeShadows = enabled;
    for (let s = 0; s < 3; s++) {
      for (let v = 0; v < VARIANTS_PER_SPECIES; v++) {
        this.primaryMeshes[s * VARIANTS_PER_SPECIES + v].castShadow = enabled;
      }
    }
  }

  public setForceDisabled(disabled: boolean): void {
    if (this.forceDisabled === disabled) return;
    this.forceDisabled = disabled;
    if (disabled) {
      for (let i = 0; i < this.allMeshes.length; i++) {
        this.allMeshes[i].visible = false;
      }
    } else if (this.wasVisible) {
      for (let i = 0; i < this.allMeshes.length; i++) {
        this.allMeshes[i].visible = this.allMeshes[i].count > 0;
      }
    }
  }

  public invalidate(): void {
    this.groupCache.clear();
    this.cellCache.clear();
    this.localCellsScratch.length = 0;
    this.genQueue.length = 0;
    this.queuedSet.clear();
    this.visibleGroups.length = 0;
    this.activeCellList.length = 0;
    this.registryInvalidated = true;
    this.streamCellsPending = false;
    this.lastFillSignature = 0;
    this.timeSinceFill = 99;
    this.prewarmCompletedForSpot = false;
    this.hideAllMeshes();
  }

  private hideAllMeshes(): void {
    for (let i = 0; i < this.allMeshes.length; i++) {
      this.allMeshes[i].count = 0;
      this.allMeshes[i].visible = false;
    }
    this.primaryDirty.fill(0);
    this.treeLod1Dirty.fill(0);
    this.treeLod2Dirty.fill(0);
    this.prevSpeciesSigs.fill(0);
    this.lastFillGlobalSig = 0;
    this.hasPendingUploads = false;
    this.activeInstanceCount = 0;
    this.activeMeshCount = 0;
    this.statsGroupsActive = 0;
    this.statsGroupsLod0 = 0;
    this.statsGroupsLod1 = 0;
    this.wasVisible = false;
  }

  private syncPlanetGrid(
    planet: PlanetParams,
    userDensityFactor: number,
  ): boolean {
    const sig = `${planet.planetRadius}|${planet.noiseScale}|${planet.maxHeight}|${planet.seaLevel}`;
    if (!this.registryInvalidated && sig === this.cachedPlanetSig) {
      return false;
    }
    this.cachedPlanetSig = sig;
    this.cachedPlanetRadius = planet.planetRadius;
    this.registryInvalidated = false;

    const rawN = Math.max(
      8,
      Math.round((planet.planetRadius * (Math.PI * 0.5)) / 32),
    );
    this.cellGridN = Math.min(rawN, FLORA_CELL_STRIDE - 1);
    // O cache precisa caber a calota de busca inteira (com folga de 2x), senão o
    // LRU expulsa células que serão pedidas no mesmo frame e o trabalho nunca converge.
    const cellSizeM =
      (Math.max(planet.planetRadius, 1) * (Math.PI * 0.5)) / this.cellGridN;
    const searchRadiusCells = Math.ceil(FLORA_SEARCH_RADIUS_EST_M / cellSizeM);
    const capCells = Math.PI * (searchRadiusCells + 2) * (searchRadiusCells + 2);
    this.cellCacheLimit = Math.min(
      6 * this.cellGridN * this.cellGridN,
      Math.max(MAX_STREAMED_CELLS, Math.ceil(capCells * 2)),
    );
    this.cellCache.clear();
    this.localCellsScratch.length = 0;
    this.streamCellsPending = true;
    this.maxGroupRadius = 24;
    this.registryDensitySqrt = Math.sqrt(Math.max(0.05, userDensityFactor));
    this.lastUserDensity = userDensityFactor;
    this.groupCache.clear();
    this.genQueue.length = 0;
    this.queuedSet.clear();
    this.visibleGroups.length = 0;
    this.lastFillSignature = 0;
    this.prewarmCompletedForSpot = false;
    return true;
  }

  private cellCacheLimit = MAX_STREAMED_CELLS;

  private setCachedCell(key: number, entry: FloraCellEntry): void {
    if (this.cellCache.has(key)) {
      this.cellCache.delete(key);
    }
    this.cellCache.set(key, entry);
    while (this.cellCache.size > this.cellCacheLimit) {
      const oldest = this.cellCache.keys().next().value;
      if (oldest === undefined) break;
      this.cellCache.delete(oldest);
    }
  }

  private buildCellEntry(
    f: number,
    i: number,
    j: number,
    key: number,
    planetManager: PlanetTerrainManager,
    planet: PlanetParams,
  ): FloraCellEntry {
    const n = this.cellGridN;
    const step = 2 / n;
    const safeMaxH = Math.max(planet.maxHeight, 0.001);
    const densitySqrt = this.registryDensitySqrt;
    const face = CUBE_FACES[f];

    const v0 = -1 + j * step;
    const v1 = v0 + step;
    const vMid = v0 + step * 0.5;
    const u0 = -1 + i * step;
    const u1 = u0 + step;
    const uMid = u0 + step * 0.5;

    const c = spherifyCubePoint(
      face.normal[0] + uMid * face.uAxis[0] + vMid * face.vAxis[0],
      face.normal[1] + uMid * face.uAxis[1] + vMid * face.vAxis[1],
      face.normal[2] + uMid * face.uAxis[2] + vMid * face.vAxis[2],
    );
    const cLen = Math.hypot(c.nx, c.ny, c.nz) || 1;
    const cx = c.nx / cLen;
    const cy = c.ny / cLen;
    const cz = c.nz / cLen;

    let maxAng = 0;
    for (let cv = 0; cv < 2; cv++) {
      const vc = cv === 0 ? v0 : v1;
      for (let cu = 0; cu < 2; cu++) {
        const uc = cu === 0 ? u0 : u1;
        const p = spherifyCubePoint(
          face.normal[0] + uc * face.uAxis[0] + vc * face.vAxis[0],
          face.normal[1] + uc * face.uAxis[1] + vc * face.vAxis[1],
          face.normal[2] + uc * face.uAxis[2] + vc * face.vAxis[2],
        );
        const dot = THREE.MathUtils.clamp(
          cx * p.nx + cy * p.ny + cz * p.nz,
          -1,
          1,
        );
        const ang = Math.acos(dot);
        if (ang > maxAng) maxAng = ang;
      }
    }

    let group: FloraGroupRecord | null = null;
    const seed = hashCell(f, i, j, SEED_FIXA);
    const rng = mulberry32(seed ^ 0x13579bdf);
    const u = u0 + rng() * step;
    const v = v0 + rng() * step;

    const gp = spherifyCubePoint(
      face.normal[0] + u * face.uAxis[0] + v * face.vAxis[0],
      face.normal[1] + u * face.uAxis[1] + v * face.vAxis[1],
      face.normal[2] + u * face.uAxis[2] + v * face.vAxis[2],
    );
    _candDir.set(gp.nx, gp.ny, gp.nz).normalize();

    const rawH = getPlanetTerrainHeight(
      _candDir.x,
      _candDir.y,
      _candDir.z,
      planet.planetRadius,
      planet.noiseScale,
      planet.maxHeight,
    );
    const rawNorm = THREE.MathUtils.clamp(rawH / safeMaxH, -1, 1);
    sampleBiome(
      _candDir.x,
      _candDir.y,
      _candDir.z,
      rawNorm,
      planet.seaLevel,
      _biomeSample,
    );

    const biome = _biomeSample.biome;
    const profile = BIOME_FLORA_TABLE[biome];

    if (
      biome !== 'ocean' &&
      profile.density > 0 &&
      profile.entries.length > 0
    ) {
      const patchNoise = simplex3(
        _candDir.x * 5 + 17,
        _candDir.y * 5,
        _candDir.z * 5,
      );
      const patchMask = THREE.MathUtils.lerp(
        0.15,
        1,
        smoothstep(-0.2, 0.4, patchNoise),
      );
      if (rng() <= (profile.density / MAX_BIOME_DENSITY) * patchMask) {
        planetManager.getSurfaceNormalAt(
          _candDir.x,
          _candDir.y,
          _candDir.z,
          _candNormal,
        );
        const seedCosSlope = _candNormal.dot(_candDir);
        if (seedCosSlope >= COS_32_DEG) {
          let eligibleCount = 0;
          let totalWeight = 0;

          for (let e = 0; e < profile.entries.length; e++) {
            const entry = profile.entries[e];
            if (entry.minT !== undefined && _biomeSample.T <= entry.minT) {
              continue;
            }
            if (
              entry.maxRawNorm !== undefined &&
              rawNorm >= entry.maxRawNorm
            ) {
              continue;
            }

            const spIdx = SPECIES_INDEX[entry.species];
            const spec = SPECIES_LIST[spIdx];
            const grp = SPECIES_GROUP_SPEC[spec.id];
            if (seedCosSlope < grp.slopeLimitCos) continue;
            if (
              rawNorm <= planet.seaLevel + spec.minAboveSea ||
              rawNorm >= spec.maxRawNorm
            ) {
              continue;
            }

            _eligibleIndices[eligibleCount] = spIdx;
            _eligibleWeights[eligibleCount] = entry.weight;
            _eligibleMaxNorm[eligibleCount] =
              entry.maxRawNorm !== undefined
                ? Math.min(spec.maxRawNorm, entry.maxRawNorm)
                : spec.maxRawNorm;
            totalWeight += entry.weight;
            eligibleCount++;
          }

          if (eligibleCount > 0 && totalWeight > 0) {
            let pick = rng() * totalWeight;
            let chosenSpIdx = _eligibleIndices[0];
            let maxAllowedNorm = _eligibleMaxNorm[0];
            for (let e = 0; e < eligibleCount; e++) {
              pick -= _eligibleWeights[e];
              if (pick <= 0) {
                chosenSpIdx = _eligibleIndices[e];
                maxAllowedNorm = _eligibleMaxNorm[e];
                break;
              }
            }

            const chosenId = SPECIES_LIST[chosenSpIdx].id;
            const grpSpec = SPECIES_GROUP_SPEC[chosenId];
            const baseCount =
              grpSpec.minCount +
              Math.floor(rng() * (grpSpec.maxCount - grpSpec.minCount + 1));
            const baseRadius = Math.sqrt(
              (baseCount * grpSpec.areaPerMember) / Math.PI,
            );
            const radius = baseRadius * densitySqrt;
            if (radius > this.maxGroupRadius) {
              this.maxGroupRadius = radius;
            }

            if (chosenId === 'mushroom') {
              _baseTintColor.setHex(
                biome === 'grassland'
                  ? rng() < 0.5
                    ? 0xf472b6
                    : 0x38bdf8
                  : rng() < 0.5
                    ? 0x22d3ee
                    : 0xe879f9,
              );
            } else {
              _baseTintColor.setHex(profile.foliageHex);
            }

            planetManager.getMeshPointAtCubeUV(f, u, v, _meshPt);
            const mLen = _meshPt.length() || 1;

            group = {
              id: key,
              cellIdx: key,
              faceIdx: f,
              u,
              v,
              cx: _meshPt.x,
              cy: _meshPt.y,
              cz: _meshPt.z,
              nx: _meshPt.x / mLen,
              ny: _meshPt.y / mLen,
              nz: _meshPt.z / mLen,
              speciesIdx: chosenSpIdx,
              tintR: _baseTintColor.r,
              tintG: _baseTintColor.g,
              tintB: _baseTintColor.b,
              baseCount,
              baseRadius,
              radius,
              seed,
              maxAllowedNorm,
              lodState: -1,
              priorityScore: 0,
            };
          }
        }
      }
    }

    return { key, cx, cy, cz, angRadius: maxAng, group };
  }

  private collectLocalCells(
    targetDir: THREE.Vector3,
    baseAngle: number,
    planetManager: PlanetTerrainManager,
    planet: PlanetParams,
    budgetStartMs: number,
    budgetMs: number,
    outEntries: FloraCellEntry[],
  ): { builtAny: boolean; missingRemaining: boolean } {
    outEntries.length = 0;
    const n = this.cellGridN;
    if (n <= 0) return { builtAny: false, missingRemaining: false };

    const sinA = Math.sin(Math.min(Math.PI * 0.5, baseAngle));
    const cosA = Math.cos(Math.min(Math.PI * 0.5, baseAngle));

    if (Math.abs(targetDir.y) < 0.9) {
      _capT1.set(0, 1, 0);
    } else {
      _capT1.set(1, 0, 0);
    }
    _capT1.crossVectors(_capT1, targetDir).normalize();
    _capT2.crossVectors(targetDir, _capT1).normalize();

    const scanFullFace = baseAngle >= 0.55 || n <= 12;
    let builtAny = false;
    let missingRemaining = false;

    // Corte barato ANTES de construir células ausentes: o retângulo i/j inclui
    // cantos fora da calota circular de busca; construí-los gasta o orçamento e
    // enche o cache com células que serão descartadas logo depois.
    const cellStep = 2 / n;
    const cullAng = baseAngle + Math.min(Math.PI, cellStep * 1.5);
    const canPreCull = cullAng < Math.PI;
    const cosCull = canPreCull ? Math.cos(cullAng) : -1;

    for (let f = 0; f < CUBE_FACES.length; f++) {
      let iMin = 0;
      let iMax = n - 1;
      let jMin = 0;
      let jMax = n - 1;

      if (!scanFullFace) {
        const face = CUBE_FACES[f];
        let minU = Infinity;
        let maxU = -Infinity;
        let minV = Infinity;
        let maxV = -Infinity;
        let hitCount = 0;

        if (projectDirToFaceUV(face, targetDir, _uvOut)) {
          if (_uvOut.u < minU) minU = _uvOut.u;
          if (_uvOut.u > maxU) maxU = _uvOut.u;
          if (_uvOut.v < minV) minV = _uvOut.v;
          if (_uvOut.v > maxV) maxV = _uvOut.v;
          hitCount++;
        }

        for (let s = 0; s < 8; s++) {
          const ang = s * (Math.PI * 0.25);
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          _capSample
            .copy(targetDir)
            .multiplyScalar(cosA)
            .addScaledVector(_capT1, ca * sinA)
            .addScaledVector(_capT2, sa * sinA)
            .normalize();
          if (projectDirToFaceUV(face, _capSample, _uvOut)) {
            if (_uvOut.u < minU) minU = _uvOut.u;
            if (_uvOut.u > maxU) maxU = _uvOut.u;
            if (_uvOut.v < minV) minV = _uvOut.v;
            if (_uvOut.v > maxV) maxV = _uvOut.v;
            hitCount++;
          }
        }

        if (hitCount === 0) continue;
        if (maxU < -1.04 || minU > 1.04 || maxV < -1.04 || minV > 1.04) {
          continue;
        }

        const cMinU = THREE.MathUtils.clamp(minU, -1, 1);
        const cMaxU = THREE.MathUtils.clamp(maxU, -1, 1);
        const cMinV = THREE.MathUtils.clamp(minV, -1, 1);
        const cMaxV = THREE.MathUtils.clamp(maxV, -1, 1);
        iMin = Math.max(0, Math.floor((cMinU + 1) * 0.5 * n) - 1);
        iMax = Math.min(n - 1, Math.floor((cMaxU + 1) * 0.5 * n) + 1);
        jMin = Math.max(0, Math.floor((cMinV + 1) * 0.5 * n) - 1);
        jMax = Math.min(n - 1, Math.floor((cMaxV + 1) * 0.5 * n) + 1);
      }

      for (let j = jMin; j <= jMax; j++) {
        for (let i = iMin; i <= iMax; i++) {
          const key = makeFloraCellKey(f, i, j);
          let entry = this.cellCache.get(key);
          if (entry) {
            // Touch LRU order
            this.cellCache.delete(key);
            this.cellCache.set(key, entry);
          } else {
            if (canPreCull) {
              const faceDef = CUBE_FACES[f];
              const uM = -1 + (i + 0.5) * cellStep;
              const vM = -1 + (j + 0.5) * cellStep;
              const cc = spherifyCubePoint(
                faceDef.normal[0] + uM * faceDef.uAxis[0] + vM * faceDef.vAxis[0],
                faceDef.normal[1] + uM * faceDef.uAxis[1] + vM * faceDef.vAxis[1],
                faceDef.normal[2] + uM * faceDef.uAxis[2] + vM * faceDef.vAxis[2],
              );
              const ccLen = Math.hypot(cc.nx, cc.ny, cc.nz) || 1;
              const cdot =
                (cc.nx * targetDir.x + cc.ny * targetDir.y + cc.nz * targetDir.z) /
                ccLen;
              if (cdot <= cosCull) continue;
            }
            if (performance.now() - budgetStartMs >= budgetMs) {
              missingRemaining = true;
              continue;
            }
            entry = this.buildCellEntry(f, i, j, key, planetManager, planet);
            this.setCachedCell(key, entry);
            builtAny = true;
          }

          const maxAng = baseAngle + entry.angRadius;
          if (maxAng < Math.PI) {
            const dot =
              entry.cx * targetDir.x +
              entry.cy * targetDir.y +
              entry.cz * targetDir.z;
            if (dot <= Math.cos(maxAng)) continue;
          }
          outEntries.push(entry);
        }
      }
    }

    return { builtAny, missingRemaining };
  }

  private setCachedGroup(groupId: number, data: GeneratedGroup): void {
    if (this.groupCache.has(groupId)) {
      this.groupCache.delete(groupId);
    }
    this.groupCache.set(groupId, data);
    const groupLimit = Math.max(
      GROUP_CACHE_LIMIT,
      Math.ceil(this.visibleGroups.length * 1.5),
    );
    while (this.groupCache.size > groupLimit) {
      const oldest = this.groupCache.keys().next().value;
      if (oldest === undefined) break;
      this.groupCache.delete(oldest);
    }
  }

  private generateGroupData(
    group: FloraGroupRecord,
    planetManager: PlanetTerrainManager,
    planet: PlanetParams,
    userDensityFactor: number,
  ): GeneratedGroup {
    return generateFloraGroupData(group, planetManager, planet, userDensityFactor);
  }

  public queryNearestHarvestableFlora(
    pos: THREE.Vector3,
    maxDist: number,
    out: FloraHarvestQuery,
  ): void {
    out.found = false;
    out.groupId = -1;
    out.memberIdx = -1;
    out.distance = Infinity;
    if (this.cellGridN <= 0 || this.cachedPlanetRadius <= 0 || this.forceDisabled) {
      return;
    }

    let bestDistSq = maxDist * maxDist;
    const shrubIdx = SPECIES_INDEX.shrub;
    const mushroomIdx = SPECIES_INDEX.mushroom;

    for (let g = 0; g < this.visibleGroups.length; g++) {
      const group = this.visibleGroups[g].group;
      if (group.speciesIdx !== shrubIdx && group.speciesIdx !== mushroomIdx) {
        continue;
      }
      const maxReach = maxDist + group.radius + 2;
      const gdx = group.cx - pos.x;
      const gdy = group.cy - pos.y;
      const gdz = group.cz - pos.z;
      if (gdx * gdx + gdy * gdy + gdz * gdz > maxReach * maxReach) continue;

      const gen = this.groupCache.get(group.id);
      if (!gen) continue;

      const mat = gen.matrices;
      const harv = gen.harvested;
      for (let m = 0; m < gen.count; m++) {
        if (harv[m] !== 0) continue;
        const mOff = m * 16;
        const px = mat[mOff + 12];
        const py = mat[mOff + 13];
        const pz = mat[mOff + 14];

        if (this.clearingActive) {
          const cdx = px - this.clearingPos.x;
          const cdy = py - this.clearingPos.y;
          const cdz = pz - this.clearingPos.z;
          if (cdx * cdx + cdy * cdy + cdz * cdz < this.clearingRadiusSq) {
            continue;
          }
        }

        const dx = px - pos.x;
        const dy = py - pos.y;
        const dz = pz - pos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 <= bestDistSq) {
          bestDistSq = d2;
          out.found = true;
          out.groupId = group.id;
          out.memberIdx = m;
          out.species = group.speciesIdx === mushroomIdx ? 'mushroom' : 'shrub';
          out.label =
            group.speciesIdx === mushroomIdx ? 'Cogumelo' : 'Arbusto';
          out.distance = Math.sqrt(d2);
        }
      }
    }
  }

  public harvestMember(groupId: number, memberIdx: number): boolean {
    const gen = this.groupCache.get(groupId);
    if (!gen || memberIdx < 0 || memberIdx >= gen.count) return false;
    if (gen.harvested[memberIdx] !== 0) return false;
    gen.harvested[memberIdx] = 1;
    this.harvestVersion = (this.harvestVersion + 1) | 0;
    this.harvestDirty = true;
    return true;
  }

  /**
   * Zero-GC ray-aim query across all 7 species (trees, palms, cacti, shrubs, rocks, mushrooms)
   * for the 1st-person handheld scanner/collector.
   */
  public queryAimTarget(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    out: FloraScanQuery,
  ): void {
    out.found = false;
    out.groupId = -1;
    out.memberIdx = -1;
    out.distance = Infinity;
    out.hitX = 0;
    out.hitY = 0;
    out.hitZ = 0;
    if (this.cellGridN <= 0 || this.cachedPlanetRadius <= 0 || this.forceDisabled) {
      return;
    }

    const ox = origin.x;
    const oy = origin.y;
    const oz = origin.z;
    const dxNorm = dir.x;
    const dyNorm = dir.y;
    const dzNorm = dir.z;

    let bestScore = Infinity;

    for (let g = 0; g < this.visibleGroups.length; g++) {
      const entry = this.visibleGroups[g];
      if (entry.lod === 2) continue;
      const group = entry.group;
      const spSpec = SPECIES_LIST[group.speciesIdx];
      const maxReach = maxDist + group.radius + 8;
      const gdx = group.cx - ox;
      const gdy = group.cy - oy;
      const gdz = group.cz - oz;
      if (gdx * gdx + gdy * gdy + gdz * gdz > maxReach * maxReach) continue;

      const gen = this.groupCache.get(group.id);
      if (!gen) continue;

      const mat = gen.matrices;
      const harv = gen.harvested;
      const vars = gen.variants;
      const baseSlot = group.speciesIdx * VARIANTS_PER_SPECIES;
      const isTree = spSpec.category === 'tree';
      const speciesId = spSpec.id;

      for (let m = 0; m < gen.count; m++) {
        if (harv[m] !== 0) continue;
        const mOff = m * 16;
        const px = mat[mOff + 12];
        const py = mat[mOff + 13];
        const pz = mat[mOff + 14];

        if (this.clearingActive) {
          const cdx = px - this.clearingPos.x;
          const cdy = py - this.clearingPos.y;
          const cdz = pz - this.clearingPos.z;
          if (cdx * cdx + cdy * cdy + cdz * cdz < this.clearingRadiusSq) {
            continue;
          }
        }

        const scale = Math.hypot(mat[mOff], mat[mOff + 1], mat[mOff + 2]);
        const upX = mat[mOff + 4];
        const upY = mat[mOff + 5];
        const upZ = mat[mOff + 6];
        const upLen = Math.hypot(upX, upY, upZ) || 1;
        const meshH = this.meshHeights[baseSlot + vars[m]] || 1.2;
        const height = meshH * scale;

        // Center specimen halfway along its local up vector
        const halfH = height * (isTree ? 0.48 : 0.46);
        const cx = px + (upX / upLen) * halfH;
        const cy = py + (upY / upLen) * halfH;
        const cz = pz + (upZ / upLen) * halfH;

        const vx = cx - ox;
        const vy = cy - oy;
        const vz = cz - oz;
        const proj = vx * dxNorm + vy * dyNorm + vz * dzNorm;
        if (proj < 0.8 || proj > maxDist) continue;

        const perpSq = vx * vx + vy * vy + vz * vz - proj * proj;
        let hitRadius = 1.05;
        if (isTree) {
          hitRadius = Math.max(1.55, height * 0.36);
        } else if (speciesId === 'rock') {
          hitRadius = Math.max(1.05, scale * 1.2);
        } else if (speciesId === 'cactus') {
          hitRadius = Math.max(0.9, height * 0.34);
        } else if (speciesId === 'shrub') {
          hitRadius = Math.max(0.95, scale * 1.15);
        } else {
          // mushroom
          hitRadius = Math.max(0.8, scale * 1.0);
        }
        // Slight vertical-stretch allowance for tall trees along the stem
        const effRadius = hitRadius + proj * 0.04;
        if (perpSq > effRadius * effRadius) continue;

        const score = proj + Math.sqrt(Math.max(0, perpSq)) * 1.35;
        if (score < bestScore) {
          bestScore = score;
          const meta = FLORA_SPECIES_META[speciesId];
          out.found = true;
          out.groupId = group.id;
          out.memberIdx = m;
          out.species = speciesId;
          out.label = meta.label;
          out.category = meta.category;
          out.distance = proj;
          out.hitX = cx;
          out.hitY = cy;
          out.hitZ = cz;
        }
      }
    }
  }

  public queryTrees(
    pos: THREE.Vector3,
    out: TreeCollider[],
    maxDist = 60,
    includeRocks = false,
  ): number {
    if (this.cellGridN <= 0 || this.cachedPlanetRadius <= 0) return 0;

    const densityRatio = this.lastEffectiveDensityRatio;
    let count = 0;
    for (let g = 0; g < this.localCellsScratch.length; g++) {
      const group = this.localCellsScratch[g].group;
      if (!group) continue;

      const spec = SPECIES_LIST[group.speciesIdx];
      const isTree = spec.category === 'tree';
      const isRock = spec.id === 'rock';
      if (!isTree && !(includeRocks && isRock)) continue;

      if (isRock) {
        if (this.lastLowDetailMode) continue;
        if (group.lodState !== 0 && group.lodState !== 1) continue;
      } else {
        if (group.lodState !== 0) continue;
      }

      const maxReach = maxDist + group.radius;
      const gdx = group.cx - pos.x;
      const gdy = group.cy - pos.y;
      const gdz = group.cz - pos.z;
      if (gdx * gdx + gdy * gdy + gdz * gdz > maxReach * maxReach) continue;

      const gen = this.groupCache.get(group.id);
      if (!gen || gen.count === 0) continue;

      const rawDraw =
        densityRatio >= 0.999
          ? gen.count
          : Math.min(gen.count, Math.max(1, Math.ceil(gen.count * densityRatio)));
      const drawCount =
        group.lodState === 1
          ? Math.min(gen.count, Math.max(1, Math.ceil(rawDraw * 0.35)))
          : rawDraw;

      const mat = gen.matrices;
      const vars = gen.variants;
      const harv = gen.harvested;
      const spBase = group.speciesIdx * VARIANTS_PER_SPECIES;

      for (let m = 0; m < drawCount; m++) {
        if (harv[m] !== 0) continue;

        const mOff = m * 16;
        const px = mat[mOff + 12];
        const py = mat[mOff + 13];
        const pz = mat[mOff + 14];

        if (this.clearingActive) {
          const cdx = px - this.clearingPos.x;
          const cdy = py - this.clearingPos.y;
          const cdz = pz - this.clearingPos.z;
          if (cdx * cdx + cdy * cdy + cdz * cdz < this.clearingRadiusSq) {
            continue;
          }
        }

        const scale = Math.hypot(mat[mOff], mat[mOff + 1], mat[mOff + 2]);
        const slot = spBase + vars[m];
        const radius = this.meshRadii[slot] * scale;
        const itemReach = maxDist + radius;
        const mdx = px - pos.x;
        const mdy = py - pos.y;
        const mdz = pz - pos.z;
        if (mdx * mdx + mdy * mdy + mdz * mdz > itemReach * itemReach) continue;

        const height = this.meshHeights[slot] * scale;
        const pLen = Math.hypot(px, py, pz) || 1;
        const rnx = px / pLen;
        const rny = py / pLen;
        const rnz = pz / pLen;

        if (count < out.length) {
          const item = out[count];
          item.x = px;
          item.y = py;
          item.z = pz;
          item.nx = rnx;
          item.ny = rny;
          item.nz = rnz;
          item.height = height;
          item.radius = radius;
          item.isRock = isRock;
        } else {
          out.push({
            x: px,
            y: py,
            z: pz,
            nx: rnx,
            ny: rny,
            nz: rnz,
            height,
            radius,
            isRock,
          });
        }
        count++;
      }
    }

    return count;
  }

  public update(
    dt: number,
    shipPos: THREE.Vector3,
    surfaceAltitude: number,
    planetManager: PlanetTerrainManager,
    planet: PlanetParams,
    flora: FloraParams,
    quality: {
      floraDensityRatio: number;
      floraViewRatio: number;
      qualityLevel: QualityLevel;
    },
    sunDir?: THREE.Vector3,
    camera?: THREE.Camera,
    isLandingOrLanded = true,
    shipVelocity?: THREE.Vector3,
  ): void {
    if (this.forceDisabled) {
      return;
    }

    const tFrameStart = performance.now();
    const userDensityFactor =
      flora.density * (this.isMobileOrSoftware ? 0.6 : 1.0);
    const registryStepped = this.syncPlanetGrid(planet, userDensityFactor);

    const speed =
      !isLandingOrLanded && shipVelocity ? shipVelocity.length() : 0;
    const speedFactor = isLandingOrLanded
      ? 0
      : THREE.MathUtils.clamp((speed - 28) / 47, 0, 1);

    const highAltMode = !isLandingOrLanded && surfaceAltitude > 25;
    const lowDetailMode = highAltMode || speedFactor > 0.35;
    this.syncTreeCastShadows(
      this.castShadows && !highAltMode && speedFactor < 0.25,
    );

    this.uTime.value += dt;
    this.uSnowParams.value.set(
      planet.planetRadius,
      1 / Math.max(planet.maxHeight, 0.001),
    );
    this.uWind.value =
      lowDetailMode || quality.qualityLevel >= 2 ? 0 : 1;
    if (sunDir) {
      this.uSunDir.value.copy(sunDir);
    }

    const baseViewRatio = highAltMode
      ? quality.floraViewRatio * 0.65
      : quality.floraViewRatio;
    const effectiveViewRatio =
      speedFactor > 0
        ? baseViewRatio * THREE.MathUtils.lerp(1.0, 0.55, speedFactor)
        : baseViewRatio;
    const effectiveDensityRatio =
      speedFactor > 0
        ? quality.floraDensityRatio * THREE.MathUtils.lerp(1.0, 0.45, speedFactor)
        : quality.floraDensityRatio;
    this.lastEffectiveDensityRatio = effectiveDensityRatio;

    const fadeFloorScale =
      speedFactor > 0 ? THREE.MathUtils.lerp(1.0, 0.55, speedFactor) : 1.0;
    if (
      Math.abs(effectiveViewRatio - this.lastFadeViewRatio) > 0.015 ||
      Math.abs(fadeFloorScale - this.lastFadeSpeedFloor) > 0.03
    ) {
      this.lastFadeViewRatio = effectiveViewRatio;
      this.lastFadeSpeedFloor = fadeFloorScale;
      const treeMax = Math.max(120 * fadeFloorScale, 230 * effectiveViewRatio);
      this.uTreeFadeEnd.value = treeMax;
      this.uTreeFadeStart.value = treeMax * 0.82;
      const treeLod2Max = Math.max(200 * fadeFloorScale, 390 * effectiveViewRatio);
      this.uTreeLod2FadeEnd.value = treeLod2Max;
      this.uTreeLod2FadeStart.value = treeLod2Max * 0.78;
      const smallMax = Math.max(75 * fadeFloorScale, 150 * effectiveViewRatio);
      this.uSmallFadeEnd.value = smallMax;
      this.uSmallFadeStart.value = smallMax * 0.82;
    }

    const shipDist = shipPos.length();
    if (shipDist > 0.0001) {
      _shipDir.copy(shipPos).divideScalar(shipDist);
    } else {
      _shipDir.set(0, 1, 0);
    }
    const planetAltitude =
      shipDist - planet.planetRadius - planet.maxHeight * 0.5;

    if (this.forceDisabled || !flora.enabled || flora.density <= 0) {
      if (this.wasVisible) {
        this.hideAllMeshes();
      }
      return;
    }

    if (Math.abs(userDensityFactor - this.lastUserDensity) > 0.02) {
      this.lastUserDensity = userDensityFactor;
      const densitySqrt = Math.sqrt(Math.max(0.05, userDensityFactor));
      this.registryDensitySqrt = densitySqrt;
      this.cellCache.forEach((entry) => {
        const g = entry.group;
        if (g) {
          g.radius = g.baseRadius * densitySqrt;
          g.lodState = -1;
          if (g.radius > this.maxGroupRadius) {
            this.maxGroupRadius = g.radius;
          }
        }
      });
      this.groupCache.clear();
      this.genQueue.length = 0;
      this.queuedSet.clear();
      this.lastFillSignature = 0;
      this.timeSinceFill = 99;
      this.prewarmCompletedForSpot = false;
      this.streamCellsPending = true;
    }

    if (planetAltitude >= 150) {
      if (this.wasVisible) {
        this.hideAllMeshes();
      }
      // Early space pre-generation (<= 1.5 ms budget): populate flora cache for the ground directly below the ship
      this.prewarmSurfaceTarget(
        _shipDir,
        planetManager,
        planet,
        userDensityFactor,
        tFrameStart,
      );
      return;
    }

    // Update camera culling helpers (15% padded FOV frustum + forward direction)
    let hasFrustum = false;
    if (camera) {
      camera.updateMatrixWorld();
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
      camera.getWorldPosition(_camPos);
      camera.getWorldDirection(_camForward);

      if (camera instanceof THREE.PerspectiveCamera) {
        const targetFov = Math.min(165, camera.fov * 1.15);
        if (
          _cullCamera.fov !== targetFov ||
          _cullCamera.aspect !== camera.aspect ||
          _cullCamera.near !== camera.near ||
          _cullCamera.far !== camera.far
        ) {
          _cullCamera.fov = targetFov;
          _cullCamera.aspect = camera.aspect;
          _cullCamera.near = camera.near;
          _cullCamera.far = camera.far;
          _cullCamera.updateProjectionMatrix();
        }
        _projScreenMatrix.multiplyMatrices(
          _cullCamera.projectionMatrix,
          camera.matrixWorldInverse,
        );
        _frustum.setFromProjectionMatrix(_projScreenMatrix);
        hasFrustum = true;
      }
    } else {
      _camPos.copy(shipPos);
      _camForward.copy(_shipDir);
    }

    if (speed > 0.5 && shipVelocity) {
      _velDir.copy(shipVelocity).divideScalar(speed);
      _trajDir.copy(_velDir);
    } else {
      _velDir.copy(_camForward);
      _trajDir.copy(_camForward);
    }

    this.timeSinceFill += dt;
    const movedDistSq = this.lastEvalShipPos.distanceToSquared(shipPos);
    const camRotated = _camForward.dot(this.lastEvalCamForward) < COS_8_DEG;
    const highAltChanged =
      highAltMode !== this.lastHighAltMode ||
      lowDetailMode !== this.lastLowDetailMode;
    this.lastHighAltMode = highAltMode;
    this.lastLowDetailMode = lowDetailMode;

    const camLen = _camPos.length();
    if (camLen > 0.0001) {
      _camDir.copy(_camPos).divideScalar(camLen);
    } else {
      _camDir.set(0, 1, 0);
    }

    const shouldEvaluate =
      !this.wasVisible ||
      this.clearingDirty ||
      this.harvestDirty ||
      highAltChanged ||
      registryStepped ||
      this.streamCellsPending ||
      this.timeSinceFill >= 0.15 ||
      movedDistSq > 144 ||
      camRotated;

    let generatedThisFrame = 0;

    if (shouldEvaluate) {
      this.evaluateVisibleGroups(
        shipPos,
        planetManager,
        planet,
        effectiveViewRatio,
        hasFrustum,
        lowDetailMode,
        speed,
        fadeFloorScale,
        tFrameStart,
      );
      this.lastEvalShipPos.copy(shipPos);
      this.lastEvalCamForward.copy(_camForward);
    }

    // Process lazy group generation queue within remaining 2ms frame budget
    if (
      this.genQueue.length > 0 &&
      performance.now() - tFrameStart < TIME_BUDGET_MS
    ) {
      while (this.genQueue.length > 0) {
        const group = this.genQueue.pop();
        if (!group) break;
        this.queuedSet.delete(group.id);
        if (!this.groupCache.has(group.id)) {
          const gen = this.generateGroupData(
            group,
            planetManager,
            planet,
            userDensityFactor,
          );
          this.setCachedGroup(group.id, gen);
          // Incremented whenever a previously uncached flora cell is generated via generateGroupData.
          this.builtCellCounter++;
          generatedThisFrame++;
        }
        if (performance.now() - tFrameStart >= TIME_BUDGET_MS) {
          break;
        }
      }
    } else if (
      highAltMode &&
      this.genQueue.length === 0 &&
      performance.now() - tFrameStart < 1.5
    ) {
      // While descending at > 25m, pre-cache ground-level species (rocks, mushrooms, LOD0 trees) within budget
      this.prewarmSurfaceTarget(
        _shipDir,
        planetManager,
        planet,
        userDensityFactor,
        tFrameStart,
      );
    }

    // Rebuild InstancedMesh CPU buffers when visible/LOD/cache signature changes,
    // then stagger GPU needsUpdate uploads across frames to prevent frame hitches.
    let flushedThisFrame = false;
    if (
      this.clearingDirty ||
      this.harvestDirty ||
      highAltChanged ||
      !this.wasVisible ||
      ((shouldEvaluate || generatedThisFrame > 0) && this.timeSinceFill >= 0.15)
    ) {
      const sig = this.computeSignature(effectiveDensityRatio, lowDetailMode);
      if (
        sig !== this.lastFillSignature ||
        this.clearingDirty ||
        this.harvestDirty ||
        highAltChanged ||
        !this.wasVisible
      ) {
        this.fillInstancedMeshes(
          effectiveDensityRatio,
          tFrameStart,
          this.clearingDirty || this.harvestDirty || highAltChanged || !this.wasVisible,
        );
        this.lastFillSignature = sig;
        this.clearingDirty = false;
        this.harvestDirty = false;
        this.timeSinceFill = 0;
        flushedThisFrame = true;
      } else {
        this.timeSinceFill = 0;
      }
    }

    if (!flushedThisFrame && this.hasPendingUploads) {
      this.flushPendingUploads(tFrameStart, 3);
    }

    this.wasVisible = true;
  }

  private prewarmSurfaceTarget(
    targetDir: THREE.Vector3,
    planetManager: PlanetTerrainManager,
    planet: PlanetParams,
    userDensityFactor: number,
    budgetStartMs: number,
  ): void {
    if (this.cellGridN <= 0 || performance.now() - budgetStartMs >= 1.5) return;
    if (
      this.prewarmCompletedForSpot &&
      targetDir.dot(this.lastPrewarmDir) > 0.996
    ) {
      return;
    }

    const baseAngle = 175 / Math.max(planet.planetRadius, 1);
    const { missingRemaining } = this.collectLocalCells(
      targetDir,
      baseAngle,
      planetManager,
      planet,
      budgetStartMs,
      1.5,
      this.localCellsScratch,
    );
    let builtAny = false;
    let uncachedRemaining = missingRemaining;

    for (let idx = 0; idx < this.localCellsScratch.length; idx++) {
      const group = this.localCellsScratch[idx].group;
      if (!group) continue;
      if (this.groupCache.has(group.id)) continue;

      if (performance.now() - budgetStartMs >= 1.5) {
        uncachedRemaining = true;
        break;
      }

      const gen = this.generateGroupData(
        group,
        planetManager,
        planet,
        userDensityFactor,
      );
      this.setCachedGroup(group.id, gen);
      this.builtCellCounter++;
      builtAny = true;
    }

    if (!uncachedRemaining) {
      this.lastPrewarmDir.copy(targetDir);
      this.prewarmCompletedForSpot = true;
    } else if (builtAny) {
      this.prewarmCompletedForSpot = false;
    }
  }

  private evaluateVisibleGroups(
    shipPos: THREE.Vector3,
    planetManager: PlanetTerrainManager,
    planet: PlanetParams,
    viewRatio: number,
    hasFrustum: boolean,
    lowDetailMode: boolean,
    shipSpeed: number,
    fadeFloorScale: number,
    budgetStartMs: number,
  ): void {
    this.visibleGroups.length = 0;
    this.activeCellList.length = 0;

    const maxTreeDist = Math.max(200 * fadeFloorScale, 390 * viewRatio);
    const maxSearchDist = maxTreeDist + Math.max(24, this.maxGroupRadius);
    const baseAngle = maxSearchDist / Math.max(planet.planetRadius, 1);

    const { missingRemaining } = this.collectLocalCells(
      _shipDir,
      baseAngle,
      planetManager,
      planet,
      budgetStartMs,
      TIME_BUDGET_MS,
      this.localCellsScratch,
    );
    this.streamCellsPending = missingRemaining;

    const camLen = _camPos.length();
    const horizonR = Math.max(
      1,
      planet.planetRadius + Math.min(0, planet.seaLevel * planet.maxHeight) - 4,
    );
    const camHorizonAngle = Math.acos(
      THREE.MathUtils.clamp(horizonR / Math.max(camLen, horizonR), -1, 1),
    );

    const skipShortHorizonCells = shipSpeed > 25;
    let newlyQueued = false;

    for (let idx = 0; idx < this.localCellsScratch.length; idx++) {
      const entry = this.localCellsScratch[idx];
      this.activeCellList.push(entry.key);
      const group = entry.group;
      if (!group) continue;

      const spIdx = group.speciesIdx;
      const spec = SPECIES_LIST[spIdx];
      if (lowDetailMode && (spec.id === 'rock' || spec.id === 'mushroom')) {
        continue;
      }

      const grpSpec = SPECIES_GROUP_SPEC[spec.id];
      const sphereR = group.radius + this.speciesMaxHeights[spIdx];

      const sdx = group.cx - shipPos.x;
      const sdy = group.cy - shipPos.y;
      const sdz = group.cz - shipPos.z;
      const shipDist = Math.sqrt(sdx * sdx + sdy * sdy + sdz * sdz);
      const edgeDist = Math.max(0, shipDist - group.radius);

      // LOD thresholds with ±8% hysteresis; lowDetailMode forces cheapest LOD1 on trees
      const isTree = spec.category === 'tree';
      const t0 = Math.max(
        (isTree ? 70 : 45) * fadeFloorScale,
        grpSpec.lod0Dist * viewRatio,
      );
      const t1 = Math.max(
        (isTree ? 120 : 75) * fadeFloorScale,
        grpSpec.lod1Dist * viewRatio,
      );
      const t2 = isTree
        ? Math.max(200 * fadeFloorScale, (grpSpec.lod2Dist ?? 390) * viewRatio)
        : t1;
      let nextLod: 0 | 1 | 2 | 3;

      if (lowDetailMode && isTree) {
        nextLod = edgeDist <= t1 ? 1 : edgeDist <= t2 ? 2 : 3;
      } else if (group.lodState === -1) {
        if (edgeDist <= t0) nextLod = 0;
        else if (edgeDist <= t1) nextLod = 1;
        else if (isTree && edgeDist <= t2) nextLod = 2;
        else nextLod = 3;
      } else if (group.lodState === 0) {
        if (edgeDist > t0 * 1.08) {
          nextLod =
            edgeDist <= t1 * 1.08
              ? 1
              : isTree && edgeDist <= t2 * 1.08
                ? 2
                : 3;
        } else {
          nextLod = 0;
        }
      } else if (group.lodState === 1) {
        if (edgeDist < t0 * 0.92) nextLod = 0;
        else if (edgeDist > t1 * 1.08) {
          nextLod = isTree && edgeDist <= t2 * 1.08 ? 2 : 3;
        } else {
          nextLod = 1;
        }
      } else if (group.lodState === 2) {
        if (edgeDist < t0 * 0.92) nextLod = 0;
        else if (edgeDist < t1 * 0.92) nextLod = 1;
        else if (isTree && edgeDist <= t2 * 1.08) nextLod = 2;
        else nextLod = 3;
      } else {
        if (edgeDist < t0 * 0.92) nextLod = 0;
        else if (edgeDist < t1 * 0.92) nextLod = 1;
        else if (isTree && edgeDist < t2 * 0.92) nextLod = 2;
        else nextLod = 3;
      }
      group.lodState = nextLod;
      if (nextLod === 3) continue;

      // Planet horizon dot culling
      const grpR = Math.hypot(group.cx, group.cy, group.cz);
      const grpHorizonAngle = Math.acos(
        THREE.MathUtils.clamp(horizonR / Math.max(grpR, horizonR), -1, 1),
      );
      const maxVisAngle =
        camHorizonAngle + grpHorizonAngle + sphereR / horizonR;
      if (maxVisAngle < Math.PI) {
        const hDot =
          _camDir.x * group.nx +
          _camDir.y * group.ny +
          _camDir.z * group.nz;
        if (hDot < Math.cos(maxVisAngle)) continue;
      }

      // Strict camera frustum culling (no flora outside camera frustum is sent to GPU)
      if (hasFrustum) {
        _groupSphere.center.set(group.cx, group.cy, group.cz);
        _groupSphere.radius = sphereR;
        if (!_frustum.intersectsSphere(_groupSphere)) continue;
      }

      this.visibleGroups.push({
        group,
        lod: nextLod,
        sortDist: edgeDist,
      });

      if (!this.groupCache.has(group.id) && !this.queuedSet.has(group.id)) {
        // At high speed, skip generating uncached cells the ship is behind or will cross in < 1s
        if (skipShortHorizonCells) {
          const alongVel = sdx * _velDir.x + sdy * _velDir.y + sdz * _velDir.z;
          if (alongVel < shipSpeed * 1.0) {
            continue;
          }
        }
        const invShipDist = 1 / Math.max(shipDist, 1);
        _toGroup.set(sdx * invShipDist, sdy * invShipDist, sdz * invShipDist);
        const trajDot = THREE.MathUtils.clamp(_toGroup.dot(_trajDir), -1, 1);
        group.priorityScore = shipDist * (1.5 - 0.7 * trajDot);
        this.genQueue.push(group);
        this.queuedSet.add(group.id);
        newlyQueued = true;
      }
    }

    // Sort visible groups ascending by distance so overflow drops the farthest members first
    if (this.visibleGroups.length > 1) {
      this.visibleGroups.sort((a, b) => a.sortDist - b.sortDist);
    }

    // Sort queue descending by priorityScore so pop() gets closest & ahead-of-trajectory first
    if (newlyQueued && this.genQueue.length > 1) {
      this.genQueue.sort((a, b) => b.priorityScore - a.priorityScore);
    }
  }

  private computeSignature(
    densityRatio: number,
    highAltMode: boolean,
  ): number {
    let sig = 0x811c9dc5;
    sig = Math.imul(sig ^ Math.round(densityRatio * 100), 0x01000193);
    sig = Math.imul(sig ^ (this.clearingActive ? 1 : 0), 0x01000193);
    sig = Math.imul(sig ^ (highAltMode ? 1 : 0), 0x01000193);
    sig = Math.imul(sig ^ this.harvestVersion, 0x01000193);

    for (let i = 0; i < this.visibleGroups.length; i++) {
      const entry = this.visibleGroups[i];
      if (!this.groupCache.has(entry.group.id)) continue;
      sig = Math.imul(
        sig ^ (entry.group.id * 4 + entry.lod + 1),
        0x01000193,
      );
    }
    return sig >>> 0;
  }

  private fillInstancedMeshes(
    qualityDensityRatio: number,
    budgetStartMs: number,
    forceAll = false,
  ): void {
    let globalSig = 0x811c9dc5;
    globalSig = Math.imul(
      globalSig ^ Math.round(qualityDensityRatio * 100),
      0x01000193,
    );
    globalSig = Math.imul(
      globalSig ^ (this.clearingActive ? 1 : 0),
      0x01000193,
    );
    globalSig = Math.imul(globalSig ^ this.harvestVersion, 0x01000193);
    globalSig = globalSig >>> 0;

    const globalChanged = forceAll || globalSig !== this.lastFillGlobalSig;
    this.lastFillGlobalSig = globalSig;

    // Hash visible cached groups per species so unchanged species skip CPU copies & GPU uploads
    this.speciesSigs.fill(0x811c9dc5);
    let groupsLod0 = 0;
    let groupsLod1 = 0;

    for (let g = 0; g < this.visibleGroups.length; g++) {
      const entry = this.visibleGroups[g];
      const group = entry.group;
      const gen = this.groupCache.get(group.id);
      if (!gen || gen.count === 0) continue;

      if (entry.lod === 0) groupsLod0++;
      else groupsLod1++;

      const spIdx = group.speciesIdx;
      this.speciesSigs[spIdx] =
        Math.imul(
          this.speciesSigs[spIdx] ^ (group.id * 4 + entry.lod + 1),
          0x01000193,
        ) >>> 0;
    }

    let anySpeciesDirty = false;
    for (let spIdx = 0; spIdx < SPECIES_LIST.length; spIdx++) {
      const dirty =
        globalChanged || this.speciesSigs[spIdx] !== this.prevSpeciesSigs[spIdx]
          ? 1
          : 0;
      this.speciesDirty[spIdx] = dirty;
      if (dirty) {
        anySpeciesDirty = true;
        const baseSlot = spIdx * VARIANTS_PER_SPECIES;
        for (let v = 0; v < VARIANTS_PER_SPECIES; v++) {
          this.primaryCounts[baseSlot + v] = 0;
        }
        if (spIdx < this.treeLod1Counts.length) {
          this.treeLod1Counts[spIdx] = 0;
        }
        if (spIdx < this.treeLod2Counts.length) {
          this.treeLod2Counts[spIdx] = 0;
        }
      }
    }

    if (!anySpeciesDirty) {
      this.statsGroupsLod0 = groupsLod0;
      this.statsGroupsLod1 = groupsLod1;
      this.statsGroupsActive = groupsLod0 + groupsLod1;
      return;
    }

    const refreshLru = this.groupCache.size >= 360;

    for (let g = 0; g < this.visibleGroups.length; g++) {
      const entry = this.visibleGroups[g];
      const group = entry.group;
      const spIdx = group.speciesIdx;
      if (this.speciesDirty[spIdx] === 0) continue;

      const gen = this.groupCache.get(group.id);
      if (!gen || gen.count === 0) continue;

      if (refreshLru) {
        this.groupCache.delete(group.id);
        this.groupCache.set(group.id, gen);
      }

      const isTree = SPECIES_LIST[spIdx].category === 'tree';
      const isTreeLod1 = isTree && entry.lod === 1;
      const isTreeLod2 = isTree && entry.lod === 2;
      const baseSlot = spIdx * VARIANTS_PER_SPECIES;

      const rawDraw =
        qualityDensityRatio >= 0.999
          ? gen.count
          : Math.min(gen.count, Math.max(1, Math.ceil(gen.count * qualityDensityRatio)));
      const drawCount = isTreeLod2
        ? Math.min(gen.count, Math.max(1, Math.ceil(rawDraw * 0.22)))
        : entry.lod === 1
          ? Math.min(gen.count, Math.max(1, Math.ceil(rawDraw * 0.35)))
          : rawDraw;
      const lodScaleFactor = isTreeLod2 ? 1.35 : entry.lod === 1 ? 1.25 : 1.0;

      const srcMats = gen.matrices;
      const srcCols = gen.colors;
      const srcVars = gen.variants;
      const srcHarvested = gen.harvested;

      for (let m = 0; m < drawCount; m++) {
        if (srcHarvested[m] !== 0) continue;
        const slot = isTreeLod2 || isTreeLod1 ? spIdx : baseSlot + srcVars[m];
        const mesh = isTreeLod2
          ? this.treeLod2Meshes[slot]
          : isTreeLod1
            ? this.treeLod1Meshes[slot]
            : this.primaryMeshes[slot];
        const cap = isTreeLod2
          ? this.treeLod2Capacities[slot]
          : isTreeLod1
            ? this.treeLod1Capacities[slot]
            : this.primaryCapacities[slot];
        const outIdx = isTreeLod2
          ? this.treeLod2Counts[slot]
          : isTreeLod1
            ? this.treeLod1Counts[slot]
            : this.primaryCounts[slot];

        if (outIdx >= cap) continue;

        const matArr = mesh.instanceMatrix.array as Float32Array;
        const colArr = mesh.instanceColor!.array as Float32Array;
        const dstM = outIdx * 16;
        const dstC = outIdx * 3;
        const srcM = m * 16;
        const srcC = m * 3;

        for (let k = 0; k < 16; k++) {
          matArr[dstM + k] = srcMats[srcM + k];
        }
        colArr[dstC] = srcCols[srcC];
        colArr[dstC + 1] = srcCols[srcC + 1];
        colArr[dstC + 2] = srcCols[srcC + 2];

        let cleared = false;
        if (this.clearingActive) {
          const cdx = matArr[dstM + 12] - this.clearingPos.x;
          const cdy = matArr[dstM + 13] - this.clearingPos.y;
          const cdz = matArr[dstM + 14] - this.clearingPos.z;
          if (cdx * cdx + cdy * cdy + cdz * cdz < this.clearingRadiusSq) {
            for (let e = 0; e < 11; e++) {
              matArr[dstM + e] = 0;
            }
            cleared = true;
          }
        }

        if (!cleared && lodScaleFactor !== 1.0) {
          matArr[dstM] *= lodScaleFactor;
          matArr[dstM + 1] *= lodScaleFactor;
          matArr[dstM + 2] *= lodScaleFactor;
          matArr[dstM + 4] *= lodScaleFactor;
          matArr[dstM + 5] *= lodScaleFactor;
          matArr[dstM + 6] *= lodScaleFactor;
          matArr[dstM + 8] *= lodScaleFactor;
          matArr[dstM + 9] *= lodScaleFactor;
          matArr[dstM + 10] *= lodScaleFactor;
        }

        if (isTreeLod2) {
          this.treeLod2Counts[slot] = outIdx + 1;
        } else if (isTreeLod1) {
          this.treeLod1Counts[slot] = outIdx + 1;
        } else {
          this.primaryCounts[slot] = outIdx + 1;
        }
      }
    }

    let pending = false;
    for (let spIdx = 0; spIdx < SPECIES_LIST.length; spIdx++) {
      this.prevSpeciesSigs[spIdx] = this.speciesSigs[spIdx];
      const spDirty = this.speciesDirty[spIdx] !== 0;
      const baseSlot = spIdx * VARIANTS_PER_SPECIES;
      for (let v = 0; v < VARIANTS_PER_SPECIES; v++) {
        const i = baseSlot + v;
        if (spDirty) {
          const mesh = this.primaryMeshes[i];
          const count = this.primaryCounts[i];
          if (count === 0) {
            mesh.count = 0;
            mesh.visible = false;
            this.primaryDirty[i] = 0;
          } else {
            this.primaryDirty[i] = 1;
            pending = true;
          }
        } else if (this.primaryDirty[i] !== 0) {
          pending = true;
        }
      }
      if (spIdx < this.treeLod1Meshes.length) {
        if (spDirty) {
          const mesh = this.treeLod1Meshes[spIdx];
          const count = this.treeLod1Counts[spIdx];
          if (count === 0) {
            mesh.count = 0;
            mesh.visible = false;
            this.treeLod1Dirty[spIdx] = 0;
          } else {
            this.treeLod1Dirty[spIdx] = 1;
            pending = true;
          }
        } else if (this.treeLod1Dirty[spIdx] !== 0) {
          pending = true;
        }
      }
      if (spIdx < this.treeLod2Meshes.length) {
        if (spDirty) {
          const mesh = this.treeLod2Meshes[spIdx];
          const count = this.treeLod2Counts[spIdx];
          if (count === 0) {
            mesh.count = 0;
            mesh.visible = false;
            this.treeLod2Dirty[spIdx] = 0;
          } else {
            this.treeLod2Dirty[spIdx] = 1;
            pending = true;
          }
        } else if (this.treeLod2Dirty[spIdx] !== 0) {
          pending = true;
        }
      }
    }
    this.hasPendingUploads = pending;

    this.statsGroupsLod0 = groupsLod0;
    this.statsGroupsLod1 = groupsLod1;
    this.statsGroupsActive = groupsLod0 + groupsLod1;

    this.flushPendingUploads(budgetStartMs, 4);
  }

  private flushPendingUploads(
    budgetStartMs: number,
    maxUploadsPerFrame: number,
  ): void {
    let uploads = 0;
    let remainingDirty = false;

    // Prioritize tree LOD1 & primary trees first, then ground plants/rocks
    for (let i = 0; i < this.treeLod1Meshes.length; i++) {
      if (this.treeLod1Dirty[i] === 0) continue;
      if (
        uploads >= maxUploadsPerFrame ||
        (uploads >= 1 && performance.now() - budgetStartMs >= TIME_BUDGET_MS)
      ) {
        remainingDirty = true;
        break;
      }
      const mesh = this.treeLod1Meshes[i];
      const count = this.treeLod1Counts[i];
      mesh.count = count;
      mesh.visible = count > 0;
      if (count > 0) {
        uploadAttribute(mesh.instanceMatrix, count);
        if (mesh.instanceColor) {
          uploadAttribute(mesh.instanceColor, count);
        }
        // Counts actual InstancedMesh GPU buffer upload (needsUpdate = true)
        this.builtCellCounter++;
        uploads++;
      }
      this.treeLod1Dirty[i] = 0;
    }

    for (let i = 0; i < this.primaryMeshes.length; i++) {
      if (this.primaryDirty[i] === 0) continue;
      if (
        uploads >= maxUploadsPerFrame ||
        (uploads >= 1 && performance.now() - budgetStartMs >= TIME_BUDGET_MS)
      ) {
        remainingDirty = true;
        break;
      }
      const mesh = this.primaryMeshes[i];
      const count = this.primaryCounts[i];
      mesh.count = count;
      mesh.visible = count > 0;
      if (count > 0) {
        uploadAttribute(mesh.instanceMatrix, count);
        if (mesh.instanceColor) {
          uploadAttribute(mesh.instanceColor, count);
        }
        // Counts actual InstancedMesh GPU buffer upload (needsUpdate = true)
        this.builtCellCounter++;
        uploads++;
      }
      this.primaryDirty[i] = 0;
    }

    for (let i = 0; i < this.treeLod2Meshes.length; i++) {
      if (this.treeLod2Dirty[i] === 0) continue;
      if (
        uploads >= maxUploadsPerFrame ||
        (uploads >= 1 && performance.now() - budgetStartMs >= TIME_BUDGET_MS)
      ) {
        remainingDirty = true;
        break;
      }
      const mesh = this.treeLod2Meshes[i];
      const count = this.treeLod2Counts[i];
      mesh.count = count;
      mesh.visible = count > 0;
      if (count > 0) {
        uploadAttribute(mesh.instanceMatrix, count);
        if (mesh.instanceColor) {
          uploadAttribute(mesh.instanceColor, count);
        }
        this.builtCellCounter++;
        uploads++;
      }
      this.treeLod2Dirty[i] = 0;
    }

    if (!remainingDirty) {
      for (let i = 0; i < this.treeLod1Dirty.length; i++) {
        if (this.treeLod1Dirty[i] || this.treeLod2Dirty[i]) {
          remainingDirty = true;
          break;
        }
      }
    }
    this.hasPendingUploads = remainingDirty;

    let totalActive = 0;
    let activeMeshes = 0;
    for (let i = 0; i < this.allMeshes.length; i++) {
      const m = this.allMeshes[i];
      if (m.visible && m.count > 0) {
        totalActive += m.count;
        activeMeshes++;
      }
    }
    this.activeInstanceCount = totalActive;
    this.activeMeshCount = activeMeshes;
  }

  public dispose(): void {
    this.groupCache.clear();
    this.genQueue.length = 0;
    this.queuedSet.clear();
    this.visibleGroups.length = 0;
    this.activeCellList.length = 0;
    this.cellCache.clear();
    this.localCellsScratch.length = 0;

    for (let i = 0; i < this.allMeshes.length; i++) {
      this.scene.remove(this.allMeshes[i]);
      this.allMeshes[i].dispose();
    }
    this.allMeshes.length = 0;
    this.primaryMeshes.length = 0;
    this.treeLod1Meshes.length = 0;
    this.treeLod2Meshes.length = 0;

    for (let i = 0; i < this.geometries.length; i++) {
      this.geometries[i].dispose();
    }
    this.geometries.length = 0;

    this.treeMat.dispose();
    this.treeImpostorMat.dispose();
    this.smallPlantMat.dispose();
    this.rockMat.dispose();
    this.mushroomMat.dispose();
  }
}
