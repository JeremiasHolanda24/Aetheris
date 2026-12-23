import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface CharacterModelHandle {
  group: THREE.Group;
  setFirstPerson: (active: boolean) => void;
  animate: (
    dt: number,
    elapsed: number,
    params: {
      moveSpeed: number;
      grounded: boolean;
      jetpackActive: boolean;
      thrustStrength: number;
      crouching: boolean;
      lookPitchRad: number;
      forwardSpeed?: number;
      strafeSpeed?: number;
      vertSpeed?: number;
      landingImpact?: number;
    },
  ) => void;
  dispose: () => void;
}

interface ColoredPart {
  geo: THREE.BufferGeometry;
  color: number;
  /** Optional vertical AO darkening factor at bottom of part's local Y bounds (0.5..1.0). */
  aoBottom?: number;
  /** Optional vertical AO darkening factor at top of part's local Y bounds (0.5..1.0). */
  aoTop?: number;
  /** Optional multiplicative ambient occlusion tint applied uniformly to the part. */
  aoScale?: number;
}

const _mergeColor = new THREE.Color();

function mergeStaticParts(
  parts: THREE.BufferGeometry[],
): THREE.BufferGeometry {
  const normalized = parts.map((g) => {
    const out = g.index ? g.toNonIndexed() : g;
    if (!out.getAttribute('normal')) out.computeVertexNormals();
    if (out.getAttribute('uv')) out.deleteAttribute('uv');
    return out;
  });
  const merged = mergeGeometries(normalized, false);
  for (let i = 0; i < parts.length; i++) {
    if (normalized[i] !== parts[i]) normalized[i].dispose();
    parts[i].dispose();
  }
  return merged;
}

