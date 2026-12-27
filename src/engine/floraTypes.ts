import * as THREE from 'three';
import { BiomeId, BiomeSample } from './biomes';

export type SpeciesId =
  | 'conifer'
  | 'broadleaf'
  | 'palm'
  | 'cactus'
  | 'shrub'
  | 'rock'
  | 'mushroom';

export type FloraCategory = 'tree' | 'small';

export interface TreeCollider {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  height: number;
  radius: number;
  isRock: boolean;
}

export interface FloraHarvestQuery {
  found: boolean;
  groupId: number;
  memberIdx: number;
  species: 'shrub' | 'mushroom';
  label: string;
  distance: number;
}

export interface FloraSpeciesMeta {
  label: string;
  category: 'Flora' | 'Mineral';
  scanDuration: number;
  scanReward: number;
  harvestDuration: number;
  harvestResource: 'fiber' | 'scrap';
  harvestResourceLabel: string;
  harvestYield: number;
}

export const FLORA_SPECIES_META: Record<SpeciesId, FloraSpeciesMeta> = {
  conifer: {
    label: 'Pinheiro',
    category: 'Flora',
    scanDuration: 1.15,
    scanReward: 45,
    harvestDuration: 1.5,
    harvestResource: 'fiber',
    harvestResourceLabel: 'Fibra',
    harvestYield: 2,
  },
  broadleaf: {
    label: 'Árvore Frondosa',
    category: 'Flora',
    scanDuration: 1.15,
    scanReward: 45,
    harvestDuration: 1.5,
    harvestResource: 'fiber',
    harvestResourceLabel: 'Fibra',
    harvestYield: 2,
  },
  palm: {
    label: 'Palmeira',
    category: 'Flora',
    scanDuration: 1.15,
    scanReward: 50,
    harvestDuration: 1.4,
    harvestResource: 'fiber',
    harvestResourceLabel: 'Fibra',
    harvestYield: 2,
  },
  cactus: {
    label: 'Cacto',
    category: 'Flora',
    scanDuration: 1.0,
    scanReward: 40,
    harvestDuration: 1.2,
    harvestResource: 'fiber',
    harvestResourceLabel: 'Fibra',
    harvestYield: 1,
  },
  shrub: {
    label: 'Arbusto',
    category: 'Flora',
    scanDuration: 0.9,
    scanReward: 25,
    harvestDuration: 0.9,
    harvestResource: 'fiber',
    harvestResourceLabel: 'Fibra',
    harvestYield: 1,
  },
  rock: {
    label: 'Rocha Mineral',
    category: 'Mineral',
    scanDuration: 1.0,
    scanReward: 35,
    harvestDuration: 1.35,
    harvestResource: 'scrap',
    harvestResourceLabel: 'Sucata',
    harvestYield: 2,
  },
  mushroom: {
    label: 'Cogumelo',
    category: 'Flora',
    scanDuration: 0.95,
    scanReward: 35,
    harvestDuration: 0.95,
    harvestResource: 'fiber',
    harvestResourceLabel: 'Fibra',
    harvestYield: 1,
  },
};

export interface FloraScanQuery {
  found: boolean;
  groupId: number;
  memberIdx: number;
  species: SpeciesId;
  label: string;
  category: 'Flora' | 'Mineral';
  distance: number;
  hitX: number;
  hitY: number;
  hitZ: number;
}

export interface SpeciesSpec {
  id: SpeciesId;
  category: FloraCategory;
  maxDist: number;
  minAboveSea: number;
  maxRawNorm: number;
}

export interface BiomeFloraEntry {
  species: SpeciesId;
  weight: number;
  minT?: number;
  maxRawNorm?: number;
}

export interface BiomeFloraProfile {
  density: number;
  foliageHex: number;
  entries: BiomeFloraEntry[];
}

