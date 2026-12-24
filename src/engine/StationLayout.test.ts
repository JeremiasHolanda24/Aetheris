import { describe, expect, it } from 'vitest';
import {
  auditStationColliders,
  createBoxCollider,
  createCylCollider,
  createSphereCollider,
  distanceToStationCollider,
  generateStationLayout,
  raycastStationColliderSegment,
  STATION_ARM_ANGLES,
  STATION_PLATFORM_CENTER_R,
  STATION_PLATFORM_HALF_SIZE,
} from './StationLayout';

describe('StationLayout.ts', () => {
  const layout = generateStationLayout();

  it('produces unique piece and collider IDs with finite dimensions and sane counts', () => {
    const pieceIds = new Set<string>();
    for (const p of layout.pieces) {
      expect(pieceIds.has(p.id)).toBe(false);
      pieceIds.add(p.id);
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
      expect(Number.isFinite(p.z)).toBe(true);
      if (p.sx !== undefined) expect(Number.isFinite(p.sx)).toBe(true);
      if (p.sy !== undefined) expect(Number.isFinite(p.sy)).toBe(true);
      if (p.sz !== undefined) expect(Number.isFinite(p.sz)).toBe(true);
      if (p.r !== undefined) expect(Number.isFinite(p.r)).toBe(true);
      if (p.rt !== undefined) expect(Number.isFinite(p.rt)).toBe(true);
      if (p.rb !== undefined) expect(Number.isFinite(p.rb)).toBe(true);
      if (p.h !== undefined) expect(Number.isFinite(p.h)).toBe(true);
    }

    const colIds = new Set<string>();
    const collidersByPiece = new Set<string>();
    for (const c of layout.colliders) {
      expect(colIds.has(c.id)).toBe(false);
      colIds.add(c.id);
      collidersByPiece.add(c.pieceId);
      expect(Number.isFinite(c.cx)).toBe(true);
      expect(Number.isFinite(c.cy)).toBe(true);
      expect(Number.isFinite(c.cz)).toBe(true);
      expect(Number.isFinite(c.minX) && Number.isFinite(c.maxX)).toBe(true);
      expect(Number.isFinite(c.minY) && Number.isFinite(c.maxY)).toBe(true);
      expect(Number.isFinite(c.minZ) && Number.isFinite(c.maxZ)).toBe(true);
      expect(c.maxX).toBeGreaterThanOrEqual(c.minX);
      expect(c.maxY).toBeGreaterThanOrEqual(c.minY);
      expect(c.maxZ).toBeGreaterThanOrEqual(c.minZ);
    }

    // Guardrail against accidental combinatorial explosions
    expect(layout.pieces.length).toBeGreaterThan(100);
    expect(layout.pieces.length).toBeLessThan(5000);
    expect(layout.colliders.length).toBeGreaterThan(50);
    expect(layout.colliders.length).toBeLessThan(2000);

    // Every collidable piece without skipAutoCollider has at least one collider
    for (const p of layout.pieces) {
      if (p.collide !== 'none' && !p.skipAutoCollider) {
        expect(collidersByPiece.has(p.id)).toBe(true);
      }
    }
  });

  it('bounds and zone spheres contain all pieces and colliders', () => {
    const b = layout.bounds;
    const eps = 1e-3;
    for (const p of layout.pieces) {
      expect(p.x).toBeGreaterThanOrEqual(b.minX - eps);
      expect(p.x).toBeLessThanOrEqual(b.maxX + eps);
      expect(p.y).toBeGreaterThanOrEqual(b.minY - eps);
      expect(p.y).toBeLessThanOrEqual(b.maxY + eps);
      expect(p.z).toBeGreaterThanOrEqual(b.minZ - eps);
      expect(p.z).toBeLessThanOrEqual(b.maxZ + eps);
    }

    for (const zone of layout.zones) {
      for (const c of zone.colliders) {
        const dist = Math.hypot(c.cx - zone.cx, c.cy - zone.cy, c.cz - zone.cz);
        expect(dist).toBeLessThanOrEqual(zone.radius + eps);
      }
    }
  });

  it('keeps the approach corridors above all 4 landing pads clear of solid colliders', () => {
    const deckY = 0;
    const clearanceR = STATION_PLATFORM_HALF_SIZE - 4;
    for (const angle of STATION_ARM_ANGLES) {
      const px = Math.cos(angle) * STATION_PLATFORM_CENTER_R;
      const pz = Math.sin(angle) * STATION_PLATFORM_CENTER_R;

      for (const c of layout.colliders) {
        if (c.maxY <= deckY + 1.0) continue;
        // Sample directly above the center of the pad in the landing corridor (y = 2..30)
        for (let y = 2; y <= 30; y += 4) {
          const dist = distanceToStationCollider(px, y, pz, c);
          expect(dist).toBeGreaterThan(clearanceR * 0.5);
        }
      }
    }
  });

  it('passes collider audit coverage and watertightness thresholds', () => {
    const report = auditStationColliders(layout);
    expect(report.averageCoveragePct).toBeGreaterThanOrEqual(99);
    expect(report.lowCoveragePieces).toHaveLength(0);
    expect(report.watertightness.exteriorWatertightPct).toBeGreaterThanOrEqual(98);
    expect(report.watertightness.charHorizWatertightPct).toBeGreaterThanOrEqual(98);
  });

  describe('pure collider distance and raycast helpers', () => {
    it('evaluates OBB (axis-aligned and yaw-rotated) distance and segment normals', () => {
      const box = createBoxCollider(
        'b1',
        'p1',
        'core',
        'core',
        'both',
        false,
        0,
        0,
        0,
        4,
        2,
        6,
        0,
      );
      expect(distanceToStationCollider(0, 0, 0, box)).toBe(0);
      expect(distanceToStationCollider(2, 0, 0, box)).toBeCloseTo(0, 10);
      expect(distanceToStationCollider(3.5, 0, 0, box)).toBeCloseTo(1.5, 10);
      expect(distanceToStationCollider(0, 4, 0, box)).toBeCloseTo(3, 10);

      const n: [number, number, number] = [0, 0, 0];
      const tHit = raycastStationColliderSegment(5, 0, 0, -10, 0, 0, box, n);
      expect(tHit).toBeCloseTo(0.3, 10);
      expect(n).toEqual([1, 0, 0]);

      const tMiss = raycastStationColliderSegment(5, 5, 0, -10, 0, 0, box);
      expect(tMiss).toBeGreaterThan(1);

      const rotBox = createBoxCollider(
        'b2',
        'p2',
        'core',
        'core',
        'both',
        false,
        0,
        0,
        0,
        4,
        2,
        2,
        Math.PI / 2,
      );
      // After 90 deg yaw, X extent becomes 1 and Z extent becomes 2
      expect(distanceToStationCollider(0, 0, 1.5, rotBox)).toBe(0);
      expect(distanceToStationCollider(2, 0, 0, rotBox)).toBeCloseTo(1, 10);
    });

    it('evaluates cylinder distance and segment normals (wall and cap)', () => {
      const cyl = createCylCollider(
        'c1',
        'p1',
        'core',
        'core',
        'both',
        false,
        0,
        0,
        2,
        -3,
        3,
      );
      expect(distanceToStationCollider(0, 0, 0, cyl)).toBe(0);
      expect(distanceToStationCollider(2, 0, 0, cyl)).toBeCloseTo(0, 10);
      expect(distanceToStationCollider(5, 0, 0, cyl)).toBeCloseTo(3, 10);
      expect(distanceToStationCollider(0, 5, 0, cyl)).toBeCloseTo(2, 10);

      const n: [number, number, number] = [0, 0, 0];
      const tWall = raycastStationColliderSegment(4, 0, 0, -8, 0, 0, cyl, n);
      expect(tWall).toBeCloseTo(0.25, 10);
      expect(n[0]).toBeCloseTo(1, 6);
      expect(n[1]).toBeCloseTo(0, 6);
      expect(n[2]).toBeCloseTo(0, 6);

      const tCap = raycastStationColliderSegment(0, 6, 0, 0, -6, 0, cyl, n);
      expect(tCap).toBeCloseTo(0.5, 10);
      expect(n).toEqual([0, 1, 0]);
    });

    it('evaluates sphere distance and segment hit/normal', () => {
      const sph = createSphereCollider(
        's1',
        'p1',
        'core',
        'core',
        'both',
        false,
        1,
        2,
        3,
        2,
      );
      expect(distanceToStationCollider(1, 2, 3, sph)).toBe(0);
      expect(distanceToStationCollider(3, 2, 3, sph)).toBeCloseTo(0, 10);
      expect(distanceToStationCollider(6, 2, 3, sph)).toBeCloseTo(3, 10);

      const n: [number, number, number] = [0, 0, 0];
      const tHit = raycastStationColliderSegment(1, 2, 8, 0, 0, -10, sph, n);
      expect(tHit).toBeCloseTo(0.3, 10);
      expect(n[0]).toBeCloseTo(0, 6);
      expect(n[1]).toBeCloseTo(0, 6);
      expect(n[2]).toBeCloseTo(1, 6);

      const tMiss = raycastStationColliderSegment(1, 10, 8, 0, 0, -10, sph);
      expect(tMiss).toBeGreaterThan(1);
    });
  });
});
