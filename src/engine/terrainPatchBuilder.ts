import * as THREE from 'three';
import { BiomeSample, getBiomeColor, getGrassCoverage } from './biomes';
import { getPlanetTerrainHeight, spherifyCubePoint } from './terrainMath';

export interface CubeFaceBasis {
  normal: [number, number, number];
  uAxis: [number, number, number];
  vAxis: [number, number, number];
}

// All 6 faces satisfy cross(uAxis, vAxis) === normal for consistent outward FrontSide winding
export const CUBE_FACES: CubeFaceBasis[] = [
  { normal: [0, 1, 0], uAxis: [1, 0, 0], vAxis: [0, 0, -1] },  // +Y
  { normal: [0, -1, 0], uAxis: [1, 0, 0], vAxis: [0, 0, 1] },  // -Y
  { normal: [1, 0, 0], uAxis: [0, 0, -1], vAxis: [0, 1, 0] },  // +X
  { normal: [-1, 0, 0], uAxis: [0, 0, 1], vAxis: [0, 1, 0] },  // -X
  { normal: [0, 0, 1], uAxis: [1, 0, 0], vAxis: [0, 1, 0] },   // +Z
  { normal: [0, 0, -1], uAxis: [-1, 0, 0], vAxis: [0, 1, 0] }, // -Z
];

export const PATCH_SEGMENTS = 16;
export const PATCH_RING_VERTS = PATCH_SEGMENTS + 1;
export const PATCH_SURFACE_VC = PATCH_RING_VERTS * PATCH_RING_VERTS;
export const PATCH_SKIRT_VC = 4 * PATCH_RING_VERTS;
export const PATCH_VC = PATCH_SURFACE_VC + PATCH_SKIRT_VC;
export const PATCH_SURFACE_INDICES = PATCH_SEGMENTS * PATCH_SEGMENTS * 6;
export const PATCH_SKIRT_INDICES = 4 * PATCH_SEGMENTS * 6;
export const PATCH_TOTAL_INDICES = PATCH_SURFACE_INDICES + PATCH_SKIRT_INDICES;
export const ORBITAL_SEGMENTS = 32;

/**
 * Selects an adaptive cube-sphere quadtree max depth so ground triangles stay
 * crisp from compact planets (100 m) up to multi-kilometre worlds (5,000+ m).
 */
export function getQuadtreeMaxDepth(planetRadius: number): number {
  if (planetRadius <= 450) return 3;
  if (planetRadius <= 1000) return 4;
  if (planetRadius <= 2200) return 5;
  if (planetRadius <= 4400) return 6;
  return 7;
}

/**
 * Fills shared UVs and outward-wound FrontSide triangle indices for a patch
 * consisting of a (PATCH_SEGMENTS x PATCH_SEGMENTS) surface grid followed by
 * four downward skirt strips (top, bottom, left, right) that hide LOD seams.
 */
