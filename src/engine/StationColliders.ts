export type StationModule =
  | 'core'
  | 'crown'
  | 'lower'
  | 'arm0'
  | 'arm1'
  | 'arm2'
  | 'arm3'
  | 'pad0'
  | 'pad1'
  | 'pad2'
  | 'pad3'
  | 'solar'
  | 'interior-core'
  | 'interior-arm0'
  | 'interior-arm1'
  | 'interior-arm2'
  | 'interior-arm3';

export type StationZoneId =
  | 'core'
  | 'crown'
  | 'lower'
  | 'arm0'
  | 'arm1'
  | 'arm2'
  | 'arm3'
  | 'pad0'
  | 'pad1'
  | 'pad2'
  | 'pad3'
  | 'solar0-l'
  | 'solar0-r'
  | 'solar1-l'
  | 'solar1-r'
  | 'solar2-l'
  | 'solar2-r'
  | 'solar3-l'
  | 'solar3-r'
  | 'interior-core'
  | 'interior-arm0'
  | 'interior-arm1'
  | 'interior-arm2'
  | 'interior-arm3';

export type StationMeshGroup =
  | 'hull'
  | 'accent'
  | 'solar'
  | 'emissive'
  | 'intShell'
  | 'intEmissive'
  | 'spinnerTop'
  | 'spinnerBottom'
  | 'lodHull'
  | 'lodEmissive';

export type StationPieceShape = 'box' | 'cyl' | 'sphere';
export type StationCollideMode = 'none' | 'ship' | 'char' | 'both';
export type StationColliderShape = 'obb' | 'cyl' | 'sphere';

export const STATION_ARM_ANGLES = [
  0,
  Math.PI * 0.5,
  Math.PI,
  Math.PI * 1.5,
] as const;

export const STATION_PLATFORM_CENTER_R = 110;
export const STATION_PLATFORM_HALF_SIZE = 16; // 32 m x 32 m open landing pad
export const STATION_AIRLOCK_R = 94;
export const STATION_SPINNER_TOP_Y = 32.0;
export const STATION_SPINNER_BOTTOM_Y = -27.5;

export interface StationLayoutPiece {
  id: string;
  module: StationModule;
  zone: StationZoneId;
  group: StationMeshGroup;
  shape: StationPieceShape;
  x: number;
  y: number;
  z: number;
  // Box dimensions
  sx?: number;
  sy?: number;
  sz?: number;
  // Cylinder dimensions
  rt?: number;
  rb?: number;
  h?: number;
  segs?: number;
  // Sphere dimensions
  r?: number;
  wSegs?: number;
  hSegs?: number;
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  // Euler rotation (yaw = ry)
  rx?: number;
  ry?: number;
  rz?: number;
  color: number;
  collide: StationCollideMode;
  invisible?: boolean;
  // Optional collider overrides (for cylindrical towers/antennae or merged coplanar colliders)
  colliderKind?: StationColliderShape;
  colliderCenterY?: number;
  colliderSize?: [number, number, number];
  colliderRadius?: number;
  colliderY0?: number;
  colliderY1?: number;
  skipAutoCollider?: boolean;
}

export interface StationCollider {
  id: string;
  pieceId: string;
  module: StationModule;
  zone: StationZoneId;
  kind: StationColliderShape;
  collide: Exclude<StationCollideMode, 'none'>;
  invisible: boolean;
  cx: number;
  cy: number;
  cz: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  hx: number;
  hy: number;
  hz: number;
  yaw: number;
  cosYaw: number;
  sinYaw: number;
  hasYaw: boolean;
  radius: number;
  y0: number;
  y1: number;
  isDynamicDoor?: boolean;
  isNpc?: boolean;
}

export interface StationZoneBounds {
  zone: StationZoneId;
  module: StationModule;
  cx: number;
  cy: number;
  cz: number;
  radius: number;
  colliders: StationCollider[];
}

export interface StationBoundsInfo {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  sphereCenterX: number;
  sphereCenterY: number;
  sphereCenterZ: number;
  sphereRadius: number;
  gravityRadius: number;
  gravityMinY: number;
  gravityMaxY: number;
}

