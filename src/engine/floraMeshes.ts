import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { _partColor, mulberry32, SpeciesId } from './floraTypes';
import { simplex3 } from './terrainMath';

function prepPartHex(
  geo: THREE.BufferGeometry,
  hex: number,
  tint: number,
  shade = 1,
  deform?: (pos: THREE.BufferAttribute) => void,
): THREE.BufferGeometry {
  _partColor.setHex(hex).multiplyScalar(shade);
  return prepPart(
    geo,
    _partColor.r,
    _partColor.g,
    _partColor.b,
    tint,
    deform,
  );
}

function prepPart(
  geo: THREE.BufferGeometry,
  r: number,
  g: number,
  b: number,
  tint: number,
  deform?: (pos: THREE.BufferAttribute) => void,
): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  if (geo.index) geo.dispose();
  if (nonIdx.hasAttribute('uv')) {
    nonIdx.deleteAttribute('uv');
  }
  const posAttr = nonIdx.getAttribute('position') as THREE.BufferAttribute;
  if (deform) {
    deform(posAttr);
    posAttr.needsUpdate = true;
  }
  nonIdx.computeVertexNormals();

  const count = posAttr.count;
  const colors = new Float32Array(count * 3);
  const tints = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
    tints[i] = tint;
  }
  nonIdx.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  nonIdx.setAttribute('aTint', new THREE.BufferAttribute(tints, 1));
  return nonIdx;
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) {
    parts[i].dispose();
  }
  if (!merged) {
    throw new Error('Failed to merge procedural flora geometry parts');
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();

  const posAttr = merged.getAttribute('position') as THREE.BufferAttribute;
  const maxY = Math.max(merged.boundingBox?.max.y ?? 1, 0.001);
  const normHeights = new Float32Array(posAttr.count);
  for (let i = 0; i < posAttr.count; i++) {
    normHeights[i] = THREE.MathUtils.clamp(posAttr.getY(i) / maxY, 0, 1);
  }
  merged.setAttribute('aWindH', new THREE.BufferAttribute(normHeights, 1));
  return merged;
}

export function getSpeciesTrunkRadius(species: SpeciesId, variantIdx: number): number {
  switch (species) {
    case 'conifer':
      return 0.34 + variantIdx * 0.07;
    case 'broadleaf':
      return 0.36 + variantIdx * 0.08;
    case 'palm':
      return 0.38;
    case 'cactus':
      return 0.38 + variantIdx * 0.05;
    default:
      return 0;
  }
}

function buildConiferVariant(variantIdx: number): THREE.BufferGeometry {
  const rng = mulberry32(0x10101 + variantIdx * 977);
  const layers = 3 + variantIdx; // 3, 4, 5 cones
  const totalHeight = 8.4 + variantIdx * 2.4 + rng() * 1.1; // ~8.4 .. 14.3
  const trunkH = totalHeight * (0.28 + rng() * 0.06);
  const trunkR = 0.34 + variantIdx * 0.07;

  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(trunkR * 0.65, trunkR, trunkH + 0.9, 6);
  trunk.translate(0, (trunkH - 0.9) * 0.5, 0);
  parts.push(prepPartHex(trunk, 0x5b3a24, 0));

  const rootFlare = new THREE.CylinderGeometry(trunkR * 0.95, trunkR * 1.6, 0.5, 6);
  rootFlare.translate(0, 0.25, 0);
  parts.push(prepPartHex(rootFlare, 0x5b3a24, 0, 0.92));

  const rootBuried = new THREE.CylinderGeometry(trunkR * 1.6, trunkR * 1.35, 0.9, 6);
  rootBuried.translate(0, -0.45, 0);
  parts.push(prepPartHex(rootBuried, 0x5b3a24, 0, 0.85));

  const crownSpan = totalHeight - trunkH * 0.55;
  for (let l = 0; l < layers; l++) {
    const t = l / layers;
    const coneR = THREE.MathUtils.lerp(2.3 + variantIdx * 0.35, 0.85, t);
    const coneH = (crownSpan / layers) * 1.55;
    const coneY = trunkH * 0.58 + t * crownSpan + coneH * 0.42;
    const cone = new THREE.ConeGeometry(coneR, coneH, 6 + (l % 2));
    cone.rotateY(rng() * Math.PI);
    cone.translate(0, coneY, 0);
    const shade = 0.88 + t * 0.14;
    parts.push(prepPart(cone, shade * 0.94, shade, shade * 0.94, 1));
  }

  return mergeParts(parts);
}

