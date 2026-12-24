import {
  distanceToStationCollider,
  raycastStationColliderSegment,
  STATION_AIRLOCK_R,
  STATION_ARM_ANGLES,
  STATION_PLATFORM_CENTER_R,
  STATION_PLATFORM_HALF_SIZE,
  StationCollider,
  StationColliderAuditReport,
  StationColliderGapItem,
  StationCharHorizLeakItem,
  StationLayoutData,
  StationLayoutPiece,
  StationPieceAuditItem,
  StationWatertightLeakItem,
  StationWatertightReport,
} from './StationColliders';

const _samplePts = new Float64Array(26 * 3);

function fillPiece26SamplePoints(p: StationLayoutPiece): void {
  let idx = 0;
  const push = (lx: number, ly: number, lz: number) => {
    // Rotate by ry (yaw) if present
    let rx = lx;
    let rz = lz;
    const yaw = p.ry ?? 0;
    if (Math.abs(yaw) > 1e-4) {
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      rx = lx * c + lz * s;
      rz = -lx * s + lz * c;
    }
    _samplePts[idx++] = p.x + rx;
    _samplePts[idx++] = p.y + ly;
    _samplePts[idx++] = p.z + rz;
  };

  if (p.shape === 'cyl') {
    const rt = p.rt ?? 1;
    const rb = p.rb ?? 1;
    const rm = (rt + rb) * 0.5;
    const hh = (p.h ?? 1) * 0.5;
    // 2 cap centers + 8 top ring + 8 mid ring + 8 bottom ring = 26 surface points
    push(0, hh, 0);
    push(0, -hh, 0);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      push(ca * rt, hh, sa * rt);
      push(ca * rm, 0, sa * rm);
      push(ca * rb, -hh, sa * rb);
    }
    return;
  }

  if (p.shape === 'sphere') {
    const r = p.r ?? 1;
    const sx = r * (p.scaleX ?? 1);
    const sy = r * (p.scaleY ?? 1);
    const sz = r * (p.scaleZ ?? 1);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          if (dx === 0 && dy === 0 && dz === 0) continue;
          const inv = 1 / Math.hypot(dx, dy, dz);
          push(dx * inv * sx, dy * inv * sy, dz * inv * sz);
        }
      }
    }
    return;
  }

  // Box: 8 corners + 12 edge midpoints + 6 face centers = 26 surface points
  const hx = (p.sx ?? 1) * 0.5;
  const hy = (p.sy ?? 1) * 0.5;
  const hz = (p.sz ?? 1) * 0.5;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (dx === 0 && dy === 0 && dz === 0) continue;
        push(dx * hx, dy * hy, dz * hz);
      }
    }
  }
}