export interface StationInteriorBounds {
  floorMinY: number;
  coreOuterRadius: number;
  coreCamMargin: number;
  atriumHalfExtent: number;
  atriumMaxY: number;
  ringMaxY: number;
  corridorMinR: number;
  corridorMaxR: number;
  corridorHalfWidth: number;
  corridorMaxY: number;
}

export interface StationLayoutData {
  pieces: StationLayoutPiece[];
  colliders: StationCollider[];
  zones: StationZoneBounds[];
  zoneMap: Record<StationZoneId, StationZoneBounds>;
  bounds: StationBoundsInfo;
  interiorBounds: StationInteriorBounds;
  counts: {
    totalPieces: number;
    collidablePieces: number;
    obb: number;
    cyl: number;
    sphere: number;
    shipOnly: number;
    charOnly: number;
    both: number;
    invisible: number;
  };
}

export interface StationPieceAuditItem {
  id: string;
  module: StationModule;
  collide: Exclude<StationCollideMode, 'none'>;
  coveragePct: number;
  coveredSamples: number;
  totalSamples: number;
  maxGapMeters: number;
  localPos: [number, number, number];
}

export interface StationColliderGapItem {
  pieceA: string;
  pieceB: string;
  module: string;
  localPos: [number, number, number];
  gapMeters: number;
}

export interface StationWatertightLeakItem {
  localPos: [number, number, number];
  angleDeg: number;
  elevDeg: number;
  closestDist: number;
}

export interface StationCharHorizLeakItem {
  level: 'deck' | 'interior';
  localPos: [number, number, number];
  angleDeg: number;
}

export interface StationWatertightReport {
  exteriorRaysTotal: number;
  exteriorRaysBlocked: number;
  exteriorRaysAllowedCorridor: number;
  exteriorWatertightPct: number;
  exteriorLeaks: StationWatertightLeakItem[];
  charHorizRaysTotal: number;
  charHorizRaysBlocked: number;
  charHorizRaysAllowedDoorway: number;
  charHorizWatertightPct: number;
  charHorizLeaks: StationCharHorizLeakItem[];
}

export interface StationColliderAuditReport {
  totalPieces: number;
  collidablePieces: number;
  colliderCounts: {
    total: number;
    obb: number;
    cyl: number;
    sphere: number;
    ship: number;
    char: number;
    both: number;
    invisible: number;
  };
  averageCoveragePct: number;
  lowCoveragePieces: StationPieceAuditItem[];
  under100Pieces: StationPieceAuditItem[];
  detectedGaps: StationColliderGapItem[];
  watertightness: StationWatertightReport;
  formattedText: string;
}

export function createBoxCollider(
  id: string,
  pieceId: string,
  module: StationModule,
  zone: StationZoneId,
  collide: Exclude<StationCollideMode, 'none'>,
  invisible: boolean,
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  ry = 0,
  isDynamicDoor = false,
): StationCollider {
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  const hasYaw = Math.abs(ry) > 1e-4;
  const cosYaw = hasYaw ? Math.cos(ry) : 1;
  const sinYaw = hasYaw ? Math.sin(ry) : 0;
  const ex = hasYaw ? Math.abs(cosYaw) * hx + Math.abs(sinYaw) * hz : hx;
  const ez = hasYaw ? Math.abs(sinYaw) * hx + Math.abs(cosYaw) * hz : hz;
  return {
    id,
    pieceId,
    module,
    zone,
    kind: 'obb',
    collide,
    invisible,
    cx,
    cy,
    cz,
    minX: cx - ex,
    maxX: cx + ex,
    minY: cy - hy,
    maxY: cy + hy,
    minZ: cz - ez,
    maxZ: cz + ez,
    hx,
    hy,
    hz,
    yaw: ry,
    cosYaw,
    sinYaw,
    hasYaw,
    radius: Math.hypot(hx, hy, hz),
    y0: cy - hy,
    y1: cy + hy,
    isDynamicDoor,
  };
}