function buildBroadleafVariant(variantIdx: number): THREE.BufferGeometry {
  const rng = mulberry32(0x20202 + variantIdx * 991);
  const puffs = 2 + variantIdx; // 2, 3, 4 canopy puffs
  const totalHeight = 7.2 + variantIdx * 2.1 + rng() * 0.8; // ~7.2 .. 12.2
  const trunkH = totalHeight * 0.48;
  const trunkR = 0.36 + variantIdx * 0.08;

  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(trunkR * 0.68, trunkR * 1.15, trunkH + 0.9, 6);
  trunk.translate(0, (trunkH - 0.9) * 0.5, 0);
  parts.push(prepPartHex(trunk, 0x6a4429, 0));

  const rootFlare = new THREE.CylinderGeometry(trunkR * 1.05, trunkR * 1.6, 0.5, 6);
  rootFlare.translate(0, 0.25, 0);
  parts.push(prepPartHex(rootFlare, 0x6a4429, 0, 0.92));

  const rootBuried = new THREE.CylinderGeometry(trunkR * 1.6, trunkR * 1.35, 0.9, 6);
  rootBuried.translate(0, -0.45, 0);
  parts.push(prepPartHex(rootBuried, 0x6a4429, 0, 0.85));

  for (let p = 0; p < puffs; p++) {
    const angle = (p / puffs) * Math.PI * 2 + rng() * 0.5;
    const isMain = p === 0;
    const rad = isMain
      ? 2.2 + variantIdx * 0.45
      : 1.5 + rng() * 0.75;
    const offsetDist = isMain ? 0 : 1.0 + rng() * 0.9;
    const puffY =
      trunkH + rad * (isMain ? 0.62 : 0.42 + rng() * 0.35);
    const ox = Math.cos(angle) * offsetDist;
    const oz = Math.sin(angle) * offsetDist;

    if (!isMain && offsetDist > 0.6) {
      const branch = new THREE.CylinderGeometry(0.11, 0.2, offsetDist * 1.1, 5);
      branch.rotateZ(-Math.PI * 0.32);
      branch.rotateY(-angle);
      branch.translate(ox * 0.48, trunkH * 0.86, oz * 0.48);
      parts.push(prepPartHex(branch, 0x6a4429, 0));
    }

    const puff = new THREE.IcosahedronGeometry(rad, 0);
    puff.scale(1.0 + rng() * 0.15, 0.68 + rng() * 0.12, 1.0 + rng() * 0.15);
    puff.rotateY(rng() * Math.PI);
    puff.translate(ox, puffY, oz);
    const lum = 0.88 + rng() * 0.14;
    parts.push(prepPart(puff, lum * 0.95, lum, lum * 0.93, 1));
  }

  return mergeParts(parts);
}

