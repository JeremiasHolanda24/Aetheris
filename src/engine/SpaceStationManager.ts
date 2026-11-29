import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PlanetParams, StationKioskId } from '../types/simulation';
import { PlanetTerrainManager } from './PlanetTerrainManager';
import { ShipColliderBox } from './proceduralModels';

export const STATION_DISTANCE_FACTOR = 5;
export const STATION_GRAVITY_RADIUS = 160;
export const STATION_GRAVITY_MIN_Y = -15;
export const STATION_GRAVITY_MAX_Y = 45;
export const STATION_INTERACT_RADIUS = 2.5;

export const PLATFORM_CENTER_R = 110;
export const PLATFORM_HALF_SIZE = 16; // 32 m x 32 m open landing pad
export const AIRLOCK_R = 94;

const LOD_DETAIL_DIST_SQ = 900 * 900;
const VISIBILITY_MAX_DIST_SQ = 4500 * 4500;
const INTERIOR_SURFACE_DIST_SQ = 80 * 80;
const CORRIDOR_VISIBLE_DIST_SQ = 80 * 80;
const CORE_HALL_VISIBLE_RAD_SQ = 104 * 104;
const DOOR_VISIBLE_DIST_SQ = 62 * 62;
const HOLOGRAM_VISIBLE_DIST_SQ = 88 * 88;
const DOOR_TRIGGER_DIST_SQ = 3.0 * 3.0;

// 4 radial arms along +Z (0), +X (1), -Z (2), -X (3)
const ARM_ANGLES = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5] as const;

const _landDir = new THREE.Vector3();
const _moonCenter = new THREE.Vector3();
const _moonAxis = new THREE.Vector3();
const _shipRight = new THREE.Vector3();
const _shipFwd = new THREE.Vector3();
const _tangA = new THREE.Vector3();
const _tangB = new THREE.Vector3();
const _stationUp = new THREE.Vector3();
const _stationRight = new THREE.Vector3();
const _stationBack = new THREE.Vector3();
const _basis = new THREE.Matrix4();
const _unitY = new THREE.Vector3(0, 1, 0);
const _unitX = new THREE.Vector3(1, 0, 0);
const _localPos = new THREE.Vector3();
const _camLocalPos = new THREE.Vector3();
const _mergeColor = new THREE.Color();
const _tmpPos = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();
const _tmpMat = new THREE.Matrix4();
const _euler = new THREE.Euler();

interface ColoredPart {
  geo: THREE.BufferGeometry;
  color: number;
}

interface InteriorBoxDef {
  id: string;
  zone: 'core' | 'arm0' | 'arm1' | 'arm2' | 'arm3';
  matGroup: 'shell' | 'emissive';
  color: number;
  cx: number;
  cy: number;
  cz: number;
  sx: number;
  sy: number;
  sz: number;
  ry?: number;
  collideChar: boolean;
}

interface KioskAnchor {
  id: StationKioskId;
  label: string;
  actionText: string;
  localPos: THREE.Vector3;
  hologramLocalPos: THREE.Vector3;
  hologramColor: number;
  worldPos: THREE.Vector3;
}

interface NpcInstanceDef {
  localPos: THREE.Vector3;
  yaw: number;
  phase: number;
  scaleY: number;
  worldPos: THREE.Vector3;
  isLounge: boolean;
}

