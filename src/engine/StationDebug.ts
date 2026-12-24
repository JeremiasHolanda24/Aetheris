import * as THREE from 'three';
import {
  StationLightLeakPoint,
  StationLightLeakReport,
} from '../types/simulation';
import {
  STATION_AIRLOCK_R,
  STATION_ARM_ANGLES,
  StationCollider,
} from './StationLayout';

export interface StationLightLeakContext {
  root: THREE.Group;
  extDetailGroup: THREE.Group;
  lodExteriorGroup: THREE.Group;
  interiorGroup: THREE.Group;
  coreHallGroup: THREE.Group;
  armCorridorMeshes: readonly THREE.Mesh[];
  extRayMeshes: THREE.Mesh[];
  intRayMeshes: THREE.Mesh[];
  scanMaterials: readonly THREE.Material[];
  quaternion: THREE.Quaternion;
  nearDrawCallsCount: number;
  nearTrisCount: number;
  totalTrisCount: number;
  localToWorld: (localPos: THREE.Vector3, out: THREE.Vector3) => THREE.Vector3;
  worldToLocal: (worldPos: THREE.Vector3, out: THREE.Vector3) => THREE.Vector3;
}

const CYL_WIRE_SEGS = 16;
const SPHERE_WIRE_SEGS = 16;

export function countColliderWireVertices(c: StationCollider): number {
  if (c.kind === 'obb') return 24;
  if (c.kind === 'cyl') return (CYL_WIRE_SEGS * 2 + 4) * 2;
  return SPHERE_WIRE_SEGS * 3 * 2;
}

export function writeObbWireVertices(
  pos: Float32Array,
  vertOffset: number,
  c: StationCollider,
): number {
  let idx = vertOffset * 3;
  const hx = c.hx;
  const hy = c.hy;
  const hz = c.hz;
  const cosY = c.cosYaw;
  const sinY = c.sinYaw;

  const cornersX = [
    -hx, hx, hx, -hx,
    -hx, hx, hx, -hx,
  ];
  const cornersY = [
    -hy, -hy, -hy, -hy,
    hy, hy, hy, hy,
  ];
  const cornersZ = [
    -hz, -hz, hz, hz,
    -hz, -hz, hz, hz,
  ];

  const wx = new Float64Array(8);
  const wy = new Float64Array(8);
  const wz = new Float64Array(8);
  for (let i = 0; i < 8; i++) {
    const lx = cornersX[i];
    const lz = cornersZ[i];
    wx[i] = c.cx + (c.hasYaw ? lx * cosY + lz * sinY : lx);
    wy[i] = c.cy + cornersY[i];
    wz[i] = c.cz + (c.hasYaw ? -lx * sinY + lz * cosY : lz);
  }

  const edges = [
    0, 1, 1, 2, 2, 3, 3, 0,
    4, 5, 5, 6, 6, 7, 7, 4,
    0, 4, 1, 5, 2, 6, 3, 7,
  ];
  for (let e = 0; e < edges.length; e++) {
    const k = edges[e];
    pos[idx++] = wx[k];
    pos[idx++] = wy[k];
    pos[idx++] = wz[k];
  }
  return vertOffset + 24;
}