function isIntentionalOpenSeparation(a: StationCollider, b: StationCollider): boolean {
  if (a.isNpc || b.isNpc || a.isDynamicDoor || b.isDynamicDoor) return true;
  if (a.id.includes('spinner') || b.id.includes('spinner')) return true;

  // Interior furniture / props / pillars / dais are freestanding inside walkable rooms
  if (
    a.id.startsWith('int-kiosk-') ||
    b.id.startsWith('int-kiosk-') ||
    a.id.startsWith('int-lounge-') ||
    b.id.startsWith('int-lounge-') ||
    a.id.startsWith('int-atrium-pillar') ||
    b.id.startsWith('int-atrium-pillar') ||
    a.id === 'int-core-dais' ||
    b.id === 'int-core-dais'
  ) {
    return true;
  }

  // Opposite walls or floor/ceil separated vertically across interior rooms or pad decks
  const sameArm =
    (a.module.startsWith('arm') || a.module.startsWith('pad') || a.module.startsWith('interior-arm')) &&
    (b.module.startsWith('arm') || b.module.startsWith('pad') || b.module.startsWith('interior-arm'));
  if (sameArm) {
    const armA = Math.atan2(a.cx, a.cz);
    const armB = Math.atan2(b.cx, b.cz);
    const dotDir = Math.cos(armA - armB);
    if (dotDir < 0.7 && Math.hypot(a.cx, a.cz) > 35 && Math.hypot(b.cx, b.cz) > 35) return true;
  }

  // Double-hull structural cavity between exterior shell (r=54..55) and interior concourse shell (r=30..40)
  const isExtCore = a.module === 'core' || b.module === 'core';
  const isIntShell = a.module.startsWith('interior-') || b.module.startsWith('interior-');
  if (isExtCore && isIntShell) {
    return true;
  }

  // Floor vs ceiling or rib vs opposite rib in corridors / core
  if (Math.abs(a.cy - b.cy) > 2.4 && a.maxY < b.minY - 1.5 && a.minY < 0.5 && b.maxY > 3.5) {
    return true;
  }
  if (Math.abs(b.cy - a.cy) > 2.4 && b.maxY < a.minY - 1.5 && b.minY < 0.5 && a.maxY > 3.5) {
    return true;
  }

  // Airlock doorway between left and right bulkhead or opposite side walls / curbs / antennae
  if (
    (a.id.includes('airlock-l') && b.id.includes('airlock-r')) ||
    (a.id.includes('airlock-r') && b.id.includes('airlock-l')) ||
    (a.id.includes('-wall-l') && b.id.includes('-wall-r')) ||
    (a.id.includes('-wall-r') && b.id.includes('-wall-l')) ||
    (a.id.includes('-rib-l') && b.id.includes('-rib-r')) ||
    (a.id.includes('-rib-r') && b.id.includes('-rib-l')) ||
    (a.id.includes('-curb-l') && b.id.includes('-curb-r')) ||
    (a.id.includes('-curb-r') && b.id.includes('-curb-l')) ||
    (a.id.includes('tip-fin-l') && b.id.includes('tip-fin-r')) ||
    (a.id.includes('tip-fin-r') && b.id.includes('tip-fin-l')) ||
    (a.id.includes('tip-ant-l') && b.id.includes('tip-ant-r')) ||
    (a.id.includes('tip-ant-r') && b.id.includes('tip-ant-l')) ||
    (a.id.includes('cheek-') && b.id.includes('cheek-')) ||
    (a.id.includes('portal-l-') && b.id.includes('portal-r-')) ||
    (a.id.includes('portal-r-') && b.id.includes('portal-l-'))
  ) {
    return true;
  }

  // Separate pad objects across walkable open deck (tower / svc-kiosk / curbs)
  if (
    (a.id.includes('tower') || a.id.includes('svc-kiosk') || a.id.includes('curb-') || a.id.includes('airlock-')) &&
    (b.id.includes('tower') || b.id.includes('svc-kiosk') || b.id.includes('curb-') || b.id.includes('airlock-')) &&
    (a.cy + b.cy) * 0.5 > -0.2
  ) {
    const isPadCurbOrWallSeam =
      (a.id.includes('curb-tip') && (b.id.includes('curb-l') || b.id.includes('curb-r'))) ||
      (b.id.includes('curb-tip') && (a.id.includes('curb-l') || a.id.includes('curb-r'))) ||
      (a.id.includes('airlock-l') && b.id.includes('curb-l')) ||
      (b.id.includes('airlock-l') && a.id.includes('curb-l')) ||
      (a.id.includes('airlock-r') && b.id.includes('curb-r')) ||
      (b.id.includes('airlock-r') && a.id.includes('curb-r'));
    if (!isPadCurbOrWallSeam) return true;
  }
  if (a.id.includes('svc-kiosk') || b.id.includes('svc-kiosk')) {
    return true;
  }

  // Opposite clerestory walls across atrium
  if (a.id.startsWith('int-core-clerestory') && b.id.startsWith('int-core-clerestory')) {
    return true;
  }

  // Opposite interior-core walls across the hall
  if (
    (a.id.startsWith('int-core-wall-') || a.id.startsWith('core-ext-char-wall-')) &&
    (b.id.startsWith('int-core-wall-') || b.id.startsWith('core-ext-char-wall-'))
  ) {
    const dot = a.cx * b.cx + a.cz * b.cz;
    if (dot < 0.7 * Math.hypot(a.cx, a.cz) * Math.hypot(b.cx, b.cz)) return true;
  }

  // Opposite or stepped floor/ceil in core (ring ceil vs clerestory/atrium, or ring ceil above arm exterior)
  if (a.id.startsWith('int-core-ring-ceil-') && b.id.startsWith('int-core-ring-ceil-')) {
    return true;
  }
  if (
    (a.id.startsWith('int-core-ring-ceil-') && b.module.startsWith('interior-arm')) ||
    (b.id.startsWith('int-core-ring-ceil-') && a.module.startsWith('interior-arm'))
  ) {
    return true;
  }

  // Pad under-belly keel attaches directly under pad-floor, not across space to arm-floor / tip-fin
  if (
    (a.id.includes('keel') && !/^pad\d-floor$/.test(b.id) && !b.id.includes('bridge')) ||
    (b.id.includes('keel') && !/^pad\d-floor$/.test(a.id) && !a.id.includes('bridge'))
  ) {
    return true;
  }

  // Alcove walls (r=36.8) flare behind portal cheek walls (int-core-portal-l/r) away from corridor walls
  if (
    (a.id.startsWith('int-core-wall-') && b.module.startsWith('interior-arm')) ||
    (b.id.startsWith('int-core-wall-') && a.module.startsWith('interior-arm'))
  ) {
    return true;
  }

  return false;
}