export const SEED_FIXA = 0x4f7a9c2b;
export const VARIANTS_PER_SPECIES = 3;
export const GROUP_CACHE_LIMIT = 400;
export const TIME_BUDGET_MS = 2.0;
export const MAX_GROUP_MEMBERS = 256;
export const COS_8_DEG = Math.cos(THREE.MathUtils.degToRad(8));
export const COS_24_DEG = Math.cos(THREE.MathUtils.degToRad(24));
export const COS_32_DEG = Math.cos(THREE.MathUtils.degToRad(32));
export const MAX_ROCK_TILT_RAD = THREE.MathUtils.degToRad(12);

export const SPECIES_LIST: SpeciesSpec[] = [
  { id: 'conifer', category: 'tree', maxDist: 230, minAboveSea: 0.04, maxRawNorm: 0.72 },
  { id: 'broadleaf', category: 'tree', maxDist: 230, minAboveSea: 0.04, maxRawNorm: 0.48 },
  { id: 'palm', category: 'tree', maxDist: 230, minAboveSea: 0.0, maxRawNorm: 0.28 },
  { id: 'cactus', category: 'small', maxDist: 150, minAboveSea: 0.04, maxRawNorm: 0.46 },
  { id: 'shrub', category: 'small', maxDist: 150, minAboveSea: 0.04, maxRawNorm: 0.68 },
  { id: 'rock', category: 'small', maxDist: 150, minAboveSea: 0.02, maxRawNorm: 0.9 },
  { id: 'mushroom', category: 'small', maxDist: 150, minAboveSea: 0.04, maxRawNorm: 0.48 },
];

export const SPECIES_INDEX: Record<SpeciesId, number> = {
  conifer: 0,
  broadleaf: 1,
  palm: 2,
  cactus: 3,
  shrub: 4,
  rock: 5,
  mushroom: 6,
};

export interface GroupSpec {
  minCount: number;
  maxCount: number;
  areaPerMember: number;
  minDist: number;
  slopeLimitCos: number;
  lod0Dist: number;
  lod1Dist: number;
  lod2Dist?: number;
}

export const SPECIES_GROUP_SPEC: Record<SpeciesId, GroupSpec> = {
  conifer: {
    minCount: 40,
    maxCount: 80,
    areaPerMember: 22,
    minDist: 2.5,
    slopeLimitCos: COS_24_DEG,
    lod0Dist: 110,
    lod1Dist: 230,
    lod2Dist: 390,
  },
  broadleaf: {
    minCount: 40,
    maxCount: 80,
    areaPerMember: 22,
    minDist: 2.5,
    slopeLimitCos: COS_24_DEG,
    lod0Dist: 110,
    lod1Dist: 230,
    lod2Dist: 390,
  },
  palm: {
    minCount: 12,
    maxCount: 30,
    areaPerMember: 30,
    minDist: 3.5,
    slopeLimitCos: COS_24_DEG,
    lod0Dist: 110,
    lod1Dist: 230,
    lod2Dist: 370,
  },
  cactus: {
    minCount: 15,
    maxCount: 35,
    areaPerMember: 30,
    minDist: 3.0,
    slopeLimitCos: COS_24_DEG,
    lod0Dist: 70,
    lod1Dist: 150,
  },
  shrub: {
    minCount: 30,
    maxCount: 60,
    areaPerMember: 9,
    minDist: 1.4,
    slopeLimitCos: COS_32_DEG,
    lod0Dist: 70,
    lod1Dist: 150,
  },
  rock: {
    minCount: 12,
    maxCount: 30,
    areaPerMember: 14,
    minDist: 1.5,
    slopeLimitCos: COS_32_DEG,
    lod0Dist: 70,
    lod1Dist: 150,
  },
  mushroom: {
    minCount: 25,
    maxCount: 50,
    areaPerMember: 2.5,
    minDist: 0.35,
    slopeLimitCos: COS_32_DEG,
    lod0Dist: 70,
    lod1Dist: 150,
  },
};

export interface FloraStats {
  groupsActive: number;
  groupsLod0: number;
  groupsLod1: number;
  instancesDrawn: number;
  activeMeshes: number;
}

