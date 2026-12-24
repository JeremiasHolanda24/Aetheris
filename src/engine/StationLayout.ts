import {
  createBoxCollider,
  createCylCollider,
  createSphereCollider,
  recomputeZoneBounds,
  STATION_AIRLOCK_R,
  STATION_ARM_ANGLES,
  STATION_PLATFORM_CENTER_R,
  STATION_PLATFORM_HALF_SIZE,
  STATION_SPINNER_BOTTOM_Y,
  STATION_SPINNER_TOP_Y,
  StationCollideMode,
  StationCollider,
  StationColliderShape,
  StationInteriorBounds,
  StationLayoutData,
  StationLayoutPiece,
  StationMeshGroup,
  StationModule,
  StationZoneBounds,
  StationZoneId,
} from './StationColliders';

export * from './StationColliders';
export { auditStationColliders } from './StationAudit';

const COLOR_DARK_HULL = 0x1b2232;
const COLOR_DECK = 0x222b3d;
const COLOR_ARM_STEEL = 0x2d3852;
const COLOR_VIOLET = 0x6d28d9;
const COLOR_DEEP_VIOLET = 0x4c1d95;
const COLOR_TURQUOISE = 0x0d9488;
const COLOR_SOLAR_CELL = 0x0f3b5e;
const COLOR_AMBER = 0xf59e0b;
const COLOR_CYAN = 0x38bdf8;
const COLOR_WARM_TRIM = 0xfbbf24;
const COLOR_INT_FLOOR = 0x222a3f;
const COLOR_INT_WALL = 0x2b344d;
const COLOR_INT_CEIL = 0x1c2336;
const COLOR_INT_PILLAR = 0x3a4768;
const COLOR_COUNTER = 0x334155;
const COLOR_BENCH = 0x475569;

const DEG2RAD = Math.PI / 180;

function addDigitPieceSegments(
  pieces: StationLayoutPiece[],
  digit: 1 | 2 | 3 | 4,
  armIdx: number,
  cx: number,
  cy: number,
  cz: number,
  armAngle: number,
  scale: number,
  color: number,
): void {
  const maskByDigit: Record<number, number> = {
    1: 0b0000110,
    2: 0b1011011,
    3: 0b1001111,
    4: 0b1100110,
  };
  const mask = maskByDigit[digit];
  const w = 1.6 * scale;
  const h = 2.6 * scale;
  const t = 0.28 * scale;
  const thickY = 0.06;

  const fx = Math.sin(armAngle);
  const fz = Math.cos(armAngle);
  const rx = Math.cos(armAngle);
  const rz = -Math.sin(armAngle);
  const moduleName = `pad${armIdx}` as StationModule;
  const zoneName = `pad${armIdx}` as StationZoneId;

  const pushSeg = (segName: string, lx: number, lz: number, sw: number, sd: number) => {
    pieces.push({
      id: `pad${armIdx}-digit-${segName}`,
      module: moduleName,
      zone: zoneName,
      group: 'emissive',
      shape: 'box',
      x: cx + rx * lx + fx * lz,
      y: cy,
      z: cz + rz * lx + fz * lz,
      sx: sw,
      sy: thickY,
      sz: sd,
      ry: armAngle,
      color,
      collide: 'none',
    });
  };

  if (mask & 0b0000001) pushSeg('a', 0, h * 0.5, w, t);
  if (mask & 0b0000010) pushSeg('b', w * 0.5, h * 0.25, t, h * 0.5);
  if (mask & 0b0000100) pushSeg('c', w * 0.5, -h * 0.25, t, h * 0.5);
  if (mask & 0b0001000) pushSeg('d', 0, -h * 0.5, w, t);
  if (mask & 0b0010000) pushSeg('e', -w * 0.5, -h * 0.25, t, h * 0.5);
  if (mask & 0b0100000) pushSeg('f', -w * 0.5, h * 0.25, t, h * 0.5);
  if (mask & 0b1000000) pushSeg('g', 0, 0, w, t);
}