function mergeColoredParts(parts: ColoredPart[]): THREE.BufferGeometry {
  const normalized = parts.map((part) => {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (g.getAttribute('uv')) g.deleteAttribute('uv');

    const pos = g.getAttribute('position');
    const count = pos.count;
    const colors = new Float32Array(count * 3);
    _mergeColor.setHex(part.color);

    const hasGrad = part.aoBottom !== undefined || part.aoTop !== undefined;
    const uniformAo = part.aoScale ?? 1.0;

    let minY = 0;
    let invSpanY = 0;
    const aoBot = part.aoBottom ?? 1.0;
    const aoTop = part.aoTop ?? 1.0;
    if (hasGrad && count > 0) {
      minY = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < count; i++) {
        const y = pos.getY(i);
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      const span = maxY - minY;
      invSpanY = span > 1e-4 ? 1 / span : 0;
    }

    for (let i = 0; i < count; i++) {
      let ao = uniformAo;
      if (hasGrad && invSpanY > 0) {
        const t = THREE.MathUtils.clamp((pos.getY(i) - minY) * invSpanY, 0, 1);
        ao *= THREE.MathUtils.lerp(aoBot, aoTop, t);
      }
      colors[i * 3] = _mergeColor.r * ao;
      colors[i * 3 + 1] = _mergeColor.g * ao;
      colors[i * 3 + 2] = _mergeColor.b * ao;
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

function applyTransform(
  g: THREE.BufferGeometry,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.BufferGeometry {
  if (sx !== 1 || sy !== 1 || sz !== 1) g.scale(sx, sy, sz);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  if (x || y || z) g.translate(x, y, z);
  return g;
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
  return applyTransform(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
}

function flipWinding(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  const pos = out.getAttribute('position');
  const norm = out.getAttribute('normal');
  for (let i = 0; i < pos.count; i += 3) {
    const x1 = pos.getX(i + 1);
    const y1 = pos.getY(i + 1);
    const z1 = pos.getZ(i + 1);
    pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));
    pos.setXYZ(i + 2, x1, y1, z1);

    const nx1 = norm.getX(i + 1);
    const ny1 = norm.getY(i + 1);
    const nz1 = norm.getZ(i + 1);
    norm.setXYZ(i + 1, norm.getX(i + 2), norm.getY(i + 2), norm.getZ(i + 2));
    norm.setXYZ(i + 2, nx1, ny1, nz1);
  }
  for (let i = 0; i < norm.count; i++) {
    norm.setXYZ(i, -norm.getX(i), -norm.getY(i), -norm.getZ(i));
  }
  return out;
}

/** Lightweight chamfered armor block (falls back to BoxGeometry on mobile or tiny trim). */
let _useSimpleBlocks = false;
function makeChamferedBlock(
  w: number,
  h: number,
  d: number,
  bevel: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  if (_useSimpleBlocks || Math.max(w, h, d) < 0.055) {
    return makeBox(w, h, d, x, y, z, rx, ry, rz);
  }
  const b = Math.min(bevel, w * 0.24, h * 0.24, d * 0.32);
  const hw = w * 0.5 - b;
  const hh = h * 0.5 - b;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.002, d - b * 2),
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 1,
    curveSegments: 1,
  });
  geo.center();
  return applyTransform(geo, x, y, z, rx, ry, rz);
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
  sx = 1,
  sz = 1,
): THREE.BufferGeometry {
  return applyTransform(
    new THREE.CylinderGeometry(rt, rb, h, segs),
    x,
    y,
    z,
    rx,
    ry,
    rz,
    sx,
    1,
    sz,
  );
}

function makeSphere(
  radius: number,
  wSegs: number,
  hSegs: number,
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  return applyTransform(
    new THREE.SphereGeometry(radius, wSegs, hSegs),
    x,
    y,
    z,
    rx,
    ry,
    rz,
    sx,
    sy,
    sz,
  );
}

function makeCapsule(
  radius: number,
  length: number,
  capSegs: number,
  radSegs: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  return applyTransform(
    new THREE.CapsuleGeometry(radius, length, capSegs, radSegs),
    x,
    y,
    z,
    rx,
    ry,
    rz,
  );
}

function makeLathe(
  profile: Array<[number, number]>,
  segs: number,
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  const pts = profile.map(([r, py]) => new THREE.Vector2(Math.max(0.001, r), py));
  const g = new THREE.LatheGeometry(pts, segs);
  return applyTransform(g, x, y, z, rx, ry, rz, sx, sy, sz);
}

function makeTorus(
  radius: number,
  tube: number,
  radSegs: number,
  tubSegs: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.BufferGeometry {
  return applyTransform(
    new THREE.TorusGeometry(radius, tube, radSegs, tubSegs),
    x,
    y,
    z,
    rx,
    ry,
    rz,
    sx,
    sy,
    sz,
  );
}

export function createCharacterModel(
  isMobileOrSoftware: boolean,
): CharacterModelHandle {
  const group = new THREE.Group();
  group.name = 'AstronautCharacter';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Cohesive Aetheris EVA palette baked into vertex colors with crease AO
  const COL_SUIT = 0xf2f6fa; // crisp warm-white ceramic composite
  const COL_SUIT_PANEL = 0xdbe4ee; // subtle secondary panel white
  const COL_LIGHT_GRAY = 0x9aa8ba; // brushed titanium trim/buckles
  const COL_GRAY = 0x4e5b6e; // gunmetal armor/rings
  const COL_DARK = 0x1b222d; // ballistic undersuit / joints / soles
  const COL_CHARCOAL = 0x11161e; // deepest recess / tread
  const COL_AMBER = 0xe59c38; // subtle safety latch / telemetry tag
  const COL_SKIN = 0xdca582;
  const COL_LIP = 0xbc7d66;
  const COL_HAIR = 0x261a14;
  const COL_EYE = 0x16202e;

  _useSimpleBlocks = isMobileOrSoftware;

  const segBody = isMobileOrSoftware ? 9 : 14;
  const segLimb = isMobileOrSoftware ? 6 : 10;
  const segHelm = isMobileOrSoftware ? 11 : 18;
  const segHelmH = isMobileOrSoftware ? 8 : 14;
  const segCap = isMobileOrSoftware ? 2 : 4;
  const segTorusRad = isMobileOrSoftware ? 4 : 6;
  const segTorusTub = isMobileOrSoftware ? 9 : 14;

  // Single shared opaque material across all articulated bone segments:
  // MeshLambertMaterial on mobile removes PBR + PMREM cubemap cost;
  // MeshStandardMaterial on desktop adds crisp metallic armor reflections.
  const suitMat = trackMat(
    isMobileOrSoftware
      ? new THREE.MeshLambertMaterial({
          color: 0xffffff,
          vertexColors: true,
        })
      : new THREE.MeshStandardMaterial({
          color: 0xffffff,
          vertexColors: true,
          roughness: 0.44,
          metalness: 0.24,
          envMapIntensity: 0.95,
        }),
  );

  const accentCyanMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
    }),
  );

  const visorMat = trackMat(
    isMobileOrSoftware
      ? new THREE.MeshLambertMaterial({
          color: 0x8fd0ff,
          emissive: 0x164e7a,
          emissiveIntensity: 0.45,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
          side: THREE.FrontSide,
        })
      : new THREE.MeshStandardMaterial({
          color: 0x8fd0ff,
          emissive: 0x0b2540,
          emissiveIntensity: 0.28,
          metalness: 0.32,
          roughness: 0.06,
          envMapIntensity: 1.75,
          transparent: true,
          opacity: 0.40,
          depthWrite: false,
          side: THREE.FrontSide,
        }),
  );

  const jetFlameMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const jetCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );

  const castShadows = !isMobileOrSoftware;

  // Body hierarchy: feet bottom exact y = 0.00, crown y ≈ 1.68, facing -Z
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const hipsGroup = new THREE.Group();
  hipsGroup.position.set(0, 0.82, 0);
  bodyGroup.add(hipsGroup);

  // --- Sculpted Pelvis & Tactical EVA Belt (1 merged mesh) ---
  const pelvisGeo = makeLathe(
    [
      [0.02, -0.095],
      [0.115, -0.08],
      [0.158, -0.02],
      [0.162, 0.04],
      [0.145, 0.085],
    ],
    segBody,
    0,
    0,
    0,
    1.04,
    1.0,
    0.72,
  );
  const hipsMesh = new THREE.Mesh(
    trackGeo(
      mergeColoredParts([
        // Contoured pelvis shell
        { geo: pelvisGeo, color: COL_SUIT, aoBottom: 0.80, aoTop: 0.96 },
        // Inner dark hip joint sockets (bridge seamlessly to thighs)
        { geo: makeSphere(0.084, segLimb, 8, -0.10, -0.045, 0, 1.0, 0.92, 0.96), color: COL_DARK, aoScale: 0.86 },
        { geo: makeSphere(0.084, segLimb, 8, 0.10, -0.045, 0, 1.0, 0.92, 0.96), color: COL_DARK, aoScale: 0.86 },
        // Tactical waist belt core + metallic trim ring
        { geo: makeCyl(0.168, 0.174, 0.072, segBody, 0, 0.048, 0, 0, 0, 0, 1.06, 0.74), color: COL_DARK, aoBottom: 0.86, aoTop: 1.0 },
        { geo: makeTorus(0.171, 0.012, segTorusRad, segTorusTub, 0, 0.048, 0, Math.PI / 2, 0, 0, 1.06, 0.74, 1.0), color: COL_GRAY },
        // Chamfered front locking buckle + amber release latch
        { geo: makeChamferedBlock(0.092, 0.068, 0.036, 0.008, 0, 0.048, -0.125), color: COL_LIGHT_GRAY, aoBottom: 0.88, aoTop: 1.0 },
        { geo: makeChamferedBlock(0.046, 0.028, 0.016, 0.004, 0, 0.048, -0.142), color: COL_AMBER },
        // Left & right hip utility pouches with latches
        { geo: makeChamferedBlock(0.062, 0.098, 0.102, 0.010, -0.194, 0.034, 0.006, 0, 0, 0.08), color: COL_DARK, aoBottom: 0.82, aoTop: 1.0 },
        { geo: makeChamferedBlock(0.066, 0.030, 0.108, 0.006, -0.196, 0.072, 0.006, 0, 0, 0.08), color: COL_GRAY },
        { geo: makeChamferedBlock(0.016, 0.022, 0.026, 0.003, -0.228, 0.056, -0.020), color: COL_AMBER },
        { geo: makeChamferedBlock(0.062, 0.098, 0.102, 0.010, 0.194, 0.034, 0.006, 0, 0, -0.08), color: COL_DARK, aoBottom: 0.82, aoTop: 1.0 },
        { geo: makeChamferedBlock(0.066, 0.030, 0.108, 0.006, 0.196, 0.072, 0.006, 0, 0, -0.08), color: COL_GRAY },
        // Rear waist carabiner bar
        { geo: makeChamferedBlock(0.16, 0.042, 0.040, 0.008, 0, 0.046, 0.128), color: COL_GRAY, aoBottom: 0.85 },
      ]),
    ),
    suitMat,
  );
  hipsMesh.castShadow = castShadows;
  hipsGroup.add(hipsMesh);

  // --- Sculpted Torso, Chest Carapace & Twin-Tank EVA Jetpack ---
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.08, 0);
  hipsGroup.add(torsoGroup);

  const torsoCoreGeo = makeLathe(
    [
      [0.145, 0.0],
      [0.158, 0.08],
      [0.175, 0.19],
      [0.198, 0.31],
      [0.192, 0.39],
      [0.142, 0.445],
      [0.105, 0.465],
    ],
    segBody,
    0,
    0,
    0,
    1.08,
    1.0,
    0.72,
  );

  const bellNozzleGeo = (side: -1 | 1) =>
    makeLathe(
      [
        [0.022, 0.045],
        [0.034, 0.032],
        [0.036, 0.005],
        [0.052, -0.042],
        [0.044, -0.045],
        [0.028, -0.015],
      ],
      segLimb,
      side * 0.115,
      0.088,
      0.205,
      1,
      1,
      1,
      0.28,
      0,
      side * -0.12,
    );

  const torsoMesh = new THREE.Mesh(
    trackGeo(
      mergeColoredParts([
        // Athletic V-tapered EVA torso
        { geo: torsoCoreGeo, color: COL_SUIT, aoBottom: 0.82, aoTop: 1.0 },
        // Layered chest armor carapace & sternum plate
        {
          geo: makeChamferedBlock(0.31, 0.23, 0.075, 0.022, 0, 0.295, -0.108, -0.12, 0, 0),
          color: COL_SUIT_PANEL,
          aoBottom: 0.84,
          aoTop: 1.0,
        },
        // Collarbone yoke armor ridges (wrap toward shoulders)
        {
          geo: makeChamferedBlock(0.11, 0.042, 0.16, 0.010, -0.145, 0.405, -0.015, 0.08, 0, 0.24),
          color: COL_SUIT_PANEL,
          aoBottom: 0.88,
        },
        {
          geo: makeChamferedBlock(0.11, 0.042, 0.16, 0.010, 0.145, 0.405, -0.015, 0.08, 0, -0.24),
          color: COL_SUIT_PANEL,
          aoBottom: 0.88,
        },
        // Chest life-support control module (DCM)
        { geo: makeChamferedBlock(0.148, 0.118, 0.042, 0.010, 0, 0.302, -0.142, -0.08, 0, 0), color: COL_GRAY, aoBottom: 0.82, aoTop: 1.0 },
        { geo: makeChamferedBlock(0.108, 0.068, 0.018, 0.004, 0, 0.305, -0.160, -0.08, 0, 0), color: COL_DARK },
        { geo: makeChamferedBlock(0.026, 0.018, 0.012, 0.003, -0.036, 0.285, -0.166, -0.08, 0, 0), color: COL_AMBER },
        // Abdominal flex harness ribs
        { geo: makeChamferedBlock(0.24, 0.036, 0.045, 0.008, 0, 0.135, -0.116), color: COL_DARK, aoScale: 0.9 },
        { geo: makeChamferedBlock(0.26, 0.036, 0.045, 0.008, 0, 0.075, -0.112), color: COL_DARK, aoScale: 0.88 },
        // Diagonal chest harness straps bridging to backpack
        { geo: makeChamferedBlock(0.046, 0.42, 0.265, 0.010, -0.108, 0.225, 0.0, 0, 0, -0.08), color: COL_DARK, aoBottom: 0.84 },
        { geo: makeChamferedBlock(0.046, 0.42, 0.265, 0.010, 0.108, 0.225, 0.0, 0, 0, 0.08), color: COL_DARK, aoBottom: 0.84 },
        // Sculpted neck locking collar ring + inner gasket
        { geo: makeCyl(0.134, 0.150, 0.056, segBody, 0, 0.452, 0), color: COL_GRAY, aoBottom: 0.78, aoTop: 1.0 },
        { geo: makeTorus(0.135, 0.015, segTorusRad, segTorusTub, 0, 0.474, 0, Math.PI / 2, 0, 0), color: COL_LIGHT_GRAY },
        { geo: makeCyl(0.118, 0.122, 0.032, segBody, 0, 0.478, 0), color: COL_DARK, aoScale: 0.8 },
        // Rear collar latch blocks
        { geo: makeChamferedBlock(0.036, 0.026, 0.024, 0.004, -0.102, 0.466, -0.095, 0, 0.65, 0), color: COL_AMBER },
        { geo: makeChamferedBlock(0.036, 0.026, 0.024, 0.004, 0.102, 0.466, -0.095, 0, -0.65, 0), color: COL_AMBER },

        // Sculpted EVA PLSS Jetpack Housing
        { geo: makeChamferedBlock(0.30, 0.37, 0.125, 0.026, 0, 0.255, 0.172), color: COL_SUIT_PANEL, aoBottom: 0.82, aoTop: 1.0 },
        // Twin vertical pressurized oxygen/propellant tanks
        { geo: makeCapsule(0.052, 0.21, segCap, segLimb, -0.098, 0.255, 0.232), color: COL_LIGHT_GRAY, aoBottom: 0.84, aoTop: 1.0 },
        { geo: makeCapsule(0.052, 0.21, segCap, segLimb, 0.098, 0.255, 0.232), color: COL_LIGHT_GRAY, aoBottom: 0.84, aoTop: 1.0 },
        // Tank retention bands
        { geo: makeCyl(0.056, 0.056, 0.024, segLimb, -0.098, 0.315, 0.232), color: COL_DARK },
        { geo: makeCyl(0.056, 0.056, 0.024, segLimb, -0.098, 0.195, 0.232), color: COL_DARK },
        { geo: makeCyl(0.056, 0.056, 0.024, segLimb, 0.098, 0.315, 0.232), color: COL_DARK },
        { geo: makeCyl(0.056, 0.056, 0.024, segLimb, 0.098, 0.195, 0.232), color: COL_DARK },
        // Center spine stabilizer fin & upper comms mast
        { geo: makeChamferedBlock(0.056, 0.33, 0.09, 0.012, 0, 0.255, 0.232), color: COL_GRAY, aoBottom: 0.84 },
        { geo: makeChamferedBlock(0.042, 0.048, 0.045, 0.006, 0.118, 0.452, 0.175), color: COL_GRAY },
        { geo: makeCyl(0.007, 0.011, 0.17, 6, 0.118, 0.555, 0.175, -0.08, 0, 0), color: COL_LIGHT_GRAY },
        // Shroud fairings above jetpack thrusters
        { geo: makeChamferedBlock(0.092, 0.085, 0.095, 0.016, -0.115, 0.125, 0.192, 0.22, 0, 0.10), color: COL_GRAY },
        { geo: makeChamferedBlock(0.092, 0.085, 0.095, 0.016, 0.115, 0.125, 0.192, 0.22, 0, -0.10), color: COL_GRAY },
        // Flared bell thruster nozzles
        { geo: bellNozzleGeo(-1), color: COL_DARK, aoBottom: 0.72, aoTop: 1.0 },
        { geo: bellNozzleGeo(1), color: COL_DARK, aoBottom: 0.72, aoTop: 1.0 },
        // Shoulder pack vent caps
        { geo: makeChamferedBlock(0.048, 0.052, 0.055, 0.008, -0.115, 0.435, 0.165), color: COL_AMBER },
      ]),
    ),
    suitMat,
  );
  torsoMesh.castShadow = castShadows;
  torsoGroup.add(torsoMesh);

  // Glowing cyan accent strips (chest LED bar, backpack telemetry, antenna beacon)
  const torsoCyanGeo = trackGeo(
    mergeStaticParts([
      makeBox(0.062, 0.016, 0.012, 0.015, 0.326, -0.170, -0.08, 0, 0),
      makeBox(0.028, 0.065, 0.012, 0, 0.345, 0.280),
      makeSphere(0.014, 6, 6, 0.118, 0.642, 0.168),
    ]),
  );
  torsoGroup.add(new THREE.Mesh(torsoCyanGeo, accentCyanMat));

  // Jetpack flames under angled backpack nozzles
  const flameConeGeo = trackGeo(new THREE.ConeGeometry(0.048, 0.36, 10, 1, true));
  flameConeGeo.rotateX(Math.PI);
  flameConeGeo.translate(0, -0.18, 0);

  const jetFlames: THREE.Mesh[] = [];
  for (let side = -1; side <= 1; side += 2) {
    const pod = new THREE.Group();
    pod.position.set(side * 0.115, 0.056, 0.214);
    pod.rotation.x = 0.28;
    pod.rotation.z = side * -0.12;
    torsoGroup.add(pod);

    const flame = new THREE.Mesh(flameConeGeo, jetFlameMat);
    flame.position.y = -0.02;
    flame.visible = false;
    pod.add(flame);

    const core = new THREE.Mesh(flameConeGeo, jetCoreMat);
    core.scale.set(0.48, 0.64, 0.48);
    flame.add(core);

    jetFlames.push(flame);
  }

  // --- Sculpted Helmet & Face (1 merged opaque mesh + liner + sclera + visor + cyan pods) ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.48, 0);
  torsoGroup.add(headGroup);

  // Outer white helmet shell opening cleanly toward -Z
  const helmetBackGeo = new THREE.SphereGeometry(
    0.150,
    segHelm,
    segHelmH,
    -Math.PI * 0.15,
    Math.PI * 1.3,
    0.12,
    Math.PI * 0.78,
  );
  helmetBackGeo.scale(1.01, 1.07, 1.07);
  helmetBackGeo.translate(0, 0.146, 0.012);

  const helmetCrownGeo = new THREE.SphereGeometry(
    0.154,
    segHelm - 2,
    Math.max(8, segHelmH - 2),
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.42,
  );
  helmetCrownGeo.scale(0.99, 1.03, 1.09);
  helmetCrownGeo.translate(0, 0.150, 0.0);

  const hairCapGeo = new THREE.SphereGeometry(
    0.096,
    segLimb + 2,
    8,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.54,
  );
  hairCapGeo.scale(0.94, 1.04, 1.01);
  hairCapGeo.rotateX(0.24);
  hairCapGeo.translate(0, 0.149, -0.004);

  // Dark inner helmet padding flipped inward so it merges into headOpaqueMesh (no BackSide draw call)
  const helmetLinerGeo = flipWinding(
    new THREE.SphereGeometry(
      0.139,
      segLimb + 2,
      isMobileOrSoftware ? 6 : 9,
      -Math.PI * 0.15,
      Math.PI * 1.3,
      0.12,
      Math.PI * 0.78,
    ),
  );
  helmetLinerGeo.scale(1.0, 1.06, 1.04);
  helmetLinerGeo.translate(0, 0.145, 0.01);

  const headOpaqueMesh = new THREE.Mesh(
    trackGeo(
      mergeColoredParts([
        // Sculpted neck cylinder connecting collar to head
        { geo: makeCyl(0.052, 0.062, 0.075, segLimb, 0, 0.038, -0.004), color: COL_SKIN, aoBottom: 0.74, aoTop: 0.96 },
        // Rounded cranium & jawline (no blocky face)
        { geo: makeSphere(0.092, Math.max(8, segHelm - 2), Math.max(6, segHelmH - 2), 0, 0.142, -0.010, 0.91, 1.08, 0.99), color: COL_SKIN, aoBottom: 0.85, aoTop: 1.0 },
        { geo: makeCapsule(0.054, 0.030, segCap, segLimb, 0, 0.088, -0.030, 0.16, 0, 0), color: COL_SKIN, aoBottom: 0.82 },
        // Sculpted nose bridge & tip
        { geo: makeCapsule(0.011, 0.022, 2, 5, 0, 0.132, -0.098, 0.22, 0, 0), color: COL_SKIN, aoBottom: 0.88 },
        // Subtle lower lip / mouth
        { geo: makeCapsule(0.006, 0.024, 1, 5, 0, 0.098, -0.086, 0, 0, Math.PI / 2), color: COL_LIP },
        // Hair & contoured eyebrows
        { geo: hairCapGeo, color: COL_HAIR, aoBottom: 0.84 },
        { geo: makeCapsule(0.005, 0.026, 1, 4, -0.034, 0.169, -0.089, 0, 0.22, Math.PI / 2 + 0.08), color: COL_HAIR },
        { geo: makeCapsule(0.005, 0.026, 1, 4, 0.034, 0.169, -0.089, 0, -0.22, Math.PI / 2 - 0.08), color: COL_HAIR },
        // Rounded sclera merged into head mesh (eliminates 1 draw call)
        { geo: makeSphere(0.0135, 5, 5, -0.034, 0.151, -0.088, 1.15, 0.68, 0.55), color: 0xf8fafc },
        { geo: makeSphere(0.0135, 5, 5, 0.034, 0.151, -0.088, 1.15, 0.68, 0.55), color: 0xf8fafc },
        // Rounded dark irises / pupils
        { geo: makeSphere(0.0085, 5, 5, -0.034, 0.151, -0.092, 1.0, 1.0, 0.72), color: COL_EYE },
        { geo: makeSphere(0.0085, 5, 5, 0.034, 0.151, -0.092, 1.0, 1.0, 0.72), color: COL_EYE },

        // Outer pressurized white helmet shell + inward-facing dark liner
        { geo: helmetBackGeo, color: COL_SUIT, aoBottom: 0.80, aoTop: 1.0 },
        { geo: helmetCrownGeo, color: COL_SUIT, aoBottom: 0.90, aoTop: 1.0 },
        { geo: helmetLinerGeo, color: 0x11161d, aoScale: 0.72 },
        // Chamfered chin bar & sloped cheek guards framing visor
        { geo: makeChamferedBlock(0.194, 0.072, 0.128, 0.016, 0, 0.048, -0.072, 0.22, 0, 0), color: COL_SUIT, aoBottom: 0.80 },
        { geo: makeChamferedBlock(0.056, 0.132, 0.122, 0.014, -0.116, 0.118, -0.046, 0, 0.12, 0.08), color: COL_SUIT_PANEL, aoBottom: 0.85 },
        { geo: makeChamferedBlock(0.056, 0.132, 0.122, 0.014, 0.116, 0.118, -0.046, 0, -0.12, -0.08), color: COL_SUIT_PANEL, aoBottom: 0.85 },
        // Raised forehead visor brow hood & dorsal helmet ridge
        { geo: makeChamferedBlock(0.214, 0.030, 0.068, 0.009, 0, 0.218, -0.106, -0.12, 0, 0), color: COL_GRAY, aoBottom: 0.82 },
        { geo: makeChamferedBlock(0.048, 0.022, 0.19, 0.007, 0, 0.302, 0.028), color: COL_GRAY, aoBottom: 0.88 },
        // Dual recessed ear comms pods with side headlamp housings
        { geo: makeCyl(0.056, 0.056, 0.042, segLimb + 2, -0.144, 0.142, 0.005, 0, 0, Math.PI / 2), color: COL_GRAY, aoBottom: 0.85 },
        { geo: makeCyl(0.056, 0.056, 0.042, segLimb + 2, 0.144, 0.142, 0.005, 0, 0, Math.PI / 2), color: COL_GRAY, aoBottom: 0.85 },
        { geo: makeCyl(0.032, 0.032, 0.048, segLimb, -0.148, 0.142, 0.005, 0, 0, Math.PI / 2), color: COL_LIGHT_GRAY },
        { geo: makeCyl(0.032, 0.032, 0.048, segLimb, 0.148, 0.142, 0.005, 0, 0, Math.PI / 2), color: COL_LIGHT_GRAY },
        // Side headlamp pods forward of ear comms
        { geo: makeChamferedBlock(0.034, 0.032, 0.056, 0.007, -0.142, 0.168, -0.052), color: COL_DARK },
        { geo: makeChamferedBlock(0.034, 0.032, 0.056, 0.007, 0.142, 0.168, -0.052), color: COL_DARK },
        // Subtle helmet amber trim accents
        { geo: makeBox(0.012, 0.028, 0.034, -0.168, 0.184, 0.012), color: COL_AMBER },
        { geo: makeBox(0.012, 0.028, 0.034, 0.168, 0.184, 0.012), color: COL_AMBER },
        // Curved bottom visor bezel frame
        {
          geo: makeTorus(0.132, 0.009, segTorusRad, segTorusTub, 0, 0.095, -0.025, Math.PI * 0.48, 0, 0, 0.94, 0.85, 0.85),
          color: COL_CHARCOAL,
        },
      ]),
    ),
    suitMat,
  );
  headOpaqueMesh.castShadow = castShadows;
  headGroup.add(headOpaqueMesh);

  // Tiny helmet headlamp lenses (cyan emissive)
  const headCyanGeo = trackGeo(
    mergeStaticParts([
      makeBox(0.018, 0.014, 0.008, -0.142, 0.168, -0.082),
      makeBox(0.018, 0.014, 0.008, 0.142, 0.168, -0.082),
    ]),
  );
  headGroup.add(new THREE.Mesh(headCyanGeo, accentCyanMat));

  // Glossy curved front visor centered on -Z
  const visorGeo = trackGeo(
    new THREE.SphereGeometry(
      0.144,
      segHelm,
      segHelmH - 2,
      Math.PI * 1.14,
      Math.PI * 0.72,
      Math.PI * 0.24,
      Math.PI * 0.44,
    ),
  );
  visorGeo.scale(0.95, 1.05, 1.09);
  const visor = new THREE.Mesh(visorGeo, visorMat);
  visor.position.set(0, 0.142, -0.012);
  visor.renderOrder = 2;
  headGroup.add(visor);

  // --- Articulated Sculpted Arms (2 merged opaque meshes per arm + left wrist scanner) ---
  const buildForearmGeo = (side: -1 | 1) =>
    trackGeo(
      mergeColoredParts([
        // Tapered forearm sleeve with subtle flex cuff
        {
          geo: makeLathe(
            [
              [0.041, -0.205],
              [0.046, -0.145],
              [0.052, -0.055],
              [0.048, -0.005],
            ],
            segLimb,
            0,
            0,
            0,
          ),
          color: COL_SUIT,
          aoBottom: 0.84,
          aoTop: 0.96,
        },
        // Forearm outer armor guard
        {
          geo: makeChamferedBlock(0.028, 0.135, 0.068, 0.007, side * 0.036, -0.115, 0.0, 0, 0, side * 0.06),
          color: COL_SUIT_PANEL,
          aoBottom: 0.86,
        },
        // Wrist locking ring & cuff
        { geo: makeCyl(0.048, 0.046, 0.042, segLimb, 0, -0.212, 0), color: COL_GRAY, aoBottom: 0.82 },
        { geo: makeTorus(0.046, 0.007, segTorusRad, segLimb + 2, 0, -0.232, 0, Math.PI / 2, 0, 0), color: COL_LIGHT_GRAY },
        // Left forearm compact wrist scanner housing
        ...(side === -1
          ? [
              {
                geo: makeChamferedBlock(0.048, 0.062, 0.024, 0.005, -0.028, -0.168, -0.032, 0.1, -0.5, 0),
                color: COL_DARK,
              },
            ]
          : []),
        // Sculpted armored EVA glove (rounded palm + curled finger mitt + thumb)
        { geo: makeChamferedBlock(0.068, 0.078, 0.072, 0.014, 0, -0.268, -0.004), color: COL_DARK, aoBottom: 0.78, aoTop: 0.96 },
        { geo: makeCapsule(0.028, 0.022, segCap, 5, 0, -0.306, -0.012, 0.18, 0, Math.PI / 2), color: COL_CHARCOAL },
        { geo: makeCapsule(0.015, 0.032, segCap, 5, -side * 0.032, -0.278, -0.028, 0.25, 0, side * 0.35), color: COL_DARK },
      ]),
    );

  const buildArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.24, 0.39, 0);
    armPivot.rotation.x = 0.06;
    torsoGroup.add(armPivot);

    const upperArmMesh = new THREE.Mesh(
      trackGeo(
        mergeColoredParts([
          // Dark pressurized shoulder socket
          { geo: makeSphere(0.056, segLimb, 7, side * 0.002, -0.012, 0), color: COL_DARK, aoScale: 0.85 },
          // Curved shoulder pauldron armor cap
          {
            geo: makeSphere(
              0.078,
              segLimb + 2,
              7,
              side * 0.018,
              0.008,
              0,
              1.02,
              0.84,
              1.06,
              0,
              0,
              side * -0.22,
            ),
            color: COL_SUIT,
            aoBottom: 0.82,
            aoTop: 1.0,
          },
          // Pauldron trim stripe
          {
            geo: makeChamferedBlock(0.032, 0.062, 0.098, 0.008, side * 0.068, 0.006, 0, 0, 0, side * -0.24),
            color: COL_GRAY,
          },
          // Tapered EVA upper arm sleeve
          {
            geo: makeLathe(
              [
                [0.048, -0.258],
                [0.052, -0.18],
                [0.060, -0.08],
                [0.056, -0.015],
              ],
              segLimb,
              side * 0.015,
              0,
              0,
            ),
            color: COL_SUIT,
            aoBottom: 0.82,
            aoTop: 0.96,
          },
          // Upper arm flex band
          { geo: makeCyl(0.056, 0.054, 0.022, segLimb, side * 0.015, -0.19, 0), color: COL_SUIT_PANEL },
          // Articulated elbow joint + front-back guard
          { geo: makeSphere(0.053, segLimb, 7, side * 0.015, -0.27, 0), color: COL_DARK, aoScale: 0.86 },
          { geo: makeChamferedBlock(0.064, 0.062, 0.044, 0.010, side * 0.015, -0.27, 0.038), color: COL_GRAY },
        ]),
      ),
      suitMat,
    );
    upperArmMesh.castShadow = castShadows;
    armPivot.add(upperArmMesh);

    const forearmPivot = new THREE.Group();
    forearmPivot.position.set(side * 0.015, -0.27, 0);
    forearmPivot.rotation.x = 0.24;
    armPivot.add(forearmPivot);

    const forearmMesh = new THREE.Mesh(buildForearmGeo(side), suitMat);
    forearmMesh.castShadow = castShadows;
    forearmPivot.add(forearmMesh);

    if (side === -1) {
      const wristGlow = new THREE.Mesh(
        trackGeo(makeBox(0.034, 0.044, 0.008, -0.031, -0.168, -0.044, 0.1, -0.5, 0)),
        accentCyanMat,
      );
      forearmPivot.add(wristGlow);
    }

    return { armPivot, forearmPivot };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // --- Articulated Legs & Sculpted Magnetic EVA Boots (sole bottom exact y = -0.40 in kneePivot) ---
  const shinAndBootGeo = trackGeo(
    mergeColoredParts([
      // Rounded articulated knee joint
      { geo: makeSphere(0.066, segLimb, 7, 0, 0.0, 0), color: COL_DARK, aoScale: 0.85 },
      // Beveled front armored knee pad (-Z)
      { geo: makeChamferedBlock(0.112, 0.112, 0.056, 0.014, 0, 0.002, -0.054), color: COL_GRAY, aoBottom: 0.82, aoTop: 1.0 },
      { geo: makeChamferedBlock(0.072, 0.042, 0.018, 0.005, 0, 0.002, -0.080), color: COL_LIGHT_GRAY },
      // Tapered lower leg / calf EVA sleeve
      {
        geo: makeLathe(
          [
            [0.058, -0.245],
            [0.064, -0.175],
            [0.072, -0.085],
            [0.064, -0.02],
          ],
          segLimb,
          0,
          0,
          0,
          1.0,
          1.0,
          1.06,
        ),
        color: COL_SUIT,
        aoBottom: 0.82,
        aoTop: 0.96,
      },
      // Shin protective greave plate (-Z)
      { geo: makeChamferedBlock(0.098, 0.165, 0.036, 0.010, 0, -0.132, -0.054, -0.05, 0, 0), color: COL_SUIT_PANEL, aoBottom: 0.86 },
      // Ankle locking collar ring
      { geo: makeCyl(0.072, 0.074, 0.036, segLimb + 2, 0, -0.222, 0.002, 0, 0, 0, 1.0, 1.08), color: COL_GRAY, aoBottom: 0.82 },
      // Heavy magnetic EVA boot upper & sculpted rounded toe cap (sole reaches exact y = -0.400)
      { geo: makeChamferedBlock(0.128, 0.124, 0.148, 0.016, 0, -0.288, 0.004), color: COL_DARK, aoBottom: 0.78, aoTop: 0.98 },
      { geo: makeChamferedBlock(0.134, 0.080, 0.212, 0.016, 0, -0.340, -0.038), color: COL_DARK, aoBottom: 0.74, aoTop: 0.96 },
      // Rounded armored toe dome
      { geo: makeSphere(0.066, segLimb + 2, 7, 0, -0.338, -0.120, 0.98, 0.62, 0.88), color: COL_GRAY, aoBottom: 0.80, aoTop: 1.0 },
      // Raised heel stabilizer cap
      { geo: makeChamferedBlock(0.126, 0.052, 0.068, 0.010, 0, -0.342, 0.068), color: COL_GRAY },
      // Lugged magnetic tread sole (y from -0.400 to -0.366 -> exact ground contact at world y = 0!)
      { geo: makeChamferedBlock(0.144, 0.034, 0.252, 0.006, 0, -0.383, -0.036), color: COL_CHARCOAL, aoBottom: 0.72, aoTop: 0.95 },
      { geo: makeBox(0.148, 0.010, 0.044, 0, -0.395, -0.118), color: COL_GRAY },
      { geo: makeBox(0.148, 0.010, 0.048, 0, -0.395, 0.046), color: COL_GRAY },
    ]),
  );

  const buildLeg = (side: -1 | 1) => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * 0.1, -0.05, 0);
    hipsGroup.add(hipPivot);

    const thighMesh = new THREE.Mesh(
      trackGeo(
        mergeColoredParts([
          // Tapered athletic thigh
          {
            geo: makeLathe(
              [
                [0.064, -0.355],
                [0.070, -0.255],
                [0.082, -0.125],
                [0.080, -0.025],
              ],
              segLimb,
              0,
              0,
              0,
              1.02,
              1.0,
              1.06,
            ),
            color: COL_SUIT,
            aoBottom: 0.80,
            aoTop: 0.96,
          },
          // Outer thigh utility/armor plate
          {
            geo: makeChamferedBlock(0.034, 0.195, 0.118, 0.009, side * 0.064, -0.175, -0.002, 0, 0, side * -0.04),
            color: COL_GRAY,
            aoBottom: 0.84,
            aoTop: 1.0,
          },
          // Thigh retention strap ring
          { geo: makeCyl(0.076, 0.074, 0.022, segLimb + 2, 0, -0.255, 0, 0, 0, 0, 1.03, 1.07), color: COL_DARK },
        ]),
      ),
      suitMat,
    );
    thighMesh.castShadow = castShadows;
    hipPivot.add(thighMesh);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.37, 0);
    hipPivot.add(kneePivot);

    const shinMesh = new THREE.Mesh(shinAndBootGeo, suitMat);
    shinMesh.castShadow = castShadows;
    kneePivot.add(shinMesh);

    return { hipPivot, kneePivot };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Smooth damped animation state (zero allocations per frame)
  let walkPhase = 0;
  let leanPitch = 0;
  let crouchBlend = 0;
  let sprintBlend = 0;
  let hipRoll = 0;
  let bodyRoll = 0;
  let torsoTwist = 0;
  let landingSquash = 0;
  let lHipX = 0;
  let rHipX = 0;
  let lHipZ = 0;
  let rHipZ = 0;
  let lKneeX = 0;
  let rKneeX = 0;
  let lArmX = 0.06;
  let rArmX = 0.06;
  let lArmZ = -0.08;
  let rArmZ = 0.08;
  let lForeX = 0.24;
  let rForeX = 0.24;
  let headX = 0;
  let headY = 0;
  let wasAirborne = false;
  let prevVertSpeed = 0;
  let firstPersonActive = false;

  const setFirstPerson = (active: boolean) => {
    firstPersonActive = active;
    group.visible = !active;
  };

  const animate: CharacterModelHandle['animate'] = (dt, elapsed, params) => {
    if (firstPersonActive) return;

    const {
      moveSpeed,
      grounded,
      jetpackActive,
      thrustStrength,
      crouching,
      lookPitchRad,
      forwardSpeed = moveSpeed,
      strafeSpeed = 0,
      vertSpeed = 0,
      landingImpact = 0,
    } = params;

    // Only 3 Math.exp calls per frame instead of 13+ THREE.MathUtils.damp calls
    const kSlow = 1 - Math.exp(-8.5 * dt);
    const kMed = 1 - Math.exp(-12.5 * dt);
    const kFast = 1 - Math.exp(-17 * dt);

    // One-shot landing squash impulse proportional to impact speed
    if (landingImpact > 0.2) {
      landingSquash = Math.min(1, landingSquash + landingImpact * 0.11);
    } else if (wasAirborne && grounded && !jetpackActive) {
      const impact = Math.max(0, -prevVertSpeed);
      if (impact > 2.2) {
        landingSquash = Math.min(1, landingSquash + (impact - 2.0) * 0.10);
      }
    }
    wasAirborne = !grounded;
    prevVertSpeed = vertSpeed;
    landingSquash += (0 - landingSquash) * kSlow;
    if (landingSquash < 0.002) landingSquash = 0;

    crouchBlend += ((crouching ? 1 : 0) - crouchBlend) * kMed;

    const isWalking = grounded && !jetpackActive && moveSpeed > 0.22;
    const targetSprint =
      isWalking && moveSpeed > 5.8
        ? Math.min(1, (moveSpeed - 5.8) / 3.2)
        : 0;
    sprintBlend += (targetSprint - sprintBlend) * kSlow;

    // Walk backward naturally when moving opposite to facing direction
    const strideDir = forwardSpeed < -0.35 ? -1 : 1;
    if (isWalking) {
      const rate = Math.min(15.5, 3.6 + moveSpeed * (1.12 + sprintBlend * 0.18));
      walkPhase += dt * rate * strideDir;
    }

    const moveFactor = isWalking
      ? Math.min(1.22, moveSpeed / 5.4)
      : 0;
    const strafeNorm = Math.max(-1, Math.min(1, strafeSpeed / 5.5));
    const fwdNorm = Math.max(-1, Math.min(1, forwardSpeed / 7.5));

    const breath = Math.sin(elapsed * 2.0);
    const slowSway = Math.sin(elapsed * 0.95);

    let tLHipX = 0;
    let tRHipX = 0;
    let tLHipZ = 0;
    let tRHipZ = 0;
    let tLKneeX = 0;
    let tRKneeX = 0;
    let tLArmX = 0.06;
    let tRArmX = 0.06;
    let tLArmZ = -0.08;
    let tRArmZ = 0.08;
    let tLForeX = 0.24;
    let tRForeX = 0.24;
    let tTorsoTwist = 0;
    let tHipRoll = 0;
    let tBodyRoll = 0;
    let bodyY = 0;
    let targetLean = 0;

    if (jetpackActive && !grounded) {
      const hoverBob = Math.sin(elapsed * 3.0) * 0.036;
      const fwdTilt = Math.max(-0.18, Math.min(0.42, fwdNorm * 0.34));
      targetLean = 0.06 + fwdTilt;
      tBodyRoll = -strafeNorm * 0.22;
      bodyY = hoverBob;

      const trailLeg = Math.max(0, fwdTilt) * 0.45;
      tLHipX = 0.22 + trailLeg + hoverBob * 0.7;
      tRHipX = 0.09 + trailLeg * 0.65 - hoverBob * 0.6;
      tLHipZ = -0.04;
      tRHipZ = 0.04;
      tLKneeX = -0.38 - thrustStrength * 0.12;
      tRKneeX = -0.22 - thrustStrength * 0.10;

      const flare = thrustStrength * 0.12;
      tLArmX = 0.18 + fwdTilt * 0.35;
      tRArmX = 0.18 + fwdTilt * 0.35;
      tLArmZ = -0.20 - flare;
      tRArmZ = 0.20 + flare;
      tLForeX = 0.46;
      tRForeX = 0.46;
      tTorsoTwist = strafeNorm * 0.14 + slowSway * 0.03;
      tHipRoll = slowSway * 0.02;
    } else if (!grounded) {
      // Dynamic rise / fall pose driven by vertical velocity
      const riseT = Math.max(0, Math.min(1, (vertSpeed + 1.5) / 7.5));
      targetLean = 0.06 + (1 - riseT) * 0.12;
      tBodyRoll = -strafeNorm * 0.10;
      bodyY = 0;

      // Rising: tucked launch; Falling: legs extended ready to absorb impact
      tLHipX = 0.44 * riseT + 0.18 * (1 - riseT);
      tRHipX = -0.24 * riseT - 0.08 * (1 - riseT);
      tLHipZ = -0.05;
      tRHipZ = 0.05;
      tLKneeX = -0.72 * riseT - 0.34 * (1 - riseT);
      tRKneeX = -0.30 * riseT - 0.18 * (1 - riseT);

      tLArmX = -0.34 * riseT + 0.16 * (1 - riseT);
      tRArmX = 0.24 * riseT + 0.12 * (1 - riseT);
      tLArmZ = -0.26 - (1 - riseT) * 0.18;
      tRArmZ = 0.26 + (1 - riseT) * 0.18;
      tLForeX = 0.44;
      tRForeX = 0.40;
      tTorsoTwist = strafeNorm * 0.10;
    } else if (moveFactor > 0.001) {
      const sP = Math.sin(walkPhase);
      const cP = Math.cos(walkPhase);
      const absS = Math.abs(sP);

      const strideAmp = 0.62 + sprintBlend * 0.26;
      const kneeAmp = 0.56 + sprintBlend * 0.36;
      const stride = sP * strideAmp * moveFactor;
      const kneeBendL = Math.max(0, cP * strideDir) * kneeAmp * moveFactor;
      const kneeBendR = Math.max(0, -cP * strideDir) * kneeAmp * moveFactor;

      targetLean =
        (moveFactor * 0.085 + sprintBlend * 0.18) * (fwdNorm < -0.2 ? -0.45 : 1) +
        crouchBlend * 0.16 +
        landingSquash * 0.18;
      tBodyRoll = -strafeNorm * (0.09 + sprintBlend * 0.04);

      const bounceAmp = 0.032 + sprintBlend * 0.024;
      bodyY =
        absS * bounceAmp * moveFactor -
        crouchBlend * 0.22 -
        landingSquash * 0.14;

      // Grounded stride + slight lateral spread when strafing + landing knee flex
      const strafeSpread = Math.abs(strafeNorm) * 0.09;
      tLHipX = stride + crouchBlend * 0.46 + landingSquash * 0.34;
      tRHipX = -stride + crouchBlend * 0.46 + landingSquash * 0.34;
      tLHipZ = -strafeSpread * (0.5 + 0.5 * sP);
      tRHipZ = strafeSpread * (0.5 - 0.5 * sP);
      tLKneeX = -kneeBendL - crouchBlend * 0.80 - landingSquash * 0.56;
      tRKneeX = -kneeBendR - crouchBlend * 0.80 - landingSquash * 0.56;

      // Energetic elbow pump while sprinting; subtle wrist-scanner raise when crouching
      const armSwing = 0.78 + sprintBlend * 0.34;
      tLArmX = 0.06 - stride * armSwing + crouchBlend * 0.28;
      tRArmX = 0.06 + stride * armSwing;
      tLArmZ = -0.09 - absS * 0.045 - strafeSpread * 0.6;
      tRArmZ = 0.09 + absS * 0.045 + strafeSpread * 0.6;
      const baseFore = 0.24 + sprintBlend * 0.46;
      tLForeX = baseFore + Math.max(0, -stride) * (0.34 + sprintBlend * 0.22) + crouchBlend * 0.42;
      tRForeX = baseFore + Math.max(0, stride) * (0.34 + sprintBlend * 0.22);

      // Shoulder counter-rotation & hip sway
      tTorsoTwist = stride * (0.20 + sprintBlend * 0.08) + strafeNorm * 0.12;
      tHipRoll = sP * (0.036 + sprintBlend * 0.018) * moveFactor;
    } else {
      // Relaxed idle with subtle breathing, gentle weight shift, and crouch wrist-scanner pose
      targetLean = crouchBlend * 0.18 + landingSquash * 0.20;
      bodyY =
        breath * 0.007 -
        crouchBlend * 0.22 -
        landingSquash * 0.16;

      tLHipX = crouchBlend * 0.48 + landingSquash * 0.38;
      tRHipX = crouchBlend * 0.44 + landingSquash * 0.38;
      tLHipZ = -0.02 + slowSway * 0.012;
      tRHipZ = 0.02 + slowSway * 0.012;
      tLKneeX = -crouchBlend * 0.82 - landingSquash * 0.64;
      tRKneeX = -crouchBlend * 0.78 - landingSquash * 0.64;

      const idleArm = breath * 0.022;
      tLArmX = 0.06 + idleArm + crouchBlend * 0.34;
      tRArmX = 0.06 - idleArm;
      tLArmZ = -0.085 - Math.abs(breath) * 0.012;
      tRArmZ = 0.085 + Math.abs(breath) * 0.012;
      tLForeX = 0.24 + crouchBlend * 0.62;
      tRForeX = 0.24;

      tTorsoTwist = slowSway * 0.028;
      tHipRoll = slowSway * 0.018;
    }

    leanPitch += (targetLean - leanPitch) * kSlow;
    bodyRoll += (tBodyRoll - bodyRoll) * kSlow;
    hipRoll += (tHipRoll - hipRoll) * kMed;
    torsoTwist += (tTorsoTwist - torsoTwist) * kMed;

    lHipX += (tLHipX - lHipX) * kFast;
    rHipX += (tRHipX - rHipX) * kFast;
    lHipZ += (tLHipZ - lHipZ) * kMed;
    rHipZ += (tRHipZ - rHipZ) * kMed;
    lKneeX += (tLKneeX - lKneeX) * kFast;
    rKneeX += (tRKneeX - rKneeX) * kFast;
    lArmX += (tLArmX - lArmX) * kMed;
    rArmX += (tRArmX - rArmX) * kMed;
    lArmZ += (tLArmZ - lArmZ) * kMed;
    rArmZ += (tRArmZ - rArmZ) * kMed;
    lForeX += (tLForeX - lForeX) * kMed;
    rForeX += (tRForeX - rForeX) * kMed;

    bodyGroup.position.y = bodyY;
    bodyGroup.rotation.x = -leanPitch;
    bodyGroup.rotation.z = bodyRoll;
    hipsGroup.rotation.z = hipRoll;
    torsoGroup.rotation.y = torsoTwist;
    torsoGroup.rotation.z = -hipRoll * 0.68;
    torsoGroup.position.y = 0.08 + breath * 0.006;

    leftLeg.hipPivot.rotation.x = lHipX;
    rightLeg.hipPivot.rotation.x = rHipX;
    leftLeg.hipPivot.rotation.z = lHipZ;
    rightLeg.hipPivot.rotation.z = rHipZ;
    leftLeg.kneePivot.rotation.x = lKneeX;
    rightLeg.kneePivot.rotation.x = rKneeX;

    leftArm.armPivot.rotation.x = lArmX;
    rightArm.armPivot.rotation.x = rArmX;
    leftArm.armPivot.rotation.z = lArmZ;
    rightArm.armPivot.rotation.z = rArmZ;
    leftArm.forearmPivot.rotation.x = lForeX;
    rightArm.forearmPivot.rotation.x = rForeX;

    const targetHeadX =
      THREE.MathUtils.clamp(lookPitchRad * 0.45, -0.45, 0.45) +
      breath * 0.012 +
      leanPitch * 0.35;
    const targetHeadY = -torsoTwist * 0.62 + strafeNorm * -0.10;
    headX += (targetHeadX - headX) * kMed;
    headY += (targetHeadY - headY) * kMed;
    headGroup.rotation.x = headX;
    headGroup.rotation.y = headY;

    const showFlames = jetpackActive && (thrustStrength > 0.04 || !grounded);
    for (let i = 0; i < jetFlames.length; i++) {
      jetFlames[i].visible = showFlames;
    }
    if (showFlames) {
      const flamePulse = 0.88 + 0.14 * Math.sin(elapsed * 44);
      const scaleY = (0.30 + thrustStrength * 1.18) * flamePulse;
      const scaleXZ = 0.66 + thrustStrength * 0.46;
      for (let i = 0; i < jetFlames.length; i++) {
        jetFlames[i].scale.set(scaleXZ, scaleY, scaleXZ);
      }
      jetFlameMat.opacity = THREE.MathUtils.clamp(
        0.45 + thrustStrength * 0.5,
        0.35,
        0.95,
      );
    }
  };

  const dispose = () => {
    for (let i = 0; i < geometries.length; i++) geometries[i].dispose();
    for (let i = 0; i < materials.length; i++) materials[i].dispose();
  };

  return {
    group,
    setFirstPerson,
    animate,
    dispose,
  };
}
