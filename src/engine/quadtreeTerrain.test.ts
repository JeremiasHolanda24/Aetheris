import { describe, expect, it } from 'vitest';
import {
  fillSharedPatchUvsAndIndices,
  fillTerrainPatchBuffers,
  getQuadtreeMaxDepth,
  PATCH_RING_VERTS,
  PATCH_SEGMENTS,
  PATCH_SURFACE_VC,
  PATCH_TOTAL_INDICES,
  PATCH_VC,
} from './terrainPatchBuilder';
import { FLORA_CELL_STRIDE, makeFloraCellKey } from './FloraManager';

describe('Quadtree terrain patch builder', () => {
  it('scales max depth adaptively with planet radius', () => {
    expect(getQuadtreeMaxDepth(120)).toBe(3);
    expect(getQuadtreeMaxDepth(360)).toBe(3);
    expect(getQuadtreeMaxDepth(800)).toBe(4);
    expect(getQuadtreeMaxDepth(1600)).toBe(5);
    expect(getQuadtreeMaxDepth(3600)).toBe(6);
    expect(getQuadtreeMaxDepth(5000)).toBe(7);
    expect(getQuadtreeMaxDepth(50000)).toBe(7);
  });

  it('builds valid shared UVs and index buffer including all 4 skirts', () => {
    const uvs = new Float32Array(PATCH_VC * 2);
    const indices = new Uint16Array(PATCH_TOTAL_INDICES);
    fillSharedPatchUvsAndIndices(uvs, indices);

    for (let i = 0; i < uvs.length; i++) {
      expect(Number.isFinite(uvs[i])).toBe(true);
      expect(uvs[i]).toBeGreaterThanOrEqual(0);
      expect(uvs[i]).toBeLessThanOrEqual(1);
    }

    for (let i = 0; i < indices.length; i++) {
      expect(indices[i]).toBeGreaterThanOrEqual(0);
      expect(indices[i]).toBeLessThan(PATCH_VC);
    }
  });

  it('generates finite positions with skirts displaced radially inward', () => {
    const positions = new Float32Array(PATCH_VC * 3);
    const normals = new Float32Array(PATCH_VC * 3);
    const colors = new Float32Array(PATCH_VC * 3);
    const terrainData = new Float32Array(PATCH_VC * 4);
    const morphs = new Float32Array(PATCH_VC * 4);
    const scratchR = new Float32Array(PATCH_SURFACE_VC);
    const scratchN = new Float32Array(PATCH_SURFACE_VC * 3);

    const skirtDepth = 6.5;
    fillTerrainPatchBuffers(
      0,
      -0.25,
      -0.25,
      0.5,
      skirtDepth,
      {
        planetRadius: 2000,
        maxHeight: 24,
        noiseScale: 0.04,
        seaLevel: 0.05,
      },
      positions,
      normals,
      colors,
      terrainData,
      morphs,
      scratchR,
      scratchN,
    );

    for (let i = 0; i < positions.length; i++) {
      expect(Number.isFinite(positions[i])).toBe(true);
    }
    for (let i = 0; i < normals.length; i++) {
      expect(Number.isFinite(normals[i])).toBe(true);
    }

    const stride = PATCH_RING_VERTS;
    const topBase = PATCH_SURFACE_VC;
    const bottomBase = topBase + stride;
    const leftBase = bottomBase + stride;
    const rightBase = leftBase + stride;
    const bottomRow = PATCH_SEGMENTS * stride;

    const radiusAt = (vIdx: number) =>
      Math.hypot(
        positions[vIdx * 3],
        positions[vIdx * 3 + 1],
        positions[vIdx * 3 + 2],
      );

    for (let k = 0; k < stride; k++) {
      expect(radiusAt(k) - radiusAt(topBase + k)).toBeCloseTo(skirtDepth, 3);
      expect(radiusAt(bottomRow + k) - radiusAt(bottomBase + k)).toBeCloseTo(
        skirtDepth,
        3,
      );
      expect(radiusAt(k * stride) - radiusAt(leftBase + k)).toBeCloseTo(
        skirtDepth,
        3,
      );
      expect(
        radiusAt(k * stride + PATCH_SEGMENTS) - radiusAt(rightBase + k),
      ).toBeCloseTo(skirtDepth, 3);
    }
  });
});

describe('Sparse flora chunk keys', () => {
  it('produces unique safe integer keys up to 50,000 m planet grid indices', () => {
    const nAt50km = Math.round((50000 * (Math.PI * 0.5)) / 32); // 2454
    expect(nAt50km).toBeLessThan(FLORA_CELL_STRIDE);

    const seen = new Set<number>();
    const samples: Array<[number, number, number]> = [
      [0, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
      [0, nAt50km - 1, nAt50km - 1],
      [1, 0, 0],
      [2, 1234, 2453],
      [5, 0, nAt50km - 1],
      [5, nAt50km - 1, nAt50km - 1],
    ];
    for (const [f, i, j] of samples) {
      const k = makeFloraCellKey(f, i, j);
      expect(Number.isSafeInteger(k)).toBe(true);
      expect(seen.has(k)).toBe(false);
      seen.add(k);
    }
  });
});