function buildPalmVariant(variantIdx: number): THREE.BufferGeometry {
  const rng = mulberry32(0x30303 + variantIdx * 953);
  const frondCount = 6 + variantIdx; // 6, 7, 8 fronds
  const trunkH = 7.2 + variantIdx * 1.6 + rng() * 0.8; // ~7.2 .. 11.2
  const segments = 5;
  const segH = trunkH / segments;
  const leanDirAngle = rng() * Math.PI * 2;
  const leanX = Math.cos(leanDirAngle);
  const leanZ = Math.sin(leanDirAngle);
  const curveAmp = 1.1 + variantIdx * 0.35;
  const baseR = 0.38;

  const parts: THREE.BufferGeometry[] = [];
  const rootFlare = new THREE.CylinderGeometry(baseR * 0.95, baseR * 1.6, 0.5, 6);
  rootFlare.translate(0, 0.25, 0);
  parts.push(prepPartHex(rootFlare, 0x6f5236, 0));

  const rootBuried = new THREE.CylinderGeometry(baseR * 1.6, baseR * 1.35, 0.9, 6);
  rootBuried.translate(0, -0.45, 0);
  parts.push(prepPartHex(rootBuried, 0x6f5236, 0));

  let curX = 0;
  let curY = 0;
  let curZ = 0;

  for (let s = 0; s < segments; s++) {
    const t0 = s / segments;
    const t1 = (s + 1) / segments;
    const nextX = leanX * curveAmp * t1 * t1;
    const nextY = t1 * trunkH;
    const nextZ = leanZ * curveAmp * t1 * t1;

    const rBot = THREE.MathUtils.lerp(baseR, 0.22, t0);
    const rTop = THREE.MathUtils.lerp(baseR, 0.22, t1);
    const seg = new THREE.CylinderGeometry(rTop, rBot, segH * 1.08, 6);

    const dx = nextX - curX;
    const dy = nextY - curY;
    const dz = nextZ - curZ;
    const dir = new THREE.Vector3(dx, dy, dz).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir,
    );
    seg.applyQuaternion(q);
    seg.translate((curX + nextX) * 0.5, (curY + nextY) * 0.5, (curZ + nextZ) * 0.5);
    parts.push(prepPartHex(seg, s % 2 === 0 ? 0x8a6a45 : 0x6f5236, 0));

    curX = nextX;
    curY = nextY;
    curZ = nextZ;
  }

  for (let f = 0; f < frondCount; f++) {
    const a = (f / frondCount) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    const frondLen = 2.6 + variantIdx * 0.35 + rng() * 0.5;
    const frond = new THREE.ConeGeometry(0.48, frondLen, 4);
    frond.scale(1.1, 1.0, 0.16);
    frond.translate(0, frondLen * 0.5, 0);
    frond.rotateX(Math.PI * (0.48 + rng() * 0.16));
    frond.rotateY(a);
    frond.translate(curX, curY - 0.08, curZ);
    const shade = 0.88 + rng() * 0.16;
    parts.push(prepPart(frond, shade * 0.94, shade, shade * 0.9, 1));
  }

  return mergeParts(parts);
}

function buildCactusVariant(variantIdx: number): THREE.BufferGeometry {
  const rng = mulberry32(0x40404 + variantIdx * 941);
  const armCount = variantIdx;
  const height = 3.2 + variantIdx * 1.15 + rng() * 0.4; // ~3.2 .. 5.9
  const rad = 0.38 + variantIdx * 0.05;

  const parts: THREE.BufferGeometry[] = [];
  const buriedRoot = new THREE.CylinderGeometry(rad * 0.96, rad * 0.9, 0.98, 7);
  buriedRoot.translate(0, -0.42, 0);
  parts.push(prepPartHex(buriedRoot, 0x4f7a3a, 0, 0.92));

  const body = new THREE.CapsuleGeometry(rad, Math.max(1.2, height - rad * 2), 4, 7);
  body.translate(0, height * 0.5, 0);
  parts.push(prepPartHex(body, 0x4f7a3a, 0));

  const actualArms = variantIdx === 0 ? 1 : armCount + 1;
  for (let a = 0; a < actualArms; a++) {
    const angle = (a / actualArms) * Math.PI * 2 + rng() * 0.6;
    const armY = height * (0.38 + a * 0.14 + rng() * 0.08);
    const armOut = 0.72 + rng() * 0.28;
    const armUp = 0.9 + rng() * 0.7;
    const armR = rad * 0.72;

    const horiz = new THREE.CylinderGeometry(armR, armR, armOut, 6);
    horiz.rotateZ(-Math.PI * 0.5);
    horiz.translate(armOut * 0.5, 0, 0);
    horiz.rotateY(angle);
    horiz.translate(0, armY, 0);
    parts.push(prepPartHex(horiz, 0x4f7a3a, 0, 0.96));

    const vert = new THREE.CapsuleGeometry(armR * 0.95, armUp, 3, 6);
    vert.translate(armOut, armUp * 0.5, 0);
    vert.rotateY(angle);
    vert.translate(0, armY, 0);
    parts.push(prepPartHex(vert, 0x4f7a3a, 0, 1.04));
  }

  return mergeParts(parts);
}

