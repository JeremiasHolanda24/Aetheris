import * as THREE from 'three';
import { makeBox, mergeStaticGeometries } from './modelHelpers';

export function createShipAtlasTexture(): THREE.CanvasTexture {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // 1. Left 512x512: Starfighter hull texture (u in [0, 0.5], v in [0, 1])
    const hullSize = 512;
    ctx.fillStyle = '#f2ede2';
    ctx.fillRect(0, 0, hullSize, hullSize);

    const sideGrad = ctx.createLinearGradient(0, 0, hullSize, 0);
    sideGrad.addColorStop(0.0, '#dfd8ca');
    sideGrad.addColorStop(0.25, '#ece6da');
    sideGrad.addColorStop(0.5, '#f6f2e9');
    sideGrad.addColorStop(0.75, '#ece6da');
    sideGrad.addColorStop(1.0, '#dfd8ca');
    ctx.fillStyle = sideGrad;
    ctx.fillRect(0, 0, hullSize, hullSize);

    const cx = hullSize * 0.5;
    const stripeTop = hullSize * 0.135;
    const stripeBot = hullSize * 0.37;

    ctx.fillStyle = '#c84833';
    ctx.beginPath();
    ctx.moveTo(cx - 11, stripeTop);
    ctx.lineTo(cx + 11, stripeTop);
    ctx.lineTo(cx + 15, stripeBot);
    ctx.lineTo(cx - 15, stripeBot);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx - 18, stripeTop + 6);
    ctx.lineTo(cx - 14.5, stripeTop + 6);
    ctx.lineTo(cx - 19, stripeBot);
    ctx.lineTo(cx - 23.5, stripeBot);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + 14.5, stripeTop + 6);
    ctx.lineTo(cx + 18, stripeTop + 6);
    ctx.lineTo(cx + 23.5, stripeBot);
    ctx.lineTo(cx + 19, stripeBot);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(176, 134, 62, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, hullSize * 0.105, 5.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, hullSize * 0.105, 11, Math.PI * 0.18, Math.PI * 0.82);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, hullSize * 0.062);
    ctx.lineTo(cx, hullSize * 0.094);
    ctx.moveTo(cx - 5, hullSize * 0.072);
    ctx.lineTo(cx - 5, hullSize * 0.096);
    ctx.moveTo(cx + 5, hullSize * 0.072);
    ctx.lineTo(cx + 5, hullSize * 0.096);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(130, 114, 88, 0.34)';
    ctx.lineWidth = 1.4;
    const panelYs = [0.22, 0.34, 0.66, 0.80, 0.91];
    for (let i = 0; i < panelYs.length; i++) {
      const py = hullSize * panelYs[i];
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(hullSize, py);
      ctx.stroke();
    }

    const seamXs = [0.22, 0.34, 0.42, 0.58, 0.66, 0.78];
    for (let i = 0; i < seamXs.length; i++) {
      const px = hullSize * seamXs[i];
      ctx.beginPath();
      ctx.moveTo(px, hullSize * 0.08);
      ctx.lineTo(px, hullSize * 0.96);
      ctx.stroke();
    }

    // 2. Top-mid-right 256x256: Wing & Pod texture (u in [0.5, 0.75], v in [0.5, 1.0])
    const podSize = 256;
    ctx.save();
    ctx.translate(512, 0);
    ctx.fillStyle = '#f0ebe0';
    ctx.fillRect(0, 0, podSize, podSize);

    const grad = ctx.createLinearGradient(0, 0, 0, podSize);
    grad.addColorStop(0, '#f5f1e8');
    grad.addColorStop(1, '#e3dccd');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, podSize, podSize);

    ctx.strokeStyle = 'rgba(128, 112, 86, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 22, podSize - 36, podSize - 44);
    ctx.beginPath();
    ctx.moveTo(18, podSize * 0.55);
    ctx.lineTo(podSize - 18, podSize * 0.55);
    ctx.moveTo(podSize * 0.5, 22);
    ctx.lineTo(podSize * 0.5, podSize - 22);
    ctx.stroke();
    ctx.restore();

    // 3. Bottom-right 256x256: Solid white swatch for vertex-colored painted parts
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(768, 256, 256, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

// 1.6x full-scale starfighter hull profile (length 6.80 u: z = -3.85 .. +2.95)
// Designed so a 1.66 u tall astronaut fits comfortably inside the cockpit cavity.
export const COCKPIT_Z_MIN = -1.28;
export const COCKPIT_Z_MAX = 0.50;
export const COCKPIT_RIM_THETA = Math.PI * 0.185; // ~33 deg from top centerline -> xRim ~ +-0.49
export const COCKPIT_FLOOR_Y = -0.15;
export const COCKPIT_FLOOR_HALF_W = 0.39;

export function fuselageProfileAt(t: number): {
  z: number;
  rx: number;
  yTop: number;
  yBot: number;
} {
  const z = THREE.MathUtils.lerp(-3.85, 2.95, t);

  let rx: number;
  if (t < 0.08) {
    rx = 0.018 + 0.38 * Math.pow(t / 0.08, 0.62);
  } else if (t < 0.52) {
    const u = (t - 0.08) / 0.44;
    rx = 0.398 + 0.482 * Math.sin(u * Math.PI * 0.5);
  } else if (t < 0.84) {
    const u = (t - 0.52) / 0.32;
    rx = 0.88 - 0.10 * Math.sin(u * Math.PI * 0.5);
  } else {
    const u = (t - 0.84) / 0.16;
    rx = 0.78 - 0.24 * u * u;
  }

  const noseRise = Math.pow(Math.min(t / 0.38, 1), 0.72);
  const tailTaper = t > 0.82 ? ((t - 0.82) / 0.18) * 0.14 : 0;
  const yTop = 0.025 + 0.455 * noseRise - tailTaper;
  const yBot = -0.025 - 0.395 * Math.sin(Math.min(t / 0.9, 1) * Math.PI * 0.85);

  return { z, rx, yTop, yBot };
}

export function hullOuterPointAt(
  z: number,
  rx: number,
  yTop: number,
  yBot: number,
  theta: number,
  radialPad = 0,
): { x: number; y: number } {
  const w = rx + radialPad;
  const midY = (yTop + yBot) * 0.5;
  const halfH = (yTop - yBot) * 0.5 + radialPad;
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const x = Math.sign(sinT) * Math.pow(Math.abs(sinT), 0.9) * w;
  const y =
    midY +
    (cosT >= 0
      ? Math.pow(cosT, 0.88) * halfH
      : -Math.pow(-cosT, 1.08) * halfH);
  void z;
  return { x, y };
}

export function buildLoftedFuselageGeometry(
  tStart = 0,
  tEnd = 1,
  rings = 36,
  segs = 32,
  radialPad = 0,
  carveCockpit = true,
): THREE.BufferGeometry {
  const cols = segs + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rings; r++) {
    const rt = r / rings;
    const t = THREE.MathUtils.lerp(tStart, tEnd, rt);
    const { z, rx, yTop, yBot } = fuselageProfileAt(t);

    const sZ = THREE.MathUtils.clamp(
      (z - COCKPIT_Z_MIN) / (COCKPIT_Z_MAX - COCKPIT_Z_MIN),
      0,
      1,
    );
    const openWeight = carveCockpit
      ? THREE.MathUtils.smoothstep(sZ, 0, 0.22) *
        (1 - THREE.MathUtils.smoothstep(sZ, 0.78, 1))
      : 0;

    // Exact outer rim coordinates at theta = COCKPIT_RIM_THETA so U-channel meets sill seamlessly
    const rimOuter = hullOuterPointAt(
      z,
      rx,
      yTop,
      yBot,
      COCKPIT_RIM_THETA,
      radialPad,
    );

    for (let s = 0; s <= segs; s++) {
      const su = s / segs;
      const theta = (su - 0.5) * Math.PI * 2;
      const outer = hullOuterPointAt(z, rx, yTop, yBot, theta, radialPad);
      let x = outer.x;
      let y = outer.y;

      const absT = Math.abs(theta);
      if (openWeight > 0 && absT < COCKPIT_RIM_THETA) {
        const f = absT / COCKPIT_RIM_THETA; // 0 = centerline, 1 = coaming rim
        const signX = theta >= 0 ? 1 : -1;
        let tubX: number;
        let tubY: number;

        if (f <= 0.62) {
          // Flat cockpit floor inside U-channel
          const floorFrac = f / 0.62;
          tubX = signX * floorFrac * COCKPIT_FLOOR_HALF_W;
          tubY = COCKPIT_FLOOR_Y;
        } else {
          // Smoothly contoured sloped inner cockpit side walls meeting sill at f = 1.0
          const wallT = (f - 0.62) / 0.38;
          const eased = THREE.MathUtils.smoothstep(wallT, 0, 1);
          tubX = signX * THREE.MathUtils.lerp(COCKPIT_FLOOR_HALF_W, rimOuter.x, wallT);
          tubY = THREE.MathUtils.lerp(COCKPIT_FLOOR_Y, rimOuter.y, eased);
        }

        x = THREE.MathUtils.lerp(x, tubX, openWeight);
        y = THREE.MathUtils.lerp(y, tubY, openWeight);
      }

      positions.push(x, y, z);
      uvs.push(su, 1 - t);
    }
  }

  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const p00 = r * cols + s;
      const p10 = (r + 1) * cols + s;
      const p01 = p00 + 1;
      const p11 = p10 + 1;
      indices.push(p00, p10, p11);
      indices.push(p00, p11, p01);
    }
  }

  if (tEnd > 0.98) {
    const tailRingStart = rings * cols;
    const tailProfile = fuselageProfileAt(tEnd);
    const centerIdx = positions.length / 3;
    positions.push(
      0,
      (tailProfile.yTop + tailProfile.yBot) * 0.5,
      tailProfile.z,
    );
    uvs.push(0.5, 0);
    for (let s = 0; s < segs; s++) {
      indices.push(centerIdx, tailRingStart + s + 1, tailRingStart + s);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function hullSurfacePointAt(
  t: number,
  theta: number,
  radialPad = 0.002,
): THREE.Vector3 {
  const { z, rx, yTop, yBot } = fuselageProfileAt(t);
  const pt = hullOuterPointAt(z, rx, yTop, yBot, theta, radialPad);
  return new THREE.Vector3(pt.x, pt.y, z);
}

export function buildHullSurfaceTube(
  samples: Array<[number, number]>,
  tubeRadius: number,
  radialPad = 0.002,
  tubularSegments = 24,
  radialSegments = 7,
): THREE.TubeGeometry {
  const pts = samples.map(([t, theta]) =>
    hullSurfacePointAt(t, theta, radialPad),
  );
  return new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(pts, false),
    tubularSegments,
    tubeRadius,
    radialSegments,
    false,
  );
}

export function buildCanopyEllipsoidRib(
  uZ: number,
  tubeRadius: number,
  radialPad = 0.002,
  tubularSegments = 18,
  radialSegments = 6,
): THREE.TubeGeometry {
  const z = -0.39 + 0.9 * uZ;
  const ringScale = Math.sqrt(Math.max(0.02, 1 - uZ * uZ));
  const pts: THREE.Vector3[] = [];
  const steps = Math.max(8, Math.round(tubularSegments * 0.78));
  for (let i = 0; i <= steps; i++) {
    const a = THREE.MathUtils.lerp(-Math.PI * 0.48, Math.PI * 0.48, i / steps);
    const x = (0.495 + radialPad) * ringScale * Math.sin(a);
    const y = 0.40 + (0.52 + radialPad) * ringScale * Math.cos(a);
    pts.push(new THREE.Vector3(x, y, z));
  }
  return new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(pts, false),
    tubularSegments,
    tubeRadius,
    radialSegments,
    false,
  );
}

