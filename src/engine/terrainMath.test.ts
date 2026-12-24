import { describe, expect, it } from 'vitest';
import {
  getPlanetSurfaceHeight,
  getPlanetTerrainHeight,
  simplex3,
  spherifyCubePoint,
} from './terrainMath';

describe('terrainMath.ts', () => {
  it('simplex3 is deterministic, finite, bounded, and continuous', () => {
    const a = simplex3(1.23, -4.56, 7.89);
    const b = simplex3(1.23, -4.56, 7.89);
    expect(b).toBe(a);

    for (let i = -20; i <= 20; i++) {
      const x = i * 0.37;
      const y = i * -0.21;
      const z = i * 0.53;
      const v = simplex3(x, y, z);
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(-1.2);
      expect(v).toBeLessThanOrEqual(1.2);

      const neighbor = simplex3(x + 0.001, y, z);
      expect(Math.abs(neighbor - v)).toBeLessThan(0.05);
    }
  });

  it('spherifyCubePoint produces unit-length vectors with sign symmetry', () => {
    const samples: ReadonlyArray<[number, number, number]> = [
      [1, 0, 0],
      [1, 1, 1],
      [-1, 0.5, -0.25],
      [0.3, -1, 0.7],
      [0, -0.6, 1],
    ];
    for (const [x, y, z] of samples) {
      const p = spherifyCubePoint(x, y, z);
      expect(Number.isFinite(p.nx)).toBe(true);
      expect(Number.isFinite(p.ny)).toBe(true);
      expect(Number.isFinite(p.nz)).toBe(true);

      // Odd symmetry when flipping coordinates
      const flipped = spherifyCubePoint(-x, -y, -z);
      expect(flipped.nx).toBeCloseTo(-p.nx, 12);
      expect(flipped.ny).toBeCloseTo(-p.ny, 12);
      expect(flipped.nz).toBeCloseTo(-p.nz, 12);

      // Points on cube boundary map onto the unit sphere
      if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) === 1) {
        expect(Math.hypot(p.nx, p.ny, p.nz)).toBeCloseTo(1, 10);
      }
    }
  });

  it('getPlanetTerrainHeight and getPlanetSurfaceHeight are deterministic, bounded, continuous, and radius-invariant', () => {
    const noiseScale = 0.009;
    const maxHeight = 26;
    const seaLevel = -0.08;

    const dirs: ReadonlyArray<[number, number, number]> = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
      [-0.57735, 0.57735, 0.57735],
      [0.2, -0.8, 0.565685],
    ];

    for (const [nx, ny, nz] of dirs) {
      const h1 = getPlanetTerrainHeight(nx, ny, nz, 180, noiseScale, maxHeight);
      const h2 = getPlanetTerrainHeight(nx, ny, nz, 180, noiseScale, maxHeight);
      const hOtherRadius = getPlanetTerrainHeight(nx, ny, nz, 420, noiseScale, maxHeight);
      expect(h2).toBe(h1);
      expect(hOtherRadius).toBe(h1);
      expect(Number.isFinite(h1)).toBe(true);
      expect(h1).toBeGreaterThanOrEqual(-maxHeight);
      expect(h1).toBeLessThanOrEqual(maxHeight);

      const s = getPlanetSurfaceHeight(nx, ny, nz, 180, noiseScale, maxHeight, seaLevel);
      expect(s).toBeGreaterThanOrEqual(seaLevel * maxHeight);
      expect(s).toBeLessThanOrEqual(maxHeight);
      expect(s).toBe(Math.max(h1, seaLevel * maxHeight));

      // Continuity check against a nearby unit normal
      const dx = nx + 0.002;
      const dy = ny - 0.001;
      const dz = nz + 0.001;
      const invLen = 1 / Math.hypot(dx, dy, dz);
      const hn = getPlanetTerrainHeight(
        dx * invLen,
        dy * invLen,
        dz * invLen,
        180,
        noiseScale,
        maxHeight,
      );
      expect(Math.abs(hn - h1)).toBeLessThan(maxHeight * 0.25);
    }
  });
});