function buildShrubVariant(variantIdx: number): THREE.BufferGeometry {
  const rng = mulberry32(0x50505 + variantIdx * 919);
  const puffs = 2 + (variantIdx % 2);
  const baseH = 1.2 + variantIdx * 0.38;

  const parts: THREE.BufferGeometry[] = [];
  const buriedBase = new THREE.CylinderGeometry(baseH * 0.42, baseH * 0.32, 1.05, 6);
  buriedBase.translate(0, -0.38, 0);
  parts.push(prepPart(buriedBase, 0.72, 0.78, 0.68, 1));

  for (let p = 0; p < puffs; p++) {
    const r = baseH * (0.55 + rng() * 0.2);
    const geo = new THREE.IcosahedronGeometry(r, 0);
    geo.scale(1.15 + rng() * 0.2, 0.68 + rng() * 0.14, 1.15 + rng() * 0.2);
    geo.rotateY(rng() * Math.PI);
    const spread = p === 0 ? 0 : baseH * 0.45;
    const a = p * 2.2 + rng();
    geo.translate(
      Math.cos(a) * spread,
      r * 0.52 + (p === 0 ? 0.15 : 0),
      Math.sin(a) * spread,
    );
    const shade = 0.86 + rng() * 0.16;
    parts.push(prepPart(geo, shade * 0.92, shade, shade * 0.88, 1));
  }

  return mergeParts(parts);
}

function buildRockVariant(variantIdx: number): THREE.BufferGeometry {
  const rng = mulberry32(0x70707 + variantIdx * 863);
  const radius = 0.85 + variantIdx * 0.42;
  const seedOffX = rng() * 40;
  const seedOffY = rng() * 40;
  const seedOffZ = rng() * 40;

  const geo = new THREE.IcosahedronGeometry(radius, 1);
  geo.scale(1.15 + rng() * 0.3, 0.62 + rng() * 0.2, 0.95 + rng() * 0.35);

  const part = prepPart(geo, 0.5, 0.48, 0.45, 0, (pos) => {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const n = simplex3(
        x * 0.8 + seedOffX,
        y * 0.8 + seedOffY,
        z * 0.8 + seedOffZ,
      );
      const disp = 1 + n * 0.28;
      const outY = y < -radius * 0.22
        ? -0.9
        : Math.max(-0.22, y * disp + radius * 0.25);
      pos.setXYZ(i, x * disp, outY, z * disp);
    }
  });

  const col = part.getAttribute('color') as THREE.BufferAttribute;
  const pos = part.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const hShift = THREE.MathUtils.clamp(0.82 + (pos.getY(i) / (radius * 2)) * 0.35, 0.72, 1.15);
    col.setXYZ(i, 0.5 * hShift, 0.48 * hShift, 0.46 * hShift);
  }
  col.needsUpdate = true;
  return mergeParts([part]);
}

function buildMushroomVariant(variantIdx: number): THREE.BufferGeometry {
  const rng = mulberry32(0x80808 + variantIdx * 839);
  const height = 0.55 + variantIdx * 0.25 + rng() * 0.15;
  const stalkH = height * 0.72;
  const stalkR = 0.05 + variantIdx * 0.02;
  const capR = 0.22 + variantIdx * 0.1 + rng() * 0.08;
  const capH = height * 0.38;

  const parts: THREE.BufferGeometry[] = [];
  const stalk = new THREE.CylinderGeometry(stalkR * 0.72, stalkR * 1.15, stalkH + 0.9, 6);
  stalk.translate(0, (stalkH - 0.9) * 0.5, 0);
  parts.push(prepPartHex(stalk, 0xe9e4d8, 0));

  const cap = new THREE.ConeGeometry(capR, capH, 7);
  cap.rotateY(rng() * Math.PI);
  cap.translate(0, stalkH + capH * 0.34, 0);
  parts.push(prepPart(cap, 0.98, 0.96, 1.0, 1));

  return mergeParts(parts);
}

