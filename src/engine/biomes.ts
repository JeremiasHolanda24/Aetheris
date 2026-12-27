import * as THREE from 'three';
import { sampleTerrainFeatures, simplex3, TerrainFeatureSample } from './terrainMath';

export type BiomeId =
  | 'ocean'
  | 'river'
  | 'beach'
  | 'desert'
  | 'plains'
  | 'meadow'
  | 'grassland'
  | 'forest'
  | 'tundra'
  | 'taiga'
  | 'rocky'
  | 'ravine'
  | 'cave'
  | 'mountain'
  | 'ice';

export interface BiomeSample {
  biome: BiomeId;
  T: number;
  M: number;
}

// Harmonious biome color table
export const BIOME_ROCK_HEX = 0x6c625a;

const COLOR_OCEAN_DEEP = new THREE.Color(0x072459);
const COLOR_OCEAN_SHALLOW = new THREE.Color(0x1fb3b8);
const COLOR_RIVER_WATER = new THREE.Color(0x199eb4);
const COLOR_RIVER_BANK = new THREE.Color(0x4b7f52);
const COLOR_BEACH = new THREE.Color(0xe6cfa0);
const COLOR_TUNDRA = new THREE.Color(0x7d8a72);
const COLOR_TAIGA = new THREE.Color(0x26543a);
const COLOR_DESERT = new THREE.Color(0xd69f62);
const COLOR_PLAINS = new THREE.Color(0x9ab059);
const COLOR_MEADOW = new THREE.Color(0x73c652);
const COLOR_JUNGLE = new THREE.Color(0x1a7846);
const COLOR_GRASSLAND = new THREE.Color(0x6da843);
const COLOR_ROCK = new THREE.Color(BIOME_ROCK_HEX);
const COLOR_ROCKY = new THREE.Color(0x7b726a);
const COLOR_RAVINE = new THREE.Color(0x3a322e);
const COLOR_CAVE = new THREE.Color(0x171b22);
const COLOR_SNOW = new THREE.Color(0xf2f6fb);
const COLOR_POLAR_ICE = new THREE.Color(0xe4effb);
const COLOR_POLAR_SEA_ICE = new THREE.Color(0xd4e8fb);

// Pre-allocated scratch helpers (Zero GC per vertex/telemetry call)
const _coldRow = new THREE.Color();
const _hotRow = new THREE.Color();
const _landColor = new THREE.Color();
const _oceanColor = new THREE.Color();
const _biomeSample: BiomeSample = { biome: 'ocean', T: 0.5, M: 0.5 };
const _featureSample: TerrainFeatureSample = {
  riverMask: 0,
  ravineMask: 0,
  caveMask: 0,
};

const BIOME_NAMES: Record<BiomeId, string> = {
  ocean: 'Mar / Oceano',
  river: 'Rio',
  beach: 'Praia',
  desert: 'Deserto',
  plains: 'Planície',
  meadow: 'Prados',
  grassland: 'Pradaria',
  forest: 'Floresta/Selva',
  tundra: 'Tundra',
  taiga: 'Taiga',
  rocky: 'Rochoso',
  ravine: 'Ravina',
  cave: 'Caverna',
  mountain: 'Montanha',
  ice: 'Neve/Gelo',
};

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function computeTemperature(
  nx: number,
  ny: number,
  nz: number,
  rawHeightNorm: number,
): number {
  const base = 1 - Math.pow(Math.abs(ny), 1.4);
  const variation = simplex3(nx * 2.5 + 31, ny * 2.5, nz * 2.5) * 0.12;
  const elevationCool = Math.max(0, rawHeightNorm) * 0.35;
  return THREE.MathUtils.clamp(base + variation - elevationCool, 0, 1);
}

function computeMoisture(nx: number, ny: number, nz: number): number {
  const oct1 = simplex3(nx * 3 + 73.1, ny * 3 - 41.7, nz * 3 + 19.3);
  const oct2 = simplex3(nx * 6 + 73.1, ny * 6 - 41.7, nz * 6 + 19.3) * 0.5;
  const combined = (oct1 + oct2) / 1.5;
  return THREE.MathUtils.clamp(combined * 0.65 + 0.5, 0, 1);
}

/**
 * Pure, zero-allocation biome classifier filling temperature `T`, moisture `M`, and `biome`.
 * `rawHeightNorm` is unclipped `h / maxHeight` in [-1, 1].
 */
