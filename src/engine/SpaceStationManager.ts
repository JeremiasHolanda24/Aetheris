import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  PlanetParams,
  StationColliderAuditReport,
  StationColliderStats,
  StationKioskId,
  StationLightLeakPoint,
  StationLightLeakReport,
} from '../types/simulation';
import { PlanetTerrainManager } from './PlanetTerrainManager';
import {
  STATION_AIRLOCK_R,
  STATION_ARM_ANGLES,
  STATION_PLATFORM_CENTER_R,
  STATION_PLATFORM_HALF_SIZE,
  STATION_SPINNER_BOTTOM_Y,
  STATION_SPINNER_TOP_Y,
  StationBoundsInfo,
  StationCollider,
  StationInteriorBounds,
  StationLayoutData,
  StationLayoutPiece,
  StationZoneId,
  auditStationColliders,
  createBoxCollider,
  createCylCollider,
  generateStationLayout,
  raycastStationColliderSegment,
  recomputeZoneBounds,
} from './StationLayout';

export const STATION_DISTANCE_FACTOR = 5;
export const STATION_INTERACT_RADIUS = 2.5;

export const PLATFORM_CENTER_R = STATION_PLATFORM_CENTER_R;
export const PLATFORM_HALF_SIZE = STATION_PLATFORM_HALF_SIZE;
export const AIRLOCK_R = STATION_AIRLOCK_R;

export type StationTestSpot =
  | 'arm0-tip'
  | 'solar-wing'
  | 'crown'
  | 'under-pad2'
  | 'arm1-corridor';

const LOD_DETAIL_DIST_SQ = 900 * 900;
const VISIBILITY_MAX_DIST_SQ = 4500 * 4500;
const INTERIOR_SURFACE_DIST_SQ = 80 * 80;
const CORRIDOR_VISIBLE_DIST_SQ = 80 * 80;
const CORE_HALL_VISIBLE_RAD_SQ = 104 * 104;
const DOOR_VISIBLE_DIST_SQ = 62 * 62;
const HOLOGRAM_VISIBLE_DIST_SQ = 88 * 88;
const DOOR_TRIGGER_DIST_SQ = 3.0 * 3.0;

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
const _rayTmpNorm: [number, number, number] = [0, 0, 0];
const _rayBestNorm: [number, number, number] = [0, 0, 0];