export function buildSpeciesGeometry(species: SpeciesId, variantIdx: number): THREE.BufferGeometry {
  switch (species) {
    case 'conifer':
      return buildConiferVariant(variantIdx);
    case 'broadleaf':
      return buildBroadleafVariant(variantIdx);
    case 'palm':
      return buildPalmVariant(variantIdx);
    case 'cactus':
      return buildCactusVariant(variantIdx);
    case 'shrub':
      return buildShrubVariant(variantIdx);
    case 'rock':
      return buildRockVariant(variantIdx);
    case 'mushroom':
      return buildMushroomVariant(variantIdx);
  }
}

export function buildSimpleTreeLodGeometry(
  species: 'conifer' | 'broadleaf' | 'palm',
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  if (species === 'conifer') {
    const trunk = new THREE.CylinderGeometry(0.26, 0.42, 3.6, 4);
    trunk.translate(0, 1.4, 0);
    parts.push(prepPartHex(trunk, 0x5b3a24, 0));

    const crown = new THREE.ConeGeometry(2.55, 8.6, 5);
    crown.translate(0, 6.8, 0);
    parts.push(prepPart(crown, 0.94, 1.0, 0.94, 1));
    return mergeParts(parts);
  }

  if (species === 'broadleaf') {
    const trunk = new THREE.CylinderGeometry(0.28, 0.48, 4.6, 4);
    trunk.translate(0, 2.0, 0);
    parts.push(prepPartHex(trunk, 0x6a4429, 0));

    const crown = new THREE.IcosahedronGeometry(2.75, 0);
    crown.scale(1.12, 0.78, 1.12);
    crown.translate(0, 6.2, 0);
    parts.push(prepPart(crown, 0.94, 0.98, 0.92, 1));
    return mergeParts(parts);
  }

  const trunk = new THREE.CylinderGeometry(0.24, 0.42, 8.4, 4);
  trunk.rotateZ(0.1);
  trunk.translate(0.35, 3.9, 0);
  parts.push(prepPartHex(trunk, 0x7a5c3d, 0));

  const crown = new THREE.ConeGeometry(2.8, 1.35, 5);
  crown.translate(0.75, 8.2, 0);
  parts.push(prepPart(crown, 0.94, 0.98, 0.9, 1));
  return mergeParts(parts);
}

/**
 * Ultra-lightweight opaque crossed-silhouette impostor geometry (LOD2) for distant
 * horizon trees. Uses 100% opaque vertex-colored fins (zero alphaTest/blend overdraw).
 */
export function buildTreeImpostorGeometry(
  species: 'conifer' | 'broadleaf' | 'palm',
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const addCrossFin = (
    verts: Float32Array,
    r: number,
    g: number,
    b: number,
    tint: number,
  ): void => {
    const gA = new THREE.BufferGeometry();
    gA.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    parts.push(prepPart(gA, r, g, b, tint));

    const rotVerts = new Float32Array(verts.length);
    for (let i = 0; i < verts.length; i += 3) {
      rotVerts[i] = verts[i + 2];
      rotVerts[i + 1] = verts[i + 1];
      rotVerts[i + 2] = -verts[i];
    }
    const gB = new THREE.BufferGeometry();
    gB.setAttribute('position', new THREE.BufferAttribute(rotVerts, 3));
    parts.push(prepPart(gB, r, g, b, tint));
  };

  if (species === 'conifer') {
    // Tapered pine silhouette triangle pair (6 tris total)
    addCrossFin(
      new Float32Array([
        -2.75, 1.8, 0,
        2.75, 1.8, 0,
        0, 11.2, 0,
      ]),
      0.86, 0.94, 0.88, 1,
    );
    addCrossFin(
      new Float32Array([
        -0.42, -0.4, 0,
        0.42, -0.4, 0,
        0.30, 2.2, 0,
        -0.42, -0.4, 0,
        0.30, 2.2, 0,
        -0.30, 2.2, 0,
      ]),
      0.34, 0.22, 0.14, 0,
    );
    return mergeParts(parts);
  }

  if (species === 'broadleaf') {
    // Rounded diamond canopy silhouette + short trunk fin
    addCrossFin(
      new Float32Array([
        -3.1, 5.6, 0,
        0, 2.8, 0,
        3.1, 5.6, 0,
        -3.1, 5.6, 0,
        3.1, 5.6, 0,
        0, 8.8, 0,
      ]),
      0.90, 0.96, 0.88, 1,
    );
    addCrossFin(
      new Float32Array([
        -0.45, -0.4, 0,
        0.45, -0.4, 0,
        0.32, 3.6, 0,
        -0.45, -0.4, 0,
        0.32, 3.6, 0,
        -0.32, 3.6, 0,
      ]),
      0.38, 0.25, 0.16, 0,
    );
    return mergeParts(parts);
  }

  // Palm: lean stem + flat crown silhouette fin
  addCrossFin(
    new Float32Array([
      -2.6, 7.6, 0,
      3.8, 7.6, 0,
      0.7, 9.6, 0,
    ]),
    0.88, 0.96, 0.84, 1,
  );
  addCrossFin(
    new Float32Array([
      -0.38, -0.4, 0,
      0.38, -0.4, 0,
      0.95, 8.0, 0,
      -0.38, -0.4, 0,
      0.95, 8.0, 0,
      0.28, 8.0, 0,
    ]),
    0.46, 0.34, 0.22, 0,
  );
  return mergeParts(parts);
}