export function writeColliderWireframe(
  pos: Float32Array,
  col: Float32Array,
  vertOffset: number,
  c: StationCollider,
): number {
  let r = 0.98;
  let g = 0.8;
  let b = 0.08;
  if (c.invisible) {
    r = 0.23;
    g = 0.51;
    b = 0.96;
  } else if (c.collide === 'ship') {
    r = 0.94;
    g = 0.27;
    b = 0.27;
  } else if (c.collide === 'char') {
    r = 0.13;
    g = 0.77;
    b = 0.37;
  }

  let endOffset = vertOffset;
  if (c.kind === 'obb') {
    endOffset = writeObbWireVertices(pos, vertOffset, c);
  } else if (c.kind === 'cyl') {
    let idx = vertOffset * 3;
    for (let i = 0; i < CYL_WIRE_SEGS; i++) {
      const a0 = (i / CYL_WIRE_SEGS) * Math.PI * 2;
      const a1 = ((i + 1) / CYL_WIRE_SEGS) * Math.PI * 2;
      const x0 = c.cx + Math.cos(a0) * c.radius;
      const z0 = c.cz + Math.sin(a0) * c.radius;
      const x1 = c.cx + Math.cos(a1) * c.radius;
      const z1 = c.cz + Math.sin(a1) * c.radius;
      // Top ring
      pos[idx++] = x0;
      pos[idx++] = c.y1;
      pos[idx++] = z0;
      pos[idx++] = x1;
      pos[idx++] = c.y1;
      pos[idx++] = z1;
      // Bottom ring
      pos[idx++] = x0;
      pos[idx++] = c.y0;
      pos[idx++] = z0;
      pos[idx++] = x1;
      pos[idx++] = c.y0;
      pos[idx++] = z1;
    }
    for (let s = 0; s < 4; s++) {
      const a = (s / 4) * Math.PI * 2;
      const vx = c.cx + Math.cos(a) * c.radius;
      const vz = c.cz + Math.sin(a) * c.radius;
      pos[idx++] = vx;
      pos[idx++] = c.y0;
      pos[idx++] = vz;
      pos[idx++] = vx;
      pos[idx++] = c.y1;
      pos[idx++] = vz;
    }
    endOffset = vertOffset + (CYL_WIRE_SEGS * 2 + 4) * 2;
  } else {
    let idx = vertOffset * 3;
    for (let i = 0; i < SPHERE_WIRE_SEGS; i++) {
      const a0 = (i / SPHERE_WIRE_SEGS) * Math.PI * 2;
      const a1 = ((i + 1) / SPHERE_WIRE_SEGS) * Math.PI * 2;
      const c0 = Math.cos(a0) * c.radius;
      const s0 = Math.sin(a0) * c.radius;
      const c1 = Math.cos(a1) * c.radius;
      const s1 = Math.sin(a1) * c.radius;
      // XZ equator
      pos[idx++] = c.cx + c0;
      pos[idx++] = c.cy;
      pos[idx++] = c.cz + s0;
      pos[idx++] = c.cx + c1;
      pos[idx++] = c.cy;
      pos[idx++] = c.cz + s1;
      // XY loop
      pos[idx++] = c.cx + c0;
      pos[idx++] = c.cy + s0;
      pos[idx++] = c.cz;
      pos[idx++] = c.cx + c1;
      pos[idx++] = c.cy + s1;
      pos[idx++] = c.cz;
      // YZ loop
      pos[idx++] = c.cx;
      pos[idx++] = c.cy + c0;
      pos[idx++] = c.cz + s0;
      pos[idx++] = c.cx;
      pos[idx++] = c.cy + c1;
      pos[idx++] = c.cz + s1;
    }
    endOffset = vertOffset + SPHERE_WIRE_SEGS * 3 * 2;
  }

  for (let v = vertOffset; v < endOffset; v++) {
    const ci = v * 3;
    col[ci] = r;
    col[ci + 1] = g;
    col[ci + 2] = b;
  }
  return endOffset;
}

