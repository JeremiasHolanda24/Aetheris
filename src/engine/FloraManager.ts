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
  FloraGroupRecord,
  FloraHarvestQuery,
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
  createFloraMaterial,
} from './floraMeshes';
import { generateFloraGroupData } from './floraGeneration';

export type { FloraHarvestQuery, FloraStats, TreeCollider };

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
  private readonly uSmallFadeStart = { value: 150 * 0.82 };
  private readonly uSmallFadeEnd = { value: 150 };
  private readonly uSnowParams = { value: new THREE.Vector2(360, 1 / 28) };

  private readonly treeMat: THREE.MeshLambertMaterial;
  private readonly smallPlantMat: THREE.MeshLambertMaterial;
  private readonly rockMat: THREE.MeshLambertMaterial;
  private readonly mushroomMat: THREE.MeshLambertMaterial;

  // Primary meshes [speciesIdx * 3 + variantIdx] (trees here are LOD0 shadow-eligible)
  private readonly primaryMeshes: THREE.InstancedMesh[] = [];
  private readonly primaryCapacities: number[] = [];
  private readonly primaryCounts = new Int32Array(
    SPECIES_LIST.length * VARIANTS_PER_SPECIES,
  );

  // Simplified merged opaque LOD1/LOD2 meshes per tree species [0..2]
  private readonly treeLod1Meshes: THREE.InstancedMesh[] = [];
  private readonly treeLod1Capacities: number[] = [];
  private readonly treeLod1Counts = new Int32Array(3);

  private readonly allMeshes: THREE.InstancedMesh[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly meshHeights: number[] = [];
  private readonly speciesMaxHeights = new Float32Array(SPECIES_LIST.length);

  // Cube-sphere cell grid & group registry (at most 1 group per cell, built incrementally under 2ms budget)
  private cachedPlanetSig = '';
  private cachedPlanetRadius = -1;
  private cellGridN = 0;
  private cellCount = 0;
  private cellCenters = new Float32Array(0);
  private cellAngRadii = new Float32Array(0);
  private cellGroups: (FloraGroupRecord | null)[] = [];
  private registryCellCursor = 0;
  private registryReady = false;
  private registryBuildMaxR = 24;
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
      }

      if (spec.category === 'tree') {
        const lodGeo = buildSimpleTreeLodGeometry(
          spec.id as 'conifer' | 'broadleaf' | 'palm',
        );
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
    this.genQueue.length = 0;
    this.queuedSet.clear();
    this.visibleGroups.length = 0;
    this.activeCellList.length = 0;
    this.registryInvalidated = true;
    this.registryReady = false;
    this.registryCellCursor = 0;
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

  private stepGroupRegistry(
    planetManager: PlanetTerrainManager,
    planet: PlanetParams,
    userDensityFactor: number,
    budgetStartMs: number,
  ): boolean {
    const sig = `${planet.planetRadius}|${planet.noiseScale}|${planet.maxHeight}|${planet.seaLevel}`;
    if (this.registryInvalidated || sig !== this.cachedPlanetSig) {
      this.cachedPlanetSig = sig;
      this.cachedPlanetRadius = planet.planetRadius;
      this.registryInvalidated = false;

      const n = Math.max(8, Math.round((planet.planetRadius * (Math.PI * 0.5)) / 32));
      this.cellGridN = n;
      this.cellCount = 6 * n * n;
      this.cellCenters = new Float32Array(this.cellCount * 3);
      this.cellAngRadii = new Float32Array(this.cellCount);
      this.cellGroups = new Array<FloraGroupRecord | null>(this.cellCount).fill(null);
      this.registryCellCursor = 0;
      this.registryReady = false;
      this.registryBuildMaxR = 24;
      this.registryDensitySqrt = Math.sqrt(Math.max(0.05, userDensityFactor));
      this.lastUserDensity = userDensityFactor;
      this.groupCache.clear();
      this.genQueue.length = 0;
      this.queuedSet.clear();
      this.visibleGroups.length = 0;
      this.lastFillSignature = 0;
    }

    if (this.registryReady) {
      return false;
    }

    const n = this.cellGridN;
    const perFace = n * n;
    const step = 2 / n;
    const safeMaxH = Math.max(planet.maxHeight, 0.001);
    const densitySqrt = this.registryDensitySqrt;
    let processed = 0;

    while (this.registryCellCursor < this.cellCount) {
      const cellIdx = this.registryCellCursor;
      const f = Math.floor(cellIdx / perFace);
      const rem = cellIdx - f * perFace;
      const j = Math.floor(rem / n);
      const i = rem - j * n;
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

      this.cellCenters[cellIdx * 3] = cx;
      this.cellCenters[cellIdx * 3 + 1] = cy;
      this.cellCenters[cellIdx * 3 + 2] = cz;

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
      this.cellAngRadii[cellIdx] = maxAng;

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
              if (radius > this.registryBuildMaxR) {
                this.registryBuildMaxR = radius;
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

              this.cellGroups[cellIdx] = {
                id: cellIdx,
                cellIdx,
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

      this.registryCellCursor++;
      processed++;
      if (processed >= 1 && performance.now() - budgetStartMs >= TIME_BUDGET_MS) {
        break;
      }
    }

    if (this.registryCellCursor >= this.cellCount) {
      this.registryReady = true;
      this.maxGroupRadius = this.registryBuildMaxR;
    }
    return processed > 0;
  }

  private setCachedGroup(groupId: number, data: GeneratedGroup): void {
    if (this.groupCache.has(groupId)) {
      this.groupCache.delete(groupId);
    }
    this.groupCache.set(groupId, data);
    while (this.groupCache.size > GROUP_CACHE_LIMIT) {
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
    if (this.cellCount === 0 || this.cachedPlanetRadius <= 0 || this.forceDisabled) {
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

  public queryTrees(
    pos: THREE.Vector3,
    out: TreeCollider[],
    maxDist = 60,
  ): number {
    if (this.cellCount === 0 || this.cachedPlanetRadius <= 0) return 0;

    let count = 0;
    for (let g = 0; g < this.visibleGroups.length; g++) {
      const entry = this.visibleGroups[g];
      if (entry.lod !== 0) continue;

      const group = entry.group;
      if (SPECIES_LIST[group.speciesIdx].category !== 'tree') continue;

      const maxReach = maxDist + group.radius;
      const gdx = group.cx - pos.x;
      const gdy = group.cy - pos.y;
      const gdz = group.cz - pos.z;
      if (gdx * gdx + gdy * gdy + gdz * gdz > maxReach * maxReach) continue;

      const gen = this.groupCache.get(group.id);
      if (!gen) continue;

      const mat = gen.matrices;
      const vars = gen.variants;
      const spBase = group.speciesIdx * VARIANTS_PER_SPECIES;

      for (let m = 0; m < gen.count; m++) {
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
        const height = this.meshHeights[spBase + vars[m]] * scale;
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
        } else {
          out.push({
            x: px,
            y: py,
            z: pz,
            nx: rnx,
            ny: rny,
            nz: rnz,
            height,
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
    const registryStepped = this.stepGroupRegistry(
      planetManager,
      planet,
      userDensityFactor,
      tFrameStart,
    );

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
      for (let i = 0; i < this.cellGroups.length; i++) {
        const g = this.cellGroups[i];
        if (g) {
          g.radius = g.baseRadius * densitySqrt;
          g.lodState = -1;
          if (g.radius > this.maxGroupRadius) {
            this.maxGroupRadius = g.radius;
          }
        }
      }
      this.groupCache.clear();
      this.genQueue.length = 0;
      this.queuedSet.clear();
      this.lastFillSignature = 0;
      this.timeSinceFill = 99;
      this.prewarmCompletedForSpot = false;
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
      this.timeSinceFill >= 0.15 ||
      movedDistSq > 144 ||
      camRotated;

    let generatedThisFrame = 0;

    if (shouldEvaluate) {
      this.evaluateVisibleGroups(
        shipPos,
        planet,
        effectiveViewRatio,
        hasFrustum,
        lowDetailMode,
        speed,
        fadeFloorScale,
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
    if (this.cellCount === 0 || performance.now() - budgetStartMs >= 1.5) return;
    if (
      this.prewarmCompletedForSpot &&
      targetDir.dot(this.lastPrewarmDir) > 0.996
    ) {
      return;
    }

    const baseAngle = 175 / Math.max(planet.planetRadius, 1);
    const centers = this.cellCenters;
    const angRadii = this.cellAngRadii;
    let builtAny = false;
    let uncachedRemaining = false;

    for (let cellIdx = 0; cellIdx < this.cellCount; cellIdx++) {
      const group = this.cellGroups[cellIdx];
      if (!group) continue;
      if (this.groupCache.has(group.id)) continue;

      const maxAng = baseAngle + angRadii[cellIdx];
      if (maxAng < Math.PI) {
        const dot =
          centers[cellIdx * 3] * targetDir.x +
          centers[cellIdx * 3 + 1] * targetDir.y +
          centers[cellIdx * 3 + 2] * targetDir.z;
        if (dot <= Math.cos(maxAng)) continue;
      }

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
    planet: PlanetParams,
    viewRatio: number,
    hasFrustum: boolean,
    lowDetailMode: boolean,
    shipSpeed: number,
    fadeFloorScale: number,
  ): void {
    this.visibleGroups.length = 0;
    this.activeCellList.length = 0;

    const maxTreeDist = Math.max(120 * fadeFloorScale, 230 * viewRatio);
    const maxSearchDist = maxTreeDist + Math.max(24, this.maxGroupRadius);
    const baseAngle = maxSearchDist / Math.max(planet.planetRadius, 1);

    const camLen = _camPos.length();
    const horizonR = Math.max(
      1,
      planet.planetRadius + Math.min(0, planet.seaLevel * planet.maxHeight) - 4,
    );
    const camHorizonAngle = Math.acos(
      THREE.MathUtils.clamp(horizonR / Math.max(camLen, horizonR), -1, 1),
    );

    const centers = this.cellCenters;
    const angRadii = this.cellAngRadii;
    const skipShortHorizonCells = shipSpeed > 25;
    let newlyQueued = false;

    for (let cellIdx = 0; cellIdx < this.cellCount; cellIdx++) {
      const maxAng = baseAngle + angRadii[cellIdx];
      if (maxAng < Math.PI) {
        const dot =
          centers[cellIdx * 3] * _shipDir.x +
          centers[cellIdx * 3 + 1] * _shipDir.y +
          centers[cellIdx * 3 + 2] * _shipDir.z;
        if (dot <= Math.cos(maxAng)) continue;
      }

      this.activeCellList.push(cellIdx);
      const group = this.cellGroups[cellIdx];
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
      let nextLod: 0 | 1 | 2;

      if (lowDetailMode && isTree) {
        nextLod = edgeDist <= t1 ? 1 : 2;
      } else if (group.lodState === -1) {
        if (edgeDist <= t0) nextLod = 0;
        else if (edgeDist <= t1) nextLod = 1;
        else nextLod = 2;
      } else if (group.lodState === 0) {
        if (edgeDist > t0 * 1.08) {
          nextLod = edgeDist <= t1 * 1.08 ? 1 : 2;
        } else {
          nextLod = 0;
        }
      } else if (group.lodState === 1) {
        if (edgeDist < t0 * 0.92) nextLod = 0;
        else if (edgeDist > t1 * 1.08) nextLod = 2;
        else nextLod = 1;
      } else {
        if (edgeDist < t0 * 0.92) nextLod = 0;
        else if (edgeDist < t1 * 0.92) nextLod = 1;
        else nextLod = 2;
      }
      group.lodState = nextLod;
      if (nextLod === 2) continue;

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

      const isTreeLod1 =
        SPECIES_LIST[spIdx].category === 'tree' && entry.lod === 1;
      const baseSlot = spIdx * VARIANTS_PER_SPECIES;

      const rawDraw =
        qualityDensityRatio >= 0.999
          ? gen.count
          : Math.min(gen.count, Math.max(1, Math.ceil(gen.count * qualityDensityRatio)));
      const drawCount =
        entry.lod === 1
          ? Math.min(gen.count, Math.max(1, Math.ceil(rawDraw * 0.35)))
          : rawDraw;
      const applyLodScale = entry.lod === 1;

      const srcMats = gen.matrices;
      const srcCols = gen.colors;
      const srcVars = gen.variants;
      const srcHarvested = gen.harvested;

      for (let m = 0; m < drawCount; m++) {
        if (srcHarvested[m] !== 0) continue;
        const slot = isTreeLod1 ? spIdx : baseSlot + srcVars[m];
        const mesh = isTreeLod1
          ? this.treeLod1Meshes[slot]
          : this.primaryMeshes[slot];
        const cap = isTreeLod1
          ? this.treeLod1Capacities[slot]
          : this.primaryCapacities[slot];
        const outIdx = isTreeLod1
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

        if (!cleared && applyLodScale) {
          matArr[dstM] *= 1.25;
          matArr[dstM + 1] *= 1.25;
          matArr[dstM + 2] *= 1.25;
          matArr[dstM + 4] *= 1.25;
          matArr[dstM + 5] *= 1.25;
          matArr[dstM + 6] *= 1.25;
          matArr[dstM + 8] *= 1.25;
          matArr[dstM + 9] *= 1.25;
          matArr[dstM + 10] *= 1.25;
        }

        if (isTreeLod1) {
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

    if (!remainingDirty) {
      for (let i = 0; i < this.treeLod1Dirty.length; i++) {
        if (this.treeLod1Dirty[i]) {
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
    this.cellGroups.length = 0;

    for (let i = 0; i < this.allMeshes.length; i++) {
      this.scene.remove(this.allMeshes[i]);
      this.allMeshes[i].dispose();
    }
    this.allMeshes.length = 0;
    this.primaryMeshes.length = 0;
    this.treeLod1Meshes.length = 0;

    for (let i = 0; i < this.geometries.length; i++) {
      this.geometries[i].dispose();
    }
    this.geometries.length = 0;

    this.treeMat.dispose();
    this.smallPlantMat.dispose();
    this.rockMat.dispose();
    this.mushroomMat.dispose();
  }
}