interface ColoredPart {
  geo: THREE.BufferGeometry;
  color: number;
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

function buildGeometryFromPiece(
  p: StationLayoutPiece,
  yOffset = 0,
): THREE.BufferGeometry {
  const py = p.y - yOffset;
  if (p.shape === 'cyl') {
    return makeCyl(
      p.rt ?? 1,
      p.rb ?? 1,
      p.h ?? 1,
      p.segs ?? 12,
      p.x,
      py,
      p.z,
      p.rx ?? 0,
      p.ry ?? 0,
      p.rz ?? 0,
    );
  }
  if (p.shape === 'sphere') {
    return makeSphere(
      p.r ?? 1,
      p.wSegs ?? 8,
      p.hSegs ?? 6,
      p.x,
      py,
      p.z,
      p.scaleX ?? 1,
      p.scaleY ?? 1,
      p.scaleZ ?? 1,
    );
  }
  return makeBox(
    p.sx ?? 1,
    p.sy ?? 1,
    p.sz ?? 1,
    p.x,
    py,
    p.z,
    p.rx ?? 0,
    p.ry ?? 0,
    p.rz ?? 0,
  );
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

const CYL_WIRE_SEGS = 16;
const SPHERE_WIRE_SEGS = 16;

function countColliderWireVertices(c: StationCollider): number {
  if (c.kind === 'obb') return 24;
  if (c.kind === 'cyl') return (CYL_WIRE_SEGS * 2 + 4) * 2;
  return SPHERE_WIRE_SEGS * 3 * 2;
}

function writeObbWireVertices(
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

function writeColliderWireframe(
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

export class SpaceStationManager {
  public readonly root = new THREE.Group();
  public readonly lodExteriorGroup = new THREE.Group();
  public readonly extDetailGroup = new THREE.Group();
  public readonly interiorGroup = new THREE.Group();

  private readonly layout: StationLayoutData;
  private readonly dynamicColliders: StationCollider[] = [];
  private readonly allDebugColliders: StationCollider[] = [];
  private readonly outerHorizRadius: number;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly extSpinnerTopMesh: THREE.Mesh;
  private readonly extSpinnerBottomMesh: THREE.Mesh;

  private readonly coreHallGroup = new THREE.Group();
  private readonly armCorridorMeshes: THREE.Mesh[] = [];
  private readonly extRayMeshes: THREE.Mesh[] = [];
  private readonly intRayMeshes: THREE.Mesh[] = [];
  private readonly airlockDoorsInstanced: THREE.InstancedMesh;
  private readonly hologramsInstanced: THREE.InstancedMesh;
  private readonly npcBodyInstanced: THREE.InstancedMesh;
  private readonly npcEyesInstanced: THREE.InstancedMesh;
  private readonly lightLeakMarkersInstanced: THREE.InstancedMesh;
  private readonly scanMaterials: THREE.Material[] = [];
  private nearDrawCallsCount = 0;
  private nearTrisCount = 0;
  private totalTrisCount = 0;

  private readonly doorLeftCols: StationCollider[] = [];
  private readonly doorRightCols: StationCollider[] = [];
  private readonly doorOpenT = [0, 0, 0, 0];
  private readonly doorWasWantingOpen = [false, false, false, false];

  private debugWireLines: THREE.LineSegments | null = null;
  private debugWireGeo: THREE.BufferGeometry | null = null;
  private debugWireMat: THREE.LineBasicMaterial | null = null;
  private readonly doorWireVertOffsets: number[] = [];
  private debugWireVisible = false;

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

  private readonly colliderStats: StationColliderStats = {
    obb: 0,
    cyl: 0,
    sphere: 0,
    shipTests: 0,
    charTests: 0,
    avgMs: 0,
    worstMs: 0,
  };
  private frameCollisionMs = 0;
  private frameShipTests = 0;
  private frameCharTests = 0;
  private worstMsCooldown = 0;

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

    this.layout = generateStationLayout();
    const b = this.layout.bounds;
    this.outerHorizRadius = Math.max(
      Math.abs(b.minX),
      Math.abs(b.maxX),
      Math.abs(b.minZ),
      Math.abs(b.maxZ),
    );

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.materials.push(m);
      return m;
    };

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
        side: THREE.DoubleSide,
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
    this.scanMaterials.push(extHullMat, extAccentMat, extSolarMat, intShellMat, emissiveMat);

    // =======================================================================
    // 1. BUILD EXTERIOR, LOD & INTERIOR MESHES FROM StationLayout
    // =======================================================================
    const extHullParts: ColoredPart[] = [];
    const extAccentParts: ColoredPart[] = [];
    const extSolarParts: ColoredPart[] = [];
    const extEmissiveParts: ColoredPart[] = [];
    const spinnerTopParts: ColoredPart[] = [];
    const spinnerBotParts: ColoredPart[] = [];
    const lodHullParts: ColoredPart[] = [];
    const lodEmissiveParts: ColoredPart[] = [];
    const coreShellParts: ColoredPart[] = [];
    const coreEmissiveParts: ColoredPart[] = [];
    const armShellParts: ColoredPart[][] = [[], [], [], []];

    for (let i = 0; i < this.layout.pieces.length; i++) {
      const p = this.layout.pieces[i];
      if (p.invisible) continue;

      const yOffset =
        p.group === 'spinnerTop'
          ? STATION_SPINNER_TOP_Y
          : p.group === 'spinnerBottom'
            ? STATION_SPINNER_BOTTOM_Y
            : 0;
      const part: ColoredPart = {
        geo: buildGeometryFromPiece(p, yOffset),
        color: p.color,
      };

      switch (p.group) {
        case 'hull':
          extHullParts.push(part);
          break;
        case 'accent':
          extAccentParts.push(part);
          break;
        case 'solar':
          extSolarParts.push(part);
          break;
        case 'emissive':
          extEmissiveParts.push(part);
          break;
        case 'spinnerTop':
          spinnerTopParts.push(part);
          break;
        case 'spinnerBottom':
          spinnerBotParts.push(part);
          break;
        case 'lodHull':
          lodHullParts.push(part);
          break;
        case 'lodEmissive':
          lodEmissiveParts.push(part);
          break;
        case 'intEmissive':
          coreEmissiveParts.push(part);
          break;
        case 'intShell':
          if (p.module === 'interior-core') {
            coreShellParts.push(part);
          } else if (p.module === 'interior-arm0') {
            armShellParts[0].push(part);
          } else if (p.module === 'interior-arm1') {
            armShellParts[1].push(part);
          } else if (p.module === 'interior-arm2') {
            armShellParts[2].push(part);
          } else if (p.module === 'interior-arm3') {
            armShellParts[3].push(part);
          } else {
            coreShellParts.push(part);
          }
          break;
      }
    }

    const countGeoTris = (geo: THREE.BufferGeometry): number => {
      const idx = geo.getIndex();
      if (idx) return Math.round(idx.count / 3);
      const pos = geo.getAttribute('position');
      return pos ? Math.round(pos.count / 3) : 0;
    };

    const addMesh = (
      parts: ColoredPart[],
      mat: THREE.Material,
      parent: THREE.Group,
      isLod = false,
      rayBucket?: THREE.Mesh[],
    ): THREE.Mesh => {
      const merged = trackGeo(mergeColoredParts(parts));
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = false;
      m.receiveShadow = false;
      parent.add(m);
      const tris = countGeoTris(merged);
      this.totalTrisCount += tris;
      if (!isLod) {
        this.nearDrawCallsCount++;
        this.nearTrisCount += tris;
      }
      if (rayBucket) rayBucket.push(m);
      return m;
    };

    addMesh(extHullParts, extHullMat, this.extDetailGroup, false, this.extRayMeshes);
    addMesh(extAccentParts, extAccentMat, this.extDetailGroup, false, this.extRayMeshes);
    addMesh(extSolarParts, extSolarMat, this.extDetailGroup, false, this.extRayMeshes);
    addMesh(extEmissiveParts, emissiveMat, this.extDetailGroup, false, this.extRayMeshes);

    this.extSpinnerTopMesh = addMesh(
      spinnerTopParts,
      extAccentMat,
      this.extDetailGroup,
      false,
    );
    this.extSpinnerTopMesh.position.set(0, STATION_SPINNER_TOP_Y, 0);

    this.extSpinnerBottomMesh = addMesh(
      spinnerBotParts,
      extAccentMat,
      this.extDetailGroup,
      false,
    );
    this.extSpinnerBottomMesh.position.set(0, STATION_SPINNER_BOTTOM_Y, 0);

    addMesh(lodHullParts, extHullMat, this.lodExteriorGroup, true);
    addMesh(lodEmissiveParts, emissiveMat, this.lodExteriorGroup, true);

    addMesh(coreShellParts, intShellMat, this.coreHallGroup, false, this.intRayMeshes);
    addMesh(coreEmissiveParts, emissiveMat, this.interiorGroup, false, this.intRayMeshes);

    for (let k = 0; k < 4; k++) {
      const armMesh = addMesh(
        armShellParts[k],
        intShellMat,
        this.interiorGroup,
        false,
        this.intRayMeshes,
      );
      this.armCorridorMeshes.push(armMesh);
    }

    // =======================================================================
    // 2. KIOSK ANCHORS, NPCs & DYNAMIC SLIDING DOOR COLLIDERS
    // =======================================================================
    const COLOR_ARM_STEEL = 0x2d3852;
    const COLOR_TURQUOISE = 0x0d9488;
    const COLOR_BRIGHT_TEAL = 0x14b8a6;
    const COLOR_AMBER = 0xf59e0b;
    const COLOR_CYAN = 0x38bdf8;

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
        this.kioskAnchors.push({
          id: 'lounge',
          label: spec.label,
          actionText: spec.actionText,
          localPos: new THREE.Vector3(
            fx * (spec.counterR - 1.6),
            1.0,
            fz * (spec.counterR - 1.6),
          ),
          hologramLocalPos: new THREE.Vector3(
            fx * (spec.counterR - 0.2),
            1.75,
            fz * (spec.counterR - 0.2),
          ),
          hologramColor: spec.holoColor,
          worldPos: new THREE.Vector3(),
        });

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
          const npcCol = createCylCollider(
            `station-npc-lounge-${ln}`,
            `station-npc-lounge-${ln}`,
            'interior-core',
            'interior-core',
            'char',
            false,
            nx,
            nz,
            0.52,
            0,
            2.2,
            true,
          );
          this.dynamicColliders.push(npcCol);
          this.layout.zoneMap['interior-core'].colliders.push(npcCol);
        }
      } else {
        this.kioskAnchors.push({
          id: spec.id,
          label: spec.label,
          actionText: spec.actionText,
          localPos: new THREE.Vector3(
            fx * (spec.counterR - 1.55),
            1.0,
            fz * (spec.counterR - 1.55),
          ),
          hologramLocalPos: new THREE.Vector3(
            fx * spec.counterR,
            1.95,
            fz * spec.counterR,
          ),
          hologramColor: spec.holoColor,
          worldPos: new THREE.Vector3(),
        });

        if (spec.id === 'merchant' || spec.id === 'dispatch') {
          const nx = fx * (spec.counterR + 1.35);
          const nz = fz * (spec.counterR + 1.35);
          this.npcs.push({
            localPos: new THREE.Vector3(nx, 0, nz),
            yaw: rad + Math.PI,
            phase: spec.id === 'merchant' ? 0.0 : 2.1,
            scaleY: spec.id === 'merchant' ? 1.04 : 1.0,
            worldPos: new THREE.Vector3(),
            isLounge: false,
          });
          const npcCol = createCylCollider(
            `station-npc-${spec.id}`,
            `station-npc-${spec.id}`,
            'interior-core',
            'interior-core',
            'char',
            false,
            nx,
            nz,
            0.52,
            0,
            2.3,
            true,
          );
          this.dynamicColliders.push(npcCol);
          this.layout.zoneMap['interior-core'].colliders.push(npcCol);
        }
      }
    }