export function createCylCollider(
  id: string,
  pieceId: string,
  module: StationModule,
  zone: StationZoneId,
  collide: Exclude<StationCollideMode, 'none'>,
  invisible: boolean,
  cx: number,
  cz: number,
  radius: number,
  y0: number,
  y1: number,
  isNpc = false,
): StationCollider {
  const cy = (y0 + y1) * 0.5;
  const hy = Math.max(0.05, (y1 - y0) * 0.5);
  return {
    id,
    pieceId,
    module,
    zone,
    kind: 'cyl',
    collide,
    invisible,
    cx,
    cy,
    cz,
    minX: cx - radius,
    maxX: cx + radius,
    minY: y0,
    maxY: y1,
    minZ: cz - radius,
    maxZ: cz + radius,
    hx: radius,
    hy,
    hz: radius,
    yaw: 0,
    cosYaw: 1,
    sinYaw: 0,
    hasYaw: false,
    radius,
    y0,
    y1,
    isNpc,
  };
}

export function createSphereCollider(
  id: string,
  pieceId: string,
  module: StationModule,
  zone: StationZoneId,
  collide: Exclude<StationCollideMode, 'none'>,
  invisible: boolean,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
): StationCollider {
  return {
    id,
    pieceId,
    module,
    zone,
    kind: 'sphere',
    collide,
    invisible,
    cx,
    cy,
    cz,
    minX: cx - radius,
    maxX: cx + radius,
    minY: cy - radius,
    maxY: cy + radius,
    minZ: cz - radius,
    maxZ: cz + radius,
    hx: radius,
    hy: radius,
    hz: radius,
    yaw: 0,
    cosYaw: 1,
    sinYaw: 0,
    hasYaw: false,
    radius,
    y0: cy - radius,
    y1: cy + radius,
  };
}

export function recomputeZoneBounds(zb: StationZoneBounds): void {
  if (zb.colliders.length === 0) {
    zb.cx = 0;
    zb.cy = 0;
    zb.cz = 0;
    zb.radius = 0;
    return;
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < zb.colliders.length; i++) {
    const c = zb.colliders[i];
    const padX = c.isDynamicDoor ? 3.2 : 0;
    const padZ = c.isDynamicDoor ? 3.2 : 0;
    const ex =
      (c.kind === 'obb'
        ? Math.abs(c.cosYaw) * c.hx + Math.abs(c.sinYaw) * c.hz
        : c.radius) + padX;
    const ez =
      (c.kind === 'obb'
        ? Math.abs(c.sinYaw) * c.hx + Math.abs(c.cosYaw) * c.hz
        : c.radius) + padZ;
    minX = Math.min(minX, c.cx - ex);
    maxX = Math.max(maxX, c.cx + ex);
    minY = Math.min(minY, c.cy - c.hy);
    maxY = Math.max(maxY, c.cy + c.hy);
    minZ = Math.min(minZ, c.cz - ez);
    maxZ = Math.max(maxZ, c.cz + ez);
  }
  zb.cx = (minX + maxX) * 0.5;
  zb.cy = (minY + maxY) * 0.5;
  zb.cz = (minZ + maxZ) * 0.5;
  zb.radius = Math.hypot((maxX - minX) * 0.5, (maxY - minY) * 0.5, (maxZ - minZ) * 0.5);
}

/**
 * Signed/unsigned distance from point (px, py, pz) to a collider (0 if inside).
 */