export function buildCockpitCoamingCurve(
  tubularSegments = 36,
  radialSegments = 8,
): THREE.TubeGeometry {
  // Sample exact rim points along the carved fuselage boundary so gold coaming sits flush with zero gaps
  const pts: THREE.Vector3[] = [];
  const tForZ = (zTarget: number) =>
    THREE.MathUtils.clamp((zTarget - -3.85) / (2.95 - -3.85), 0, 1);

  const zFwdNose = COCKPIT_Z_MIN + 0.08; // -1.20
  const zAftTail = COCKPIT_Z_MAX - 0.08; // +0.42

  // Forward centerline apex
  const fwdProf = fuselageProfileAt(tForZ(zFwdNose));
  pts.push(new THREE.Vector3(0, fwdProf.yTop - 0.01, zFwdNose));

  // Right sill from front to back
  const sideSamples = [-1.06, -0.84, -0.52, -0.20, 0.12, 0.30];
  for (let i = 0; i < sideSamples.length; i++) {
    const p = fuselageProfileAt(tForZ(sideSamples[i]));
    const rim = hullOuterPointAt(p.z, p.rx, p.yTop, p.yBot, COCKPIT_RIM_THETA, 0.002);
    pts.push(new THREE.Vector3(rim.x, rim.y, p.z));
  }

  // Aft centerline apex
  const aftProf = fuselageProfileAt(tForZ(zAftTail));
  pts.push(new THREE.Vector3(0, aftProf.yTop - 0.006, zAftTail));

  // Left sill from back to front
  for (let i = sideSamples.length - 1; i >= 0; i--) {
    const p = fuselageProfileAt(tForZ(sideSamples[i]));
    const rim = hullOuterPointAt(p.z, p.rx, p.yTop, p.yBot, -COCKPIT_RIM_THETA, 0.002);
    pts.push(new THREE.Vector3(rim.x, rim.y, p.z));
  }

  return new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(pts, true),
    tubularSegments,
    0.018,
    radialSegments,
    true,
  );
}

