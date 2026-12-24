import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _mergeColor = new THREE.Color();

export function remapAtlasUVs(
  geo: THREE.BufferGeometry,
  region: 'hull' | 'wing' | 'white',
): THREE.BufferGeometry {
  if (!geo.getAttribute('uv')) {
    const count = geo.getAttribute('position').count;
    geo.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2),
    );
  }
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const u = THREE.MathUtils.clamp(uv.getX(i), 0, 1);
    const v = THREE.MathUtils.clamp(uv.getY(i), 0, 1);
    if (region === 'hull') {
      uv.setXY(i, 0.002 + u * 0.496, 0.002 + v * 0.996);
    } else if (region === 'wing') {
      uv.setXY(i, 0.504 + u * 0.242, 0.504 + v * 0.492);
    } else {
      uv.setXY(i, 0.875, 0.25);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

export function mergeStaticGeometries(
  parts: THREE.BufferGeometry[],
): THREE.BufferGeometry {
  const normalized = parts.map((g) => {
    const nonIdx = g.index ? g.toNonIndexed() : g;
    if (!nonIdx.getAttribute('normal')) {
      nonIdx.computeVertexNormals();
    }
    if (!nonIdx.getAttribute('uv')) {
      const count = nonIdx.getAttribute('position').count;
      nonIdx.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2),
      );
    }
    return nonIdx;
  });
  const merged = mergeGeometries(normalized, false);
  for (let i = 0; i < parts.length; i++) {
    if (normalized[i] !== parts[i]) normalized[i].dispose();
    parts[i].dispose();
  }
  return merged;
}

export interface ColoredGeoPart {
  geo: THREE.BufferGeometry;
  color: number;
  atlasRegion?: 'hull' | 'wing' | 'white';
}

export function mergeColoredGeometries(
  parts: ColoredGeoPart[],
): THREE.BufferGeometry {
  const normalized = parts.map((part) => {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo;
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    if (part.atlasRegion) {
      remapAtlasUVs(g, part.atlasRegion);
    } else if (!g.getAttribute('uv')) {
      const count = g.getAttribute('position').count;
      g.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2),
      );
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
    return g;
  });
  const merged = mergeGeometries(normalized, false);
  for (let i = 0; i < parts.length; i++) {
    if (normalized[i] !== parts[i].geo) normalized[i].dispose();
    parts[i].geo.dispose();
  }
  return merged;
}



export function makeBox(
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

export function makeCyl(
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