export function sampleBiome(
  nx: number,
  ny: number,
  nz: number,
  rawHeightNorm: number,
  seaLevel: number,
  out: BiomeSample,
  noiseScale = 0.045,
): BiomeSample {
  const temperature = computeTemperature(nx, ny, nz, rawHeightNorm);
  const moisture = computeMoisture(nx, ny, nz);
  sampleTerrainFeatures(
    nx,
    ny,
    nz,
    noiseScale,
    rawHeightNorm,
    seaLevel,
    _featureSample,
  );
  out.T = temperature;
  out.M = moisture;

  if (temperature < 0.15) {
    out.biome = 'ice';
  } else if (_featureSample.caveMask >= 0.45) {
    out.biome = 'cave';
  } else if (_featureSample.ravineMask >= 0.48) {
    out.biome = 'ravine';
  } else if (_featureSample.riverMask >= 0.45 && rawHeightNorm > seaLevel - 0.06) {
    out.biome = 'river';
  } else if (rawHeightNorm <= seaLevel) {
    out.biome = 'ocean';
  } else if (rawHeightNorm < seaLevel + 0.05) {
    out.biome = 'beach';
  } else if (rawHeightNorm >= THREE.MathUtils.lerp(0.55, 0.95, temperature)) {
    out.biome = 'ice';
  } else if (rawHeightNorm >= 0.5) {
    out.biome = 'mountain';
  } else if (rawHeightNorm >= 0.34 && moisture < 0.46) {
    out.biome = 'rocky';
  } else if (
    temperature >= 0.38 &&
    temperature <= 0.72 &&
    moisture >= 0.52 &&
    moisture <= 0.78 &&
    rawHeightNorm < 0.32
  ) {
    out.biome = 'meadow';
  } else if (
    temperature >= 0.36 &&
    temperature <= 0.74 &&
    moisture >= 0.24 &&
    moisture < 0.46 &&
    rawHeightNorm < 0.28
  ) {
    out.biome = 'plains';
  } else if (
    temperature >= 0.35 &&
    temperature <= 0.65 &&
    moisture >= 0.35 &&
    moisture <= 0.65
  ) {
    out.biome = 'grassland';
  } else if (temperature < 0.5) {
    out.biome = moisture < 0.5 ? 'tundra' : 'taiga';
  } else {
    out.biome = moisture < 0.5 ? 'desert' : 'forest';
  }

  return out;
}

/**
 * Pure, zero-allocation biome color lookup for a unit sphere direction (nx, ny, nz).
 * Uses generous smoothstep transitions across coastline, climate biomes, rock, and snow/ice
 * with zero hard step cuts.
 * `rawHeightNorm` is unclipped `h / maxHeight` in [-1, 1].
 */