export function fillSharedPatchUvsAndIndices(
  uvs: Float32Array,
  indices: Uint16Array,
): void {
  const rv = PATCH_RING_VERTS;
  let vi = 0;
  for (let y = 0; y <= PATCH_SEGMENTS; y++) {
    for (let x = 0; x <= PATCH_SEGMENTS; x++) {
      uvs[vi * 2] = x / PATCH_SEGMENTS;
      uvs[vi * 2 + 1] = y / PATCH_SEGMENTS;
      vi++;
    }
  }

  // Skirt UVs mirror their corresponding rim vertex
  const topBase = PATCH_SURFACE_VC;
  const bottomBase = topBase + rv;
  const leftBase = bottomBase + rv;
  const rightBase = leftBase + rv;
  for (let k = 0; k < rv; k++) {
    const t = k / PATCH_SEGMENTS;
    uvs[(topBase + k) * 2] = t;
    uvs[(topBase + k) * 2 + 1] = 0;

    uvs[(bottomBase + k) * 2] = t;
    uvs[(bottomBase + k) * 2 + 1] = 1;

    uvs[(leftBase + k) * 2] = 0;
    uvs[(leftBase + k) * 2 + 1] = t;

    uvs[(rightBase + k) * 2] = 1;
    uvs[(rightBase + k) * 2 + 1] = t;
  }

  let ti = 0;
  for (let y = 0; y < PATCH_SEGMENTS; y++) {
    for (let x = 0; x < PATCH_SEGMENTS; x++) {
      const tl = y * rv + x;
      const tr = tl + 1;
      const bl = tl + rv;
      const br = bl + 1;
      indices[ti++] = tl;
      indices[ti++] = tr;
      indices[ti++] = bl;
      indices[ti++] = tr;
      indices[ti++] = br;
      indices[ti++] = bl;
    }
  }

  // Top skirt (py = 0, outward = -v)
  for (let k = 0; k < PATCH_SEGMENTS; k++) {
    const e0 = k;
    const e1 = k + 1;
    const s0 = topBase + k;
    const s1 = s0 + 1;
    indices[ti++] = e0;
    indices[ti++] = s0;
    indices[ti++] = e1;
    indices[ti++] = s0;
    indices[ti++] = s1;
    indices[ti++] = e1;
  }

  // Bottom skirt (py = PATCH_SEGMENTS, outward = +v)
  const bottomRow = PATCH_SEGMENTS * rv;
  for (let k = 0; k < PATCH_SEGMENTS; k++) {
    const e0 = bottomRow + k;
    const e1 = e0 + 1;
    const s0 = bottomBase + k;
    const s1 = s0 + 1;
    indices[ti++] = e0;
    indices[ti++] = e1;
    indices[ti++] = s0;
    indices[ti++] = e1;
    indices[ti++] = s1;
    indices[ti++] = s0;
  }

  // Left skirt (px = 0, outward = -u)
  for (let k = 0; k < PATCH_SEGMENTS; k++) {
    const e0 = k * rv;
    const e1 = e0 + rv;
    const s0 = leftBase + k;
    const s1 = s0 + 1;
    indices[ti++] = e0;
    indices[ti++] = e1;
    indices[ti++] = s0;
    indices[ti++] = e1;
    indices[ti++] = s1;
    indices[ti++] = s0;
  }

  // Right skirt (px = PATCH_SEGMENTS, outward = +u)
  for (let k = 0; k < PATCH_SEGMENTS; k++) {
    const e0 = k * rv + PATCH_SEGMENTS;
    const e1 = e0 + rv;
    const s0 = rightBase + k;
    const s1 = s0 + 1;
    indices[ti++] = e0;
    indices[ti++] = s0;
    indices[ti++] = e1;
    indices[ti++] = s0;
    indices[ti++] = s1;
    indices[ti++] = e1;
  }
}

export interface TerrainBuildParams {
  planetRadius: number;
  maxHeight: number;
  noiseScale: number;
  seaLevel: number;
}

const _tempColor = new THREE.Color();
const _biomeSample: BiomeSample = { biome: 'ocean', T: 0.5, M: 0.5 };
const _normOut: [number, number, number] = [0, 1, 0];

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function sampleSmoothNormal(
  nx: number,
  ny: number,
  nz: number,
  planetRadius: number,
  noiseScale: number,
  maxHeight: number,
  seaLevel: number,
  rawH: number,
): [number, number, number] {
  const safeMaxH = Math.max(maxHeight, 0.001);
  const rawHNorm = rawH / safeMaxH;
  const landSlopeWeight = smoothstep01(
    seaLevel - 0.025,
    seaLevel + 0.035,
    rawHNorm,
  );
  if (landSlopeWeight <= 0.0001) {
    _normOut[0] = nx;
    _normOut[1] = ny;
    _normOut[2] = nz;
    return _normOut;
  }

  const eps = 0.006;
  const ax = Math.abs(ny) < 0.9 ? 0 : 1;
  const ay = Math.abs(ny) < 0.9 ? 1 : 0;
  const az = 0;

  let t1x = ay * nz - az * ny;
  let t1y = az * nx - ax * nz;
  let t1z = ax * ny - ay * nx;
  const t1Len = Math.hypot(t1x, t1y, t1z) || 1;
  t1x /= t1Len;
  t1y /= t1Len;
  t1z /= t1Len;

  const t2x = ny * t1z - nz * t1y;
  const t2y = nz * t1x - nx * t1z;
  const t2z = nx * t1y - ny * t1x;

  const sampleH = (dx: number, dy: number, dz: number): number => {
    const len = Math.hypot(dx, dy, dz) || 1;
    return getPlanetTerrainHeight(
      dx / len,
      dy / len,
      dz / len,
      planetRadius,
      noiseScale,
      maxHeight,
    );
  };

  const h1a = sampleH(nx + t1x * eps, ny + t1y * eps, nz + t1z * eps);
  const h1b = sampleH(nx - t1x * eps, ny - t1y * eps, nz - t1z * eps);
  const h2a = sampleH(nx + t2x * eps, ny + t2y * eps, nz + t2z * eps);
  const h2b = sampleH(nx - t2x * eps, ny - t2y * eps, nz - t2z * eps);

  const r = planetRadius + Math.max(rawH, seaLevel * maxHeight);
  const invStep = landSlopeWeight / (2 * eps * Math.max(r, 1));
  const dh1 = (h1a - h1b) * invStep;
  const dh2 = (h2a - h2b) * invStep;

  const outX = nx - t1x * dh1 - t2x * dh2;
  const outY = ny - t1y * dh1 - t2y * dh2;
  const outZ = nz - t1z * dh1 - t2z * dh2;
  const outLen = Math.hypot(outX, outY, outZ) || 1;
  _normOut[0] = outX / outLen;
  _normOut[1] = outY / outLen;
  _normOut[2] = outZ / outLen;
  return _normOut;
}