export interface FloraGroupRecord {
  id: number;
  cellIdx: number;
  faceIdx: number;
  u: number;
  v: number;
  cx: number;
  cy: number;
  cz: number;
  nx: number;
  ny: number;
  nz: number;
  speciesIdx: number;
  tintR: number;
  tintG: number;
  tintB: number;
  baseCount: number;
  baseRadius: number;
  radius: number;
  seed: number;
  maxAllowedNorm: number;
  lodState: -1 | 0 | 1 | 2 | 3;
  priorityScore: number;
}

export interface GeneratedGroup {
  count: number;
  matrices: Float32Array;
  colors: Float32Array;
  variants: Uint8Array;
  harvested: Uint8Array;
}

export interface VisibleGroupEntry {
  group: FloraGroupRecord;
  lod: 0 | 1 | 2;
  sortDist: number;
}

// Editable biome -> species table
export const BIOME_FLORA_TABLE: Record<BiomeId, BiomeFloraProfile> = {
  desert: {
    density: 0.5,
    foliageHex: 0x7f914e,
    entries: [
      { species: 'cactus', weight: 45 },
      { species: 'rock', weight: 35 },
      { species: 'shrub', weight: 20 },
    ],
  },
  grassland: {
    density: 0.8,
    foliageHex: 0x68ba45,
    entries: [
      { species: 'shrub', weight: 35 },
      { species: 'broadleaf', weight: 40 },
      { species: 'rock', weight: 10 },
      { species: 'mushroom', weight: 15 },
    ],
  },
  forest: {
    density: 1.3,
    foliageHex: 0x2da64b,
    entries: [
      { species: 'broadleaf', weight: 50 },
      { species: 'palm', weight: 10, minT: 0.7 },
      { species: 'shrub', weight: 20 },
      { species: 'mushroom', weight: 12 },
      { species: 'rock', weight: 8 },
    ],
  },
  taiga: {
    density: 1.0,
    foliageHex: 0x225235,
    entries: [
      { species: 'conifer', weight: 65 },
      { species: 'shrub', weight: 15 },
      { species: 'rock', weight: 10 },
      { species: 'mushroom', weight: 10 },
    ],
  },
  tundra: {
    density: 0.5,
    foliageHex: 0x7a8050,
    entries: [
      { species: 'shrub', weight: 40 },
      { species: 'rock', weight: 40 },
      { species: 'conifer', weight: 20 },
    ],
  },
  mountain: {
    density: 0.4,
    foliageHex: 0x29593e,
    entries: [
      { species: 'rock', weight: 75 },
      { species: 'conifer', weight: 25, maxRawNorm: 0.72 },
    ],
  },
  beach: {
    density: 0.15,
    foliageHex: 0x4aad43,
    entries: [{ species: 'palm', weight: 100, minT: 0.55 }],
  },
  plains: {
    density: 0.45,
    foliageHex: 0x92ad4c,
    entries: [
      { species: 'shrub', weight: 45 },
      { species: 'broadleaf', weight: 30 },
      { species: 'rock', weight: 25 },
    ],
  },
  meadow: {
    density: 0.85,
    foliageHex: 0x72c84e,
    entries: [
      { species: 'shrub', weight: 40 },
      { species: 'broadleaf', weight: 35 },
      { species: 'mushroom', weight: 18 },
      { species: 'rock', weight: 7 },
    ],
  },
  rocky: {
    density: 0.55,
    foliageHex: 0x62705a,
    entries: [
      { species: 'rock', weight: 80 },
      { species: 'shrub', weight: 20 },
    ],
  },
  ravine: {
    density: 0.35,
    foliageHex: 0x4b5c49,
    entries: [
      { species: 'rock', weight: 85 },
      { species: 'shrub', weight: 15 },
    ],
  },
  cave: {
    density: 0.3,
    foliageHex: 0x4e5566,
    entries: [
      { species: 'rock', weight: 65 },
      { species: 'mushroom', weight: 35 },
    ],
  },
  river: {
    density: 0,
    foliageHex: 0x199eb4,
    entries: [],
  },
  ocean: {
    density: 0,
    foliageHex: 0x4a7c59,
    entries: [],
  },
  ice: {
    density: 0.42,
    foliageHex: 0x2f5348,
    entries: [
      { species: 'conifer', weight: 58, maxRawNorm: 0.72 },
      { species: 'rock', weight: 28 },
      { species: 'shrub', weight: 14, maxRawNorm: 0.65 },
    ],
  },
};