    recomputeZoneBounds(this.layout.zoneMap['interior-core']);

    for (let k = 0; k < 4; k++) {
      const a = STATION_ARM_ANGLES[k];
      const fx = Math.sin(a);
      const fz = Math.cos(a);
      const rx = Math.cos(a);
      const rz = -Math.sin(a);
      const padMod = `pad${k}` as 'pad0' | 'pad1' | 'pad2' | 'pad3';
      const padZone = padMod as StationZoneId;

      const doorLeftCol = createBoxCollider(
        `station-door-l-${k}`,
        `station-door-l-${k}`,
        padMod,
        padZone,
        'both',
        false,
        rx * -1.15 + fx * STATION_AIRLOCK_R,
        1.8,
        rz * -1.15 + fz * STATION_AIRLOCK_R,
        2.3,
        3.6,
        0.5,
        a,
        true,
      );
      const doorRightCol = createBoxCollider(
        `station-door-r-${k}`,
        `station-door-r-${k}`,
        padMod,
        padZone,
        'both',
        false,
        rx * 1.15 + fx * STATION_AIRLOCK_R,
        1.8,
        rz * 1.15 + fz * STATION_AIRLOCK_R,
        2.3,
        3.6,
        0.5,
        a,
        true,
      );
      this.doorLeftCols.push(doorLeftCol);
      this.doorRightCols.push(doorRightCol);
      this.dynamicColliders.push(doorLeftCol, doorRightCol);
      this.layout.zoneMap[padZone].colliders.push(doorLeftCol, doorRightCol);
      recomputeZoneBounds(this.layout.zoneMap[padZone]);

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

    this.allDebugColliders.push(...this.layout.colliders, ...this.dynamicColliders);
    for (let i = 0; i < this.allDebugColliders.length; i++) {
      const c = this.allDebugColliders[i];
      if (c.kind === 'obb') this.colliderStats.obb++;
      else if (c.kind === 'cyl') this.colliderStats.cyl++;
      else this.colliderStats.sphere++;
    }

    // -----------------------------------------------------------------------
    // 3. AIRLOCK DOORS (1 InstancedMesh, max 8 leaves across 4 airlocks)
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
    // 4. KIOSK HOLOGRAM ICONS (1 InstancedMesh, max 9 billboarded icons)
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
    // 5. ALIEN NPCs (2 InstancedMeshes total: 5 procedural tall 3-eyed 4-arm NPCs)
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

    const leakMarkerGeo = trackGeo(new THREE.SphereGeometry(0.28, 6, 4));
    const leakMarkerMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff2233,
        fog: false,
        depthTest: false,
      }),
    );
    this.lightLeakMarkersInstanced = new THREE.InstancedMesh(
      leakMarkerGeo,
      leakMarkerMat,
      64,
    );
    this.lightLeakMarkersInstanced.userData.perfTag = 'fx';
    this.lightLeakMarkersInstanced.castShadow = false;
    this.lightLeakMarkersInstanced.receiveShadow = false;
    this.lightLeakMarkersInstanced.frustumCulled = false;
    this.lightLeakMarkersInstanced.renderOrder = 3;
    this.lightLeakMarkersInstanced.count = 0;
    this.lightLeakMarkersInstanced.visible = false;
    this.root.add(this.lightLeakMarkersInstanced);

    this.stateView = {
      center: this.center,
      quaternion: this.quaternion,
      invQuaternion: this.invQuaternion,
      up: this.up,
      right: this.right,
      back: this.back,
      gravityRadius: this.layout.bounds.gravityRadius,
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

    _moonCenter.set(R * 2.55, R * 0.45, 0);
    _moonAxis.copy(_moonCenter).normalize();

    planetManager.findLandDirection(0, _landDir);
    if (Math.abs(_landDir.y) < 0.99) {
      _shipRight.crossVectors(_unitY, _landDir).normalize();
    } else {
      _shipRight.crossVectors(_unitX, _landDir).normalize();
    }
    _shipFwd.crossVectors(_landDir, _shipRight).normalize();

    _tangA.crossVectors(_moonAxis, _landDir);
    if (_tangA.lengthSq() < 1e-4) {
      _tangA.crossVectors(_unitY, _moonAxis);
    }
    _tangA.normalize();
    if (_tangA.dot(_shipFwd) < 0) {
      _tangA.negate();
    }

    _tangB.crossVectors(_moonAxis, _tangA).normalize();
    if (_tangB.dot(_landDir) < 0) {
      _tangB.negate();
    }

    // Keep 20 deg tilt normally; raise just enough to stay above starting horizon when _landDir is close to _moonAxis
    const baseTiltRad = THREE.MathUtils.degToRad(20);
    const tangBDotLand = Math.max(0.001, _tangB.dot(_landDir));
    const minHorizonSin = Math.min(0.95, 0.28 / tangBDotLand);
    const tiltRad = Math.max(baseTiltRad, Math.asin(minHorizonSin));
    _stationUp
      .copy(_tangA)
      .multiplyScalar(Math.cos(tiltRad))
      .addScaledVector(_tangB, Math.sin(tiltRad))
      .normalize();

    const stationR = R * STATION_DISTANCE_FACTOR;
    this.center.copy(_stationUp).multiplyScalar(stationR);
    this.up.copy(_stationUp);

    if (import.meta.env?.DEV && !this.placementCheckedInDev) {
      this.placementCheckedInDev = true;
      const planetDist = this.center.length();
      const moonDist = this.center.distanceTo(_moonCenter);
      const axisDot = Math.abs(_stationUp.dot(_moonAxis));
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

    for (let k = 0; k < 4; k++) {
      const a = STATION_ARM_ANGLES[k];
      this.platformCentersWorld[k]
        .set(
          Math.sin(a) * STATION_PLATFORM_CENTER_R,
          1.8,
          Math.cos(a) * STATION_PLATFORM_CENTER_R,
        )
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

  public getBounds(): StationBoundsInfo {
    return this.layout.bounds;
  }

  public getInteriorBounds(): StationInteriorBounds {
    return this.layout.interiorBounds;
  }

  public isNearStation(worldPos: THREE.Vector3, extraRadius = 60): boolean {
    const maxSph = this.layout.bounds.sphereRadius + extraRadius;
    const dx = worldPos.x - this.center.x;
    const dy = worldPos.y - this.center.y;
    const dz = worldPos.z - this.center.z;
    return dx * dx + dy * dy + dz * dz <= maxSph * maxSph;
  }

  /**
   * Single-source interior check derived from StationLayout.interiorBounds.
   * Pass hysteresis > 0 (+0.5) when already inside, or < 0 (-0.5) when outside.
   */
  public isInsideInteriorLocal(
    lx: number,
    ly: number,
    lz: number,
    hysteresis = 0,
  ): boolean {
    const ib = this.layout.interiorBounds;
    const floorLimit = ib.floorMinY - (hysteresis > 0 ? 0.5 : 0.15);
    if (ly < floorLimit) return false;

    const rHoriz = Math.hypot(lx, lz);
    if (rHoriz <= ib.coreOuterRadius + hysteresis) {
      const inAtrium =
        Math.abs(lx) <= ib.atriumHalfExtent + hysteresis &&
        Math.abs(lz) <= ib.atriumHalfExtent + hysteresis;
      const maxY = (inAtrium ? ib.atriumMaxY : ib.ringMaxY) + hysteresis;
      return ly <= maxY;
    }

    if (rHoriz <= ib.corridorMaxR + hysteresis) {
      const absX = Math.abs(lx);
      const absZ = Math.abs(lz);
      const along = absX >= absZ ? absX : absZ;
      const lat = absX >= absZ ? absZ : absX;
      return (
        along >= ib.corridorMinR - 1.0 &&
        along <= ib.corridorMaxR + hysteresis &&
        lat <= ib.corridorHalfWidth + hysteresis &&
        ly <= ib.corridorMaxY + hysteresis
      );
    }

    return false;
  }

  public worldToLocal(worldPos: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    return out.subVectors(worldPos, this.center).applyQuaternion(this.invQuaternion);
  }

  public localToWorld(localPos: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(localPos).applyQuaternion(this.quaternion).add(this.center);
  }

  public isInsideGravityZone(worldPos: THREE.Vector3): boolean {
    const b = this.layout.bounds;
    const dxW = worldPos.x - this.center.x;
    const dyW = worldPos.y - this.center.y;
    const dzW = worldPos.z - this.center.z;
    const maxSph = b.sphereRadius + 10;
    if (dxW * dxW + dyW * dyW + dzW * dzW > maxSph * maxSph) {
      return false;
    }
    this.worldToLocal(worldPos, _localPos);
    const radialDist = Math.hypot(_localPos.x, _localPos.z);
    return (
      radialDist <= b.gravityRadius &&
      _localPos.y >= b.gravityMinY &&
      _localPos.y <= b.gravityMaxY
    );
  }

  /**
   * Zero-alloc broadphase segment raycast for camera pull-in against station colliders.
   * Returns hit fraction t in [0, 1] or > 1 if clear.
   */
  public raycastCameraSegmentLocal(
    ox: number,
    oy: number,
    oz: number,
    ex: number,
    ey: number,
    ez: number,
    interiorMode: boolean,
    outNormal?: THREE.Vector3,
  ): number {
    const dx = ex - ox;
    const dy = ey - oy;
    const dz = ez - oz;
    const mx = (ox + ex) * 0.5;
    const my = (oy + ey) * 0.5;
    const mz = (oz + ez) * 0.5;
    const halfLen = Math.hypot(dx, dy, dz) * 0.5;
    const segMinX = Math.min(ox, ex);
    const segMaxX = Math.max(ox, ex);
    const segMinY = Math.min(oy, ey);
    const segMaxY = Math.max(oy, ey);
    const segMinZ = Math.min(oz, ez);
    const segMaxZ = Math.max(oz, ez);

    let bestT = 2;
    const zones = this.layout.zones;
    for (let z = 0; z < zones.length; z++) {
      const zb = zones[z];
      const maxR = zb.radius + halfLen + 0.5;
      const dzx = mx - zb.cx;
      const dzy = my - zb.cy;
      const dzz = mz - zb.cz;
      if (dzx * dzx + dzy * dzy + dzz * dzz > maxR * maxR) continue;

      const list = zb.colliders;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c.isNpc) continue;
        if (interiorMode) {
          if (c.collide === 'ship' || c.id.startsWith('core-ext-char-')) continue;
        } else {
          if (c.id.includes('-curb-')) continue;
        }
        if (
          segMaxX < c.minX ||
          segMinX > c.maxX ||
          segMaxY < c.minY ||
          segMinY > c.maxY ||
          segMaxZ < c.minZ ||
          segMinZ > c.maxZ
        ) {
          continue;
        }
        const t = raycastStationColliderSegment(ox, oy, oz, dx, dy, dz, c, _rayTmpNorm);
        if (t < bestT) {
          bestT = t;
          _rayBestNorm[0] = _rayTmpNorm[0];
          _rayBestNorm[1] = _rayTmpNorm[1];
          _rayBestNorm[2] = _rayTmpNorm[2];
        }
      }
    }

    if (outNormal && bestT <= 1) {
      outNormal.set(_rayBestNorm[0], _rayBestNorm[1], _rayBestNorm[2]);
    }
    return bestT;
  }

  /**
   * Zero-alloc safety push-out so the camera never sits inside a solid station collider.
   */
  public pushPointOutLocal(
    posLocal: THREE.Vector3,
    margin: number,
    interiorMode: boolean,
  ): void {
    const zones = this.layout.zones;
    for (let pass = 0; pass < 2; pass++) {
      let moved = false;
      for (let z = 0; z < zones.length; z++) {
        const zb = zones[z];
        const maxR = zb.radius + margin + 0.5;
        const dzx = posLocal.x - zb.cx;
        const dzy = posLocal.y - zb.cy;
        const dzz = posLocal.z - zb.cz;
        if (dzx * dzx + dzy * dzy + dzz * dzz > maxR * maxR) continue;

        const list = zb.colliders;
        for (let i = 0; i < list.length; i++) {
          const c = list[i];
          if (c.isNpc) continue;
          if (interiorMode) {
            if (c.collide === 'ship' || c.id.startsWith('core-ext-char-')) continue;
          }
          if (
            posLocal.x + margin < c.minX ||
            posLocal.x - margin > c.maxX ||
            posLocal.y + margin < c.minY ||
            posLocal.y - margin > c.maxY ||
            posLocal.z + margin < c.minZ ||
            posLocal.z - margin > c.maxZ
          ) {
            continue;
          }

          if (c.kind === 'obb') {
            const dx0 = posLocal.x - c.cx;
            const dy0 = posLocal.y - c.cy;
            const dz0 = posLocal.z - c.cz;
            let lx = c.hasYaw ? dx0 * c.cosYaw - dz0 * c.sinYaw : dx0;
            let ly = dy0;
            let lz = c.hasYaw ? dx0 * c.sinYaw + dz0 * c.cosYaw : dz0;
            const ehx = c.hx + margin;
            const ehy = c.hy + margin;
            const ehz = c.hz + margin;
            if (Math.abs(lx) < ehx && Math.abs(ly) < ehy && Math.abs(lz) < ehz) {
              const px = ehx - Math.abs(lx);
              const py = ehy - Math.abs(ly);
              const pz = ehz - Math.abs(lz);
              if (px <= py && px <= pz) {
                lx = lx >= 0 ? ehx : -ehx;
              } else if (py <= pz) {
                ly = ly >= 0 ? ehy : -ehy;
              } else {
                lz = lz >= 0 ? ehz : -ehz;
              }
              posLocal.x = c.cx + (c.hasYaw ? lx * c.cosYaw + lz * c.sinYaw : lx);
              posLocal.y = c.cy + ly;
              posLocal.z = c.cz + (c.hasYaw ? -lx * c.sinYaw + lz * c.cosYaw : lz);
              moved = true;
            }
          } else if (c.kind === 'cyl') {
            const rx = posLocal.x - c.cx;
            const rz = posLocal.z - c.cz;
            const rHoriz = Math.hypot(rx, rz);
            const er = c.radius + margin;
            const ey0 = c.y0 - margin;
            const ey1 = c.y1 + margin;
            if (rHoriz < er && posLocal.y > ey0 && posLocal.y < ey1) {
              const penR = er - rHoriz;
              const penBot = posLocal.y - ey0;
              const penTop = ey1 - posLocal.y;
              const penY = penBot < penTop ? penBot : penTop;
              if (penR <= penY) {
                const inv = rHoriz > 1e-5 ? er / rHoriz : 0;
                if (inv > 0) {
                  posLocal.x = c.cx + rx * inv;
                  posLocal.z = c.cz + rz * inv;
                } else {
                  posLocal.x = c.cx + er;
                }
              } else if (penBot <= penTop) {
                posLocal.y = ey0;
              } else {
                posLocal.y = ey1;
              }
              moved = true;
            }
          } else {
            const rx = posLocal.x - c.cx;
            const ry = posLocal.y - c.cy;
            const rz = posLocal.z - c.cz;
            const dist = Math.hypot(rx, ry, rz);
            const er = c.radius + margin;
            if (dist < er) {
              if (dist > 1e-5) {
                const s = er / dist;
                posLocal.x = c.cx + rx * s;
                posLocal.y = c.cy + ry * s;
                posLocal.z = c.cz + rz * s;
              } else {
                posLocal.y = c.cy + er;
              }
              moved = true;
            }
          }
        }
      }
      if (!moved) break;
    }
  }

  /**
   * Zero-alloc broadphase query for ship collision spheres against station-local colliders.
   */
  public queryShipColliders(
    lx: number,
    ly: number,
    lz: number,
    radius: number,
    outList: StationCollider[],
  ): number {
    outList.length = 0;
    const zones = this.layout.zones;
    for (let z = 0; z < zones.length; z++) {
      const zb = zones[z];
      const dzx = lx - zb.cx;
      const dzy = ly - zb.cy;
      const dzz = lz - zb.cz;
      const maxZoneR = zb.radius + radius;
      if (dzx * dzx + dzy * dzy + dzz * dzz > maxZoneR * maxZoneR) continue;

      const list = zb.colliders;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c.collide === 'char') continue;
        if (
          lx + radius < c.minX ||
          lx - radius > c.maxX ||
          ly + radius < c.minY ||
          ly - radius > c.maxY ||
          lz + radius < c.minZ ||
          lz - radius > c.maxZ
        ) {
          continue;
        }
        outList.push(c);
      }
    }
    return outList.length;
  }

  /**
   * Zero-alloc broadphase query for character capsule against station-local colliders.
   */
  public queryCharColliders(
    lx: number,
    ly: number,
    lz: number,
    radius: number,
    height: number,
    outList: StationCollider[],
  ): number {
    outList.length = 0;
    const centerY = ly + height * 0.5;
    const querySphR = Math.max(radius, height * 0.5) + 0.5;
    const charMinY = ly - 0.1;
    const charMaxY = ly + height + 0.45;
    const zones = this.layout.zones;

    for (let z = 0; z < zones.length; z++) {
      const zb = zones[z];
      const dzx = lx - zb.cx;
      const dzy = centerY - zb.cy;
      const dzz = lz - zb.cz;
      const maxZoneR = zb.radius + querySphR;
      if (dzx * dzx + dzy * dzy + dzz * dzz > maxZoneR * maxZoneR) continue;

      const list = zb.colliders;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c.collide === 'ship') continue;
        if (
          lx + radius < c.minX ||
          lx - radius > c.maxX ||
          charMaxY < c.minY ||
          charMinY > c.maxY ||
          lz + radius < c.minZ ||
          lz - radius > c.maxZ
        ) {
          continue;
        }
        outList.push(c);
      }
    }
    return outList.length;
  }

  public beginCollisionStatsFrame(): void {
    this.frameCollisionMs = 0;
    this.frameShipTests = 0;
    this.frameCharTests = 0;
  }

  public recordShipCollisionSample(ms: number, tests: number): void {
    this.frameCollisionMs += ms;
    this.frameShipTests += tests;
  }

  public recordCharCollisionSample(ms: number, tests: number): void {
    this.frameCollisionMs += ms;
    this.frameCharTests += tests;
  }

  public endCollisionStatsFrame(dt: number): void {
    this.colliderStats.shipTests = this.frameShipTests;
    this.colliderStats.charTests = this.frameCharTests;
    const alpha = 1 - Math.exp(-dt * 4);
    this.colliderStats.avgMs += (this.frameCollisionMs - this.colliderStats.avgMs) * alpha;
    if (this.frameCollisionMs >= this.colliderStats.worstMs) {
      this.colliderStats.worstMs = this.frameCollisionMs;
      this.worstMsCooldown = 4.0;
    } else {
      this.worstMsCooldown -= dt;
      if (this.worstMsCooldown <= 0) {
        this.colliderStats.worstMs *= Math.exp(-dt * 1.5);
      }
    }
  }

  public getColliderStats(out: StationColliderStats): void {
    out.obb = this.colliderStats.obb;
    out.cyl = this.colliderStats.cyl;
    out.sphere = this.colliderStats.sphere;
    out.shipTests = this.colliderStats.shipTests;
    out.charTests = this.colliderStats.charTests;
    out.avgMs = this.colliderStats.avgMs;
    out.worstMs = this.colliderStats.worstMs;
  }

  public setDebugCollidersVisible(visible: boolean): void {
    this.debugWireVisible = visible;
    if (visible && !this.debugWireLines) {
      this.buildDebugWireframe();
    }
    if (this.debugWireLines) {
      this.debugWireLines.visible = visible;
      if (visible) {
        this.updateDebugDoorWireframes();
      }
    }
  }

  private buildDebugWireframe(): void {
    let totalVerts = 0;
    for (let i = 0; i < this.allDebugColliders.length; i++) {
      totalVerts += countColliderWireVertices(this.allDebugColliders[i]);
    }
    const positions = new Float32Array(totalVerts * 3);
    const colors = new Float32Array(totalVerts * 3);
    this.doorWireVertOffsets.length = 0;

    let offset = 0;
    for (let i = 0; i < this.allDebugColliders.length; i++) {
      const c = this.allDebugColliders[i];
      if (c.isDynamicDoor) {
        this.doorWireVertOffsets.push(offset);
      }
      offset = writeColliderWireframe(positions, colors, offset, c);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      fog: false,
      transparent: true,
      opacity: 0.85,
    });
    const lines = new THREE.LineSegments(geo, mat);
    lines.userData.perfTag = 'fx';
    lines.frustumCulled = false;
    lines.renderOrder = 2;

    this.debugWireGeo = geo;
    this.debugWireMat = mat;
    this.debugWireLines = lines;
    this.root.add(lines);
  }

  private updateDebugDoorWireframes(): void {
    if (!this.debugWireGeo || this.doorWireVertOffsets.length < 8) return;
    const posAttr = this.debugWireGeo.getAttribute('position') as THREE.BufferAttribute;
    const pos = posAttr.array as Float32Array;
    for (let k = 0; k < 4; k++) {
      writeObbWireVertices(pos, this.doorWireVertOffsets[k * 2], this.doorLeftCols[k]);
      writeObbWireVertices(pos, this.doorWireVertOffsets[k * 2 + 1], this.doorRightCols[k]);
    }
    posAttr.needsUpdate = true;
  }

  public runColliderAudit(): StationColliderAuditReport {
    return auditStationColliders(this.layout, this.dynamicColliders);
  }

  public setLightLeakMarkersVisible(
    visible: boolean,
    points?: readonly StationLightLeakPoint[],
  ): void {
    if (!visible || !points || points.length === 0) {
      this.lightLeakMarkersInstanced.count = 0;
      this.lightLeakMarkersInstanced.visible = false;
      return;
    }
    const maxCount = Math.min(points.length, 64);
    _tmpQuat.identity();
    _tmpScale.setScalar(1);
    for (let i = 0; i < maxCount; i++) {
      const lp = points[i].localPos;
      _tmpPos.set(lp[0], lp[1], lp[2]);
      _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
      this.lightLeakMarkersInstanced.setMatrixAt(i, _tmpMat);
    }
    this.lightLeakMarkersInstanced.count = maxCount;
    this.lightLeakMarkersInstanced.instanceMatrix.needsUpdate = true;
    this.lightLeakMarkersInstanced.visible = true;
  }

  public scanLightLeaks(): StationLightLeakReport {
    const TOTAL_RAYS = 600;
    const savedRootVis = this.root.visible;
    const savedExtVis = this.extDetailGroup.visible;
    const savedLodVis = this.lodExteriorGroup.visible;
    const savedIntVis = this.interiorGroup.visible;
    const savedCoreVis = this.coreHallGroup.visible;
    const savedArmVis = this.armCorridorMeshes.map((m) => m.visible);
    const savedSides = this.scanMaterials.map((m) => m.side);

    const allLeaks: StationLightLeakPoint[] = [];
    let leakedRays = 0;
    let interiorRays = 0;
    let interiorLeakedRays = 0;
    let excludedIntentionalRays = 0;
    let excludedInteriorRays = 0;
    const excludedIdSet = new Set<string>();

    try {
      this.root.visible = true;
      this.extDetailGroup.visible = true;
      this.lodExteriorGroup.visible = false;
      this.interiorGroup.visible = true;
      this.coreHallGroup.visible = true;
      for (let k = 0; k < this.armCorridorMeshes.length; k++) {
        this.armCorridorMeshes[k].visible = true;
      }
      for (let i = 0; i < this.scanMaterials.length; i++) {
        this.scanMaterials[i].side = THREE.DoubleSide;
      }
      this.root.updateMatrixWorld(true);

      const allRayMeshes = [...this.extRayMeshes, ...this.intRayMeshes];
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

          this.localToWorld(localOrigin, worldOrigin);
          worldDir.copy(localDir).applyQuaternion(this.quaternion).normalize();
          raycaster.set(worldOrigin, worldDir);

          const intHits = raycaster.intersectObjects(this.intRayMeshes, false);
          const allHits = raycaster.intersectObjects(allRayMeshes, false);

          let leaked = false;
          let reason = '';
          if (allHits.length === 0 || intHits.length === 0) {
            leaked = true;
            reason = allHits.length === 0 ? 'escapou ao infinito' : 'atravessou casca interior';
          } else {
            this.worldToLocal(intHits[0].point, hitLocal);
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

          this.localToWorld(localOrigin, worldOrigin);
          worldDir.copy(localDir).applyQuaternion(this.quaternion).normalize();
          raycaster.set(worldOrigin, worldDir);

          const intHits = raycaster.intersectObjects(this.intRayMeshes, false);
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

          this.localToWorld(localOrigin, worldOrigin);
          worldDir.copy(localDir).applyQuaternion(this.quaternion).normalize();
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

          this.localToWorld(localOrigin, worldOrigin);
          worldDir.copy(localDir).applyQuaternion(this.quaternion).normalize();
          raycaster.set(worldOrigin, worldDir);

          const hits = raycaster.intersectObjects(this.extRayMeshes, false);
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
      this.root.visible = savedRootVis;
      this.extDetailGroup.visible = savedExtVis;
      this.lodExteriorGroup.visible = savedLodVis;
      this.interiorGroup.visible = savedIntVis;
      this.coreHallGroup.visible = savedCoreVis;
      for (let k = 0; k < this.armCorridorMeshes.length; k++) {
        this.armCorridorMeshes[k].visible = savedArmVis[k];
      }
      for (let i = 0; i < this.scanMaterials.length; i++) {
        this.scanMaterials[i].side = savedSides[i];
      }
      this.root.updateMatrixWorld(true);
    }

    const effectiveRays = Math.max(1, TOTAL_RAYS - excludedIntentionalRays);
    const effectiveIntRays = Math.max(1, interiorRays - excludedInteriorRays);
    const leakPct = (leakedRays / effectiveRays) * 100;
    const interiorLeakPct = (interiorLeakedRays / effectiveIntRays) * 100;
    const topLeaks = allLeaks.slice(0, 10);
    const excludedIds = Array.from(excludedIdSet).sort();

    // Active station draw calls when near with interior visible (+4 instanced meshes)
    const drawCallsNear = this.nearDrawCallsCount + 4;
    const lines: string[] = [
      '=== Varredura de Vazamentos de Luz da Estação ===',
      `Raios lançados: ${TOTAL_RAYS} (${effectiveRays} efetivos, ${excludedIntentionalRays} excluídos por abertura intencional)`,
      `Vazamentos totais: ${leakedRays}/${effectiveRays} (${leakPct.toFixed(2)}%)`,
      `Vazamentos nos módulos interiores: ${interiorLeakedRays}/${effectiveIntRays} (${interiorLeakPct.toFixed(2)}%)`,
      `Malhas ativas (perto): ${drawCallsNear} draw calls · ${this.nearTrisCount} triângulos estáticos (${this.totalTrisCount} total com LOD)`,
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
      trianglesNear: this.nearTrisCount,
      trianglesTotal: this.totalTrisCount,
      formattedText: lines.join('\n'),
    };
  }

  public getTestSpotPoseLocal(
    spot: StationTestSpot,
    outPos: THREE.Vector3,
    outLookAt: THREE.Vector3,
  ): { mode: 'ship' | 'character'; padIndex: number; label: string } {
    switch (spot) {
      case 'arm0-tip':
        outPos.set(0, -1.2, 136);
        outLookAt.set(0, 0.4, 148);
        return { mode: 'character', padIndex: 0, label: 'Ponta do Braço 0' };
      case 'solar-wing':
        outPos.set(19.5, 1.9, 72);
        outLookAt.set(0, 1.9, 72);
        return { mode: 'character', padIndex: 0, label: 'Asa Solar (Braço 0)' };
      case 'crown':
        outPos.set(0, 31.8, 18);
        outLookAt.set(0, 36.0, 0);
        return { mode: 'character', padIndex: 0, label: 'Coroa Superior' };
      case 'under-pad2':
        outPos.set(0, -16.0, -110);
        outLookAt.set(0, -4.4, -110);
        return { mode: 'ship', padIndex: 2, label: 'Debaixo da Plataforma 3 (Braço 2)' };
      case 'arm1-corridor':
        outPos.set(62, 0.0, 0);
        outLookAt.set(0, 1.5, 0);
        return { mode: 'character', padIndex: 1, label: 'Corredor do Braço 1' };
    }
  }

  public getPlatformIndexLocal(lx: number, lz: number): number {
    for (let k = 0; k < 4; k++) {
      const a = STATION_ARM_ANGLES[k];
      const fx = Math.sin(a);
      const fz = Math.cos(a);
      const rx = Math.cos(a);
      const rz = -Math.sin(a);
      const along = lx * fx + lz * fz;
      const lateral = lx * rx + lz * rz;
      if (
        along >= STATION_PLATFORM_CENTER_R - STATION_PLATFORM_HALF_SIZE &&
        along <= STATION_PLATFORM_CENTER_R + STATION_PLATFORM_HALF_SIZE &&
        Math.abs(lateral) <= STATION_PLATFORM_HALF_SIZE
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
      const a = STATION_ARM_ANGLES[k];
      const px = Math.sin(a) * STATION_PLATFORM_CENTER_R;
      const pz = Math.cos(a) * STATION_PLATFORM_CENTER_R;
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
    const a = STATION_ARM_ANGLES[k];
    const fx = Math.sin(a);
    const fz = Math.cos(a);
    const rx = Math.cos(a);
    const rz = -Math.sin(a);

    const alongRaw = lx * fx + lz * fz;
    const latRaw = lx * rx + lz * rz;
    const along = THREE.MathUtils.clamp(
      alongRaw,
      STATION_PLATFORM_CENTER_R - STATION_PLATFORM_HALF_SIZE + margin,
      STATION_PLATFORM_CENTER_R + STATION_PLATFORM_HALF_SIZE - margin,
    );
    const lateral = THREE.MathUtils.clamp(
      latRaw,
      -STATION_PLATFORM_HALF_SIZE + margin,
      STATION_PLATFORM_HALF_SIZE - margin,
    );
    out.set(rx * lateral + fx * along, out.y, rz * lateral + fz * along);
  }

  public getPlatformPoseLocal(
    platformIdx: number,
    outPos: THREE.Vector3,
    outFwdWorld: THREE.Vector3,
  ): void {
    const k = Math.max(0, Math.min(3, platformIdx));
    const a = STATION_ARM_ANGLES[k];
    const fx = Math.sin(a);
    const fz = Math.cos(a);
    outPos.set(fx * STATION_PLATFORM_CENTER_R, 0, fz * STATION_PLATFORM_CENTER_R);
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

    const bounds = this.layout.bounds;
    this.worldToLocal(focusPos, _localPos);
    const rad = Math.hypot(_localPos.x, _localPos.z);
    const dRad = Math.max(0, rad - this.outerHorizRadius);
    const dVert =
      _localPos.y < bounds.minY
        ? bounds.minY - _localPos.y
        : _localPos.y > bounds.maxY
          ? _localPos.y - bounds.maxY
          : 0;
    const shouldShowInterior = dRad * dRad + dVert * dVert <= INTERIOR_SURFACE_DIST_SQ;

    if (shouldShowInterior !== this.interiorVisible) {
      this.interiorVisible = shouldShowInterior;
      this.interiorGroup.visible = shouldShowInterior;
    }
    if (!this.interiorVisible) return;

    const showCore =
      rad * rad <= CORE_HALL_VISIBLE_RAD_SQ &&
      _localPos.y >= bounds.minY - 8 &&
      _localPos.y <= bounds.maxY + 8;
    if (showCore !== this.coreHallVisible) {
      this.coreHallVisible = showCore;
      this.coreHallGroup.visible = showCore;
    }

    for (let k = 0; k < 4; k++) {
      const a = STATION_ARM_ANGLES[k];
      const midX = Math.sin(a) * 63;
      const midZ = Math.cos(a) * 63;
      const dx = _localPos.x - midX;
      const dz = _localPos.z - midZ;
      const showArm =
        dx * dx + _localPos.y * _localPos.y + dz * dz <= CORRIDOR_VISIBLE_DIST_SQ;
      this.armCorridorMeshes[k].visible = showArm;
    }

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
    let doorMoved = false;
    for (let k = 0; k < 4; k++) {
      const a = STATION_ARM_ANGLES[k];
      const fx = Math.sin(a);
      const fz = Math.cos(a);
      const rx = Math.cos(a);
      const rz = -Math.sin(a);
      const airX = fx * STATION_AIRLOCK_R;
      const airZ = fz * STATION_AIRLOCK_R;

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
        doorMoved = true;
      }
      const slide = this.doorOpenT[k] * 2.25;

      const leftU = -1.15 - slide;
      const rightU = 1.15 + slide;
      const lc = this.doorLeftCols[k];
      const rc = this.doorRightCols[k];
      const exL = Math.abs(lc.cosYaw) * lc.hx + Math.abs(lc.sinYaw) * lc.hz;
      const ezL = Math.abs(lc.sinYaw) * lc.hx + Math.abs(lc.cosYaw) * lc.hz;
      lc.cx = rx * leftU + airX;
      lc.cz = rz * leftU + airZ;
      lc.minX = lc.cx - exL;
      lc.maxX = lc.cx + exL;
      lc.minZ = lc.cz - ezL;
      lc.maxZ = lc.cz + ezL;

      const exR = Math.abs(rc.cosYaw) * rc.hx + Math.abs(rc.sinYaw) * rc.hz;
      const ezR = Math.abs(rc.sinYaw) * rc.hx + Math.abs(rc.cosYaw) * rc.hz;
      rc.cx = rx * rightU + airX;
      rc.cz = rz * rightU + airZ;
      rc.minX = rc.cx - exR;
      rc.maxX = rc.cx + exR;
      rc.minZ = rc.cz - ezR;
      rc.maxZ = rc.cz + ezR;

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

    if (doorMoved && this.debugWireVisible) {
      this.updateDebugDoorWireframes();
    }

    this.airlockDoorsInstanced.count = doorInstCount;
    this.airlockDoorsInstanced.visible = doorInstCount > 0;
    if (doorInstCount > 0) {
      this.airlockDoorsInstanced.instanceMatrix.needsUpdate = true;
    }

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
      if (obj === this.debugWireLines || obj === this.lightLeakMarkersInstanced) return;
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
    this.debugWireGeo?.dispose();
    this.debugWireMat?.dispose();
  }
}