export function distanceToStationCollider(
  px: number,
  py: number,
  pz: number,
  c: StationCollider,
): number {
  if (c.kind === 'obb') {
    let lx = px - c.cx;
    const ly = py - c.cy;
    let lz = pz - c.cz;
    if (c.hasYaw) {
      const dx0 = lx;
      const dz0 = lz;
      lx = dx0 * c.cosYaw - dz0 * c.sinYaw;
      lz = dx0 * c.sinYaw + dz0 * c.cosYaw;
    }
    const ox = Math.max(0, Math.abs(lx) - c.hx);
    const oy = Math.max(0, Math.abs(ly) - c.hy);
    const oz = Math.max(0, Math.abs(lz) - c.hz);
    return Math.hypot(ox, oy, oz);
  }
  if (c.kind === 'cyl') {
    const rHoriz = Math.hypot(px - c.cx, pz - c.cz);
    const or = Math.max(0, rHoriz - c.radius);
    let oy = 0;
    if (py < c.y0) oy = c.y0 - py;
    else if (py > c.y1) oy = py - c.y1;
    return Math.hypot(or, oy);
  }
  const d = Math.hypot(px - c.cx, py - c.cy, pz - c.cz);
  return Math.max(0, d - c.radius);
}

/**
 * Zero-alloc segment intersection against a single StationCollider.
 * Segment is P(t) = O + t * D for t in [0, 1], where D = E - O.
 * Returns hit parameter t in [0, 1], or > 1 if no hit.
 * Writes outward normal to outNormal[0..2] when hit.
 */