export function scanStationLightLeaks(ctx: StationLightLeakContext): StationLightLeakReport {
    const TOTAL_RAYS = 600;
    const savedRootVis = ctx.root.visible;
    const savedExtVis = ctx.extDetailGroup.visible;
    const savedLodVis = ctx.lodExteriorGroup.visible;
    const savedIntVis = ctx.interiorGroup.visible;
    const savedCoreVis = ctx.coreHallGroup.visible;
    const savedArmVis = ctx.armCorridorMeshes.map((m) => m.visible);
    const savedSides = ctx.scanMaterials.map((m) => m.side);

    const allLeaks: StationLightLeakPoint[] = [];
    let leakedRays = 0;
    let interiorRays = 0;
    let interiorLeakedRays = 0;
    let excludedIntentionalRays = 0;
    let excludedInteriorRays = 0;
    const excludedIdSet = new Set<string>();

    try {
      ctx.root.visible = true;
      ctx.extDetailGroup.visible = true;
      ctx.lodExteriorGroup.visible = false;
      ctx.interiorGroup.visible = true;
      ctx.coreHallGroup.visible = true;
      for (let k = 0; k < ctx.armCorridorMeshes.length; k++) {
        ctx.armCorridorMeshes[k].visible = true;
      }
      for (let i = 0; i < ctx.scanMaterials.length; i++) {
        ctx.scanMaterials[i].side = THREE.DoubleSide;
      }
      ctx.root.updateMatrixWorld(true);

      const allRayMeshes = [...ctx.extRayMeshes, ...ctx.intRayMeshes];
      const raycaster = new THREE.Raycaster();
      const localOrigin = new THREE.Vector3();
      const localDir = new THREE.Vector3();
      const worldOrigin = new THREE.Vector3();
      const worldDir = new THREE.Vector3();
      const hitLocal = new THREE.Vector3();

      let seed = 1337;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };

      const checkAirlockDoorway = (
        ox: number,
        oy: number,
        oz: number,
        dx: number,
        dy: number,
        dz: number,
      ): string | null => {
        for (let k = 0; k < 4; k++) {
          const a = STATION_ARM_ANGLES[k];
          const fx = Math.sin(a);
          const fz = Math.cos(a);
          const rx = Math.cos(a);
          const rz = -Math.sin(a);
          const dr = dx * fx + dz * fz;
          if (Math.abs(dr) < 1e-4) continue;
          const or = ox * fx + oz * fz;
          const t = (STATION_AIRLOCK_R - or) / dr;
          if (t <= 0) continue;
          const hx = ox + dx * t;
          const hy = oy + dy * t;
          const hz = oz + dz * t;
          const hu = hx * rx + hz * rz;
          if (Math.abs(hu) <= 2.35 && hy >= -0.05 && hy <= 3.7) {
            return `pad${k}-airlock-door`;
          }
        }
        return null;
      };

      const alcoveAngles = [22.5, 67.5, 135, 225, 315];

      for (let i = 0; i < TOTAL_RAYS; i++) {
        let mod = 'interior-core';
        if (i < 300) {
          interiorRays++;
          if (i < 90) {
            const kind = i % 3;
            if (kind === 0) {
              const ang = rand() * Math.PI * 2;
              const r = 16 + rand() * 5.5;
              localOrigin.set(Math.sin(ang) * r, 7.0 + rand() * 2.5, Math.cos(ang) * r);
            } else if (kind === 1) {
              const deg = alcoveAngles[i % 5] + (rand() - 0.5) * 14;
              const rad = (deg * Math.PI) / 180;
              const r = 30.2 + rand() * 5.2;
              localOrigin.set(Math.sin(rad) * r, 0.5 + rand() * 5.5, Math.cos(rad) * r);
            } else {
              const k = i % 4;
              const a = STATION_ARM_ANGLES[k];
              const u = (rand() - 0.5) * 5.6;
              const r = 27 + rand() * 3.0;
              localOrigin.set(
                Math.cos(a) * u + Math.sin(a) * r,
                0.5 + rand() * 5.5,
                -Math.sin(a) * u + Math.cos(a) * r,
              );
            }
          } else {
            const ang = rand() * Math.PI * 2;
            const r = Math.sqrt(rand()) * 29.5;
            const maxY = r < 21.5 ? 9.6 : 6.0;
            localOrigin.set(Math.sin(ang) * r, 0.4 + rand() * (maxY - 0.6), Math.cos(ang) * r);
          }

          const cosT = rand() * 2 - 1;
          const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
          const phi = rand() * Math.PI * 2;
          localDir.set(sinT * Math.cos(phi), cosT, sinT * Math.sin(phi)).normalize();

          ctx.localToWorld(localOrigin, worldOrigin);
          worldDir.copy(localDir).applyQuaternion(ctx.quaternion).normalize();
          raycaster.set(worldOrigin, worldDir);

          const intHits = raycaster.intersectObjects(ctx.intRayMeshes, false);
          const allHits = raycaster.intersectObjects(allRayMeshes, false);

          let leaked = false;
          let reason = '';
          if (allHits.length === 0 || intHits.length === 0) {
            leaked = true;
            reason = allHits.length === 0 ? 'escapou ao infinito' : 'atravessou casca interior';
          } else {
            ctx.worldToLocal(intHits[0].point, hitLocal);
            const pr = Math.hypot(hitLocal.x, hitLocal.z);
            if (pr > 38.5) {
              let inArm = false;
              for (let k = 0; k < 4; k++) {
                const a = STATION_ARM_ANGLES[k];
                const uu = hitLocal.x * Math.cos(a) - hitLocal.z * Math.sin(a);
                const rr = hitLocal.x * Math.sin(a) + hitLocal.z * Math.cos(a);
                if (rr >= 29.5 && Math.abs(uu) <= 3.9 && hitLocal.y >= -0.8 && hitLocal.y <= 5.1) {
                  inArm = true;
                }
              }
              if (!inArm) {
                leaked = true;
                reason = 'escapou do núcleo interior';
              }
            }
          }

          if (leaked) {
            const doorId = checkAirlockDoorway(
              localOrigin.x,
              localOrigin.y,
              localOrigin.z,
              localDir.x,
              localDir.y,
              localDir.z,
            );
            if (doorId) {
              excludedIntentionalRays++;
              excludedInteriorRays++;
              excludedIdSet.add(doorId);
            } else {
              leakedRays++;
              interiorLeakedRays++;
              const exitX = localOrigin.x + localDir.x * 22;
              const exitY = localOrigin.y + localDir.y * 22;
              const exitZ = localOrigin.z + localDir.z * 22;
              allLeaks.push({
                module: mod,
                localPos: [
                  Number(exitX.toFixed(2)),
                  Number(exitY.toFixed(2)),
                  Number(exitZ.toFixed(2)),
                ],
                originPos: [
                  Number(localOrigin.x.toFixed(2)),
                  Number(localOrigin.y.toFixed(2)),
                  Number(localOrigin.z.toFixed(2)),
                ],
                reason,
              });
            }
          }
        } else if (i < 460) {
          interiorRays++;
          const k = (i - 300) % 4;
          mod = `interior-arm${k}`;
          const a = STATION_ARM_ANGLES[k];
          const r = 30.8 + rand() * 62.0;
          const u = (rand() - 0.5) * 5.2;
          const y = 0.4 + rand() * 3.8;
          localOrigin.set(
            Math.cos(a) * u + Math.sin(a) * r,
            y,
            -Math.sin(a) * u + Math.cos(a) * r,
          );
          const cosT = rand() * 2 - 1;
          const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
          const phi = rand() * Math.PI * 2;
          localDir.set(sinT * Math.cos(phi), cosT, sinT * Math.sin(phi)).normalize();

          ctx.localToWorld(localOrigin, worldOrigin);
          worldDir.copy(localDir).applyQuaternion(ctx.quaternion).normalize();
          raycaster.set(worldOrigin, worldDir);

          const intHits = raycaster.intersectObjects(ctx.intRayMeshes, false);
          const allHits = raycaster.intersectObjects(allRayMeshes, false);
          if (allHits.length === 0 || intHits.length === 0) {
            const doorId = checkAirlockDoorway(
              localOrigin.x,
              localOrigin.y,
              localOrigin.z,
              localDir.x,
              localDir.y,
              localDir.z,
            );
            if (doorId) {
              excludedIntentionalRays++;
              excludedInteriorRays++;
              excludedIdSet.add(doorId);
            } else {
              leakedRays++;
              interiorLeakedRays++;
              const exitX = localOrigin.x + localDir.x * 10;
              const exitY = localOrigin.y + localDir.y * 10;
              const exitZ = localOrigin.z + localDir.z * 10;
              allLeaks.push({
                module: mod,
                localPos: [
                  Number(exitX.toFixed(2)),
                  Number(exitY.toFixed(2)),
                  Number(exitZ.toFixed(2)),
                ],
                originPos: [
                  Number(localOrigin.x.toFixed(2)),
                  Number(localOrigin.y.toFixed(2)),
                  Number(localOrigin.z.toFixed(2)),
                ],
                reason: allHits.length === 0 ? 'escapou ao infinito' : 'atravessou corredor',
              });
            }
          }
        } else if (i < 530) {
          const k = (i - 460) % 4;
          mod = `pad${k}`;
          const a = STATION_ARM_ANGLES[k];
          const fx = Math.sin(a);
          const fz = Math.cos(a);
          const rx = Math.cos(a);
          const rz = -Math.sin(a);
          const u = (rand() - 0.5) * 28.0;
          const r = 95.5 + rand() * 29.0;
          localOrigin.set(rx * u + fx * r, 1.5, rz * u + fz * r);

          const testBulkhead = i % 2 === 0;
          const targetU = (rand() - 0.5) * 29.0;
          const targetR = testBulkhead ? 94.0 : 94.5 + rand() * 31.0;
          const targetY = testBulkhead ? 0.2 + rand() * 4.2 : -0.1;
          if (testBulkhead && Math.abs(targetU) <= 2.35 && targetY <= 3.7) {
            excludedIntentionalRays++;
            excludedIdSet.add(`pad${k}-airlock-door`);
            continue;
          }
          const tx = rx * targetU + fx * targetR;
          const tz = rz * targetU + fz * targetR;
          localDir.set(tx - localOrigin.x, targetY - localOrigin.y, tz - localOrigin.z).normalize();

          ctx.localToWorld(localOrigin, worldOrigin);
          worldDir.copy(localDir).applyQuaternion(ctx.quaternion).normalize();
          raycaster.set(worldOrigin, worldDir);

          const hits = raycaster.intersectObjects(allRayMeshes, false);
          if (hits.length === 0) {
            leakedRays++;
            allLeaks.push({
              module: mod,
              localPos: [Number(tx.toFixed(2)), Number(targetY.toFixed(2)), Number(tz.toFixed(2))],
              originPos: [
                Number(localOrigin.x.toFixed(2)),
                Number(localOrigin.y.toFixed(2)),
                Number(localOrigin.z.toFixed(2)),
              ],
              reason: testBulkhead ? 'fenda na antepara do convés' : 'fenda no piso do convés',
            });
          }
        } else {
          mod = 'core';
          const ang = rand() * Math.PI * 2;
          const y = -2.2 + rand() * 17.0;
          localOrigin.set(Math.sin(ang) * 62.0, y, Math.cos(ang) * 62.0);
          localDir.set(-Math.sin(ang), 0, -Math.cos(ang)).normalize();
          let portalId: string | null = null;
          for (let k = 0; k < 4; k++) {
            const a = STATION_ARM_ANGLES[k];
            const uu = localOrigin.x * Math.cos(a) - localOrigin.z * Math.sin(a);
            const rr = localOrigin.x * Math.sin(a) + localOrigin.z * Math.cos(a);
            if (rr > 0 && Math.abs(uu) < 5.0 && y < 5.8) {
              portalId = `arm${k}-portal`;
            }
          }
          if (portalId) {
            excludedIntentionalRays++;
            excludedIdSet.add(portalId);
            continue;
          }

          ctx.localToWorld(localOrigin, worldOrigin);
          worldDir.copy(localDir).applyQuaternion(ctx.quaternion).normalize();
          raycaster.set(worldOrigin, worldDir);

          const hits = raycaster.intersectObjects(ctx.extRayMeshes, false);
          if (hits.length === 0 || hits[0].distance > 14.0) {
            leakedRays++;
            allLeaks.push({
              module: mod,
              localPos: [
                Number((Math.sin(ang) * 54.0).toFixed(2)),
                Number(y.toFixed(2)),
                Number((Math.cos(ang) * 54.0).toFixed(2)),
              ],
              originPos: [
                Number(localOrigin.x.toFixed(2)),
                Number(localOrigin.y.toFixed(2)),
                Number(localOrigin.z.toFixed(2)),
              ],
              reason: 'fenda no casco/janelas do núcleo',
            });
          }
        }
      }
    } finally {
      ctx.root.visible = savedRootVis;
      ctx.extDetailGroup.visible = savedExtVis;
      ctx.lodExteriorGroup.visible = savedLodVis;
      ctx.interiorGroup.visible = savedIntVis;
      ctx.coreHallGroup.visible = savedCoreVis;
      for (let k = 0; k < ctx.armCorridorMeshes.length; k++) {
        ctx.armCorridorMeshes[k].visible = savedArmVis[k];
      }
      for (let i = 0; i < ctx.scanMaterials.length; i++) {
        ctx.scanMaterials[i].side = savedSides[i];
      }
      ctx.root.updateMatrixWorld(true);
    }

    const effectiveRays = Math.max(1, TOTAL_RAYS - excludedIntentionalRays);
    const effectiveIntRays = Math.max(1, interiorRays - excludedInteriorRays);
    const leakPct = (leakedRays / effectiveRays) * 100;
    const interiorLeakPct = (interiorLeakedRays / effectiveIntRays) * 100;
    const topLeaks = allLeaks.slice(0, 10);
    const excludedIds = Array.from(excludedIdSet).sort();

    // Active station draw calls when near with interior visible (+4 instanced meshes)
    const drawCallsNear = ctx.nearDrawCallsCount + 4;
    const lines: string[] = [
      '=== Varredura de Vazamentos de Luz da Estação ===',
      `Raios lançados: ${TOTAL_RAYS} (${effectiveRays} efetivos, ${excludedIntentionalRays} excluídos por abertura intencional)`,
      `Vazamentos totais: ${leakedRays}/${effectiveRays} (${leakPct.toFixed(2)}%)`,
      `Vazamentos nos módulos interiores: ${interiorLeakedRays}/${effectiveIntRays} (${interiorLeakPct.toFixed(2)}%)`,
      `Malhas ativas (perto): ${drawCallsNear} draw calls · ${ctx.nearTrisCount} triângulos estáticos (${ctx.totalTrisCount} total com LOD)`,
      `Aberturas intencionais excluídas: ${excludedIds.length > 0 ? excludedIds.join(', ') : 'nenhuma atingida'}`,
    ];
    if (topLeaks.length > 0) {
      lines.push(`\nTop ${topLeaks.length} pontos de saída:`);
      for (let i = 0; i < topLeaks.length; i++) {
        const pt = topLeaks[i];
        lines.push(
          `- [${pt.module}] (${pt.localPos.join(', ')}) — ${pt.reason}`,
        );
      }
    } else {
      lines.push('\nNenhum vazamento de luz detectado nos módulos interiores ou convés.');
    }

    return {
      totalRays: TOTAL_RAYS,
      effectiveRays,
      leakedRays,
      leakPct,
      interiorRays,
      interiorLeakedRays,
      interiorLeakPct,
      excludedIntentionalRays,
      excludedIds,
      topLeaks,
      allLeakPoints: allLeaks,
      drawCallsNear,
      trianglesNear: ctx.nearTrisCount,
      trianglesTotal: ctx.totalTrisCount,
      formattedText: lines.join('\n'),
    };
  }