export function generateStationLayout(): StationLayoutData {
  const pieces: StationLayoutPiece[] = [];

  // =========================================================================
  // 1. CENTRAL CORE, CROWN & LOWER COMMS (cylindrical hull + rings + spire)
  // =========================================================================
  pieces.push(
    {
      id: 'core-hull-lower',
      module: 'core',
      zone: 'core',
      group: 'hull',
      shape: 'cyl',
      x: 0,
      y: -9.5,
      z: 0,
      rt: 55,
      rb: 51,
      h: 14,
      segs: 16,
      color: COLOR_DARK_HULL,
      collide: 'both', // Below interior floor (y <= -2.5), solid for ship and char
    },
    {
      id: 'core-hull-upper',
      module: 'core',
      zone: 'core',
      group: 'hull',
      shape: 'cyl',
      x: 0,
      y: 14.0,
      z: 0,
      rt: 52,
      rb: 55,
      h: 16,
      segs: 16,
      color: COLOR_ARM_STEEL,
      collide: 'ship', // Ship collides across full cylinder; char interior atrium reaches y=10
    },
    {
      id: 'core-hull-mid-ship',
      module: 'core',
      zone: 'core',
      group: 'hull',
      shape: 'cyl',
      x: 0,
      y: 1.75,
      z: 0,
      rt: 55,
      rb: 55,
      h: 9.0,
      segs: 16,
      color: COLOR_DARK_HULL,
      collide: 'ship',
      invisible: true, // Seals core lower-ring-window-upper seam for ships (y = -2.75 .. +6.25)
    },
    {
      id: 'core-upper-char-cap',
      module: 'core',
      zone: 'core',
      group: 'hull',
      shape: 'cyl',
      x: 0,
      y: 16.3,
      z: 0,
      rt: 52,
      rb: 55,
      h: 11.4,
      segs: 16,
      color: COLOR_ARM_STEEL,
      collide: 'char',
      invisible: true, // Exterior top hull above interior ceiling (y = 10.6 .. 22.0) for jetpack
    },
    {
      id: 'crown-base',
      module: 'crown',
      zone: 'crown',
      group: 'hull',
      shape: 'cyl',
      x: 0,
      y: 25.0,
      z: 0,
      rt: 32,
      rb: 46,
      h: 10,
      segs: 16,
      color: COLOR_DARK_HULL,
      collide: 'both',
    },
    {
      id: 'lower-cone',
      module: 'lower',
      zone: 'lower',
      group: 'hull',
      shape: 'cyl',
      x: 0,
      y: -21.0,
      z: 0,
      rt: 20,
      rb: 44,
      h: 10,
      segs: 12,
      color: COLOR_DARK_HULL,
      collide: 'both',
    },
    {
      id: 'crown-spire',
      module: 'crown',
      zone: 'crown',
      group: 'hull',
      shape: 'cyl',
      x: 0,
      y: 36.0,
      z: 0,
      rt: 1.8,
      rb: 4.5,
      h: 16,
      segs: 8,
      color: COLOR_ARM_STEEL,
      collide: 'both',
    },
    {
      id: 'lower-comms',
      module: 'lower',
      zone: 'lower',
      group: 'hull',
      shape: 'cyl',
      x: 0,
      y: -31.0,
      z: 0,
      rt: 1.4,
      rb: 3.2,
      h: 12,
      segs: 8,
      color: COLOR_ARM_STEEL,
      collide: 'both',
    },
    // Core violet outer ring (segmented around the 4 arm corridor portals so it never blocks corridor interiors)
    ...(() => {
      const ringSegs: StationLayoutPiece[] = [];
      for (let i = 0; i < 16; i++) {
        const aMid = (i / 16) * Math.PI * 2 + Math.PI / 16;
        const mod4 = i % 4;
        if (mod4 === 1 || mod4 === 2) {
          ringSegs.push({
            id: `core-ring-1-${i}`,
            module: 'core',
            zone: 'core',
            group: 'accent',
            shape: 'box',
            x: Math.sin(aMid) * 54.71,
            y: 2.2,
            z: Math.cos(aMid) * 54.71,
            sx: 22.6,
            sy: 3.2,
            sz: 1.4,
            ry: aMid,
            color: COLOR_DEEP_VIOLET,
            collide: 'ship',
          });
        } else {
          // Arm-adjacent octant: trim |u| < 4.1 so the corridor tunnel stays completely clear
          const k = Math.floor(i / 4);
          const armAngle = STATION_ARM_ANGLES[mod4 === 0 ? k : (k + 1) % 4];
          const side = mod4 === 0 ? 1 : -1;
          const fx = Math.sin(armAngle);
          const fz = Math.cos(armAngle);
          const rx = Math.cos(armAngle);
          const rz = -Math.sin(armAngle);
          // Along 16-gon face from |u|=4.1 (r=55.68) to vertex 22.5° (|u|=22.05, r=52.11), inset -0.70 along face normal
          const normAngle = armAngle + side * (11.25 * DEG2RAD);
          const nfx = Math.sin(normAngle);
          const nfz = Math.cos(normAngle);
          const uMid = side * 13.08;
          const rMid = 53.9;
          ringSegs.push({
            id: `core-ring-1-${i}`,
            module: 'core',
            zone: 'core',
            group: 'accent',
            shape: 'box',
            x: rx * uMid + fx * rMid - nfx * 0.7,
            y: 2.2,
            z: rz * uMid + fz * rMid - nfz * 0.7,
            sx: 18.3,
            sy: 3.2,
            sz: 1.4,
            ry: normAngle,
            color: COLOR_DEEP_VIOLET,
            collide: 'ship',
          });
        }
      }
      return ringSegs;
    })(),
    {
      id: 'core-ring-2',
      module: 'core',
      zone: 'core',
      group: 'accent',
      shape: 'cyl',
      x: 0,
      y: 9.2,
      z: 0,
      rt: 54.8,
      rb: 54.8,
      h: 2.4,
      segs: 16,
      color: COLOR_TURQUOISE,
      collide: 'ship',
    },
    {
      id: 'core-ring-3',
      module: 'core',
      zone: 'core',
      group: 'accent',
      shape: 'cyl',
      x: 0,
      y: 18.8,
      z: 0,
      rt: 53.2,
      rb: 53.2,
      h: 2.2,
      segs: 16,
      color: COLOR_VIOLET,
      collide: 'both',
    },
    {
      id: 'core-ring-4',
      module: 'core',
      zone: 'core',
      group: 'accent',
      shape: 'cyl',
      x: 0,
      y: -14.8,
      z: 0,
      rt: 48.0,
      rb: 48.0,
      h: 2.2,
      segs: 16,
      color: COLOR_TURQUOISE,
      collide: 'both',
    },
    {
      id: 'crown-dome',
      module: 'crown',
      zone: 'crown',
      group: 'accent',
      shape: 'cyl',
      x: 0,
      y: 30.2,
      z: 0,
      rt: 24,
      rb: 30,
      h: 3.2,
      segs: 12,
      color: COLOR_VIOLET,
      collide: 'both',
    },
  );

  // Core glowing window rings + opaque dark glass backing panes
  const COLOR_WINDOW_GLASS = 0x0b1628;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + Math.PI / 16;
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);
    const wx = sinA * 55.4;
    const wz = cosA * 55.4;
    pieces.push(
      {
        id: `core-win-low-glass-${i}`,
        module: 'core',
        zone: 'core',
        group: 'hull',
        shape: 'box',
        x: sinA * 54.98,
        y: 5.4,
        z: cosA * 54.98,
        sx: 12.2,
        sy: 1.88,
        sz: 0.76,
        ry: a,
        color: COLOR_WINDOW_GLASS,
        collide: 'none',
      },
      {
        id: `core-win-low-${i}`,
        module: 'core',
        zone: 'core',
        group: 'emissive',
        shape: 'box',
        x: wx,
        y: 5.4,
        z: wz,
        sx: 11.5,
        sy: 1.5,
        sz: 0.9,
        ry: a,
        color: i % 2 === 0 ? COLOR_AMBER : COLOR_CYAN,
        collide: 'none',
      },
      {
        id: `core-win-hi-glass-${i}`,
        module: 'core',
        zone: 'core',
        group: 'hull',
        shape: 'box',
        x: sinA * 52.78,
        y: 14.2,
        z: cosA * 52.78,
        sx: 9.7,
        sy: 1.56,
        sz: 0.76,
        ry: a,
        color: COLOR_WINDOW_GLASS,
        collide: 'none',
      },
      {
        id: `core-win-hi-${i}`,
        module: 'core',
        zone: 'core',
        group: 'emissive',
        shape: 'box',
        x: wx * 0.96,
        y: 14.2,
        z: wz * 0.96,
        sx: 9.0,
        sy: 1.2,
        sz: 0.9,
        ry: a,
        color: COLOR_WARM_TRIM,
        collide: 'none',
      },
    );
  }

  // Visible mid-band exterior core hull panels (y = -2.65 .. +6.25, char colliders extend to +10.8), leaving 4 arm portals open
  for (let i = 0; i < 16; i++) {
    if (i % 4 === 0) {
      const k = i / 4;
      const a = STATION_ARM_ANGLES[k];
      const fx = Math.sin(a);
      const fz = Math.cos(a);
      const rx = Math.cos(a);
      const rz = -Math.sin(a);
      for (const side of [-1, 1] as const) {
        const u = side * 7.8;
        pieces.push({
          id: `core-ext-char-cheek-${k}-${side < 0 ? 'l' : 'r'}`,
          module: 'core',
          zone: 'core',
          group: 'hull',
          shape: 'box',
          x: rx * u + fx * 53.5,
          y: 1.8,
          z: rz * u + fz * 53.5,
          sx: 8.6,
          sy: 8.9,
          sz: 2.6,
          ry: a,
          color: COLOR_DARK_HULL,
          collide: 'char',
          colliderCenterY: 4.1,
          colliderSize: [8.6, 13.4, 2.6],
        });
      }
      pieces.push({
        id: `core-ext-char-top-${k}`,
        module: 'core',
        zone: 'core',
        group: 'hull',
        shape: 'box',
        x: fx * 53.5,
        y: 5.4,
        z: fz * 53.5,
        sx: 9.0,
        sy: 1.7,
        sz: 4.0,
        ry: a,
        color: COLOR_DARK_HULL,
        collide: 'char',
        colliderCenterY: 7.7,
        colliderSize: [9.0, 6.2, 4.0],
      });
    } else {
      const rad = i * 22.5 * DEG2RAD;
      pieces.push({
        id: `core-ext-char-wall-${i}`,
        module: 'core',
        zone: 'core',
        group: 'hull',
        shape: 'box',
        x: Math.sin(rad) * 53.5,
        y: 1.8,
        z: Math.cos(rad) * 53.5,
        sx: 22.4,
        sy: 8.9,
        sz: 2.0,
        ry: rad,
        color: COLOR_DARK_HULL,
        collide: 'char',
        colliderCenterY: 4.1,
        colliderSize: [22.4, 13.4, 2.0],
      });
    }
  }

  // Slowly rotating spinners (top & bottom) + swept cylinder colliders
  pieces.push(
    {
      id: 'crown-spinner-sweep',
      module: 'crown',
      zone: 'crown',
      group: 'spinnerTop',
      shape: 'cyl',
      x: 0,
      y: STATION_SPINNER_TOP_Y + 0.4,
      z: 0,
      rt: 20.6,
      rb: 20.6,
      h: 2.4,
      segs: 16,
      color: COLOR_TURQUOISE,
      collide: 'ship',
      invisible: true,
    },
    {
      id: 'crown-spinner-bar-x',
      module: 'crown',
      zone: 'crown',
      group: 'spinnerTop',
      shape: 'box',
      x: 0,
      y: STATION_SPINNER_TOP_Y,
      z: 0,
      sx: 38,
      sy: 1.4,
      sz: 2.6,
      color: COLOR_TURQUOISE,
      collide: 'ship',
      skipAutoCollider: true,
    },
    {
      id: 'crown-spinner-bar-z',
      module: 'crown',
      zone: 'crown',
      group: 'spinnerTop',
      shape: 'box',
      x: 0,
      y: STATION_SPINNER_TOP_Y,
      z: 0,
      sx: 2.6,
      sy: 1.4,
      sz: 38,
      color: COLOR_VIOLET,
      collide: 'ship',
      skipAutoCollider: true,
    },
    {
      id: 'crown-spinner-tip-l',
      module: 'crown',
      zone: 'crown',
      group: 'spinnerTop',
      shape: 'box',
      x: -19,
      y: STATION_SPINNER_TOP_Y + 0.4,
      z: 0,
      sx: 3.0,
      sy: 2.4,
      sz: 3.0,
      color: COLOR_AMBER,
      collide: 'ship',
      skipAutoCollider: true,
    },
    {
      id: 'crown-spinner-tip-r',
      module: 'crown',
      zone: 'crown',
      group: 'spinnerTop',
      shape: 'box',
      x: 19,
      y: STATION_SPINNER_TOP_Y + 0.4,
      z: 0,
      sx: 3.0,
      sy: 2.4,
      sz: 3.0,
      color: COLOR_AMBER,
      collide: 'ship',
      skipAutoCollider: true,
    },
    {
      id: 'lower-spinner-sweep',
      module: 'lower',
      zone: 'lower',
      group: 'spinnerBottom',
      shape: 'cyl',
      x: 0,
      y: STATION_SPINNER_BOTTOM_Y,
      z: 0,
      rt: 24.1,
      rb: 24.1,
      h: 2.2,
      segs: 16,
      color: COLOR_VIOLET,
      collide: 'ship',
      invisible: true,
    },
    {
      id: 'lower-spinner-bar-x',
      module: 'lower',
      zone: 'lower',
      group: 'spinnerBottom',
      shape: 'box',
      x: 0,
      y: STATION_SPINNER_BOTTOM_Y,
      z: 0,
      sx: 48,
      sy: 1.6,
      sz: 3.0,
      color: COLOR_VIOLET,
      collide: 'ship',
      skipAutoCollider: true,
    },
    {
      id: 'lower-spinner-bar-z',
      module: 'lower',
      zone: 'lower',
      group: 'spinnerBottom',
      shape: 'box',
      x: 0,
      y: STATION_SPINNER_BOTTOM_Y,
      z: 0,
      sx: 3.0,
      sy: 1.6,
      sz: 48,
      color: COLOR_TURQUOISE,
      collide: 'ship',
      skipAutoCollider: true,
    },
    {
      id: 'lower-spinner-hub',
      module: 'lower',
      zone: 'lower',
      group: 'spinnerBottom',
      shape: 'cyl',
      x: 0,
      y: STATION_SPINNER_BOTTOM_Y,
      z: 0,
      rt: 6,
      rb: 6,
      h: 2.2,
      segs: 8,
      color: COLOR_AMBER,
      collide: 'ship',
      skipAutoCollider: true,
    },
  );

  // =========================================================================
  // 2. LOD EXTERIOR VISUALS (> 900 m, collide: 'none')
  // =========================================================================
  pieces.push(
    {
      id: 'lod-core',
      module: 'core',
      zone: 'core',
      group: 'lodHull',
      shape: 'cyl',
      x: 0,
      y: 3,
      z: 0,
      rt: 55,
      rb: 51,
      h: 36,
      segs: 10,
      color: COLOR_DARK_HULL,
      collide: 'none',
    },
    {
      id: 'lod-core-glow',
      module: 'core',
      zone: 'core',
      group: 'lodEmissive',
      shape: 'cyl',
      x: 0,
      y: 5.4,
      z: 0,
      rt: 56,
      rb: 56,
      h: 3.0,
      segs: 10,
      color: COLOR_AMBER,
      collide: 'none',
    },
  );

  // =========================================================================
  // 3. 4 RADIAL ARMS + SOLAR WINGS + OPEN LANDING PLATFORMS + TIPS
  // =========================================================================
  for (let k = 0; k < 4; k++) {
    const a = STATION_ARM_ANGLES[k];
    const fx = Math.sin(a);
    const fz = Math.cos(a);
    const rx = Math.cos(a);
    const rz = -Math.sin(a);

    const armMod = `arm${k}` as StationModule;
    const armZone = `arm${k}` as StationZoneId;
    const padMod = `pad${k}` as StationModule;
    const padZone = `pad${k}` as StationZoneId;

    const pushArmBox = (
      id: string,
      module: StationModule,
      zone: StationZoneId,
      group: StationMeshGroup,
      u: number,
      y: number,
      r: number,
      w: number,
      h: number,
      d: number,
      color: number,
      collide: StationCollideMode,
      opts?: Partial<StationLayoutPiece>,
    ) => {
      pieces.push({
        id,
        module,
        zone,
        group,
        shape: 'box',
        x: rx * u + fx * r,
        y,
        z: rz * u + fz * r,
        sx: w,
        sy: h,
        sz: d,
        ry: a,
        color,
        collide,
        ...opts,
      });
    };

    // LOD arms / pads / solar
    pushArmBox(`lod-arm-${k}`, armMod, armZone, 'lodHull', 0, -0.5, 98, 12, 5, 92, COLOR_ARM_STEEL, 'none');
    pushArmBox(`lod-pad-${k}`, padMod, padZone, 'lodHull', 0, -1.2, STATION_PLATFORM_CENTER_R, 32, 3, 32, COLOR_DECK, 'none');
    pushArmBox(`lod-solar-${k}`, 'solar', `solar${k}-l` as StationZoneId, 'lodHull', 0, 1.5, 72, 56, 1.0, 10, COLOR_SOLAR_CELL, 'none');
    pushArmBox(`lod-tip-${k}`, padMod, padZone, 'lodEmissive', 0, 2.0, 140, 6, 1.4, 6, COLOR_CYAN, 'none');

    // Exterior arm bridge shell (r = 50.5 .. 94.5) - solid for both ship and exterior jetpack char
    pushArmBox(`arm${k}-ext-floor`, armMod, armZone, 'hull', 0, -1.55, 72.5, 9.0, 2.94, 44, COLOR_DARK_HULL, 'both', {
      colliderCenterY: -1.5,
      colliderSize: [9.0, 3.0, 44],
    });
    pushArmBox(`arm${k}-ext-ceil`, armMod, armZone, 'hull', 0, 5.18, 72.5, 8.6, 1.26, 44, COLOR_ARM_STEEL, 'both', {
      colliderCenterY: 5.15,
      colliderSize: [8.6, 1.3, 44],
    });
    pushArmBox(`arm${k}-ext-wall-l`, armMod, armZone, 'hull', -4.1, 2.18, 72.5, 1.0, 5.2, 44, COLOR_ARM_STEEL, 'both', {
      colliderCenterY: 2.2,
      colliderSize: [1.0, 5.2, 44],
    });
    pushArmBox(`arm${k}-ext-wall-r`, armMod, armZone, 'hull', 4.1, 2.18, 72.5, 1.0, 5.2, 44, COLOR_ARM_STEEL, 'both', {
      colliderCenterY: 2.2,
      colliderSize: [1.0, 5.2, 44],
    });

    // Arm ducts & glowing trim (<= 1.2m trim -> 'none')
    pushArmBox(`arm${k}-duct-l`, armMod, armZone, 'accent', -4.9, 2.3, 73, 0.9, 2.2, 40, COLOR_VIOLET, 'none');
    pushArmBox(`arm${k}-duct-r`, armMod, armZone, 'accent', 4.9, 2.3, 73, 0.9, 2.2, 40, COLOR_VIOLET, 'none');
    pushArmBox(`arm${k}-duct-top`, armMod, armZone, 'accent', 0, 6.0, 73, 3.6, 0.8, 38, COLOR_TURQUOISE, 'none');
    pushArmBox(`arm${k}-strip-l`, armMod, armZone, 'emissive', -5.4, 2.3, 73, 0.25, 0.45, 36, COLOR_CYAN, 'none');
    pushArmBox(`arm${k}-strip-r`, armMod, armZone, 'emissive', 5.4, 2.3, 73, 0.25, 0.45, 36, COLOR_CYAN, 'none');

    // 2 Large Solar Panel Wings per arm (8 wings total, up to u = +-33.5m)
    for (const side of [-1, 1] as const) {
      const sideKey = side < 0 ? 'l' : 'r';
      const sZone = `solar${k}-${sideKey}` as StationZoneId;
      pushArmBox(
        `solar${k}-frame-${sideKey}`,
        'solar',
        sZone,
        'accent',
        side * 19.5,
        1.4,
        72,
        28,
        0.6,
        10.5,
        COLOR_TURQUOISE,
        'both',
        {
          colliderCenterY: 1.55,
          colliderSize: [28, 0.95, 10.5],
        },
      );
      pushArmBox(
        `solar${k}-panel-${sideKey}`,
        'solar',
        sZone,
        'solar',
        side * 19.5,
        1.78,
        72,
        26,
        0.25,
        9.0,
        COLOR_SOLAR_CELL,
        'both',
        { skipAutoCollider: true },
      );
      pushArmBox(
        `solar${k}-strut-${sideKey}`,
        'solar',
        sZone,
        'hull',
        side * 6.9,
        1.4,
        72,
        5.6,
        1.1,
        2.0,
        COLOR_ARM_STEEL,
        'both',
        {
          colliderSize: [6.2, 1.2, 2.2], // Spans |u| = 3.8 .. 10.0, overlapping arm-ext-wall and solar-frame
        },
      );
    }

    // Open 32m x 32m Landing Platform (r = 94 .. 126, deck at y = 0, open sky!)
    pushArmBox(`pad${k}-floor`, padMod, padZone, 'hull', 0, -1.25, STATION_PLATFORM_CENTER_R, 32, 2.5, 32, COLOR_DECK, 'both', {
      colliderSize: [32.4, 2.5, 32.4],
    });
    pushArmBox(`pad${k}-keel`, padMod, padZone, 'hull', 0, -4.4, STATION_PLATFORM_CENTER_R, 20, 4.0, 22, COLOR_DARK_HULL, 'both');
    pushArmBox(`pad${k}-curb-l`, padMod, padZone, 'hull', -15.56, 0.24, STATION_PLATFORM_CENTER_R, 0.8, 0.64, 31.92, COLOR_ARM_STEEL, 'char', {
      colliderCenterY: 0.28,
      colliderSize: [0.8, 0.55, 32],
    });
    pushArmBox(`pad${k}-curb-r`, padMod, padZone, 'hull', 15.56, 0.24, STATION_PLATFORM_CENTER_R, 0.8, 0.64, 31.92, COLOR_ARM_STEEL, 'char', {
      colliderCenterY: 0.28,
      colliderSize: [0.8, 0.55, 32],
    });
    pushArmBox(`pad${k}-curb-tip`, padMod, padZone, 'hull', 0, 0.23, 125.56, 31.12, 0.62, 0.8, COLOR_ARM_STEEL, 'char', {
      colliderCenterY: 0.28,
      colliderSize: [32, 0.55, 0.8],
    });

    // Airlock bulkhead facade at r = 94 (4.4m center doorway left open)
    pushArmBox(`pad${k}-airlock-l`, padMod, padZone, 'hull', -9.2, 2.36, STATION_AIRLOCK_R, 14.0, 4.92, 1.6, COLOR_DARK_HULL, 'both', {
      colliderCenterY: 2.4,
      colliderSize: [14.0, 4.8, 1.6],
    });
    pushArmBox(`pad${k}-airlock-r`, padMod, padZone, 'hull', 9.2, 2.36, STATION_AIRLOCK_R, 14.0, 4.92, 1.6, COLOR_DARK_HULL, 'both', {
      colliderCenterY: 2.4,
      colliderSize: [14.0, 4.8, 1.6],
    });
    pushArmBox(`pad${k}-airlock-top`, padMod, padZone, 'hull', 0, 4.2, STATION_AIRLOCK_R, 5.8, 1.6, 1.6, COLOR_DARK_HULL, 'both');

    // Airlock entrance arch trim & beacons (<= 0.7m -> 'none')
    pushArmBox(`pad${k}-arch-l`, padMod, padZone, 'accent', -2.5, 1.98, 94.85, 0.7, 4.04, 0.7, COLOR_VIOLET, 'none');
    pushArmBox(`pad${k}-arch-r`, padMod, padZone, 'accent', 2.5, 1.98, 94.85, 0.7, 4.04, 0.7, COLOR_VIOLET, 'none');
    pushArmBox(`pad${k}-arch-top`, padMod, padZone, 'accent', 0, 4.1, 94.85, 5.7, 0.7, 0.7, COLOR_TURQUOISE, 'none');
    pushArmBox(`pad${k}-airglow-l`, padMod, padZone, 'emissive', -2.5, 2.0, 95.25, 0.25, 3.2, 0.25, COLOR_CYAN, 'none');
    pushArmBox(`pad${k}-airglow-r`, padMod, padZone, 'emissive', 2.5, 2.0, 95.25, 0.25, 3.2, 0.25, COLOR_CYAN, 'none');

    // Outer structural tip bumper / docking fins / antennae (r = 128 .. 148)
    pushArmBox(`pad${k}-tip-bridge`, padMod, padZone, 'hull', 0, -1.75, 128, 17.6, 1.8, 5.2, COLOR_DARK_HULL, 'both', {
      colliderSize: [20.0, 1.9, 5.2],
    });
    pushArmBox(`pad${k}-tip-fin-l`, padMod, padZone, 'accent', -11.5, -1.0, 134, 3.6, 2.4, 18, COLOR_VIOLET, 'both');
    pushArmBox(`pad${k}-tip-fin-r`, padMod, padZone, 'accent', 11.5, -1.0, 134, 3.6, 2.4, 18, COLOR_VIOLET, 'both');
    pushArmBox(`pad${k}-tip-deck`, padMod, padZone, 'hull', 0, -2.2, 136, 20, 2.0, 12, COLOR_DARK_HULL, 'both');
    pushArmBox(`pad${k}-tip-prow`, padMod, padZone, 'hull', 0, -1.2, 144, 6.0, 1.8, 8.0, COLOR_ARM_STEEL, 'both');

    // Outer tip antennae (cylinder colliders!) & small beacons
    pushArmBox(`pad${k}-tip-ant-l`, padMod, padZone, 'hull', -11.5, 2.5, 142, 0.45, 5.5, 0.45, COLOR_ARM_STEEL, 'both', {
      colliderKind: 'cyl',
      colliderRadius: 0.5,
      colliderY0: -0.25,
      colliderY1: 5.85,
    });
    pushArmBox(`pad${k}-tip-ant-r`, padMod, padZone, 'hull', 11.5, 2.5, 142, 0.45, 5.5, 0.45, COLOR_ARM_STEEL, 'both', {
      colliderKind: 'cyl',
      colliderRadius: 0.5,
      colliderY0: -0.25,
      colliderY1: 5.85,
    });
    pushArmBox(`pad${k}-tip-bcn-l`, padMod, padZone, 'emissive', -11.5, 5.4, 142, 0.9, 0.9, 0.9, COLOR_AMBER, 'none');
    pushArmBox(`pad${k}-tip-bcn-r`, padMod, padZone, 'emissive', 11.5, 5.4, 142, 0.9, 0.9, 0.9, COLOR_AMBER, 'none');
    pushArmBox(`pad${k}-tip-bcn-fwd`, padMod, padZone, 'emissive', 0, -0.1, 148, 2.2, 0.9, 1.0, COLOR_CYAN, 'none');

    // Outer corner light tower (cylinder collider!)
    pushArmBox(`pad${k}-tower`, padMod, padZone, 'hull', 14.2, 3.1, 124.2, 1.2, 6.2, 1.2, COLOR_ARM_STEEL, 'both', {
      colliderKind: 'cyl',
      colliderRadius: 0.95,
      colliderY0: 0,
      colliderY1: 6.85,
    });
    pushArmBox(`pad${k}-tower-cap`, padMod, padZone, 'accent', 14.2, 5.6, 124.2, 1.8, 0.8, 1.8, COLOR_TURQUOISE, 'none');
    pushArmBox(`pad${k}-tower-lamp`, padMod, padZone, 'emissive', 14.2, 6.4, 124.2, 1.2, 0.9, 1.2, COLOR_AMBER, 'none');

    // Platform emissive edge & guide strips + painted digit
    pushArmBox(`pad${k}-edge-l`, padMod, padZone, 'emissive', -15.0, 0.04, STATION_PLATFORM_CENTER_R, 0.4, 0.08, 28, COLOR_AMBER, 'none');
    pushArmBox(`pad${k}-edge-r`, padMod, padZone, 'emissive', 15.0, 0.04, STATION_PLATFORM_CENTER_R, 0.4, 0.08, 28, COLOR_AMBER, 'none');
    pushArmBox(`pad${k}-edge-f`, padMod, padZone, 'emissive', 0, 0.04, 124.8, 28, 0.08, 0.4, COLOR_AMBER, 'none');
    pushArmBox(`pad${k}-edge-b`, padMod, padZone, 'emissive', 0, 0.04, 96.2, 24, 0.08, 0.4, COLOR_AMBER, 'none');
    pushArmBox(`pad${k}-guide-l`, padMod, padZone, 'emissive', -5.5, 0.05, 104, 1.0, 0.1, 4.5, COLOR_CYAN, 'none');
    pushArmBox(`pad${k}-guide-r`, padMod, padZone, 'emissive', 5.5, 0.05, 104, 1.0, 0.1, 4.5, COLOR_CYAN, 'none');
    pushArmBox(`pad${k}-guide-c`, padMod, padZone, 'emissive', 0, 0.05, 118, 5.5, 0.1, 0.9, COLOR_AMBER, 'none');

    addDigitPieceSegments(
      pieces,
      (k + 1) as 1 | 2 | 3 | 4,
      k,
      fx * (STATION_PLATFORM_CENTER_R - 1.5),
      0.04,
      fz * (STATION_PLATFORM_CENTER_R - 1.5),
      a,
      1.5,
      COLOR_WARM_TRIM,
    );

    // Simplified platform service terminal kiosk box
    pushArmBox(`pad${k}-svc-kiosk`, padMod, padZone, 'hull', -6.0, 0.65, 96.4, 1.5, 1.3, 1.0, COLOR_COUNTER, 'both');
    pushArmBox(`pad${k}-svc-trim`, padMod, padZone, 'accent', -6.0, 1.35, 96.4, 1.7, 0.16, 1.15, COLOR_TURQUOISE, 'none');
    pushArmBox(`pad${k}-svc-screen`, padMod, padZone, 'emissive', -6.0, 1.15, 97.0, 1.0, 0.42, 0.08, COLOR_CYAN, 'none');
    pushArmBox(`pad${k}-svc-sign`, padMod, padZone, 'emissive', -6.0, 2.25, 96.0, 1.4, 0.35, 0.12, COLOR_AMBER, 'none');
  }

  // =========================================================================
  // 4. INTERIOR CORE CONCOURSE & ALCOVES
  // =========================================================================
  pieces.push(
    {
      id: 'int-core-floor',
      module: 'interior-core',
      zone: 'interior-core',
      group: 'intShell',
      shape: 'cyl',
      x: 0,
      y: -0.4,
      z: 0,
      rt: 41,
      rb: 41,
      h: 0.8,
      segs: 16,
      color: COLOR_INT_FLOOR,
      collide: 'char',
    },
    {
      id: 'int-core-dais',
      module: 'interior-core',
      zone: 'interior-core',
      group: 'intShell',
      shape: 'box',
      x: 0,
      y: 0.21,
      z: 0,
      sx: 4.4,
      sy: 0.58,
      sz: 4.4,
      ry: Math.PI / 4,
      color: COLOR_INT_PILLAR,
      collide: 'char',
      colliderCenterY: 0.25,
      colliderSize: [4.4, 0.5, 4.4],
    },
    {
      id: 'int-core-dais-glow',
      module: 'interior-core',
      zone: 'interior-core',
      group: 'intEmissive',
      shape: 'box',
      x: 0,
      y: 0.52,
      z: 0,
      sx: 2.2,
      sy: 0.08,
      sz: 2.2,
      ry: Math.PI / 4,
      color: COLOR_CYAN,
      collide: 'none',
    },
    {
      id: 'int-core-atrium-ceil',
      module: 'interior-core',
      zone: 'interior-core',
      group: 'intShell',
      shape: 'box',
      x: 0,
      y: 10.3,
      z: 0,
      sx: 46,
      sy: 0.6,
      sz: 46,
      color: COLOR_INT_CEIL,
      collide: 'char',
    },
    {
      id: 'int-core-ring-ceil-n',
      module: 'interior-core',
      zone: 'interior-core',
      group: 'intShell',
      shape: 'box',
      x: 0,
      y: 6.7,
      z: 30.1,
      sx: 70,
      sy: 0.6,
      sz: 17,
      color: COLOR_INT_CEIL,
      collide: 'char',
    },
    {
      id: 'int-core-ring-ceil-s',
      module: 'interior-core',
      zone: 'interior-core',
      group: 'intShell',
      shape: 'box',
      x: 0,
      y: 6.7,
      z: -30.1,
      sx: 70,
      sy: 0.6,
      sz: 17,
      color: COLOR_INT_CEIL,
      collide: 'char',
    },
    {
      id: 'int-core-ring-ceil-e',
      module: 'interior-core',
      zone: 'interior-core',
      group: 'intShell',
      shape: 'box',
      x: 30.1,
      y: 6.72,
      z: 0,
      sx: 17,
      sy: 0.6,
      sz: 44,
      color: COLOR_INT_CEIL,
      collide: 'char',
    },
    {
      id: 'int-core-ring-ceil-w',
      module: 'interior-core',
      zone: 'interior-core',
      group: 'intShell',
      shape: 'box',
      x: -30.1,
      y: 6.72,
      z: 0,
      sx: 17,
      sy: 0.6,
      sz: 44,
      color: COLOR_INT_CEIL,
      collide: 'char',
    },
    // Clerestory walls sealing vertical step between ring ceiling (y=6.7) and atrium ceiling (y=10.3)
    {
      id: 'int-core-clerestory-n',
      module: 'interior-core',
      zone: 'interior-core',
      group: 'intShell',
      shape: 'box',
      x: 0,
      y: 8.5,
      z: 22.5,
      sx: 46,
      sy: 4.0,
      sz: 0.8,
      color: COLOR_INT_WALL,
      collide: 'char',
    },
    {
      id: 'int-core-clerestory-s',
      module: 'interior-core',
      zone: 'interior-core',
      group: 'intShell',
      shape: 'box',
      x: 0,
      y: 8.5,
      z: -22.5,
      sx: 46,
      sy: 4.0,
      sz: 0.8,
      color: COLOR_INT_WALL,
      collide: 'char',
    },
    {
      id: 'int-core-clerestory-e',
      module: 'interior-core',
      zone: 'interior-core',
      group: 'intShell',
      shape: 'box',
      x: 22.5,
      y: 8.5,
      z: 0,
      sx: 0.76,
      sy: 3.96,
      sz: 45.6,
      color: COLOR_INT_WALL,
      collide: 'char',
    },
    {
      id: 'int-core-clerestory-w',
      module: 'interior-core',
      zone: 'interior-core',
      group: 'intShell',
      shape: 'box',
      x: -22.5,
      y: 8.5,
      z: 0,
      sx: 0.76,
      sy: 3.96,
      sz: 45.6,
      color: COLOR_INT_WALL,
      collide: 'char',
    },
  );

  // 8 Atrium pillars
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const sx = Math.sin(a);
    const cz = Math.cos(a);
    pieces.push(
      {
        id: `int-atrium-pillar-${i}`,
        module: 'interior-core',
        zone: 'interior-core',
        group: 'intShell',
        shape: 'box',
        x: sx * 21.5,
        y: 5.0,
        z: cz * 21.5,
        sx: 1.5,
        sy: 10.2,
        sz: 1.5,
        ry: a,
        color: COLOR_INT_PILLAR,
        collide: 'char',
      },
      {
        id: `int-atrium-pillar-glow-${i}`,
        module: 'interior-core',
        zone: 'interior-core',
        group: 'intEmissive',
        shape: 'box',
        x: sx * 20.65,
        y: 3.4,
        z: cz * 20.65,
        sx: 0.22,
        sy: 5.0,
        sz: 0.22,
        ry: a,
        color: i % 2 === 0 ? COLOR_AMBER : COLOR_CYAN,
        collide: 'none',
      },
    );
  }

  // 16-sided Outer Core Concourse Perimeter Wall (leaving 4 cardinal arm portals open)
  const wallIndices = [1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15];
  for (let w = 0; w < wallIndices.length; w++) {
    const i = wallIndices[w];
    const rad = i * 22.5 * DEG2RAD;
    const isAlcoveWall = i === 1 || i === 3 || i === 6 || i === 10 || i === 14;
    const wallR = isAlcoveWall ? 36.8 : 30.8;
    const segW = isAlcoveWall ? 16.2 : 13.6;
    pieces.push(
      {
        id: `int-core-wall-${i}`,
        module: 'interior-core',
        zone: 'interior-core',
        group: 'intShell',
        shape: 'box',
        x: Math.sin(rad) * wallR,
        y: 3.3,
        z: Math.cos(rad) * wallR,
        sx: segW,
        sy: 6.8,
        sz: 1.2,
        ry: rad,
        color: COLOR_INT_WALL,
        collide: 'char',
      },
      {
        id: `int-core-wall-trim-${i}`,
        module: 'interior-core',
        zone: 'interior-core',
        group: 'intEmissive',
        shape: 'box',
        x: Math.sin(rad) * (wallR - 0.65),
        y: 3.8,
        z: Math.cos(rad) * (wallR - 0.65),
        sx: segW * 0.72,
        sy: 0.16,
        sz: 0.1,
        ry: rad,
        color: isAlcoveWall ? COLOR_TURQUOISE : COLOR_AMBER,
        collide: 'none',
      },
    );
  }

  // Visible gap & portal cheek walls sealing radial alcove steps & cardinal arm portals
  const wallEndpoints = (i: number): { lx: number; lz: number; rx: number; rz: number } => {
    const rad = i * 22.5 * DEG2RAD;
    const isAlcoveWall = i === 1 || i === 3 || i === 6 || i === 10 || i === 14;
    const wallR = isAlcoveWall ? 36.8 : 30.8;
    const halfW = (isAlcoveWall ? 16.0 : 13.4) * 0.5;
    const fx = Math.sin(rad);
    const fz = Math.cos(rad);
    const rVecX = Math.cos(rad);
    const rVecZ = -Math.sin(rad);
    const cx = fx * wallR;
    const cz = fz * wallR;
    return {
      lx: cx - rVecX * halfW,
      lz: cz - rVecZ * halfW,
      rx: cx + rVecX * halfW,
      rz: cz + rVecZ * halfW,
    };
  };

  const addGapWall = (
    id: string,
    x1: number,
    z1: number,
    x2: number,
    z2: number,
  ) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.25) return;
    pieces.push({
      id,
      module: 'interior-core',
      zone: 'interior-core',
      group: 'intShell',
      shape: 'box',
      x: (x1 + x2) * 0.5,
      y: 3.3,
      z: (z1 + z2) * 0.5,
      sx: 1.16,
      sy: 6.82,
      sz: len + 0.9,
      ry: Math.atan2(dx, dz),
      color: COLOR_INT_WALL,
      collide: 'char',
    });
  };

  for (let i = 0; i < 16; i++) {
    const isPortal = i % 4 === 0;
    const nextIdx = (i + 1) % 16;
    const nextIsPortal = nextIdx % 4 === 0;

    if (!isPortal && !nextIsPortal) {
      const aEnds = wallEndpoints(i);
      const bEnds = wallEndpoints(nextIdx);
      addGapWall(`int-core-gap-${i}-${nextIdx}`, aEnds.rx, aEnds.rz, bEnds.lx, bEnds.lz);
    } else if (isPortal) {
      // Connect right/left cheeks of arm portal (u = +-3.4, r = 30.0) to adjacent wall segments
      const k = i / 4;
      const a = STATION_ARM_ANGLES[k];
      const fx = Math.sin(a);
      const fz = Math.cos(a);
      const rVecX = Math.cos(a);
      const rVecZ = -Math.sin(a);

      const prevWall = wallEndpoints((i + 15) % 16);
      const nextWall = wallEndpoints((i + 1) % 16);

      // Arm left wall end (u = -3.4, r = 30.0) -> prevWall.rx/rz
      addGapWall(
        `int-core-portal-l-${k}`,
        -3.4 * rVecX + 30.0 * fx,
        -3.4 * rVecZ + 30.0 * fz,
        prevWall.rx,
        prevWall.rz,
      );
      // Arm right wall end (u = +3.4, r = 30.0) -> nextWall.lx/lz
      addGapWall(
        `int-core-portal-r-${k}`,
        3.4 * rVecX + 30.0 * fx,
        3.4 * rVecZ + 30.0 * fz,
        nextWall.lx,
        nextWall.lz,
      );
      // Portal header lintel sealing y = 4.51 .. 6.89 between arm ceiling (y=4.75) and ring ceiling (y=6.7)
      pieces.push({
        id: `int-core-portal-top-${k}`,
        module: 'interior-core',
        zone: 'interior-core',
        group: 'intShell',
        shape: 'box',
        x: fx * 30.15,
        y: 5.7,
        z: fz * 30.15,
        sx: 8.6,
        sy: 2.38,
        sz: 1.6,
        ry: a,
        color: COLOR_INT_WALL,
        collide: 'char',
      });
    }
  }

  // 5 Kiosk Alcoves along Concourse Ring
  const kioskProps = [
    { id: 'merchant', angleDeg: 22.5, counterR: 33.4, holoColor: COLOR_AMBER, isLounge: false },
    { id: 'service', angleDeg: 67.5, counterR: 33.4, holoColor: COLOR_CYAN, isLounge: false },
    { id: 'dispatch', angleDeg: 135, counterR: 33.4, holoColor: 0xc084fc, isLounge: false },
    { id: 'lounge', angleDeg: 225, counterR: 33.6, holoColor: 0x14b8a6, isLounge: true },
    { id: 'workshop', angleDeg: 315, counterR: 33.4, holoColor: 0xa78bfa, isLounge: false },
  ] as const;

  for (let i = 0; i < kioskProps.length; i++) {
    const spec = kioskProps[i];
    const rad = spec.angleDeg * DEG2RAD;
    const fx = Math.sin(rad);
    const fz = Math.cos(rad);
    const rx = Math.cos(rad);
    const rz = -Math.sin(rad);

    if (spec.isLounge) {
      const benchOffsets = [
        { u: -3.2, r: spec.counterR - 0.5, yaw: rad + 0.5 },
        { u: 3.2, r: spec.counterR - 0.5, yaw: rad - 0.5 },
        { u: 0, r: spec.counterR + 1.8, yaw: rad },
      ];
      for (let b = 0; b < benchOffsets.length; b++) {
        const bo = benchOffsets[b];
        pieces.push({
          id: `int-lounge-bench-${b}`,
          module: 'interior-core',
          zone: 'interior-core',
          group: 'intShell',
          shape: 'box',
          x: rx * bo.u + fx * bo.r,
          y: 0.28,
          z: rz * bo.u + fz * bo.r,
          sx: 2.6,
          sy: 0.56,
          sz: 0.85,
          ry: bo.yaw,
          color: COLOR_BENCH,
          collide: 'char',
        });
      }
      pieces.push(
        {
          id: 'int-lounge-table',
          module: 'interior-core',
          zone: 'interior-core',
          group: 'intShell',
          shape: 'box',
          x: fx * (spec.counterR - 0.2),
          y: 0.42,
          z: fz * (spec.counterR - 0.2),
          sx: 1.6,
          sy: 0.84,
          sz: 1.6,
          ry: rad,
          color: COLOR_COUNTER,
          collide: 'char',
        },
        {
          id: 'int-kiosk-sign-lounge',
          module: 'interior-core',
          zone: 'interior-core',
          group: 'intEmissive',
          shape: 'box',
          x: fx * 35.8,
          y: 3.1,
          z: fz * 35.8,
          sx: 4.8,
          sy: 0.65,
          sz: 0.14,
          ry: rad,
          color: spec.holoColor,
          collide: 'none',
        },
      );
    } else {
      pieces.push(
        {
          id: `int-kiosk-counter-${spec.id}`,
          module: 'interior-core',
          zone: 'interior-core',
          group: 'intShell',
          shape: 'box',
          x: fx * spec.counterR,
          y: 0.56,
          z: fz * spec.counterR,
          sx: 5.4,
          sy: 1.12,
          sz: 1.2,
          ry: rad,
          color: COLOR_COUNTER,
          collide: 'char',
        },
        {
          id: `int-kiosk-trim-${spec.id}`,
          module: 'interior-core',
          zone: 'interior-core',
          group: 'intEmissive',
          shape: 'box',
          x: fx * (spec.counterR - 0.62),
          y: 1.06,
          z: fz * (spec.counterR - 0.62),
          sx: 5.2,
          sy: 0.12,
          sz: 0.08,
          ry: rad,
          color: spec.holoColor,
          collide: 'none',
        },
        {
          id: `int-kiosk-sign-${spec.id}`,
          module: 'interior-core',
          zone: 'interior-core',
          group: 'intEmissive',
          shape: 'box',
          x: fx * 35.8,
          y: 3.1,
          z: fz * 35.8,
          sx: 4.4,
          sy: 0.65,
          sz: 0.14,
          ry: rad,
          color: spec.holoColor,
          collide: 'none',
        },
      );
      for (const side of [-1, 1]) {
        pieces.push({
          id: `int-kiosk-pillar-${spec.id}-${side}`,
          module: 'interior-core',
          zone: 'interior-core',
          group: 'intShell',
          shape: 'box',
          x: rx * (side * 3.5) + fx * 33.2,
          y: 3.2,
          z: rz * (side * 3.5) + fz * 33.2,
          sx: 1.0,
          sy: 6.56,
          sz: 4.2,
          ry: rad,
          color: COLOR_INT_PILLAR,
          collide: 'char',
        });
      }
    }
  }

  // =========================================================================
  // 5. 4 RADIAL ARM INTERIOR CORRIDORS (r = 30 .. 94)
  // =========================================================================
  for (let k = 0; k < 4; k++) {
    const a = STATION_ARM_ANGLES[k];
    const fx = Math.sin(a);
    const fz = Math.cos(a);
    const rx = Math.cos(a);
    const rz = -Math.sin(a);
    const intMod = `interior-arm${k}` as StationModule;
    const intZone = `interior-arm${k}` as StationZoneId;

    const pushIntArm = (
      id: string,
      group: StationMeshGroup,
      u: number,
      y: number,
      r: number,
      w: number,
      h: number,
      d: number,
      color: number,
      collide: StationCollideMode,
    ) => {
      pieces.push({
        id: `int-arm${k}-${id}`,
        module: intMod,
        zone: intZone,
        group,
        shape: 'box',
        x: rx * u + fx * r,
        y,
        z: rz * u + fz * r,
        sx: w,
        sy: h,
        sz: d,
        ry: a,
        color,
        collide,
      });
    };

    pushIntArm('floor', 'intShell', 0, -0.42, 67.0, 7.6, 0.8, 54.2, COLOR_INT_FLOOR, 'char');
    pushIntArm('ceil', 'intShell', 0, 4.75, 62.2, 7.6, 0.6, 64.8, COLOR_INT_CEIL, 'char');
    pushIntArm('wall-l', 'intShell', -3.4, 2.25, 62.0, 0.8, 4.66, 64.4, COLOR_INT_WALL, 'char');
    pushIntArm('wall-r', 'intShell', 3.4, 2.25, 62.0, 0.8, 4.66, 64.4, COLOR_INT_WALL, 'char');

    for (const rr of [46, 62, 78]) {
      pushIntArm(`rib-l-${rr}`, 'intShell', -2.82, 2.23, rr, 0.56, 4.54, 0.7, COLOR_INT_PILLAR, 'char');
      pushIntArm(`rib-r-${rr}`, 'intShell', 2.82, 2.23, rr, 0.56, 4.54, 0.7, COLOR_INT_PILLAR, 'char');
    }

    pushIntArm('guide-l', 'intEmissive', -1.7, 0.005, 62.0, 0.18, 0.05, 60, COLOR_CYAN, 'none');
    pushIntArm('guide-r', 'intEmissive', 1.7, 0.005, 62.0, 0.18, 0.05, 60, COLOR_CYAN, 'none');
    pushIntArm('ceil-glow', 'intEmissive', 0, 4.43, 62.0, 1.2, 0.08, 56, COLOR_WARM_TRIM, 'none');
  }

  // =========================================================================
  // 6. DERIVE TYPED COLLIDERS, ZONE BROADPHASE SPHERES & STATION BOUNDS
  // =========================================================================
  const colliders: StationCollider[] = [];
  let obbCount = 0;
  let cylCount = 0;
  let sphereCount = 0;
  let shipOnlyCount = 0;
  let charOnlyCount = 0;
  let bothCount = 0;
  let invisibleCount = 0;
  let collidablePieces = 0;

  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p.collide === 'none') continue;
    collidablePieces++;
    if (p.skipAutoCollider) continue;

    const kind: StationColliderShape =
      p.colliderKind ??
      (p.shape === 'cyl' ? 'cyl' : p.shape === 'sphere' ? 'sphere' : 'obb');

    let col: StationCollider;
    if (kind === 'cyl') {
      const r = p.colliderRadius ?? Math.max(p.rt ?? p.r ?? 1, p.rb ?? p.r ?? 1);
      const halfH = (p.h ?? p.sy ?? 1) * 0.5;
      const y0 = p.colliderY0 ?? p.y - halfH;
      const y1 = p.colliderY1 ?? p.y + halfH;
      col = createCylCollider(
        p.id,
        p.id,
        p.module,
        p.zone,
        p.collide,
        Boolean(p.invisible),
        p.x,
        p.z,
        r,
        y0,
        y1,
      );
      cylCount++;
    } else if (kind === 'sphere') {
      const r = p.colliderRadius ?? p.r ?? 1;
      col = createSphereCollider(
        p.id,
        p.id,
        p.module,
        p.zone,
        p.collide,
        Boolean(p.invisible),
        p.x,
        p.colliderCenterY ?? p.y,
        p.z,
        r,
      );
      sphereCount++;
    } else {
      const sx = p.colliderSize ? p.colliderSize[0] : (p.sx ?? 1);
      const sy = p.colliderSize ? p.colliderSize[1] : (p.sy ?? 1);
      const sz = p.colliderSize ? p.colliderSize[2] : (p.sz ?? 1);
      col = createBoxCollider(
        p.id,
        p.id,
        p.module,
        p.zone,
        p.collide,
        Boolean(p.invisible),
        p.x,
        p.colliderCenterY ?? p.y,
        p.z,
        sx,
        sy,
        sz,
        p.ry ?? 0,
      );
      obbCount++;
    }

    if (p.collide === 'ship') shipOnlyCount++;
    else if (p.collide === 'char') charOnlyCount++;
    else bothCount++;
    if (p.invisible) invisibleCount++;

    colliders.push(col);
  }

  // Group colliders into broadphase zones with precomputed station-local bounding spheres
  const allZoneIds: StationZoneId[] = [
    'core',
    'crown',
    'lower',
    'arm0',
    'arm1',
    'arm2',
    'arm3',
    'pad0',
    'pad1',
    'pad2',
    'pad3',
    'solar0-l',
    'solar0-r',
    'solar1-l',
    'solar1-r',
    'solar2-l',
    'solar2-r',
    'solar3-l',
    'solar3-r',
    'interior-core',
    'interior-arm0',
    'interior-arm1',
    'interior-arm2',
    'interior-arm3',
  ];

  const zoneModuleFor = (z: StationZoneId): StationModule =>
    z.startsWith('solar') ? 'solar' : (z as StationModule);

  const zones: StationZoneBounds[] = [];
  const zoneMap = {} as Record<StationZoneId, StationZoneBounds>;

  for (let z = 0; z < allZoneIds.length; z++) {
    const zid = allZoneIds[z];
    const zb: StationZoneBounds = {
      zone: zid,
      module: zoneModuleFor(zid),
      cx: 0,
      cy: 0,
      cz: 0,
      radius: 0,
      colliders: [],
    };
    zones.push(zb);
    zoneMap[zid] = zb;
  }

  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    zoneMap[c.zone].colliders.push(c);
  }

  for (let z = 0; z < zones.length; z++) {
    recomputeZoneBounds(zones[z]);
  }

  // Compute overall station bounds from all non-LOD, non-invisible pieces
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let maxHoriz = 0;

  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p.group === 'lodHull' || p.group === 'lodEmissive' || p.invisible) continue;

    if (p.shape === 'cyl') {
      const r = Math.max(p.rt ?? 0, p.rb ?? 0);
      const hh = (p.h ?? 0) * 0.5;
      minX = Math.min(minX, p.x - r);
      maxX = Math.max(maxX, p.x + r);
      minY = Math.min(minY, p.y - hh);
      maxY = Math.max(maxY, p.y + hh);
      minZ = Math.min(minZ, p.z - r);
      maxZ = Math.max(maxZ, p.z + r);
      maxHoriz = Math.max(maxHoriz, Math.hypot(p.x, p.z) + r);
    } else if (p.shape === 'sphere') {
      const rx = (p.r ?? 0) * (p.scaleX ?? 1);
      const ry = (p.r ?? 0) * (p.scaleY ?? 1);
      const rz = (p.r ?? 0) * (p.scaleZ ?? 1);
      minX = Math.min(minX, p.x - rx);
      maxX = Math.max(maxX, p.x + rx);
      minY = Math.min(minY, p.y - ry);
      maxY = Math.max(maxY, p.y + ry);
      minZ = Math.min(minZ, p.z - rz);
      maxZ = Math.max(maxZ, p.z + rz);
      maxHoriz = Math.max(maxHoriz, Math.hypot(p.x, p.z) + Math.max(rx, rz));
    } else {
      const hx = (p.sx ?? 0) * 0.5;
      const hy = (p.sy ?? 0) * 0.5;
      const hz = (p.sz ?? 0) * 0.5;
      const yaw = p.ry ?? 0;
      const absCos = Math.abs(Math.cos(yaw));
      const absSin = Math.abs(Math.sin(yaw));
      const ex = hx * absCos + hz * absSin;
      const ez = hx * absSin + hz * absCos;
      minX = Math.min(minX, p.x - ex);
      maxX = Math.max(maxX, p.x + ex);
      minY = Math.min(minY, p.y - hy);
      maxY = Math.max(maxY, p.y + hy);
      minZ = Math.min(minZ, p.z - ez);
      maxZ = Math.max(maxZ, p.z + ez);
      for (const sxSign of [-1, 1]) {
        for (const szSign of [-1, 1]) {
          const lx = sxSign * hx;
          const lz = szSign * hz;
          const wx = p.x + lx * Math.cos(yaw) + lz * Math.sin(yaw);
          const wz = p.z - lx * Math.sin(yaw) + lz * Math.cos(yaw);
          maxHoriz = Math.max(maxHoriz, Math.hypot(wx, wz));
        }
      }
    }
  }

  const sphereCenterX = (minX + maxX) * 0.5;
  const sphereCenterY = (minY + maxY) * 0.5;
  const sphereCenterZ = (minZ + maxZ) * 0.5;
  let maxRadius = 0;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    const ex = c.kind === 'obb' ? Math.abs(c.cosYaw) * c.hx + Math.abs(c.sinYaw) * c.hz : c.radius;
    const ez = c.kind === 'obb' ? Math.abs(c.sinYaw) * c.hx + Math.abs(c.cosYaw) * c.hz : c.radius;
    const ey = c.hy;
    const dx = Math.abs(c.cx - sphereCenterX) + ex;
    const dy = Math.abs(c.cy - sphereCenterY) + ey;
    const dz = Math.abs(c.cz - sphereCenterZ) + ez;
    const d = Math.hypot(dx, dy, dz);
    if (d > maxRadius) maxRadius = d;
  }

  const interiorBounds: StationInteriorBounds = {
    floorMinY: 0,
    coreOuterRadius: 36.2,
    coreCamMargin: 0.35,
    atriumHalfExtent: 22.1,
    atriumMaxY: 10.0,
    ringMaxY: 6.4,
    corridorMinR: 30.0,
    corridorMaxR: STATION_AIRLOCK_R,
    corridorHalfWidth: 3.0,
    corridorMaxY: 4.45,
  };

  return {
    pieces,
    colliders,
    zones,
    zoneMap,
    bounds: {
      minX,
      maxX,
      minY,
      maxY,
      minZ,
      maxZ,
      sphereCenterX,
      sphereCenterY,
      sphereCenterZ,
      sphereRadius: maxRadius + 12,
      gravityRadius: maxHoriz + 12,
      gravityMinY: minY - 15,
      gravityMaxY: maxY + 10,
    },
    interiorBounds,
    counts: {
      totalPieces: pieces.length,
      collidablePieces,
      obb: obbCount,
      cyl: cylCount,
      sphere: sphereCount,
      shipOnly: shipOnlyCount,
      charOnly: charOnlyCount,
      both: bothCount,
      invisible: invisibleCount,
    },
  };
}