function closestPointOnCollider(
  px: number,
  py: number,
  pz: number,
  c: StationCollider,
): [number, number, number] {
  if (c.kind === 'obb') {
    const dx = px - c.cx;
    const dy = py - c.cy;
    const dz = pz - c.cz;
    const lx = c.hasYaw ? dx * c.cosYaw - dz * c.sinYaw : dx;
    const lz = c.hasYaw ? dx * c.sinYaw + dz * c.cosYaw : dz;
    const cx = Math.min(Math.max(lx, -c.hx), c.hx);
    const cy = Math.min(Math.max(dy, -c.hy), c.hy);
    const cz = Math.min(Math.max(lz, -c.hz), c.hz);
    return [
      c.cx + (c.hasYaw ? cx * c.cosYaw + cz * c.sinYaw : cx),
      c.cy + cy,
      c.cz + (c.hasYaw ? -cx * c.sinYaw + cz * c.cosYaw : cz),
    ];
  }
  if (c.kind === 'cyl') {
    const dx = px - c.cx;
    const dz = pz - c.cz;
    const rh = Math.hypot(dx, dz);
    const s = rh > c.radius ? c.radius / rh : 1;
    return [
      c.cx + dx * s,
      Math.min(Math.max(py, c.y0), c.y1),
      c.cz + dz * s,
    ];
  }
  const dx = px - c.cx;
  const dy = py - c.cy;
  const dz = pz - c.cz;
  const d = Math.hypot(dx, dy, dz);
  const s = d > c.radius ? c.radius / d : 1;
  return [c.cx + dx * s, c.cy + dy * s, c.cz + dz * s];
}

function minColliderPairGap(a: StationCollider, b: StationCollider): {
  gap: number;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
} {
  // Seed from clamped AABB overlap region so intersecting rotated OBBs find their touching point immediately
  const sx = (Math.max(a.minX, b.minX) + Math.min(a.maxX, b.maxX)) * 0.5;
  const sy = (Math.max(a.minY, b.minY) + Math.min(a.maxY, b.maxY)) * 0.5;
  const sz = (Math.max(a.minZ, b.minZ) + Math.min(a.maxZ, b.maxZ)) * 0.5;

  let bestGap = Infinity;
  let bestAx = a.cx;
  let bestAy = a.cy;
  let bestAz = a.cz;
  let bestBx = b.cx;
  let bestBy = b.cy;
  let bestBz = b.cz;

  const seeds: ReadonlyArray<[number, number, number]> = [
    [sx, sy, sz],
    [b.cx, b.cy, b.cz],
    [a.cx, a.cy, a.cz],
  ];
  for (let s = 0; s < seeds.length; s++) {
    let [ax, ay, az] = closestPointOnCollider(seeds[s][0], seeds[s][1], seeds[s][2], a);
    let [bx, by, bz] = closestPointOnCollider(ax, ay, az, b);
    for (let iter = 0; iter < 4; iter++) {
      [ax, ay, az] = closestPointOnCollider(bx, by, bz, a);
      [bx, by, bz] = closestPointOnCollider(ax, ay, az, b);
    }
    const g = Math.hypot(bx - ax, by - ay, bz - az);
    if (g < bestGap) {
      bestGap = g;
      bestAx = ax;
      bestAy = ay;
      bestAz = az;
      bestBx = bx;
      bestBy = by;
      bestBz = bz;
      if (bestGap <= 0.001) break;
    }
  }
  return {
    gap: bestGap,
    ax: bestAx,
    ay: bestAy,
    az: bestAz,
    bx: bestBx,
    by: bestBy,
    bz: bestBz,
  };
}