export const MAX_BIOME_DENSITY = 1.3;

// Pre-allocated scratch helpers (Zero GC during update/streaming/queries)
export const _shipDir = new THREE.Vector3();
export const _candDir = new THREE.Vector3();
export const _candNormal = new THREE.Vector3();
export const _memDir = new THREE.Vector3();
export const _memNormal = new THREE.Vector3();
export const _memRadial = new THREE.Vector3();
export const _meshPt = new THREE.Vector3();
export const _camPos = new THREE.Vector3();
export const _camDir = new THREE.Vector3();
export const _camForward = new THREE.Vector3();
export const _velDir = new THREE.Vector3();
export const _trajDir = new THREE.Vector3();
export const _toGroup = new THREE.Vector3();
export const _instPos = new THREE.Vector3();
export const _instUp = new THREE.Vector3();
export const _instScale = new THREE.Vector3();
export const _instQuat = new THREE.Quaternion();
export const _alignQuat = new THREE.Quaternion();
export const _yawQuat = new THREE.Quaternion();
export const _tiltQuat = new THREE.Quaternion();
export const _tiltAxis = new THREE.Vector3();
export const _unitY = new THREE.Vector3(0, 1, 0);
export const _instMatrix = new THREE.Matrix4();
export const _instColor = new THREE.Color();
export const _baseTintColor = new THREE.Color();
export const _partColor = new THREE.Color();
export const _cullCamera = new THREE.PerspectiveCamera();
export const _projScreenMatrix = new THREE.Matrix4();
export const _frustum = new THREE.Frustum();
export const _groupSphere = new THREE.Sphere();
export const _biomeSample: BiomeSample = { biome: 'ocean', T: 0.5, M: 0.5 };
export const _eligibleWeights = new Float32Array(10);
export const _eligibleIndices = new Int32Array(10);
export const _eligibleMaxNorm = new Float32Array(10);

// Pre-allocated temporary buffers for lazy group generation (Zero GC)
export const _genMat = new Float32Array(MAX_GROUP_MEMBERS * 16);
export const _genCol = new Float32Array(MAX_GROUP_MEMBERS * 3);
export const _genVar = new Uint8Array(MAX_GROUP_MEMBERS);
export const _genRank = new Float32Array(MAX_GROUP_MEMBERS);
export const _genOrder = new Int32Array(MAX_GROUP_MEMBERS);
export const _placedX = new Float32Array(MAX_GROUP_MEMBERS);
export const _placedY = new Float32Array(MAX_GROUP_MEMBERS);
export const _gridHead = new Int32Array(1024);
export const _gridNext = new Int32Array(MAX_GROUP_MEMBERS);

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashCell(face: number, i: number, j: number, seed: number): number {
  let h = seed ^ Math.imul(face + 1, 0x9e3779b1);
  h = Math.imul(h ^ (i + 0x85ebca6b), 0xc2b2ae35);
  h = Math.imul(h ^ (j + 0x27d4eb2f), 0x165667b1);
  return (h ^ (h >>> 15)) >>> 0;
}

export function hashGroupSeed(groupId: number, seed: number): number {
  let h = seed ^ Math.imul(groupId + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export function uploadAttribute(
  attr: THREE.InstancedBufferAttribute,
  count: number,
): void {
  const ext = attr as THREE.InstancedBufferAttribute & {
    addUpdateRange?: (start: number, count: number) => void;
    clearUpdateRanges?: () => void;
  };
  if (typeof ext.addUpdateRange === 'function') {
    ext.clearUpdateRanges?.();
    ext.addUpdateRange(0, count * attr.itemSize);
  }
  attr.needsUpdate = true;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