export function raycastStationColliderSegment(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  c: StationCollider,
  outNormal?: [number, number, number],
): number {
  if (c.kind === 'obb') {
    const rx0 = ox - c.cx;
    const ry0 = oy - c.cy;
    const rz0 = oz - c.cz;
    let lox = rx0;
    let loz = rz0;
    let ldx = dx;
    let ldz = dz;
    if (c.hasYaw) {
      lox = rx0 * c.cosYaw - rz0 * c.sinYaw;
      loz = rx0 * c.sinYaw + rz0 * c.cosYaw;
      ldx = dx * c.cosYaw - dz * c.sinYaw;
      ldz = dx * c.sinYaw + dz * c.cosYaw;
    }

    let tMin = 0;
    let tMax = 1;
    let hitAxis = -1;
    let hitSign = 0;

    // X slab
    if (Math.abs(ldx) < 1e-9) {
      if (lox < -c.hx || lox > c.hx) return 2;
    } else {
      const inv = 1 / ldx;
      let t1 = (-c.hx - lox) * inv;
      let t2 = (c.hx - lox) * inv;
      let s = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        s = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        hitAxis = 0;
        hitSign = s;
      }
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return 2;
    }

    // Y slab
    if (Math.abs(dy) < 1e-9) {
      if (ry0 < -c.hy || ry0 > c.hy) return 2;
    } else {
      const inv = 1 / dy;
      let t1 = (-c.hy - ry0) * inv;
      let t2 = (c.hy - ry0) * inv;
      let s = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        s = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        hitAxis = 1;
        hitSign = s;
      }
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return 2;
    }

    // Z slab
    if (Math.abs(ldz) < 1e-9) {
      if (loz < -c.hz || loz > c.hz) return 2;
    } else {
      const inv = 1 / ldz;
      let t1 = (-c.hz - loz) * inv;
      let t2 = (c.hz - loz) * inv;
      let s = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        s = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        hitAxis = 2;
        hitSign = s;
      }
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return 2;
    }

    if (outNormal) {
      let lnx = 0;
      let lny = 0;
      let lnz = 0;
      if (hitAxis === 0) lnx = hitSign;
      else if (hitAxis === 1) lny = hitSign;
      else if (hitAxis === 2) lnz = hitSign;
      else {
        // Started inside OBB: pick nearest face normal
        const px = c.hx - Math.abs(lox);
        const py = c.hy - Math.abs(ry0);
        const pz = c.hz - Math.abs(loz);
        if (px <= py && px <= pz) lnx = lox >= 0 ? 1 : -1;
        else if (py <= pz) lny = ry0 >= 0 ? 1 : -1;
        else lnz = loz >= 0 ? 1 : -1;
      }
      outNormal[0] = c.hasYaw ? lnx * c.cosYaw + lnz * c.sinYaw : lnx;
      outNormal[1] = lny;
      outNormal[2] = c.hasYaw ? -lnx * c.sinYaw + lnz * c.cosYaw : lnz;
    }
    return tMin;
  }

  if (c.kind === 'cyl') {
    let tyMin = 0;
    let tyMax = 1;
    let capSign = 0;
    if (Math.abs(dy) < 1e-9) {
      if (oy < c.y0 || oy > c.y1) return 2;
    } else {
      const invY = 1 / dy;
      let t1 = (c.y0 - oy) * invY;
      let t2 = (c.y1 - oy) * invY;
      let s = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        s = 1;
      }
      if (t1 > tyMin) {
        tyMin = t1;
        capSign = s;
      }
      if (t2 < tyMax) tyMax = t2;
      if (tyMin > tyMax) return 2;
    }

    const rx = ox - c.cx;
    const rz = oz - c.cz;
    const a = dx * dx + dz * dz;
    const rr = c.radius * c.radius;
    if (a < 1e-10) {
      if (rx * rx + rz * rz > rr) return 2;
      if (outNormal) {
        if (capSign !== 0) {
          outNormal[0] = 0;
          outNormal[1] = capSign;
          outNormal[2] = 0;
        } else {
          const rh = Math.hypot(rx, rz);
          outNormal[0] = rh > 1e-5 ? rx / rh : 1;
          outNormal[1] = 0;
          outNormal[2] = rh > 1e-5 ? rz / rh : 0;
        }
      }
      return tyMin;
    }

    const b = rx * dx + rz * dz;
    const cc = rx * rx + rz * rz - rr;
    const disc = b * b - a * cc;
    if (disc < 0) return 2;
    const sqrtD = Math.sqrt(disc);
    const tr0 = (-b - sqrtD) / a;
    const tr1 = (-b + sqrtD) / a;

    const hitFromWall = tr0 > tyMin;
    const tEnter = hitFromWall ? tr0 : tyMin;
    const tExit = Math.min(tr1, tyMax);
    if (tEnter > tExit || tEnter < 0 || tEnter > 1) return 2;

    if (outNormal) {
      if (hitFromWall) {
        const hx = rx + tEnter * dx;
        const hz = rz + tEnter * dz;
        const invR = 1 / Math.max(Math.hypot(hx, hz), 1e-5);
        outNormal[0] = hx * invR;
        outNormal[1] = 0;
        outNormal[2] = hz * invR;
      } else if (capSign !== 0) {
        outNormal[0] = 0;
        outNormal[1] = capSign;
        outNormal[2] = 0;
      } else {
        const rh = Math.hypot(rx, rz);
        outNormal[0] = rh > 1e-5 ? rx / rh : 1;
        outNormal[1] = 0;
        outNormal[2] = rh > 1e-5 ? rz / rh : 0;
      }
    }
    return tEnter;
  }

  // Sphere
  const rx = ox - c.cx;
  const ry = oy - c.cy;
  const rz = oz - c.cz;
  const a = dx * dx + dy * dy + dz * dz;
  const cc = rx * rx + ry * ry + rz * rz - c.radius * c.radius;
  if (a < 1e-10) {
    if (cc > 0) return 2;
    if (outNormal) {
      const l = Math.hypot(rx, ry, rz);
      outNormal[0] = l > 1e-5 ? rx / l : 0;
      outNormal[1] = l > 1e-5 ? ry / l : 1;
      outNormal[2] = l > 1e-5 ? rz / l : 0;
    }
    return 0;
  }
  const b = rx * dx + ry * dy + rz * dz;
  const disc = b * b - a * cc;
  if (disc < 0) return 2;
  const sqrtD = Math.sqrt(disc);
  const t0 = (-b - sqrtD) / a;
  const t1 = (-b + sqrtD) / a;
  if (t1 < 0 || t0 > 1) return 2;
  const tEnter = Math.max(0, t0);
  if (outNormal) {
    const hx = rx + tEnter * dx;
    const hy = ry + tEnter * dy;
    const hz = rz + tEnter * dz;
    const l = Math.hypot(hx, hy, hz);
    outNormal[0] = l > 1e-5 ? hx / l : 0;
    outNormal[1] = l > 1e-5 ? hy / l : 1;
    outNormal[2] = l > 1e-5 ? hz / l : 0;
  }
  return tEnter;
}