function isGapBridgedByThirdCollider(
  a: StationCollider,
  b: StationCollider,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  allColliders: readonly StationCollider[],
): boolean {
  const mx = (ax + bx) * 0.5;
  const my = (ay + by) * 0.5;
  const mz = (az + bz) * 0.5;
  for (let k = 0; k < allColliders.length; k++) {
    const c = allColliders[k];
    if (c === a || c === b || c.isNpc || c.isDynamicDoor) continue;
    const compat =
      (a.collide === c.collide || c.collide === 'both' || a.collide === 'both') &&
      (b.collide === c.collide || c.collide === 'both' || b.collide === 'both');
    if (!compat) continue;
    if (distanceToStationCollider(mx, my, mz, c) <= 0.35) {
      return true;
    }
  }
  return false;
}

function runWatertightnessScans(
  layout: StationLayoutData,
  allColliders: readonly StationCollider[],
): StationWatertightReport {
  // 1. Exterior-to-center 400-ray Fibonacci sphere scan
  const EXTERIOR_RAYS = 400;
  const RAY_START_R = 180;
  const CORE_BREACH_R = 30;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  let exteriorBlocked = 0;
  let exteriorAllowedCorridor = 0;
  const exteriorLeaks: StationWatertightLeakItem[] = [];

  for (let i = 0; i < EXTERIOR_RAYS; i++) {
    const ny = 1 - ((i + 0.5) / EXTERIOR_RAYS) * 2;
    const radXZ = Math.sqrt(Math.max(0, 1 - ny * ny));
    const theta = goldenAngle * i;
    const nx = Math.cos(theta) * radXZ;
    const nz = Math.sin(theta) * radXZ;

    const ox = nx * RAY_START_R;
    const oy = ny * RAY_START_R;
    const oz = nz * RAY_START_R;
    const dx = -ox;
    const dy = -oy;
    const dz = -oz;

    let bestT = 2;
    let hitCol: StationCollider | null = null;
    for (let j = 0; j < allColliders.length; j++) {
      const c = allColliders[j];
      if (c.collide === 'char' || c.isDynamicDoor) continue;
      const t = raycastStationColliderSegment(ox, oy, oz, dx, dy, dz, c);
      if (t < bestT) {
        bestT = t;
        hitCol = c;
      }
    }

    const hx = ox + bestT * dx;
    const hy = oy + bestT * dy;
    const hz = oz + bestT * dz;
    const hitOriginDist = hitCol ? Math.hypot(hx, hy, hz) : 0;

    let isAllowedAirlockPath = false;
    for (let k = 0; k < 4; k++) {
      const a = STATION_ARM_ANGLES[k];
      const fx = Math.sin(a);
      const fz = Math.cos(a);
      const rx = Math.cos(a);
      const rz = -Math.sin(a);
      const alongDir = nx * fx + nz * fz;
      if (alongDir > 0.92 && Math.abs(ny) < 0.06) {
        const latAt94 = Math.abs((nx * rx + nz * rz) * STATION_AIRLOCK_R);
        const yAt94 = ny * STATION_AIRLOCK_R;
        if (latAt94 <= 2.35 && yAt94 >= -0.1 && yAt94 <= 3.55) {
          isAllowedAirlockPath = true;
          break;
        }
      }
    }

    // Solid exterior polar armor / spinners at top & bottom poles sit at |y| = 26..29 m from center
    const hitExteriorPolarCap =
      hitCol !== null &&
      (hitCol.id === 'lower-cone' ||
        hitCol.id === 'lower-comms' ||
        hitCol.id === 'lower-spinner-sweep' ||
        hitCol.id === 'crown-base' ||
        hitCol.id === 'crown-dome' ||
        hitCol.id === 'crown-spinner-sweep');

    if (hitCol && (hitOriginDist >= CORE_BREACH_R || hitExteriorPolarCap)) {
      exteriorBlocked++;
    } else if (isAllowedAirlockPath) {
      exteriorAllowedCorridor++;
    } else {
      const angleDeg = ((Math.atan2(nx, nz) * 180) / Math.PI + 360) % 360;
      const elevDeg = (Math.asin(Math.max(-1, Math.min(1, ny))) * 180) / Math.PI;
      exteriorLeaks.push({
        localPos: [
          Number((nx * CORE_BREACH_R).toFixed(2)),
          Number((ny * CORE_BREACH_R).toFixed(2)),
          Number((nz * CORE_BREACH_R).toFixed(2)),
        ],
        angleDeg: Number(angleDeg.toFixed(1)),
        elevDeg: Number(elevDeg.toFixed(1)),
        closestDist: Number(hitOriginDist.toFixed(2)),
      });
    }
  }

  const effectiveExterior = EXTERIOR_RAYS - exteriorAllowedCorridor;
  const exteriorWatertightPct =
    effectiveExterior > 0 ? (exteriorBlocked / effectiveExterior) * 100 : 100;

  // 2. Character horizontal watertightness scan (interior core floor/upper + pad deck curbs/airlocks)
  const charHorizLeaks: StationCharHorizLeakItem[] = [];
  let charHorizTotal = 0;
  let charHorizBlocked = 0;
  let charHorizAllowedDoorway = 0;

  const isDoorwayCorridorRay = (cosA: number, sinA: number): boolean => {
    for (let k = 0; k < 4; k++) {
      const a = STATION_ARM_ANGLES[k];
      const fx = Math.sin(a);
      const fz = Math.cos(a);
      const rx = Math.cos(a);
      const rz = -Math.sin(a);
      const dotF = sinA * fx + cosA * fz;
      const latAtAirlock = Math.abs((sinA * rx + cosA * rz) * STATION_AIRLOCK_R);
      if (dotF > 0.95 && latAtAirlock <= 2.3) return true;
    }
    return false;
  };

  // Core interior at waist height y = 1.0 (144 rays):
  // - Outside the 4 corridors, must hit core perimeter <= 38 m.
  // - Inside any of the 4 corridors (|u| < 3.0 at r = 30), must hit corridor side wall <= 95 m OR exit cleanly through airlock doorway!
  for (let i = 0; i < 144; i++) {
    charHorizTotal++;
    const rad = (i / 144) * Math.PI * 2;
    const dxDir = Math.sin(rad);
    const dzDir = Math.cos(rad);
    const rayLen = 120;
    const dx = dxDir * rayLen;
    const dz = dzDir * rayLen;

    let bestT = 2;
    let hitCol: StationCollider | null = null;
    for (let j = 0; j < allColliders.length; j++) {
      const c = allColliders[j];
      if (c.collide === 'ship' || c.isDynamicDoor || c.isNpc) continue;
      const t = raycastStationColliderSegment(0, 1.0, 0, dx, 0, dz, c);
      if (t < bestT) {
        bestT = t;
        hitCol = c;
      }
    }

    const hitDist = hitCol ? bestT * rayLen : Infinity;
    let entersCorridor = false;
    for (let k = 0; k < 4; k++) {
      const a = STATION_ARM_ANGLES[k];
      const fx = Math.sin(a);
      const fz = Math.cos(a);
      const rx = Math.cos(a);
      const rz = -Math.sin(a);
      if (dxDir * fx + dzDir * fz > 0.96 && Math.abs((dxDir * rx + dzDir * rz) * 30) <= 3.1) {
        entersCorridor = true;
        break;
      }
    }

    const maxAllowedDist = entersCorridor ? STATION_AIRLOCK_R + 1.5 : 38.0;
    if (hitDist <= maxAllowedDist) {
      charHorizBlocked++;
    } else if (isDoorwayCorridorRay(dzDir, dxDir)) {
      charHorizAllowedDoorway++;
    } else {
      charHorizLeaks.push({
        level: 'interior',
        localPos: [
          Number((dxDir * 38).toFixed(2)),
          1.0,
          Number((dzDir * 38).toFixed(2)),
        ],
        angleDeg: Number((((rad * 180) / Math.PI + 360) % 360).toFixed(1)),
      });
    }
  }

  // Core interior upper lintel height y = 5.4 (72 rays): must hit portal lintels/walls <= 38 m with NO corridor escape
  for (let i = 0; i < 72; i++) {
    charHorizTotal++;
    const rad = (i / 72) * Math.PI * 2;
    const dxDir = Math.sin(rad);
    const dzDir = Math.cos(rad);
    const rayLen = 120;
    let bestT = 2;
    for (let j = 0; j < allColliders.length; j++) {
      const c = allColliders[j];
      if (c.collide === 'ship' || c.isDynamicDoor || c.isNpc) continue;
      const t = raycastStationColliderSegment(0, 5.4, 0, dxDir * rayLen, 0, dzDir * rayLen, c);
      if (t < bestT) bestT = t;
    }
    const hitDist = bestT <= 1 ? bestT * rayLen : Infinity;
    if (hitDist <= 38.0) {
      charHorizBlocked++;
    } else {
      charHorizLeaks.push({
        level: 'interior',
        localPos: [
          Number((dxDir * 38).toFixed(2)),
          5.4,
          Number((dzDir * 38).toFixed(2)),
        ],
        angleDeg: Number((((rad * 180) / Math.PI + 360) % 360).toFixed(1)),
      });
    }
  }

  // Pad deck curbs & airlocks on all 4 pads at y = 0.28
  for (let k = 0; k < 4; k++) {
    const a = STATION_ARM_ANGLES[k];
    const px = Math.sin(a) * STATION_PLATFORM_CENTER_R;
    const pz = Math.cos(a) * STATION_PLATFORM_CENTER_R;
    const fx = Math.sin(a);
    const fz = Math.cos(a);
    const rx = Math.cos(a);
    const rz = -Math.sin(a);

    for (let i = 0; i < 64; i++) {
      charHorizTotal++;
      const rad = (i / 64) * Math.PI * 2;
      const dxDir = Math.sin(rad);
      const dzDir = Math.cos(rad);
      const rayLen = 30;
      let bestT = 2;
      for (let j = 0; j < allColliders.length; j++) {
        const c = allColliders[j];
        if (c.collide === 'ship' || c.isDynamicDoor || c.isNpc) continue;
        const t = raycastStationColliderSegment(px, 0.28, pz, dxDir * rayLen, 0, dzDir * rayLen, c);
        if (t < bestT) bestT = t;
      }

      const dotTowardCore = -(dxDir * fx + dzDir * fz);
      const latAtAirlock =
        dotTowardCore > 0.7
          ? Math.abs((dxDir * rx + dzDir * rz) * ((STATION_PLATFORM_CENTER_R - STATION_AIRLOCK_R) / dotTowardCore))
          : 999;
      const isPadAirlockDoor = dotTowardCore > 0.7 && latAtAirlock <= 2.3;

      if (bestT <= 1) {
        charHorizBlocked++;
      } else if (isPadAirlockDoor) {
        charHorizAllowedDoorway++;
      } else {
        charHorizLeaks.push({
          level: 'deck',
          localPos: [
            Number((px + dxDir * 16).toFixed(2)),
            0.28,
            Number((pz + dzDir * 16).toFixed(2)),
          ],
          angleDeg: Number((((rad * 180) / Math.PI + 360) % 360).toFixed(1)),
        });
      }
    }
  }

  void layout;
  const effectiveChar = charHorizTotal - charHorizAllowedDoorway;
  const charHorizWatertightPct =
    effectiveChar > 0 ? (charHorizBlocked / effectiveChar) * 100 : 100;

  return {
    exteriorRaysTotal: EXTERIOR_RAYS,
    exteriorRaysBlocked: exteriorBlocked,
    exteriorRaysAllowedCorridor: exteriorAllowedCorridor,
    exteriorWatertightPct,
    exteriorLeaks,
    charHorizRaysTotal: charHorizTotal,
    charHorizRaysBlocked: charHorizBlocked,
    charHorizRaysAllowedDoorway: charHorizAllowedDoorway,
    charHorizWatertightPct,
    charHorizLeaks,
  };
}