export function makeExtrudedSideShape(
  pts: Array<[number, number]>,
  side: -1 | 1,
  depth: number,
  bevelThickness: number,
  bevelSize: number,
  bevelSegments = 2,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const ordered =
    side === 1 ? pts : pts.map(([x, y]) => [-x, y] as [number, number]).reverse();
  shape.moveTo(ordered[0][0], ordered[0][1]);
  for (let i = 1; i < ordered.length; i++) {
    shape.lineTo(ordered[i][0], ordered[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevelSegments > 0,
    bevelThickness,
    bevelSize,
    bevelSegments: Math.max(1, bevelSegments),
  });
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a vertical swept fin extruded along X (symmetric around x=0). */
export function makeVerticalFinGeo(
  pts: Array<[number, number]>,
  thickness: number,
  bevel = 0.012,
  bevelSegments = 1,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Map shape X -> -Z (so larger z goes aft cleanly), shape Y -> +Y
  shape.moveTo(-pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(-pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: bevelSegments > 0 && bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments,
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}


export function makeSeatedHelmetWhiteGeo(segs = 14): THREE.BufferGeometry {
  const hSegs = Math.max(7, Math.round(segs * 0.72));
  const backGeo = new THREE.SphereGeometry(
    0.145,
    segs,
    hSegs,
    -Math.PI * 0.15,
    Math.PI * 1.3,
    0.12,
    Math.PI * 0.78,
  );
  backGeo.scale(1.0, 1.08, 1.06);
  backGeo.translate(0, 0.635, -0.022);

  const crownGeo = new THREE.SphereGeometry(
    0.148,
    segs,
    hSegs,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.42,
  );
  crownGeo.scale(0.98, 1.04, 1.08);
  crownGeo.translate(0, 0.638, -0.032);

  return mergeStaticGeometries([
    backGeo,
    crownGeo,
    makeBox(0.18, 0.068, 0.12, 0, 0.542, -0.098, 0.22),
    makeBox(0.052, 0.12, 0.11, -0.112, 0.605, -0.075),
    makeBox(0.052, 0.12, 0.11, 0.112, 0.605, -0.075),
  ]);
}