function makeBox(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function makeCyl(
  rt: number,
  rb: number,
  h: number,
  segs: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rt, rb, h, segs);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function makeSphere(
  r: number,
  wSegs: number,
  hSegs: number,
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, wSegs, hSegs);
  if (sx !== 1 || sy !== 1 || sz !== 1) g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

function mergeColoredParts(parts: ColoredPart[]): THREE.BufferGeometry {
  const normalized = parts.map((part) => {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo;
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    const count = g.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    _mergeColor.setHex(part.color);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = _mergeColor.r;
      colors[i * 3 + 1] = _mergeColor.g;
      colors[i * 3 + 2] = _mergeColor.b;
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    if (g.getAttribute('uv')) {
      g.deleteAttribute('uv');
    }
    return g;
  });
  const merged = mergeGeometries(normalized, false);
  for (let i = 0; i < parts.length; i++) {
    if (normalized[i] !== parts[i].geo) normalized[i].dispose();
    parts[i].geo.dispose();
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function createObbCollider(
  id: string,
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  ry = 0,
): ShipColliderBox {
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  const hasYaw = Math.abs(ry) > 1e-4;
  return {
    id,
    min: new THREE.Vector3(cx - hx, cy - hy, cz - hz),
    max: new THREE.Vector3(cx + hx, cy + hy, cz + hz),
    hasYaw,
    cx,
    cz,
    hx,
    hz,
    cosYaw: hasYaw ? Math.cos(ry) : 1,
    sinYaw: hasYaw ? Math.sin(ry) : 0,
  };
}

/**
 * Adds 7-segment emissive digit (1..4) flat on platform deck or sign panel.
 */
function addDigitSegments(
  parts: ColoredPart[],
  digit: 1 | 2 | 3 | 4,
  cx: number,
  cy: number,
  cz: number,
  armAngle: number,
  scale: number,
  color: number,
): void {
  // Segments: a(top), b(tr), c(br), d(bot), e(bl), f(tl), g(mid)
  const maskByDigit: Record<number, number> = {
    1: 0b0000110, // b,c
    2: 0b1011011, // a,b,d,e,g
    3: 0b1001111, // a,b,c,d,g
    4: 0b1100110, // b,c,f,g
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

  const pushSeg = (lx: number, lz: number, sw: number, sd: number) => {
    const wx = cx + rx * lx + fx * lz;
    const wz = cz + rz * lx + fz * lz;
    parts.push({
      geo: makeBox(sw, thickY, sd, wx, cy, wz, 0, armAngle, 0),
      color,
    });
  };

  if (mask & 0b0000001) pushSeg(0, h * 0.5, w, t); // a
  if (mask & 0b0000010) pushSeg(w * 0.5, h * 0.25, t, h * 0.5); // b
  if (mask & 0b0000100) pushSeg(w * 0.5, -h * 0.25, t, h * 0.5); // c
  if (mask & 0b0001000) pushSeg(0, -h * 0.5, w, t); // d
  if (mask & 0b0010000) pushSeg(-w * 0.5, -h * 0.25, t, h * 0.5); // e
  if (mask & 0b0100000) pushSeg(-w * 0.5, h * 0.25, t, h * 0.5); // f
  if (mask & 0b1000000) pushSeg(0, 0, w, t); // g
}

export interface StationState {
  center: THREE.Vector3;
  quaternion: THREE.Quaternion;
  invQuaternion: THREE.Quaternion;
  up: THREE.Vector3;
  right: THREE.Vector3;
  back: THREE.Vector3;
  gravityRadius: number;
  platformCentersWorld: readonly THREE.Vector3[];
  interiorVisible: boolean;
}

export interface StationInteractQuery {
  inRange: boolean;
  kiosk: StationKioskId;
  label: string;
  actionText: string;
  distance: number;
}

export interface NpcColliderInfo {
  x: number;
  z: number;
  radius: number;
  height: number;
}

export class SpaceStationManager {
  public readonly root = new THREE.Group();
  public readonly lodExteriorGroup = new THREE.Group();
  public readonly extDetailGroup = new THREE.Group();
  public readonly interiorGroup = new THREE.Group();

  public readonly colliders: ShipColliderBox[] = [];
  public readonly shipBlockingBoxes: ShipColliderBox[] = [];
  public readonly npcColliders: NpcColliderInfo[] = [];

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly extSpinnerTopMesh: THREE.Mesh;
  private readonly extSpinnerBottomMesh: THREE.Mesh;

  private readonly coreHallGroup = new THREE.Group();
  private readonly armCorridorMeshes: THREE.Mesh[] = [];
  private readonly airlockDoorsInstanced: THREE.InstancedMesh;
  private readonly hologramsInstanced: THREE.InstancedMesh;
  private readonly npcBodyInstanced: THREE.InstancedMesh;
  private readonly npcEyesInstanced: THREE.InstancedMesh;

  private readonly doorLeftCols: ShipColliderBox[] = [];
  private readonly doorRightCols: ShipColliderBox[] = [];
  private readonly doorOpenT = [0, 0, 0, 0];
  private readonly doorWasWantingOpen = [false, false, false, false];

  private readonly center = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly invQuaternion = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly right = new THREE.Vector3(1, 0, 0);
  private readonly back = new THREE.Vector3(0, 0, 1);

  private readonly platformCentersWorld: THREE.Vector3[] = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ];

  private readonly kioskAnchors: KioskAnchor[] = [];
  private readonly npcs: NpcInstanceDef[] = [];

  private interiorVisible = false;
  private coreHallVisible = false;
  private lastPlanetRadius = -1;

  private readonly stateView: StationState;
  private readonly warmupSavedVisibles = new Map<THREE.Object3D, boolean>();

  constructor(
    scene: THREE.Scene,
    planetManager: PlanetTerrainManager,
    planetParams: PlanetParams,
  ) {
    this.root.userData.perfTag = 'atmLua';
    this.lodExteriorGroup.userData.perfTag = 'atmLua';
    this.extDetailGroup.userData.perfTag = 'atmLua';
    this.interiorGroup.userData.perfTag = 'atmLua';
    this.coreHallGroup.userData.perfTag = 'atmLua';

    this.lodExteriorGroup.visible = false;
    this.interiorGroup.visible = false;

    this.root.add(this.lodExteriorGroup);
    this.root.add(this.extDetailGroup);
    this.root.add(this.interiorGroup);
    this.interiorGroup.add(this.coreHallGroup);
    scene.add(this.root);

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.materials.push(m);
      return m;
    };

    // Few shared Lambert + emissive materials (ZERO dynamic lights, fog disabled for 3500 m+ space visibility)
    const extHullMat = trackMat(
      new THREE.MeshLambertMaterial({
        color: 0xffffff,
        vertexColors: true,
        emissive: 0x0f1222,
        fog: false,
      }),
    );
    const extAccentMat = trackMat(
      new THREE.MeshLambertMaterial({
        color: 0xffffff,
        vertexColors: true,
        emissive: 0x170e2e,
        fog: false,
      }),
    );
    const extSolarMat = trackMat(
      new THREE.MeshLambertMaterial({
        color: 0xffffff,
        vertexColors: true,
        emissive: 0x091b2b,
        fog: false,
      }),
    );
    const intShellMat = trackMat(
      new THREE.MeshLambertMaterial({
        color: 0xffffff,
        vertexColors: true,
        emissive: 0x26233d,
        fog: false,
      }),
    );
    const emissiveMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        vertexColors: true,
        fog: false,
      }),
    );

    const COLOR_DARK_HULL = 0x1b2232;
    const COLOR_DECK = 0x222b3d;
    const COLOR_ARM_STEEL = 0x2d3852;
    const COLOR_VIOLET = 0x6d28d9;
    const COLOR_DEEP_VIOLET = 0x4c1d95;
    const COLOR_TURQUOISE = 0x0d9488;
    const COLOR_BRIGHT_TEAL = 0x14b8a6;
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

    // =======================================================================
    // 1. EXTERIOR DETAIL (<= 600 m) — 6 draw calls total
    // =======================================================================
    const extHullParts: ColoredPart[] = [
      // Central Core 110m cylinder (radius 55m, lower & upper body)
      { geo: makeCyl(55, 51, 14, 16, 0, -9.5, 0), color: COLOR_DARK_HULL },
      { geo: makeCyl(52, 55, 16, 16, 0, 14.0, 0), color: COLOR_ARM_STEEL },
      { geo: makeCyl(32, 46, 10, 16, 0, 25.0, 0), color: COLOR_DARK_HULL },
      { geo: makeCyl(20, 44, 10, 12, 0, -21.0, 0), color: COLOR_DARK_HULL },
      // Central spire & lower comms array
      { geo: makeCyl(1.8, 4.5, 16, 8, 0, 36.0, 0), color: COLOR_ARM_STEEL },
      { geo: makeCyl(1.4, 3.2, 12, 8, 0, -31.0, 0), color: COLOR_ARM_STEEL },
    ];

    const extAccentParts: ColoredPart[] = [
      // Core violet & turquoise outer rings
      { geo: makeCyl(56.5, 56.5, 3.2, 16, 0, 2.2, 0), color: COLOR_DEEP_VIOLET },
      { geo: makeCyl(54.8, 54.8, 2.4, 16, 0, 9.2, 0), color: COLOR_TURQUOISE },
      { geo: makeCyl(53.2, 53.2, 2.2, 16, 0, 18.8, 0), color: COLOR_VIOLET },
      { geo: makeCyl(48.0, 48.0, 2.2, 16, 0, -14.8, 0), color: COLOR_TURQUOISE },
      // Upper crown dome trim
      { geo: makeCyl(24, 30, 3.2, 12, 0, 30.2, 0), color: COLOR_VIOLET },
    ];

    const extSolarParts: ColoredPart[] = [];
    const extEmissiveParts: ColoredPart[] = [];

    // Core glowing window rings (16 segments around r = 55.6 m at y = 5.4 m & y = 14.0 m)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + Math.PI / 16;
      const wx = Math.sin(a) * 55.4;
      const wz = Math.cos(a) * 55.4;
      extEmissiveParts.push({
        geo: makeBox(11.5, 1.5, 0.9, wx, 5.4, wz, 0, a, 0),
        color: i % 2 === 0 ? COLOR_AMBER : COLOR_CYAN,
      });
      extEmissiveParts.push({
        geo: makeBox(9.0, 1.2, 0.9, wx * 0.96, 14.2, wz * 0.96, 0, a, 0),
        color: COLOR_WARM_TRIM,
      });
    }

    // 4 Radial Arms + Open Landing Platforms + Solar Wings + Antennae + Platform Beacons
    for (let k = 0; k < 4; k++) {
      const a = ARM_ANGLES[k];
      const fx = Math.sin(a);
      const fz = Math.cos(a);
      const rx = Math.cos(a);
      const rz = -Math.sin(a);

      const placeArm = (
        parts: ColoredPart[],
        u: number,
        y: number,
        r: number,
        w: number,
        h: number,
        d: number,
        color: number,
      ) => {
        const wx = rx * u + fx * r;
        const wz = rz * u + fz * r;
        parts.push({
          geo: makeBox(w, h, d, wx, y, wz, 0, a, 0),
          color,
        });
      };

      // Arm bridge structural shell enclosing the corridor (r = 52 .. 94)
      placeArm(extHullParts, 0, -1.5, 73, 9.0, 3.0, 44, COLOR_DARK_HULL);
      placeArm(extHullParts, 0, 5.1, 73, 8.6, 1.4, 44, COLOR_ARM_STEEL);
      placeArm(extHullParts, -4.1, 2.2, 73, 1.0, 5.2, 44, COLOR_ARM_STEEL);
      placeArm(extHullParts, 4.1, 2.2, 73, 1.0, 5.2, 44, COLOR_ARM_STEEL);
      // Ducts & violet/turquoise accent ribs along arm
      placeArm(extAccentParts, -4.9, 2.3, 73, 0.9, 2.2, 40, COLOR_VIOLET);
      placeArm(extAccentParts, 4.9, 2.3, 73, 0.9, 2.2, 40, COLOR_VIOLET);
      placeArm(extAccentParts, 0, 6.0, 73, 3.6, 0.8, 38, COLOR_TURQUOISE);
      // Glowing side conduit strip on arm
      placeArm(extEmissiveParts, -5.4, 2.3, 73, 0.25, 0.45, 36, COLOR_CYAN);
      placeArm(extEmissiveParts, 5.4, 2.3, 73, 0.25, 0.45, 36, COLOR_CYAN);

      // Large Solar Panel Wings extending laterally from each arm (r = 72)
      for (const side of [-1, 1]) {
        placeArm(extAccentParts, side * 19.5, 1.4, 72, 28, 0.6, 10.5, COLOR_TURQUOISE);
        placeArm(extSolarParts, side * 19.5, 1.78, 72, 26, 0.25, 9.0, COLOR_SOLAR_CELL);
        placeArm(extHullParts, side * 7.5, 1.4, 72, 4.5, 1.1, 2.0, COLOR_ARM_STEEL);
      }

      // Open 32m x 32m Landing Platform (r = 94 .. 126, deck at y = 0, NO roof!)
      placeArm(extHullParts, 0, -1.25, PLATFORM_CENTER_R, 32, 2.5, 32, COLOR_DECK);
      // Under-platform structural keel
      placeArm(extHullParts, 0, -4.4, PLATFORM_CENTER_R, 20, 4.0, 22, COLOR_DARK_HULL);
      // Low perimeter curbs (only 0.55m high so ship wings/camera clear easily)
      placeArm(extHullParts, -15.6, 0.28, PLATFORM_CENTER_R, 0.8, 0.55, 32, COLOR_ARM_STEEL);
      placeArm(extHullParts, 15.6, 0.28, PLATFORM_CENTER_R, 0.8, 0.55, 32, COLOR_ARM_STEEL);
      placeArm(extHullParts, 0, 0.28, 125.6, 32, 0.55, 0.8, COLOR_ARM_STEEL);
      // Inner airlock bulkhead facade facing platform (with 4.4m wide doorway)
      placeArm(extHullParts, -9.2, 2.4, 94.0, 14.0, 4.8, 1.6, COLOR_DARK_HULL);
      placeArm(extHullParts, 9.2, 2.4, 94.0, 14.0, 4.8, 1.6, COLOR_DARK_HULL);
      placeArm(extHullParts, 0, 4.2, 94.0, 5.6, 1.6, 1.6, COLOR_DARK_HULL);
      // Airlock entrance violet arch
      placeArm(extAccentParts, -2.5, 2.0, 94.85, 0.7, 4.0, 0.7, COLOR_VIOLET);
      placeArm(extAccentParts, 2.5, 2.0, 94.85, 0.7, 4.0, 0.7, COLOR_VIOLET);
      placeArm(extAccentParts, 0, 4.1, 94.85, 5.7, 0.7, 0.7, COLOR_TURQUOISE);

      // Outer structural tip bumper / docking fins (r = 128 .. 148 -> ~296m tip-to-tip!)
      placeArm(extAccentParts, -11.5, -1.0, 134, 3.6, 2.4, 18, COLOR_VIOLET);
      placeArm(extAccentParts, 11.5, -1.0, 134, 3.6, 2.4, 18, COLOR_VIOLET);
      placeArm(extHullParts, 0, -2.2, 136, 18, 2.0, 12, COLOR_DARK_HULL);
      placeArm(extHullParts, 0, -1.2, 144, 6.0, 1.8, 8.0, COLOR_ARM_STEEL);
      // Outer tip antennae & beacon
      placeArm(extHullParts, -11.5, 2.5, 142, 0.45, 5.5, 0.45, COLOR_ARM_STEEL);
      placeArm(extHullParts, 11.5, 2.5, 142, 0.45, 5.5, 0.45, COLOR_ARM_STEEL);
      placeArm(extEmissiveParts, -11.5, 5.4, 142, 0.9, 0.9, 0.9, COLOR_AMBER);
      placeArm(extEmissiveParts, 11.5, 5.4, 142, 0.9, 0.9, 0.9, COLOR_AMBER);
      placeArm(extEmissiveParts, 0, -0.1, 148, 2.2, 0.9, 1.0, COLOR_CYAN);

      // Low light tower at outer corner of platform (height 6.2m, clear of pad center)
      placeArm(extHullParts, 14.2, 3.1, 124.2, 1.2, 6.2, 1.2, COLOR_ARM_STEEL);
      placeArm(extAccentParts, 14.2, 5.6, 124.2, 1.8, 0.8, 1.8, COLOR_TURQUOISE);
      placeArm(extEmissiveParts, 14.2, 6.4, 124.2, 1.2, 0.9, 1.2, COLOR_AMBER);

      // Amber edge light strips around platform borders
      placeArm(extEmissiveParts, -15.0, 0.04, PLATFORM_CENTER_R, 0.4, 0.08, 28, COLOR_AMBER);
      placeArm(extEmissiveParts, 15.0, 0.04, PLATFORM_CENTER_R, 0.4, 0.08, 28, COLOR_AMBER);
      placeArm(extEmissiveParts, 0, 0.04, 124.8, 28, 0.08, 0.4, COLOR_AMBER);
      placeArm(extEmissiveParts, 0, 0.04, 96.2, 24, 0.08, 0.4, COLOR_AMBER);

      // 3 Emissive Landing Guide Lights on each platform
      placeArm(extEmissiveParts, -5.5, 0.05, 104, 1.0, 0.1, 4.5, COLOR_CYAN);
      placeArm(extEmissiveParts, 5.5, 0.05, 104, 1.0, 0.1, 4.5, COLOR_CYAN);
      placeArm(extEmissiveParts, 0, 0.05, 118, 5.5, 0.1, 0.9, COLOR_AMBER);

      // Emissive Platform Number (1..4) drawn on the deck
      const padCenterX = fx * (PLATFORM_CENTER_R - 1.5);
      const padCenterZ = fz * (PLATFORM_CENTER_R - 1.5);
      addDigitSegments(
        extEmissiveParts,
        (k + 1) as 1 | 2 | 3 | 4,
        padCenterX,
        0.04,
        padCenterZ,
        a,
        1.5,
        COLOR_WARM_TRIM,
      );

      // Airlock entrance glowing side beacons
      placeArm(extEmissiveParts, -2.5, 2.0, 95.25, 0.25, 3.2, 0.25, COLOR_CYAN);
      placeArm(extEmissiveParts, 2.5, 2.0, 95.25, 0.25, 3.2, 0.25, COLOR_CYAN);

      // Simplified platform service terminal kiosk box (at u = -6.0, r = 96.4)
      placeArm(extHullParts, -6.0, 0.65, 96.4, 1.5, 1.3, 1.0, COLOR_COUNTER);
      placeArm(extAccentParts, -6.0, 1.35, 96.4, 1.7, 0.16, 1.15, COLOR_TURQUOISE);
      placeArm(extEmissiveParts, -6.0, 1.15, 97.0, 1.0, 0.42, 0.08, COLOR_CYAN);
      placeArm(extEmissiveParts, -6.0, 2.25, 96.0, 1.4, 0.35, 0.12, COLOR_AMBER);
    }

    const addExtMesh = (
      parts: ColoredPart[],
      mat: THREE.Material,
      parent: THREE.Group,
    ): THREE.Mesh => {
      const m = new THREE.Mesh(trackGeo(mergeColoredParts(parts)), mat);
      m.castShadow = false;
      m.receiveShadow = false;
      parent.add(m);
      return m;
    };

    addExtMesh(extHullParts, extHullMat, this.extDetailGroup);
    addExtMesh(extAccentParts, extAccentMat, this.extDetailGroup);
    addExtMesh(extSolarParts, extSolarMat, this.extDetailGroup);
    addExtMesh(extEmissiveParts, emissiveMat, this.extDetailGroup);

    // 2 Slowly rotating decorative pieces (non-walkable, above & below core)
    const spinnerTopParts: ColoredPart[] = [
      { geo: makeBox(38, 1.4, 2.6, 0, 0, 0), color: COLOR_TURQUOISE },
      { geo: makeBox(2.6, 1.4, 38, 0, 0, 0), color: COLOR_VIOLET },
      { geo: makeBox(3.0, 2.4, 3.0, -19, 0.4, 0), color: COLOR_AMBER },
      { geo: makeBox(3.0, 2.4, 3.0, 19, 0.4, 0), color: COLOR_AMBER },
    ];
    this.extSpinnerTopMesh = addExtMesh(
      spinnerTopParts,
      extAccentMat,
      this.extDetailGroup,
    );
    this.extSpinnerTopMesh.position.set(0, 32.0, 0);

    const spinnerBotParts: ColoredPart[] = [
      { geo: makeBox(48, 1.6, 3.0, 0, 0, 0), color: COLOR_VIOLET },
      { geo: makeBox(3.0, 1.6, 48, 0, 0, 0), color: COLOR_TURQUOISE },
      { geo: makeCyl(6, 6, 2.2, 8, 0, 0, 0), color: COLOR_AMBER },
    ];
    this.extSpinnerBottomMesh = addExtMesh(
      spinnerBotParts,
      extAccentMat,
      this.extDetailGroup,
    );
    this.extSpinnerBottomMesh.position.set(0, -27.5, 0);

    // =======================================================================
    // 2. SIMPLIFIED EXTERIOR LOD (> 600 m .. 1500 m) — 2 draw calls
    // =======================================================================
    const lodHullParts: ColoredPart[] = [
      { geo: makeCyl(55, 51, 36, 10, 0, 3, 0), color: COLOR_DARK_HULL },
    ];
    const lodEmissiveParts: ColoredPart[] = [
      { geo: makeCyl(56, 56, 3.0, 10, 0, 5.4, 0), color: COLOR_AMBER },
    ];
    for (let k = 0; k < 4; k++) {
      const a = ARM_ANGLES[k];
      const fx = Math.sin(a);
      const fz = Math.cos(a);
      lodHullParts.push({
        geo: makeBox(12, 5, 92, fx * 98, -0.5, fz * 98, 0, a, 0),
        color: COLOR_ARM_STEEL,
      });
      lodHullParts.push({
        geo: makeBox(32, 3, 32, fx * PLATFORM_CENTER_R, -1.2, fz * PLATFORM_CENTER_R, 0, a, 0),
        color: COLOR_DECK,
      });
      lodHullParts.push({
        geo: makeBox(56, 1.0, 10, fx * 72, 1.5, fz * 72, 0, a, 0),
        color: COLOR_SOLAR_CELL,
      });
      lodEmissiveParts.push({
        geo: makeBox(6, 1.4, 6, fx * 140, 2.0, fz * 140, 0, a, 0),
        color: COLOR_CYAN,
      });
    }
    addExtMesh(lodHullParts, extHullMat, this.lodExteriorGroup);
    addExtMesh(lodEmissiveParts, emissiveMat, this.lodExteriorGroup);

    // =======================================================================
    // 3. UNIFIED INTERIOR LAYOUT DATA (meshes + character OBB colliders!)
    // =======================================================================
    const interiorBoxes: InteriorBoxDef[] = [];

    // 3A. Core Floor & Ceiling (wide octagonal slabs covering r <= 40m)
    interiorBoxes.push(
      {
        id: 'core-floor-a',
        zone: 'core',
        matGroup: 'shell',
        color: COLOR_INT_FLOOR,
        cx: 0,
        cy: -0.4,
        cz: 0,
        sx: 80,
        sy: 0.8,
        sz: 80,
        collideChar: true,
      },
      // Central low decorative hexagonal dais (steppable/collideable, r ~ 2.4m)
      {
        id: 'core-center-dais',
        zone: 'core',
        matGroup: 'shell',
        color: COLOR_INT_PILLAR,
        cx: 0,
        cy: 0.25,
        cz: 0,
        sx: 4.4,
        sy: 0.5,
        sz: 4.4,
        ry: Math.PI / 4,
        collideChar: true,
      },
      {
        id: 'core-center-glow',
        zone: 'core',
        matGroup: 'emissive',
        color: COLOR_CYAN,
        cx: 0,
        cy: 0.52,
        cz: 0,
        sx: 2.2,
        sy: 0.08,
        sz: 2.2,
        ry: Math.PI / 4,
        collideChar: false,
      },
      // Atrium high ceiling (y = 10m, r ~ 22m)
      {
        id: 'core-atrium-ceil',
        zone: 'core',
        matGroup: 'shell',
        color: COLOR_INT_CEIL,
        cx: 0,
        cy: 10.3,
        cz: 0,
        sx: 46,
        sy: 0.6,
        sz: 46,
        collideChar: false,
      },
      // Concourse ring lower ceiling (y = 6.4m)
      {
        id: 'core-ring-ceil-n',
        zone: 'core',
        matGroup: 'shell',
        color: COLOR_INT_CEIL,
        cx: 0,
        cy: 6.7,
        cz: 30,
        sx: 78,
        sy: 0.6,
        sz: 18,
        collideChar: false,
      },
      {
        id: 'core-ring-ceil-s',
        zone: 'core',
        matGroup: 'shell',
        color: COLOR_INT_CEIL,
        cx: 0,
        cy: 6.7,
        cz: -30,
        sx: 78,
        sy: 0.6,
        sz: 18,
        collideChar: false,
      },
      {
        id: 'core-ring-ceil-e',
        zone: 'core',
        matGroup: 'shell',
        color: COLOR_INT_CEIL,
        cx: 30,
        cy: 6.7,
        cz: 0,
        sx: 18,
        sy: 0.6,
        sz: 44,
        collideChar: false,
      },
      {
        id: 'core-ring-ceil-w',
        zone: 'core',
        matGroup: 'shell',
        color: COLOR_INT_CEIL,
        cx: -30,
        cy: 6.7,
        cz: 0,
        sx: 18,
        sy: 0.6,
        sz: 44,
        collideChar: false,
      },
    );

    // Atrium/Concourse ring glowing ceiling bands & guide strip on floor
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const sx = Math.sin(a);
      const cz = Math.cos(a);
      // 8 Atrium border pillars at r = 21.5m
      interiorBoxes.push({
        id: `atrium-pillar-${i}`,
        zone: 'core',
        matGroup: 'shell',
        color: COLOR_INT_PILLAR,
        cx: sx * 21.5,
        cy: 5.0,
        cz: cz * 21.5,
        sx: 1.5,
        sy: 10.0,
        sz: 1.5,
        ry: a,
        collideChar: true,
      });
      interiorBoxes.push({
        id: `atrium-pillar-glow-${i}`,
        zone: 'core',
        matGroup: 'emissive',
        color: i % 2 === 0 ? COLOR_AMBER : COLOR_CYAN,
        cx: sx * 20.65,
        cy: 3.4,
        cz: cz * 20.65,
        sx: 0.22,
        sy: 5.0,
        sz: 0.22,
        ry: a,
        collideChar: false,
      });
    }

    // 16-sided Outer Core Concourse Perimeter Wall at r = 30.8m (leaving 4 cardinal corridor portals open!)
    for (let i = 0; i < 16; i++) {
      const deg = i * 22.5;
      // Cardinal portals at 0, 90, 180, 270 deg are left open!
      if (deg === 0 || deg === 90 || deg === 180 || deg === 270) continue;
      // Kiosk alcoves at 22.5/45, 67.5, 135, 225, 315 sit slightly recessed at r = 36m
      const isAlcoveWall =
        i === 1 || i === 3 || i === 6 || i === 10 || i === 14;
      const wallR = isAlcoveWall ? 36.8 : 30.8;
      const rad = THREE.MathUtils.degToRad(deg);
      const segW = isAlcoveWall ? 16.0 : 13.4;
      interiorBoxes.push({
        id: `core-wall-${i}`,
        zone: 'core',
        matGroup: 'shell',
        color: COLOR_INT_WALL,
        cx: Math.sin(rad) * wallR,
        cy: 3.3,
        cz: Math.cos(rad) * wallR,
        sx: segW,
        sy: 6.6,
        sz: 1.2,
        ry: rad,
        collideChar: true,
      });
      interiorBoxes.push({
        id: `core-wall-trim-${i}`,
        zone: 'core',
        matGroup: 'emissive',
        color: isAlcoveWall ? COLOR_TURQUOISE : COLOR_AMBER,
        cx: Math.sin(rad) * (wallR - 0.65),
        cy: 3.8,
        cz: Math.cos(rad) * (wallR - 0.65),
        sx: segW * 0.72,
        sy: 0.16,
        sz: 0.1,
        ry: rad,
        collideChar: false,
      });
    }

    // 5 Kiosk Alcoves along Concourse Ring
    const kioskSpecs: ReadonlyArray<{
      id: StationKioskId;
      label: string;
      actionText: string;
      angleDeg: number;
      counterR: number;
      holoColor: number;
      isLounge?: boolean;
    }> = [
      {
        id: 'merchant',
        label: 'Mercador Zylos',
        actionText: '[E] · Usar Mercador',
        angleDeg: 22.5,
        counterR: 33.4,
        holoColor: COLOR_AMBER,
      },
      {
        id: 'service',
        label: 'Posto de Serviço Central',
        actionText: '[E] · Usar Posto de Serviço',
        angleDeg: 67.5,
        counterR: 33.4,
        holoColor: COLOR_CYAN,
      },
      {
        id: 'dispatch',
        label: 'Despacho (Missões)',
        actionText: '[E] · Usar Despacho',
        angleDeg: 135,
        counterR: 33.4,
        holoColor: 0xc084fc,
      },
      {
        id: 'lounge',
        label: 'Lounge (Viajantes)',
        actionText: '[E] · Conversar',
        angleDeg: 225,
        counterR: 33.6,
        holoColor: COLOR_BRIGHT_TEAL,
        isLounge: true,
      },
      {
        id: 'workshop',
        label: 'Oficina de Melhorias',
        actionText: '[E] · Usar Oficina',
        angleDeg: 315,
        counterR: 33.4,
        holoColor: 0xa78bfa,
      },
    ];

    for (let i = 0; i < kioskSpecs.length; i++) {
      const spec = kioskSpecs[i];
      const rad = THREE.MathUtils.degToRad(spec.angleDeg);
      const fx = Math.sin(rad);
      const fz = Math.cos(rad);
      const rx = Math.cos(rad);
      const rz = -Math.sin(rad);

      if (spec.isLounge) {
        // Lounge: 3 benches arranged in U-shape + glowing table + 3 conversing alien NPCs
        const benchOffsets = [
          { u: -3.2, r: spec.counterR - 0.5, yaw: rad + 0.5 },
          { u: 3.2, r: spec.counterR - 0.5, yaw: rad - 0.5 },
          { u: 0, r: spec.counterR + 1.8, yaw: rad },
        ];
        for (let b = 0; b < benchOffsets.length; b++) {
          const bo = benchOffsets[b];
          interiorBoxes.push({
            id: `lounge-bench-${b}`,
            zone: 'core',
            matGroup: 'shell',
            color: COLOR_BENCH,
            cx: rx * bo.u + fx * bo.r,
            cy: 0.28,
            cz: rz * bo.u + fz * bo.r,
            sx: 2.6,
            sy: 0.56,
            sz: 0.85,
            ry: bo.yaw,
            collideChar: true,
          });
        }
        // Central lounge holo-table
        interiorBoxes.push({
          id: 'lounge-table',
          zone: 'core',
          matGroup: 'shell',
          color: COLOR_COUNTER,
          cx: fx * (spec.counterR - 0.2),
          cy: 0.42,
          cz: fz * (spec.counterR - 0.2),
          sx: 1.6,
          sy: 0.84,
          sz: 1.6,
          ry: rad,
          collideChar: true,
        });
        // Signboard on back wall
        interiorBoxes.push({
          id: 'kiosk-sign-lounge',
          zone: 'core',
          matGroup: 'emissive',
          color: spec.holoColor,
          cx: fx * 35.8,
          cy: 3.1,
          cz: fz * 35.8,
          sx: 4.8,
          sy: 0.65,
          sz: 0.14,
          ry: rad,
          collideChar: false,
        });

        const anchorPos = new THREE.Vector3(
          fx * (spec.counterR - 1.6),
          1.0,
          fz * (spec.counterR - 1.6),
        );
        this.kioskAnchors.push({
          id: 'lounge',
          label: spec.label,
          actionText: spec.actionText,
          localPos: anchorPos,
          hologramLocalPos: new THREE.Vector3(
            fx * (spec.counterR - 0.2),
            1.75,
            fz * (spec.counterR - 0.2),
          ),
          hologramColor: spec.holoColor,
          worldPos: new THREE.Vector3(),
        });

        // 3 Conversing Alien NPCs in Lounge
        const loungeNpcPos = [
          { u: -1.6, r: spec.counterR - 0.9, yaw: rad + Math.PI * 0.75, phase: 0.4 },
          { u: 1.6, r: spec.counterR - 0.9, yaw: rad - Math.PI * 0.75, phase: 1.7 },
          { u: 0.0, r: spec.counterR + 1.0, yaw: rad + Math.PI, phase: 2.9 },
        ];
        for (let ln = 0; ln < loungeNpcPos.length; ln++) {
          const p = loungeNpcPos[ln];
          const nx = rx * p.u + fx * p.r;
          const nz = rz * p.u + fz * p.r;
          this.npcs.push({
            localPos: new THREE.Vector3(nx, 0, nz),
            yaw: p.yaw,
            phase: p.phase,
            scaleY: 0.96 + ln * 0.04,
            worldPos: new THREE.Vector3(),
            isLounge: true,
          });
          this.npcColliders.push({ x: nx, z: nz, radius: 0.52, height: 2.2 });
        }
      } else {
        // Kiosk counter + side dividers + glowing sign board
        interiorBoxes.push({
          id: `kiosk-counter-${spec.id}`,
          zone: 'core',
          matGroup: 'shell',
          color: COLOR_COUNTER,
          cx: fx * spec.counterR,
          cy: 0.56,
          cz: fz * spec.counterR,
          sx: 5.4,
          sy: 1.12,
          sz: 1.2,
          ry: rad,
          collideChar: true,
        });
        // Glowing counter trim
        interiorBoxes.push({
          id: `kiosk-trim-${spec.id}`,
          zone: 'core',
          matGroup: 'emissive',
          color: spec.holoColor,
          cx: fx * (spec.counterR - 0.62),
          cy: 1.06,
          cz: fz * (spec.counterR - 0.62),
          sx: 5.2,
          sy: 0.12,
          sz: 0.08,
          ry: rad,
          collideChar: false,
        });
        // Luminous backplate sign above kiosk
        interiorBoxes.push({
          id: `kiosk-sign-${spec.id}`,
          zone: 'core',
          matGroup: 'emissive',
          color: spec.holoColor,
          cx: fx * 35.8,
          cy: 3.1,
          cz: fz * 35.8,
          sx: 4.4,
          sy: 0.65,
          sz: 0.14,
          ry: rad,
          collideChar: false,
        });
        // Side alcove pillars framing the kiosk
        for (const side of [-1, 1]) {
          interiorBoxes.push({
            id: `kiosk-pillar-${spec.id}-${side}`,
            zone: 'core',
            matGroup: 'shell',
            color: COLOR_INT_PILLAR,
            cx: rx * (side * 3.5) + fx * 33.2,
            cy: 3.2,
            cz: rz * (side * 3.5) + fz * 33.2,
            sx: 1.0,
            sy: 6.4,
            sz: 4.2,
            ry: rad,
            collideChar: true,
          });
        }

        const interactLocal = new THREE.Vector3(
          fx * (spec.counterR - 1.55),
          1.0,
          fz * (spec.counterR - 1.55),
        );
        this.kioskAnchors.push({
          id: spec.id,
          label: spec.label,
          actionText: spec.actionText,
          localPos: interactLocal,
          hologramLocalPos: new THREE.Vector3(
            fx * spec.counterR,
            1.95,
            fz * spec.counterR,
          ),
          hologramColor: spec.holoColor,
          worldPos: new THREE.Vector3(),
        });

        // Merchant NPC at Kiosk 1 & Dispatcher NPC at Kiosk 3 (total = 5 NPCs across station!)
        if (spec.id === 'merchant' || spec.id === 'dispatch') {
          const nx = fx * (spec.counterR + 1.35);
          const nz = fz * (spec.counterR + 1.35);
          this.npcs.push({
            localPos: new THREE.Vector3(nx, 0, nz),
            yaw: rad + Math.PI, // face inward toward player
            phase: spec.id === 'merchant' ? 0.0 : 2.1,
            scaleY: spec.id === 'merchant' ? 1.04 : 1.0,
            worldPos: new THREE.Vector3(),
            isLounge: false,
          });
          this.npcColliders.push({ x: nx, z: nz, radius: 0.52, height: 2.3 });
        }
      }
    }

    // 3B. 4 Radial Arm Corridors (r = 30 .. 94) + Airlock Bulkhead + Platform Service Anchors
    for (let k = 0; k < 4; k++) {
      const a = ARM_ANGLES[k];
      const fx = Math.sin(a);
      const fz = Math.cos(a);
      const rx = Math.cos(a);
      const rz = -Math.sin(a);
      const zoneName = `arm${k}` as 'arm0' | 'arm1' | 'arm2' | 'arm3';

      const pushArmBox = (
        id: string,
        matGroup: 'shell' | 'emissive',
        color: number,
        u: number,
        y: number,
        r: number,
        w: number,
        h: number,
        d: number,
        collideChar: boolean,
      ) => {
        interiorBoxes.push({
          id: `${zoneName}-${id}`,
          zone: zoneName,
          matGroup,
          color,
          cx: rx * u + fx * r,
          cy: y,
          cz: rz * u + fz * r,
          sx: w,
          sy: h,
          sz: d,
          ry: a,
          collideChar,
        });
      };

      // Corridor floor (r = 30 .. 95)
      pushArmBox('floor', 'shell', COLOR_INT_FLOOR, 0, -0.4, 62.5, 7.6, 0.8, 65, true);
      // Corridor ceiling (y = 4.55)
      pushArmBox('ceil', 'shell', COLOR_INT_CEIL, 0, 4.75, 62.5, 7.6, 0.6, 65, true);
      // Corridor side walls (x_local = +-3.3, r = 30 .. 94)
      pushArmBox('wall-l', 'shell', COLOR_INT_WALL, -3.4, 2.25, 62.0, 0.8, 4.5, 64, true);
      pushArmBox('wall-r', 'shell', COLOR_INT_WALL, 3.4, 2.25, 62.0, 0.8, 4.5, 64, true);
      // Corridor rib pillars every 16m
      for (const rr of [46, 62, 78]) {
        pushArmBox(`rib-l-${rr}`, 'shell', COLOR_INT_PILLAR, -2.85, 2.2, rr, 0.5, 4.4, 0.7, true);
        pushArmBox(`rib-r-${rr}`, 'shell', COLOR_INT_PILLAR, 2.85, 2.2, rr, 0.5, 4.4, 0.7, true);
      }
      // Glowing floor guide strips & ceiling strips in corridor
      pushArmBox('guide-l', 'emissive', COLOR_CYAN, -1.7, 0.02, 62.0, 0.18, 0.04, 60, false);
      pushArmBox('guide-r', 'emissive', COLOR_CYAN, 1.7, 0.02, 62.0, 0.18, 0.04, 60, false);
      pushArmBox('ceil-glow', 'emissive', COLOR_WARM_TRIM, 0, 4.42, 62.0, 1.2, 0.08, 56, false);

      // Airlock doorway frame colliders at r = 94 (leaving 4.4m center doorway open)
      pushArmBox('airlock-l', 'shell', COLOR_INT_WALL, -10.0, 2.4, AIRLOCK_R, 15.6, 4.8, 1.6, true);
      pushArmBox('airlock-r', 'shell', COLOR_INT_WALL, 10.0, 2.4, AIRLOCK_R, 15.6, 4.8, 1.6, true);
      pushArmBox('airlock-top', 'shell', COLOR_INT_WALL, 0, 4.2, AIRLOCK_R, 5.2, 1.2, 1.6, true);

      // Platform open floor collider + perimeter guard curbs + light tower + service terminal collider
      pushArmBox('pad-floor', 'shell', COLOR_DECK, 0, -1.25, PLATFORM_CENTER_R, 32.4, 2.5, 32.4, true);
      pushArmBox('pad-curb-l', 'shell', COLOR_ARM_STEEL, -15.6, 0.28, PLATFORM_CENTER_R, 0.8, 0.55, 32, true);
      pushArmBox('pad-curb-r', 'shell', COLOR_ARM_STEEL, 15.6, 0.28, PLATFORM_CENTER_R, 0.8, 0.55, 32, true);
      pushArmBox('pad-curb-tip', 'shell', COLOR_ARM_STEEL, 0, 0.28, 125.6, 32, 0.55, 0.8, true);
      pushArmBox('pad-tower', 'shell', COLOR_ARM_STEEL, 14.2, 3.1, 124.2, 1.2, 6.2, 1.2, true);
      pushArmBox('pad-svc-kiosk', 'shell', COLOR_COUNTER, -6.0, 0.65, 96.4, 1.5, 1.3, 1.0, true);

      // Dynamic sliding airlock door OBB colliders (world-synced in station-local space)
      const doorLeftCol = createObbCollider(
        `station-door-l-${k}`,
        rx * -1.15 + fx * AIRLOCK_R,
        1.8,
        rz * -1.15 + fz * AIRLOCK_R,
        2.3,
        3.6,
        0.5,
        a,
      );
      const doorRightCol = createObbCollider(
        `station-door-r-${k}`,
        rx * 1.15 + fx * AIRLOCK_R,
        1.8,
        rz * 1.15 + fz * AIRLOCK_R,
        2.3,
        3.6,
        0.5,
        a,
      );
      this.doorLeftCols.push(doorLeftCol);
      this.doorRightCols.push(doorRightCol);
      this.colliders.push(doorLeftCol, doorRightCol);

      // Platform simplified service terminal interact anchor
      this.kioskAnchors.push({
        id: 'service',
        label: `Posto de Serviço (Plat. ${k + 1})`,
        actionText: '[E] · Usar Posto de Serviço',
        localPos: new THREE.Vector3(
          rx * -6.0 + fx * 98.1,
          1.0,
          rz * -6.0 + fz * 98.1,
        ),
        hologramLocalPos: new THREE.Vector3(
          rx * -6.0 + fx * 96.4,
          2.05,
          rz * -6.0 + fz * 96.4,
        ),
        hologramColor: COLOR_CYAN,
        worldPos: new THREE.Vector3(),
      });
    }

    // Build interior meshes & OBB colliders from the single layout data list!
    const coreShellParts: ColoredPart[] = [];
    const coreEmissiveParts: ColoredPart[] = [];
    const armShellParts: ColoredPart[][] = [[], [], [], []];

    for (let i = 0; i < interiorBoxes.length; i++) {
      const b = interiorBoxes[i];
      if (b.collideChar) {
        this.colliders.push(
          createObbCollider(b.id, b.cx, b.cy, b.cz, b.sx, b.sy, b.sz, b.ry ?? 0),
        );
      }
      // Note: exterior platforms/airlock bulkheads already drawn by extHullParts!
      // Skip duplicating exterior pad floor/curbs/tower in interior meshes.
      if (
        b.id.includes('pad-floor') ||
        b.id.includes('pad-curb') ||
        b.id.includes('pad-tower') ||
        b.id.includes('pad-svc-kiosk') ||
        b.id.includes('airlock-')
      ) {
        continue;
      }

      const part: ColoredPart = {
        geo: makeBox(b.sx, b.sy, b.sz, b.cx, b.cy, b.cz, 0, b.ry ?? 0, 0),
        color: b.color,
      };
      if (b.matGroup === 'emissive') {
        coreEmissiveParts.push(part);
      } else if (b.zone === 'core') {
        coreShellParts.push(part);
      } else {
        const idx = b.zone === 'arm0' ? 0 : b.zone === 'arm1' ? 1 : b.zone === 'arm2' ? 2 : 3;
        armShellParts[idx].push(part);
      }
    }

    const coreShellMesh = new THREE.Mesh(
      trackGeo(mergeColoredParts(coreShellParts)),
      intShellMat,
    );
    coreShellMesh.castShadow = false;
    coreShellMesh.receiveShadow = false;
    this.coreHallGroup.add(coreShellMesh);

    const coreEmissiveMesh = new THREE.Mesh(
      trackGeo(mergeColoredParts(coreEmissiveParts)),
      emissiveMat,
    );
    coreEmissiveMesh.castShadow = false;
    coreEmissiveMesh.receiveShadow = false;
    this.interiorGroup.add(coreEmissiveMesh);

    for (let k = 0; k < 4; k++) {
      const armMesh = new THREE.Mesh(
        trackGeo(mergeColoredParts(armShellParts[k])),
        intShellMat,
      );
      armMesh.castShadow = false;
      armMesh.receiveShadow = false;
      this.interiorGroup.add(armMesh);
      this.armCorridorMeshes.push(armMesh);
    }

    // -----------------------------------------------------------------------
    // 4. AIRLOCK DOORS (1 InstancedMesh, max 8 leaves across 4 airlocks)
    // -----------------------------------------------------------------------
    const doorLeafGeo = trackGeo(
      mergeColoredParts([
        { geo: makeBox(2.25, 3.6, 0.36, 0, 1.8, 0), color: COLOR_ARM_STEEL },
        { geo: makeBox(0.24, 3.0, 0.42, 0.9, 1.8, 0), color: COLOR_TURQUOISE },
        { geo: makeBox(0.24, 3.0, 0.42, -0.9, 1.8, 0), color: COLOR_TURQUOISE },
      ]),
    );
    this.airlockDoorsInstanced = new THREE.InstancedMesh(
      doorLeafGeo,
      intShellMat,
      8,
    );
    this.airlockDoorsInstanced.castShadow = false;
    this.airlockDoorsInstanced.receiveShadow = false;
    this.airlockDoorsInstanced.frustumCulled = false;
    this.interiorGroup.add(this.airlockDoorsInstanced);

    // -----------------------------------------------------------------------
    // 5. KIOSK HOLOGRAM ICONS (1 InstancedMesh, max 9 billboarded icons)
    // -----------------------------------------------------------------------
    const holoGeo = trackGeo(
      mergeColoredParts([
        { geo: makeBox(0.65, 0.65, 0.08, 0, 0, 0, 0, 0, Math.PI / 4), color: 0xffffff },
        { geo: makeBox(0.26, 0.26, 0.14, 0, 0, 0), color: 0xfef3c7 },
      ]),
    );
    this.hologramsInstanced = new THREE.InstancedMesh(
      holoGeo,
      emissiveMat,
      this.kioskAnchors.length,
    );
    this.hologramsInstanced.castShadow = false;
    this.hologramsInstanced.receiveShadow = false;
    this.hologramsInstanced.frustumCulled = false;
    for (let i = 0; i < this.kioskAnchors.length; i++) {
      _mergeColor.setHex(this.kioskAnchors[i].hologramColor);
      this.hologramsInstanced.setColorAt(i, _mergeColor);
    }
    if (this.hologramsInstanced.instanceColor) {
      this.hologramsInstanced.instanceColor.needsUpdate = true;
    }
    this.interiorGroup.add(this.hologramsInstanced);

    // -----------------------------------------------------------------------
    // 6. ALIEN NPCs (2 InstancedMeshes total: 5 procedural tall 3-eyed 4-arm NPCs)
    // -----------------------------------------------------------------------
    const COLOR_ALIEN_SKIN = 0x5eead4;
    const COLOR_ALIEN_ROBE = 0x6d28d9;
    const COLOR_ALIEN_GOLD = 0xf59e0b;
    const COLOR_ALIEN_DARK = 0x1e1b4b;

    const npcBodyGeo = trackGeo(
      mergeColoredParts([
        { geo: makeCyl(0.28, 0.44, 1.15, 7, 0, 0.58, 0), color: COLOR_ALIEN_ROBE },
        { geo: makeBox(0.62, 0.56, 0.32, 0, 1.38, 0), color: COLOR_ALIEN_ROBE },
        { geo: makeBox(0.76, 0.14, 0.4, 0, 1.66, 0), color: COLOR_ALIEN_GOLD },
        { geo: makeCyl(0.11, 0.14, 0.22, 6, 0, 1.78, 0), color: COLOR_ALIEN_SKIN },
        { geo: makeSphere(0.22, 7, 5, 0, 2.04, 0.02, 0.85, 1.25, 0.95), color: COLOR_ALIEN_SKIN },
        { geo: makeBox(0.18, 0.22, 0.2, 0, 2.22, -0.05, 0.25), color: COLOR_ALIEN_DARK },
        // 4 arms facing +Z in NPC local space
        { geo: makeCyl(0.06, 0.05, 0.44, 5, -0.42, 1.5, 0.14, -0.7, 0, 0.4), color: COLOR_ALIEN_SKIN },
        { geo: makeCyl(0.06, 0.05, 0.44, 5, 0.42, 1.5, 0.14, -0.7, 0, -0.4), color: COLOR_ALIEN_SKIN },
        { geo: makeCyl(0.05, 0.04, 0.4, 5, -0.34, 1.15, 0.18, -0.9, 0, 0.22), color: COLOR_ALIEN_ROBE },
        { geo: makeCyl(0.05, 0.04, 0.4, 5, 0.34, 1.15, 0.18, -0.9, 0, -0.22), color: COLOR_ALIEN_ROBE },
      ]),
    );
    const npcEyesGeo = trackGeo(
      mergeColoredParts([
        { geo: makeSphere(0.038, 5, 4, -0.09, 2.04, 0.2), color: COLOR_AMBER },
        { geo: makeSphere(0.038, 5, 4, 0.09, 2.04, 0.2), color: COLOR_AMBER },
        { geo: makeSphere(0.042, 5, 4, 0, 2.14, 0.19), color: COLOR_CYAN },
        { geo: makeBox(0.24, 0.03, 0.16, 0, 1.08, 0.38, -0.3), color: COLOR_CYAN },
      ]),
    );

    this.npcBodyInstanced = new THREE.InstancedMesh(
      npcBodyGeo,
      intShellMat,
      this.npcs.length,
    );
    this.npcBodyInstanced.castShadow = false;
    this.npcBodyInstanced.receiveShadow = false;
    this.npcBodyInstanced.frustumCulled = false;

    this.npcEyesInstanced = new THREE.InstancedMesh(
      npcEyesGeo,
      emissiveMat,
      this.npcs.length,
    );
    this.npcEyesInstanced.castShadow = false;
    this.npcEyesInstanced.receiveShadow = false;
    this.npcEyesInstanced.frustumCulled = false;

    for (let i = 0; i < this.npcs.length; i++) {
      _mergeColor.setHex(this.npcs[i].isLounge ? 0xdbeafe : 0xffffff);
      this.npcBodyInstanced.setColorAt(i, _mergeColor);
    }
    if (this.npcBodyInstanced.instanceColor) {
      this.npcBodyInstanced.instanceColor.needsUpdate = true;
    }

    this.coreHallGroup.add(this.npcBodyInstanced);
    this.coreHallGroup.add(this.npcEyesInstanced);

    // =======================================================================
    // 7. SHIP STRUCTURAL COLLIDERS (Core + Arms + Platform under-slabs)
    // =======================================================================
    this.shipBlockingBoxes.push(
      // Central 110m core hull cylinder approximated with cross + octagonal boxes
      { id: 'ship-core-main', min: new THREE.Vector3(-42, -26, -42), max: new THREE.Vector3(42, 33, 42) },
      { id: 'ship-core-x', min: new THREE.Vector3(-56, -18, -26), max: new THREE.Vector3(56, 25, 26) },
      { id: 'ship-core-z', min: new THREE.Vector3(-26, -18, -56), max: new THREE.Vector3(26, 25, 56) },
    );
    for (let k = 0; k < 4; k++) {
      const a = ARM_ANGLES[k];
      const fx = Math.sin(a);
      const fz = Math.cos(a);
      const rx = Math.cos(a);
      const rz = -Math.sin(a);

      // Arm skybridge corridor block (r = 54 .. 94.5)
      this.shipBlockingBoxes.push(
        createObbCollider(
          `ship-arm-${k}`,
          fx * 74,
          1.2,
          fz * 74,
          10.2,
          9.6,
          41.0,
          a,
        ),
      );
      // Platform slab below y = 0 (open sky above!)
      this.shipBlockingBoxes.push(
        createObbCollider(
          `ship-pad-${k}`,
          fx * PLATFORM_CENTER_R,
          -3.2,
          fz * PLATFORM_CENTER_R,
          32.5,
          6.4,
          32.5,
          a,
        ),
      );
      // Light tower at corner
      this.shipBlockingBoxes.push(
        createObbCollider(
          `ship-tower-${k}`,
          rx * 14.2 + fx * 124.2,
          3.2,
          rz * 14.2 + fz * 124.2,
          1.8,
          6.8,
          1.8,
          a,
        ),
      );
    }

    this.stateView = {
      center: this.center,
      quaternion: this.quaternion,
      invQuaternion: this.invQuaternion,
      up: this.up,
      right: this.right,
      back: this.back,
      gravityRadius: STATION_GRAVITY_RADIUS,
      platformCentersWorld: this.platformCentersWorld,
      interiorVisible: false,
    };

    this.placeStatic(planetManager, planetParams);
  }

  private placementCheckedInDev = false;

  public placeStatic(
    planetManager: PlanetTerrainManager,
    planetParams: PlanetParams,
  ): void {
    if (this.lastPlanetRadius === planetParams.planetRadius) return;
    const R = planetParams.planetRadius;
    this.lastPlanetRadius = R;

    // Moon center (R * 2.55, R * 0.45, 0) defines planet-moon axis
    _moonCenter.set(R * 2.55, R * 0.45, 0);
    _moonAxis.copy(_moonCenter).normalize();

    planetManager.findLandDirection(0, _landDir);
    if (Math.abs(_landDir.y) < 0.99) {
      _shipRight.crossVectors(_unitY, _landDir).normalize();
    } else {
      _shipRight.crossVectors(_unitX, _landDir).normalize();
    }
    _shipFwd.crossVectors(_landDir, _shipRight).normalize();

    // Direction perpendicular to planet-moon axis and to local zenith so it sits near the horizon
    _tangA.crossVectors(_moonAxis, _landDir);
    if (_tangA.lengthSq() < 1e-4) {
      _tangA.crossVectors(_unitY, _moonAxis);
    }
    _tangA.normalize();
    if (_tangA.dot(_shipFwd) < 0) {
      _tangA.negate();
    }

    // Tilted ~20 deg upward in the plane perpendicular to the planet-moon axis
    _tangB.crossVectors(_moonAxis, _tangA).normalize();
    if (_tangB.y < 0) {
      _tangB.negate();
    }

    const tiltRad = THREE.MathUtils.degToRad(20);
    _stationUp
      .copy(_tangA)
      .multiplyScalar(Math.cos(tiltRad))
      .addScaledVector(_tangB, Math.sin(tiltRad))
      .normalize();

    const stationR = R * STATION_DISTANCE_FACTOR;
    this.center.copy(_stationUp).multiplyScalar(stationR);
    this.up.copy(_stationUp);

    if (import.meta.env.DEV && !this.placementCheckedInDev) {
      this.placementCheckedInDev = true;
      const planetDist = this.center.length();
      const moonDist = this.center.distanceTo(_moonCenter);
      const axisDot = Math.abs(_stationUp.dot(_moonAxis));
      // Check line of sight from starting spot (R * landDir) doesn't pass behind planet
      _tmpPos.copy(_landDir).multiplyScalar(R);
      _tmpScale.subVectors(this.center, _tmpPos);
      const aboveStartHorizon = _tmpScale.dot(_landDir) > 0;
      if (
        planetDist < R * 4.5 ||
        planetDist > R * 5.5 ||
        moonDist < R * 4 ||
        axisDot > 0.05 ||
        !aboveStartHorizon
      ) {
        console.warn('[SpaceStationManager] Regras de posição da estação não atendidas:', {
          planetDist,
          moonDist,
          minMoonDist: R * 4,
          axisDot,
          aboveStartHorizon,
        });
      }
    }

    _stationRight.crossVectors(_unitY, this.up);
    if (_stationRight.lengthSq() < 0.0001) {
      _stationRight.set(1, 0, 0);
    } else {
      _stationRight.normalize();
    }
    _stationBack.crossVectors(_stationRight, this.up).normalize();
    this.right.copy(_stationRight);
    this.back.copy(_stationBack);

    _basis.makeBasis(this.right, this.up, this.back);
    this.quaternion.setFromRotationMatrix(_basis).normalize();
    this.invQuaternion.copy(this.quaternion).invert();

    this.root.position.copy(this.center);
    this.root.quaternion.copy(this.quaternion);

    // Sync world positions for platforms, kiosks, and NPCs
    for (let k = 0; k < 4; k++) {
      const a = ARM_ANGLES[k];
      this.platformCentersWorld[k]
        .set(Math.sin(a) * PLATFORM_CENTER_R, 1.8, Math.cos(a) * PLATFORM_CENTER_R)
        .applyQuaternion(this.quaternion)
        .add(this.center);
    }
    for (let i = 0; i < this.kioskAnchors.length; i++) {
      this.kioskAnchors[i].worldPos
        .copy(this.kioskAnchors[i].localPos)
        .applyQuaternion(this.quaternion)
        .add(this.center);
    }
    for (let i = 0; i < this.npcs.length; i++) {
      this.npcs[i].worldPos
        .copy(this.npcs[i].localPos)
        .applyQuaternion(this.quaternion)
        .add(this.center);
    }
  }

  public getStationState(): StationState {
    this.stateView.interiorVisible = this.interiorVisible;
    return this.stateView;
  }

  public worldToLocal(worldPos: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    return out.subVectors(worldPos, this.center).applyQuaternion(this.invQuaternion);
  }

  public localToWorld(localPos: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(localPos).applyQuaternion(this.quaternion).add(this.center);
  }

  public isInsideGravityZone(worldPos: THREE.Vector3): boolean {
    this.worldToLocal(worldPos, _localPos);
    const radialDist = Math.hypot(_localPos.x, _localPos.z);
    return (
      radialDist <= STATION_GRAVITY_RADIUS &&
      _localPos.y >= STATION_GRAVITY_MIN_Y &&
      _localPos.y <= STATION_GRAVITY_MAX_Y
    );
  }

  /**
   * Returns 0..3 if local XZ sits over one of the 4 open 32m x 32m landing platforms,
   * or -1 otherwise.
   */
  public getPlatformIndexLocal(lx: number, lz: number): number {
    for (let k = 0; k < 4; k++) {
      const a = ARM_ANGLES[k];
      const fx = Math.sin(a);
      const fz = Math.cos(a);
      const rx = Math.cos(a);
      const rz = -Math.sin(a);
      const along = lx * fx + lz * fz;
      const lateral = lx * rx + lz * rz;
      if (
        along >= PLATFORM_CENTER_R - PLATFORM_HALF_SIZE &&
        along <= PLATFORM_CENTER_R + PLATFORM_HALF_SIZE &&
        Math.abs(lateral) <= PLATFORM_HALF_SIZE
      ) {
        return k;
      }
    }
    return -1;
  }

  public getNearestPlatformIndexLocal(lx: number, lz: number): number {
    let best = 0;
    let bestD2 = Infinity;
    for (let k = 0; k < 4; k++) {
      const a = ARM_ANGLES[k];
      const px = Math.sin(a) * PLATFORM_CENTER_R;
      const pz = Math.cos(a) * PLATFORM_CENTER_R;
      const d2 = (lx - px) * (lx - px) + (lz - pz) * (lz - pz);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = k;
      }
    }
    return best;
  }

  public clampToPlatformSafeLocal(
    platformIdx: number,
    lx: number,
    lz: number,
    margin: number,
    out: THREE.Vector3,
  ): void {
    const k = Math.max(0, Math.min(3, platformIdx));
    const a = ARM_ANGLES[k];
    const fx = Math.sin(a);
    const fz = Math.cos(a);
    const rx = Math.cos(a);
    const rz = -Math.sin(a);

    const alongRaw = lx * fx + lz * fz;
    const latRaw = lx * rx + lz * rz;
    const along = THREE.MathUtils.clamp(
      alongRaw,
      PLATFORM_CENTER_R - PLATFORM_HALF_SIZE + margin,
      PLATFORM_CENTER_R + PLATFORM_HALF_SIZE - margin,
    );
    const lateral = THREE.MathUtils.clamp(
      latRaw,
      -PLATFORM_HALF_SIZE + margin,
      PLATFORM_HALF_SIZE - margin,
    );
    out.set(rx * lateral + fx * along, out.y, rz * lateral + fz * along);
  }

  public getPlatformPoseLocal(
    platformIdx: number,
    outPos: THREE.Vector3,
    outFwdWorld: THREE.Vector3,
  ): void {
    const k = Math.max(0, Math.min(3, platformIdx));
    const a = ARM_ANGLES[k];
    const fx = Math.sin(a);
    const fz = Math.cos(a);
    outPos.set(fx * PLATFORM_CENTER_R, 0, fz * PLATFORM_CENTER_R);
    // Face inward toward the airlock and central core!
    outFwdWorld.set(-fx, 0, -fz).applyQuaternion(this.quaternion).normalize();
  }

  public queryKioskInteract(
    charPos: THREE.Vector3,
    out: StationInteractQuery,
  ): void {
    let bestIdx = -1;
    let bestDistSq = STATION_INTERACT_RADIUS * STATION_INTERACT_RADIUS;
    for (let i = 0; i < this.kioskAnchors.length; i++) {
      const k = this.kioskAnchors[i];
      const d2 = charPos.distanceToSquared(k.worldPos);
      if (d2 <= bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      const k = this.kioskAnchors[bestIdx];
      out.inRange = true;
      out.kiosk = k.id;
      out.label = k.label;
      out.actionText = k.actionText;
      out.distance = Math.sqrt(bestDistSq);
    } else {
      out.inRange = false;
      out.distance = Infinity;
    }
  }

  public update(
    dt: number,
    elapsed: number,
    focusPos: THREE.Vector3,
    charPos: THREE.Vector3 | null,
    cameraPos: THREE.Vector3 | null,
    onDoorStateChange?: (opening: boolean) => void,
  ): void {
    const camDistSq = (cameraPos ?? focusPos).distanceToSquared(this.center);
    if (camDistSq > VISIBILITY_MAX_DIST_SQ) {
      if (this.root.visible) this.root.visible = false;
      this.interiorVisible = false;
      return;
    }
    if (!this.root.visible) this.root.visible = true;

    const useDetail = camDistSq <= LOD_DETAIL_DIST_SQ;
    if (this.extDetailGroup.visible !== useDetail) {
      this.extDetailGroup.visible = useDetail;
      this.lodExteriorGroup.visible = !useDetail;
    }

    if (useDetail) {
      this.extSpinnerTopMesh.rotation.y = elapsed * 0.14;
      this.extSpinnerBottomMesh.rotation.y = -elapsed * 0.1;
    }

    // Check distance to station surface (r = 145, y in [-15..35]) for interior < 80 m
    this.worldToLocal(focusPos, _localPos);
    const rad = Math.hypot(_localPos.x, _localPos.z);
    const dRad = Math.max(0, rad - 145);
    const dVert =
      _localPos.y < -15 ? -15 - _localPos.y : _localPos.y > 35 ? _localPos.y - 35 : 0;
    const shouldShowInterior = dRad * dRad + dVert * dVert <= INTERIOR_SURFACE_DIST_SQ;

    if (shouldShowInterior !== this.interiorVisible) {
      this.interiorVisible = shouldShowInterior;
      this.interiorGroup.visible = shouldShowInterior;
    }
    if (!this.interiorVisible) return;

    // Room-by-room proximity visibility
    const showCore =
      rad * rad <= CORE_HALL_VISIBLE_RAD_SQ && Math.abs(_localPos.y) <= 45;
    if (showCore !== this.coreHallVisible) {
      this.coreHallVisible = showCore;
      this.coreHallGroup.visible = showCore;
    }

    for (let k = 0; k < 4; k++) {
      const a = ARM_ANGLES[k];
      const midX = Math.sin(a) * 63;
      const midZ = Math.cos(a) * 63;
      const dx = _localPos.x - midX;
      const dz = _localPos.z - midZ;
      const showArm = dx * dx + _localPos.y * _localPos.y + dz * dz <= CORRIDOR_VISIBLE_DIST_SQ;
      this.armCorridorMeshes[k].visible = showArm;
    }

    // Automatic sliding airlock doors + proximity culling of door instances
    let charLocalX = 9999;
    let charLocalY = 9999;
    let charLocalZ = 9999;
    if (charPos) {
      this.worldToLocal(charPos, _camLocalPos);
      charLocalX = _camLocalPos.x;
      charLocalY = _camLocalPos.y;
      charLocalZ = _camLocalPos.z;
    }

    let doorInstCount = 0;
    for (let k = 0; k < 4; k++) {
      const a = ARM_ANGLES[k];
      const fx = Math.sin(a);
      const fz = Math.cos(a);
      const rx = Math.cos(a);
      const rz = -Math.sin(a);
      const airX = fx * AIRLOCK_R;
      const airZ = fz * AIRLOCK_R;

      // Open when character within 3.0 m
      const cdx = charLocalX - airX;
      const cdy = charLocalY - 1.2;
      const cdz = charLocalZ - airZ;
      const wantsOpen =
        charPos !== null && cdx * cdx + cdy * cdy + cdz * cdz <= DOOR_TRIGGER_DIST_SQ;

      if (wantsOpen !== this.doorWasWantingOpen[k]) {
        this.doorWasWantingOpen[k] = wantsOpen;
        onDoorStateChange?.(wantsOpen);
      }

      const targetDoor = wantsOpen ? 1 : 0;
      if (Math.abs(this.doorOpenT[k] - targetDoor) > 0.001) {
        const speed = 3.4;
        this.doorOpenT[k] =
          targetDoor > this.doorOpenT[k]
            ? Math.min(1, this.doorOpenT[k] + speed * dt)
            : Math.max(0, this.doorOpenT[k] - speed * dt);
      }
      const slide = this.doorOpenT[k] * 2.25;

      // Sync left & right OBB colliders
      const leftU = -1.15 - slide;
      const rightU = 1.15 + slide;
      const lc = this.doorLeftCols[k];
      const rc = this.doorRightCols[k];
      lc.cx = rx * leftU + airX;
      lc.cz = rz * leftU + airZ;
      lc.min.x = lc.cx - (lc.hx ?? 1.15);
      lc.max.x = lc.cx + (lc.hx ?? 1.15);
      lc.min.z = lc.cz - (lc.hz ?? 0.25);
      lc.max.z = lc.cz + (lc.hz ?? 0.25);
      rc.cx = rx * rightU + airX;
      rc.cz = rz * rightU + airZ;
      rc.min.x = rc.cx - (rc.hx ?? 1.15);
      rc.max.x = rc.cx + (rc.hx ?? 1.15);
      rc.min.z = rc.cz - (rc.hz ?? 0.25);
      rc.max.z = rc.cz + (rc.hz ?? 0.25);

      // Add to InstancedMesh if focus within 62 m of this airlock
      const fdx = _localPos.x - airX;
      const fdz = _localPos.z - airZ;
      if (fdx * fdx + _localPos.y * _localPos.y + fdz * fdz <= DOOR_VISIBLE_DIST_SQ) {
        _tmpQuat.setFromAxisAngle(_unitY, a);
        _tmpScale.set(1, 1, 1);

        _tmpPos.set(lc.cx, 0, lc.cz);
        _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
        this.airlockDoorsInstanced.setMatrixAt(doorInstCount++, _tmpMat);

        _tmpPos.set(rc.cx, 0, rc.cz);
        _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
        this.airlockDoorsInstanced.setMatrixAt(doorInstCount++, _tmpMat);
      }
    }
    this.airlockDoorsInstanced.count = doorInstCount;
    this.airlockDoorsInstanced.visible = doorInstCount > 0;
    if (doorInstCount > 0) {
      this.airlockDoorsInstanced.instanceMatrix.needsUpdate = true;
    }

    // Billboarding kiosk & platform terminal holograms (only nearby ones)
    if (cameraPos) {
      this.worldToLocal(cameraPos, _camLocalPos);
    } else {
      _camLocalPos.copy(_localPos);
    }
    let holoCount = 0;
    for (let i = 0; i < this.kioskAnchors.length; i++) {
      const hp = this.kioskAnchors[i].hologramLocalPos;
      const dx = _localPos.x - hp.x;
      const dy = _localPos.y - hp.y;
      const dz = _localPos.z - hp.z;
      if (dx * dx + dy * dy + dz * dz > HOLOGRAM_VISIBLE_DIST_SQ) continue;

      const yawToCam = Math.atan2(_camLocalPos.x - hp.x, _camLocalPos.z - hp.z);
      const bobY = Math.sin(elapsed * 2.2 + i * 0.9) * 0.08;
      _tmpPos.set(hp.x, hp.y + bobY, hp.z);
      _euler.set(0, yawToCam, 0);
      _tmpQuat.setFromEuler(_euler);
      _tmpScale.setScalar(1);
      _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
      this.hologramsInstanced.setMatrixAt(holoCount, _tmpMat);

      _mergeColor.setHex(this.kioskAnchors[i].hologramColor);
      this.hologramsInstanced.setColorAt(holoCount, _mergeColor);
      holoCount++;
    }
    this.hologramsInstanced.count = holoCount;
    this.hologramsInstanced.visible = holoCount > 0;
    if (holoCount > 0) {
      this.hologramsInstanced.instanceMatrix.needsUpdate = true;
      if (this.hologramsInstanced.instanceColor) {
        this.hologramsInstanced.instanceColor.needsUpdate = true;
      }
    }

    // NPCs breathing animation (only when coreHallGroup is visible)
    if (this.coreHallVisible) {
      for (let i = 0; i < this.npcs.length; i++) {
        const npc = this.npcs[i];
        const breath = 1 + Math.sin(elapsed * 2.3 + npc.phase) * 0.02;
        _tmpPos.copy(npc.localPos);
        _euler.set(0, npc.yaw, 0);
        _tmpQuat.setFromEuler(_euler);
        _tmpScale.set(1, npc.scaleY * breath, 1);
        _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
        this.npcBodyInstanced.setMatrixAt(i, _tmpMat);
        this.npcEyesInstanced.setMatrixAt(i, _tmpMat);
      }
      this.npcBodyInstanced.instanceMatrix.needsUpdate = true;
      this.npcEyesInstanced.instanceMatrix.needsUpdate = true;
    }
  }

  public prepareForShaderWarmup(): void {
    this.warmupSavedVisibles.clear();
    this.root.traverse((obj) => {
      this.warmupSavedVisibles.set(obj, obj.visible);
      obj.visible = true;
    });
  }

  public restoreAfterShaderWarmup(): void {
    this.warmupSavedVisibles.forEach((vis, obj) => {
      obj.visible = vis;
    });
    this.warmupSavedVisibles.clear();
  }

  public dispose(): void {
    this.root.parent?.remove(this.root);
    for (let i = 0; i < this.geometries.length; i++) {
      this.geometries[i].dispose();
    }
    for (let i = 0; i < this.materials.length; i++) {
      this.materials[i].dispose();
    }
  }
}