// All flora materials are 100% opaque (alphaTest = 0, no discard, no alpha blending)
// so distant LODs never generate transparent pixel overdraw.
export function createFloraMaterial(options: {
  cacheKey: string;
  windAmplitude: number; // 0 for rocks, 0.04 for trees
  doubleSide?: boolean;
  glowing?: boolean;
  snowEnabled?: boolean;
  snowMinH?: number;
  uTime: { value: number };
  uWind: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uFadeStart: { value: number };
  uFadeEnd: { value: number };
  uSnowParams: { value: THREE.Vector2 };
  uHorizonFogColor: { value: THREE.Color };
  uHorizonFogParams: { value: THREE.Vector3 };
}): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    flatShading: true,
    vertexColors: true,
    side: options.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    emissive: options.glowing ? new THREE.Color(0xffffff) : new THREE.Color(0x000000),
    emissiveIntensity: options.glowing ? 1.0 : 0,
    fog: false,
  });

  const snowOn = options.snowEnabled === true;
  const snowMinH = options.snowMinH ?? 0;

  mat.customProgramCacheKey = () =>
    `${options.cacheKey}-lambert-hfog1${snowOn ? '-snow1' : ''}`;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = options.uTime;
    shader.uniforms.uWind = options.uWind;
    shader.uniforms.uSunDir = options.uSunDir;
    shader.uniforms.uFadeStart = options.uFadeStart;
    shader.uniforms.uFadeEnd = options.uFadeEnd;
    shader.uniforms.uSnowParams = options.uSnowParams;
    shader.uniforms.uHorizonFogColor = options.uHorizonFogColor;
    shader.uniforms.uHorizonFogParams = options.uHorizonFogParams;

    const extraVertDecl = [
      'attribute float aTint;',
      'attribute float aWindH;',
      'uniform float uTime;',
      'uniform float uWind;',
      'uniform float uFadeStart;',
      'uniform float uFadeEnd;',
      'varying mediump float vHorizonCamDist;',
      snowOn ? 'uniform vec2 uSnowParams;' : '',
      snowOn ? 'varying mediump float vSnowCap;' : '',
      options.glowing ? 'uniform vec3 uSunDir;' : '',
      options.glowing ? 'varying vec3 vFloraGlow;' : '',
    ]
      .filter(Boolean)
      .join('\n');

    const glowColorChunk = options.glowing
      ? `vFloraGlow = vec3( 0.0 );
    #ifdef USE_INSTANCING_COLOR
      vColor.rgb *= mix( vec3( 1.0 ), instanceColor.rgb, aTint );
      float mPhase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].y * 0.53 + instanceMatrix[3].z * 0.41;
      float mPulse = 0.48 + 0.14 * sin(uTime * 2.0944 + mPhase);
      vec3 mInstNormal = normalize(instanceMatrix[1].xyz);
      float mNight = 0.55 + 0.65 * (1.0 - smoothstep(-0.3, 0.2, dot(mInstNormal, uSunDir)));
      vFloraGlow = instanceColor.rgb * aTint * mPulse * mNight;
    #endif`
      : `#ifdef USE_INSTANCING_COLOR
      vColor.rgb *= mix( vec3( 1.0 ), instanceColor.rgb, aTint );
    #endif`;

    const windSnippet =
      options.windAmplitude > 0
        ? `if (fadeScale > 0.001) {
              float windPhase = uTime * 1.6 + instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.27;
              float sway = sin(windPhase) * uWind * ${options.windAmplitude.toFixed(3)} * aWindH * aWindH;
              transformed.x += sway;
              transformed.z += sway * 0.7;
            }`
        : '';

    const snowVertSnippet = snowOn
      ? `vec3 instUpS = normalize(instanceMatrix[1].xyz);
          vec3 instPosS = instanceMatrix[3].xyz;
          float instR = length(instPosS);
          vec3 instDirS = instPosS / max(instR, 0.001);
          float rawHS = clamp((instR - uSnowParams.x) * uSnowParams.y, -1.0, 1.0);
          float tempS = clamp((1.0 - pow(max(abs(instDirS.y), 0.0001), 1.4)) - max(0.0, rawHS) * 0.35, 0.0, 1.0);
          float snowLineS = mix(0.48, 0.90, tempS);
          float biomeSnow = max(
            smoothstep(snowLineS - 0.16, snowLineS + 0.14, rawHS),
            smoothstep(0.28, 0.05, tempS)
          );
          vec3 wNormS = normalize(mat3(instanceMatrix) * normal);
          float upFaceS = smoothstep(0.18, 0.64, dot(wNormS, instUpS));
          ${
            snowMinH > 0
              ? `float hMaskS = smoothstep(${snowMinH.toFixed(2)}, ${(snowMinH + 0.18).toFixed(2)}, aWindH);`
              : 'float hMaskS = 1.0;'
          }
          vSnowCap = biomeSnow * upFaceS * hMaskS * 0.94;`
      : '';

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <color_pars_vertex>',
        `${extraVertDecl}\n#include <color_pars_vertex>`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float fadeDist = distance(instanceMatrix[3].xyz, cameraPosition);
          vHorizonCamDist = distance(cameraPosition, (instanceMatrix * vec4(transformed, 1.0)).xyz);
          float fadeScale = 1.0 - smoothstep(uFadeStart, uFadeEnd, fadeDist);
          ${windSnippet}
          ${snowVertSnippet}
          transformed *= fadeScale;
        #else
          vHorizonCamDist = distance(cameraPosition, (modelMatrix * vec4(transformed, 1.0)).xyz);
          ${snowOn ? 'vSnowCap = 0.0;' : ''}
        #endif`,
      )
      .replace(
        '#include <color_vertex>',
        `#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
      vColor = vec4( 1.0 );
    #endif
    #ifdef USE_COLOR_ALPHA
      vColor *= color;
    #elif defined( USE_COLOR )
      vColor.rgb *= color;
    #endif
    ${glowColorChunk}
    #ifdef USE_BATCHING_COLOR
      vColor *= getBatchingColor( getIndirectIndex( gl_DrawID ) );
    #endif
    /*flora-tint*/`,
      );

    if (!shader.vertexShader.includes('/*flora-tint*/')) {
      console.warn('Flora: tint shader não aplicado');
    }

    const fragCommonExtra = [
      'varying mediump float vHorizonCamDist;',
      'uniform mediump vec3 uHorizonFogColor;',
      'uniform mediump vec3 uHorizonFogParams;',
      snowOn ? 'varying mediump float vSnowCap;' : '',
      options.glowing ? 'varying vec3 vFloraGlow;' : '',
    ]
      .filter(Boolean)
      .join('\n');

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${fragCommonExtra}`)
      .replace(
        '#include <color_fragment>',
        snowOn
          ? `#include <color_fragment>
        if (vSnowCap > 0.001) {
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.91, 0.97), vSnowCap);
        }`
          : '#include <color_fragment>',
      )
      .replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>
        mediump float hFogFactor = smoothstep(uHorizonFogParams.x, uHorizonFogParams.y, vHorizonCamDist) * uHorizonFogParams.z;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uHorizonFogColor, hFogFactor);`,
      );

    if (options.glowing) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance *= vFloraGlow;`,
      );
    }
  };

  return mat;
}
