import { describe, expect, it } from 'vitest';
import {
  computeSunDir,
  computeSunPhaseOffset,
  DAY_CYCLE_SECONDS,
  SUN_ORBIT_TILT,
} from './dayCycle';

describe('dayCycle.ts', () => {
  it('always returns a finite unit vector for any elapsed time and phase', () => {
    const out = { x: 0, y: 0, z: 0 };
    const phases = [0, 0.6, -1.2, Math.PI];
    for (const phase of phases) {
      for (let t = 0; t <= DAY_CYCLE_SECONDS * 2; t += 7.5) {
        const res = computeSunDir(t, phase, out);
        expect(res).toBe(out);
        expect(Number.isFinite(res.x)).toBe(true);
        expect(Number.isFinite(res.y)).toBe(true);
        expect(Number.isFinite(res.z)).toBe(true);
        expect(Math.hypot(res.x, res.y, res.z)).toBeCloseTo(1, 10);
      }
    }
  });

  it('is strictly periodic with period DAY_CYCLE_SECONDS (180 s)', () => {
    expect(DAY_CYCLE_SECONDS).toBe(180);
    const a = { x: 0, y: 0, z: 0 };
    const b = { x: 0, y: 0, z: 0 };
    const half = { x: 0, y: 0, z: 0 };
    const phase = 0.42;

    for (const t of [0, 12.5, 45, 90, 137.3]) {
      computeSunDir(t, phase, a);
      computeSunDir(t + DAY_CYCLE_SECONDS, phase, b);
      computeSunDir(t + DAY_CYCLE_SECONDS * 0.5, phase, half);

      expect(b.x).toBeCloseTo(a.x, 10);
      expect(b.y).toBeCloseTo(a.y, 10);
      expect(b.z).toBeCloseTo(a.z, 10);

      // Half a cycle later the sun points to the exact opposite direction
      expect(half.x).toBeCloseTo(-a.x, 10);
      expect(half.y).toBeCloseTo(-a.y, 10);
      expect(half.z).toBeCloseTo(-a.z, 10);
    }
  });

  it('computes a finite phase offset including zero-length fallback', () => {
    expect(computeSunPhaseOffset(0, 0, 0)).toBe(0.6);
    const offset = computeSunPhaseOffset(1, 0, 0);
    expect(Number.isFinite(offset)).toBe(true);
    expect(offset).toBeCloseTo(-0.5, 10);
    expect(Number.isFinite(SUN_ORBIT_TILT)).toBe(true);
  });
});