export function getBiomeColor(
  nx: number,
  ny: number,
  nz: number,
  rawHeightNorm: number,
  seaLevel: number,
  out: THREE.Color,
  outSample?: BiomeSample,
  includeSnowAndIce = true,
): THREE.Color {
  const sample = outSample ?? _biomeSample;
  sampleBiome(nx, ny, nz, rawHeightNorm, seaLevel, sample);
  const temperature = sample.T;
  const moisture = sample.M;

  // Continuous ocean gradient + smooth polar sea ice blend
  const depthNorm = smoothstep(seaLevel + 0.03, seaLevel - 0.52, rawHeightNorm);
  _oceanColor.lerpColors(COLOR_OCEAN_SHALLOW, COLOR_OCEAN_DEEP, depthNorm);
  const polarIceT = smoothstep(0.26, 0.03, temperature);
  if (includeSnowAndIce && polarIceT > 0) {
    _oceanColor.lerp(COLOR_POLAR_SEA_ICE, polarIceT);
  }

  // Continuous bilinear climate blend in (temperature, moisture)
  _coldRow.lerpColors(COLOR_TUNDRA, COLOR_TAIGA, moisture);
  _hotRow.lerpColors(COLOR_DESERT, COLOR_JUNGLE, moisture);
  _landColor.lerpColors(_coldRow, _hotRow, temperature);

  // Wide temperate grassland, sunlit plains, and lush meadow pull
  const tCenter =
    smoothstep(0.24, 0.44, temperature) *
    (1 - smoothstep(0.56, 0.76, temperature));
  const mCenter =
    smoothstep(0.24, 0.44, moisture) *
    (1 - smoothstep(0.56, 0.76, moisture));
  const grassWeight = tCenter * mCenter;
  if (grassWeight > 0) {
    _landColor.lerp(COLOR_GRASSLAND, grassWeight * 0.9);
  }

  const plainsWeight =
    smoothstep(0.32, 0.52, temperature) *
    (1 - smoothstep(0.66, 0.86, temperature)) *
    smoothstep(0.18, 0.32, moisture) *
    (1 - smoothstep(0.42, 0.58, moisture)) *
    (1 - smoothstep(0.20, 0.40, rawHeightNorm));
  if (plainsWeight > 0) {
    _landColor.lerp(COLOR_PLAINS, plainsWeight * 0.75);
  }

  const meadowWeight =
    smoothstep(0.34, 0.50, temperature) *
    (1 - smoothstep(0.64, 0.84, temperature)) *
    smoothstep(0.48, 0.64, moisture) *
    (1 - smoothstep(0.74, 0.90, moisture)) *
    (1 - smoothstep(0.22, 0.42, rawHeightNorm));
  if (meadowWeight > 0) {
    _landColor.lerp(COLOR_MEADOW, meadowWeight * 0.82);
  }

  // Generous coastal beach blend (no abrupt cutoff at seaLevel)
  const beachFactor =
    1 - smoothstep(seaLevel - 0.025, seaLevel + 0.14, rawHeightNorm);
  if (beachFactor > 0) {
    _landColor.lerp(COLOR_BEACH, beachFactor);
  }

  // Rocky highlands and high-altitude mountains
  const rockyPatch =
    smoothstep(0.26, 0.44, rawHeightNorm) * (1 - smoothstep(0.36, 0.56, moisture));
  if (rockyPatch > 0) {
    _landColor.lerp(COLOR_ROCKY, rockyPatch * 0.85);
  }

  const rockT = smoothstep(0.36, 0.72, rawHeightNorm);
  if (rockT > 0) {
    _landColor.lerp(COLOR_ROCK, rockT);
  }

  // Rivers, ravines, and cave grottos (computed in sampleBiome into _featureSample)
  if (_featureSample.riverMask > 0.001) {
    const bankT = smoothstep(0.08, 0.36, _featureSample.riverMask);
    _landColor.lerp(COLOR_RIVER_BANK, bankT * 0.58);
    const waterT = smoothstep(0.32, 0.68, _featureSample.riverMask);
    _landColor.lerp(COLOR_RIVER_WATER, waterT * 0.92);
  }
  if (_featureSample.ravineMask > 0.001) {
    const ravT = smoothstep(0.18, 0.72, _featureSample.ravineMask);
    _landColor.lerp(COLOR_RAVINE, ravT * 0.88);
  }
  if (_featureSample.caveMask > 0.001) {
    const caveT = smoothstep(0.15, 0.65, _featureSample.caveMask);
    _landColor.lerp(COLOR_CAVE, caveT * 0.94);
  }

  if (includeSnowAndIce) {
    // Generous elevation snow line (lower in colder climates)
    const snowLine = THREE.MathUtils.lerp(0.48, 0.90, temperature);
    const snowT =
      smoothstep(snowLine - 0.16, snowLine + 0.18, rawHeightNorm) *
      (1 - _featureSample.caveMask * 0.85);
    if (snowT > 0) {
      _landColor.lerp(COLOR_SNOW, snowT);
    }

    // Smooth polar ice cap
    if (polarIceT > 0) {
      _landColor.lerp(COLOR_POLAR_ICE, polarIceT);
    }
  }

  // Smooth coastline blend between ocean and land
  const coastT = smoothstep(seaLevel - 0.035, seaLevel + 0.035, rawHeightNorm);
  out.lerpColors(_oceanColor, _landColor, coastT);

  // Fine-scale internal micro-variation so surfaces never look flat
  const micro = 1 + simplex3(nx * 40, ny * 40, nz * 40) * 0.06;
  out.multiplyScalar(micro);
  return out;
}

/**
 * Pure, zero-allocation Portuguese biome name matching `getBiomeColor`.
 */
export function getBiomeName(
  nx: number,
  ny: number,
  nz: number,
  rawHeightNorm: number,
  seaLevel: number,
): string {
  sampleBiome(nx, ny, nz, rawHeightNorm, seaLevel, _biomeSample);
  return BIOME_NAMES[_biomeSample.biome];
}

/**
 * Continuous [0, 1] procedural grass coverage mask from temperature T, moisture M,
 * normalized height, and seaLevel.
 */
export function getGrassCoverage(
  T: number,
  M: number,
  rawHeightNorm: number,
  seaLevel: number,
): number {
  const landMask = smoothstep(seaLevel + 0.04, seaLevel + 0.12, rawHeightNorm);
  return (
    landMask *
    smoothstep(0.3, 0.55, M) *
    smoothstep(0.12, 0.3, T) *
    (1 - smoothstep(0.45, 0.7, rawHeightNorm))
  );
}