export function auditStationColliders(
  layout: StationLayoutData,
  extraDynamicColliders?: readonly StationCollider[],
): StationColliderAuditReport {
  const allColliders = extraDynamicColliders
    ? [...layout.colliders, ...extraDynamicColliders]
    : layout.colliders;

  const colliderCounts = {
    total: allColliders.length,
    obb: 0,
    cyl: 0,
    sphere: 0,
    ship: 0,
    char: 0,
    both: 0,
    invisible: 0,
  };

  for (let i = 0; i < allColliders.length; i++) {
    const c = allColliders[i];
    if (c.kind === 'obb') colliderCounts.obb++;
    else if (c.kind === 'cyl') colliderCounts.cyl++;
    else colliderCounts.sphere++;
    if (c.collide === 'ship') colliderCounts.ship++;
    else if (c.collide === 'char') colliderCounts.char++;
    else colliderCounts.both++;
    if (c.invisible) colliderCounts.invisible++;
  }

  const MAX_GAP_METERS = 0.15;
  const lowCoveragePieces: StationPieceAuditItem[] = [];
  const under100Pieces: StationPieceAuditItem[] = [];
  let coverageSum = 0;
  let auditedCount = 0;

  for (let i = 0; i < layout.pieces.length; i++) {
    const p = layout.pieces[i];
    if (p.collide === 'none') continue;
    auditedCount++;
    fillPiece26SamplePoints(p);

    const needShip = p.collide === 'ship' || p.collide === 'both';
    const needChar = p.collide === 'char' || p.collide === 'both';

    let covered = 0;
    let worstGap = 0;

    for (let s = 0; s < 26; s++) {
      const px = _samplePts[s * 3];
      const py = _samplePts[s * 3 + 1];
      const pz = _samplePts[s * 3 + 2];

      let minShipDist = needShip ? Infinity : 0;
      let minCharDist = needChar ? Infinity : 0;

      for (let j = 0; j < allColliders.length; j++) {
        const c = allColliders[j];
        const coversShip = c.collide === 'ship' || c.collide === 'both';
        const coversChar = c.collide === 'char' || c.collide === 'both';
        if ((needShip && coversShip) || (needChar && coversChar)) {
          const d = distanceToStationCollider(px, py, pz, c);
          if (needShip && coversShip && d < minShipDist) minShipDist = d;
          if (needChar && coversChar && d < minCharDist) minCharDist = d;
          if ((!needShip || minShipDist <= 0.001) && (!needChar || minCharDist <= 0.001)) {
            break;
          }
        }
      }

      const ptGap = Math.max(minShipDist, minCharDist);
      if (ptGap > worstGap) worstGap = ptGap;
      if (ptGap <= MAX_GAP_METERS) {
        covered++;
      }
    }

    const covPct = (covered / 26) * 100;
    coverageSum += covPct;
    if (covPct < 100) {
      const item: StationPieceAuditItem = {
        id: p.id,
        module: p.module,
        collide: p.collide,
        coveragePct: covPct,
        coveredSamples: covered,
        totalSamples: 26,
        maxGapMeters: worstGap,
        localPos: [
          Number(p.x.toFixed(1)),
          Number(p.y.toFixed(1)),
          Number(p.z.toFixed(1)),
        ],
      };
      under100Pieces.push(item);
      if (covPct < 90) {
        lowCoveragePieces.push(item);
      }
    }
  }

  // Adjacent structural collider gap scan (> 0.8 m unbridged seam proximity <= 4.5 m)
  const detectedGaps: StationColliderGapItem[] = [];
  for (let i = 0; i < allColliders.length; i++) {
    const a = allColliders[i];
    for (let j = i + 1; j < allColliders.length; j++) {
      const b = allColliders[j];
      const sameCategory =
        a.collide === b.collide || a.collide === 'both' || b.collide === 'both';
      if (!sameCategory) continue;
      if (isIntentionalOpenSeparation(a, b)) continue;

      const { gap, ax, ay, az, bx, by, bz } = minColliderPairGap(a, b);
      if (gap > 0.8 && gap <= 4.5) {
        if (isGapBridgedByThirdCollider(a, b, ax, ay, az, bx, by, bz, allColliders)) {
          continue;
        }
        detectedGaps.push({
          pieceA: a.pieceId,
          pieceB: b.pieceId,
          module: a.module === b.module ? a.module : `${a.module} ↔ ${b.module}`,
          localPos: [
            Number(((ax + bx) * 0.5).toFixed(1)),
            Number(((ay + by) * 0.5).toFixed(1)),
            Number(((az + bz) * 0.5).toFixed(1)),
          ],
          gapMeters: Number(gap.toFixed(2)),
        });
      }
    }
  }

  const watertightness = runWatertightnessScans(layout, allColliders);
  const averageCoveragePct = auditedCount > 0 ? coverageSum / auditedCount : 100;

  const lines: string[] = [
    '=== Auditoria de Colisores da Estação ===',
    `Peças totais no layout: ${layout.pieces.length} (${auditedCount} colidíveis)`,
    `Colisores ativos: ${colliderCounts.total} (OBB: ${colliderCounts.obb}, Cilindro: ${colliderCounts.cyl}, Esfera: ${colliderCounts.sphere})`,
    `Categorias: nave=${colliderCounts.ship}, pers=${colliderCounts.char}, ambos=${colliderCounts.both}, invisíveis=${colliderCounts.invisible}`,
    `Cobertura média: ${averageCoveragePct.toFixed(1)}% | Abaixo de 100%: ${under100Pieces.length}`,
    `Vãos estruturais (> 0,8 m): ${detectedGaps.length}`,
    `Estanqueidade exterior (${watertightness.exteriorRaysTotal} raios): ${watertightness.exteriorWatertightPct.toFixed(1)}% (${watertightness.exteriorRaysBlocked}/${watertightness.exteriorRaysTotal - watertightness.exteriorRaysAllowedCorridor} bloqueados, ${watertightness.exteriorRaysAllowedCorridor} em airlocks)`,
    `Varredura horizontal personagem (${watertightness.charHorizRaysTotal} raios): ${watertightness.charHorizWatertightPct.toFixed(1)}% (${watertightness.charHorizRaysBlocked}/${watertightness.charHorizRaysTotal - watertightness.charHorizRaysAllowedDoorway} bloqueados, ${watertightness.charHorizRaysAllowedDoorway} em portas)`,
  ];

  if (under100Pieces.length > 0) {
    lines.push(`\nPeças com cobertura < 100% (${under100Pieces.length}):`);
    for (let i = 0; i < under100Pieces.length; i++) {
      const item = under100Pieces[i];
      lines.push(
        `- ${item.id} [${item.module}, ${item.collide}] pos (${item.localPos.join(', ')}): ${item.coveragePct.toFixed(1)}% (${item.coveredSamples}/26, lacuna ${item.maxGapMeters.toFixed(2)} m)`,
      );
    }
  }

  if (detectedGaps.length > 0) {
    lines.push(`\nVãos adjacentes > 0,8 m (${detectedGaps.length}):`);
    for (let i = 0; i < detectedGaps.length; i++) {
      const g = detectedGaps[i];
      lines.push(
        `- ${g.pieceA} ↔ ${g.pieceB} [${g.module}] pos (${g.localPos.join(', ')}): vão ${g.gapMeters.toFixed(2)} m`,
      );
    }
  }

  if (watertightness.exteriorLeaks.length > 0) {
    lines.push(`\nVazamentos exteriores (< 30 m): ${watertightness.exteriorLeaks.length}`);
    for (let i = 0; i < Math.min(20, watertightness.exteriorLeaks.length); i++) {
      const l = watertightness.exteriorLeaks[i];
      lines.push(
        `- pos (${l.localPos.join(', ')}) az=${l.angleDeg}° el=${l.elevDeg}° dist=${l.closestDist} m`,
      );
    }
  }

  if (watertightness.charHorizLeaks.length > 0) {
    lines.push(`\nVazamentos horizontais personagem: ${watertightness.charHorizLeaks.length}`);
    for (let i = 0; i < Math.min(20, watertightness.charHorizLeaks.length); i++) {
      const l = watertightness.charHorizLeaks[i];
      lines.push(`- [${l.level}] pos (${l.localPos.join(', ')}) ang=${l.angleDeg}°`);
    }
  }

  return {
    totalPieces: layout.pieces.length,
    collidablePieces: auditedCount,
    colliderCounts,
    averageCoveragePct,
    lowCoveragePieces,
    under100Pieces,
    detectedGaps,
    watertightness,
    formattedText: lines.join('\n'),
  };
}