/**
 * Pure, DOM-free terrain patch buffer builder shared by PlanetTerrainManager
 * and the background terrain Web Worker. Zero heap allocations per vertex.
 */
export function fillTerrainPatchBuffers(
  faceIdx: number,
  uStart: number,
  vStart: number,
  patchSpan: number,
  skirtDepth: number,
  params: TerrainBuildParams,
  positions: Float32Array,
  normals: Float32Array,
  colors: Float32Array,
  terrainData: Float32Array,
  morphs: Float32Array,
  scratchRGrid: Float32Array,
  scratchNGrid: Float32Array,
): void {
  const { planetRadius, maxHeight, noiseScale, seaLevel } = params;
  const safeMaxH = Math.max(maxHeight, 0.001);
  const seaFloorH = seaLevel * maxHeight;

  const face = CUBE_FACES[faceIdx];

  let vi = 0;
  for (let py = 0; py <= PATCH_SEGMENTS; py++) {
    const v = vStart + (py / PATCH_SEGMENTS) * patchSpan;
    for (let px = 0; px <= PATCH_SEGMENTS; px++) {
      const u = uStart + (px / PATCH_SEGMENTS) * patchSpan;

      const cx = face.normal[0] + u * face.uAxis[0] + v * face.vAxis[0];
      const cy = face.normal[1] + u * face.uAxis[1] + v * face.vAxis[1];
      const cz = face.normal[2] + u * face.uAxis[2] + v * face.vAxis[2];

      const { nx, ny, nz } = spherifyCubePoint(cx, cy, cz);
      const rawH = getPlanetTerrainHeight(
        nx,
        ny,
        nz,
        planetRadius,
        noiseScale,
        maxHeight,
      );
      const h = Math.max(rawH, seaFloorH);
      const r = planetRadius + h;

      scratchRGrid[vi] = r;
      positions[vi * 3] = nx * r;
      positions[vi * 3 + 1] = ny * r;
      positions[vi * 3 + 2] = nz * r;

      const norm = sampleSmoothNormal(
        nx,
        ny,
        nz,
        planetRadius,
        noiseScale,
        maxHeight,
        seaLevel,
        rawH,
      );
      const snx = norm[0];
      const sny = norm[1];
      const snz = norm[2];
      normals[vi * 3] = snx;
      normals[vi * 3 + 1] = sny;
      normals[vi * 3 + 2] = snz;
      scratchNGrid[vi * 3] = snx;
      scratchNGrid[vi * 3 + 1] = sny;
      scratchNGrid[vi * 3 + 2] = snz;

      const rawHeightNorm = THREE.MathUtils.clamp(rawH / safeMaxH, -1, 1);
      getBiomeColor(
        nx,
        ny,
        nz,
        rawHeightNorm,
        seaLevel,
        _tempColor,
        _biomeSample,
        false,
      );

      colors[vi * 3] = _tempColor.r;
      colors[vi * 3 + 1] = _tempColor.g;
      colors[vi * 3 + 2] = _tempColor.b;

      const dotSlope = THREE.MathUtils.clamp(
        snx * nx + sny * ny + snz * nz,
        0,
        1,
      );
      const grassCov =
        getGrassCoverage(
          _biomeSample.T,
          _biomeSample.M,
          rawHeightNorm,
          seaLevel,
        ) * smoothstep01(0.8, 0.92, dotSlope);

      const snowLine = THREE.MathUtils.lerp(0.48, 0.9, _biomeSample.T);
      const snowDriver = THREE.MathUtils.clamp(
        (rawHeightNorm - (snowLine - 0.18)) / 0.36,
        0,
        1,
      );
      const shoreDriver = THREE.MathUtils.clamp(
        (rawHeightNorm - (seaLevel - 0.05)) / 0.12,
        0,
        1,
      );
      const polarDriver = THREE.MathUtils.clamp(
        (0.28 - _biomeSample.T) / 0.25,
        0,
        1,
      );

      terrainData[vi * 4] = grassCov;
      terrainData[vi * 4 + 1] = snowDriver;
      terrainData[vi * 4 + 2] = shoreDriver;
      terrainData[vi * 4 + 3] = polarDriver;
      vi++;
    }
  }

  // Second fast pass: half-resolution geomorph targets (zero border cracks)
  const stride = PATCH_RING_VERTS;
  let mi = 0;
  for (let py = 0; py <= PATCH_SEGMENTS; py++) {
    const oddY = (py & 1) === 1;
    for (let px = 0; px <= PATCH_SEGMENTS; px++) {
      const oddX = (px & 1) === 1;
      let idxA = mi;
      let idxB = mi;
      if (oddX && !oddY) {
        idxA = mi - 1;
        idxB = mi + 1;
      } else if (!oddX && oddY) {
        idxA = mi - stride;
        idxB = mi + stride;
      } else if (oddX && oddY) {
        idxA = (py - 1) * stride + (px + 1);
        idxB = (py + 1) * stride + (px - 1);
      }

      const halfR = 0.5 * (scratchRGrid[idxA] + scratchRGrid[idxB]);
      let hnx = scratchNGrid[idxA * 3] + scratchNGrid[idxB * 3];
      let hny = scratchNGrid[idxA * 3 + 1] + scratchNGrid[idxB * 3 + 1];
      let hnz = scratchNGrid[idxA * 3 + 2] + scratchNGrid[idxB * 3 + 2];
      const hnLen = Math.hypot(hnx, hny, hnz) || 1;
      hnx /= hnLen;
      hny /= hnLen;
      hnz /= hnLen;

      morphs[mi * 4] = halfR - scratchRGrid[mi];
      morphs[mi * 4 + 1] = hnx;
      morphs[mi * 4 + 2] = hny;
      morphs[mi * 4 + 3] = hnz;
      mi++;
    }
  }

  // Third pass: 4 downward skirt strips (top, bottom, left, right)
  const copySkirtVertex = (srcIdx: number, dstIdx: number): void => {
    const px = positions[srcIdx * 3];
    const py = positions[srcIdx * 3 + 1];
    const pz = positions[srcIdx * 3 + 2];
    const pLen = Math.hypot(px, py, pz) || 1;
    const drop = Math.max(0, skirtDepth);

    positions[dstIdx * 3] = px - (px / pLen) * drop;
    positions[dstIdx * 3 + 1] = py - (py / pLen) * drop;
    positions[dstIdx * 3 + 2] = pz - (pz / pLen) * drop;

    normals[dstIdx * 3] = normals[srcIdx * 3];
    normals[dstIdx * 3 + 1] = normals[srcIdx * 3 + 1];
    normals[dstIdx * 3 + 2] = normals[srcIdx * 3 + 2];

    colors[dstIdx * 3] = colors[srcIdx * 3];
    colors[dstIdx * 3 + 1] = colors[srcIdx * 3 + 1];
    colors[dstIdx * 3 + 2] = colors[srcIdx * 3 + 2];

    terrainData[dstIdx * 4] = terrainData[srcIdx * 4];
    terrainData[dstIdx * 4 + 1] = terrainData[srcIdx * 4 + 1];
    terrainData[dstIdx * 4 + 2] = terrainData[srcIdx * 4 + 2];
    terrainData[dstIdx * 4 + 3] = terrainData[srcIdx * 4 + 3];

    morphs[dstIdx * 4] = morphs[srcIdx * 4];
    morphs[dstIdx * 4 + 1] = morphs[srcIdx * 4 + 1];
    morphs[dstIdx * 4 + 2] = morphs[srcIdx * 4 + 2];
    morphs[dstIdx * 4 + 3] = morphs[srcIdx * 4 + 3];
  };

  const topBase = PATCH_SURFACE_VC;
  const bottomBase = topBase + stride;
  const leftBase = bottomBase + stride;
  const rightBase = leftBase + stride;
  const bottomRow = PATCH_SEGMENTS * stride;
  for (let k = 0; k < stride; k++) {
    copySkirtVertex(k, topBase + k);
    copySkirtVertex(bottomRow + k, bottomBase + k);
    copySkirtVertex(k * stride, leftBase + k);
    copySkirtVertex(k * stride + PATCH_SEGMENTS, rightBase + k);
  }
}
