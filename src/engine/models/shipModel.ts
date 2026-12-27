import * as THREE from 'three';
import { GEAR_REST_HEIGHT } from '../LandingController';
import {
  ColoredGeoPart,
  makeBox,
  makeCyl,
  mergeColoredGeometries,
  mergeStaticGeometries,
  remapAtlasUVs,
} from './modelHelpers';
import {
  buildCanopyEllipsoidRib,
  buildCockpitCoamingCurve,
  buildHullSurfaceTube,
  buildLoftedFuselageGeometry,
  COCKPIT_FLOOR_HALF_W,
  COCKPIT_FLOOR_Y,
  COCKPIT_RIM_THETA,
  COCKPIT_Z_MAX,
  COCKPIT_Z_MIN,
  createShipAtlasTexture,
  fuselageProfileAt,
  hullOuterPointAt,
  hullSurfacePointAt,
  makeExtrudedSideShape,
  makeSeatedHelmetWhiteGeo,
  makeVerticalFinGeo,
} from './shipHull';

export interface ShipColliderBox {
  id: string;
  min: THREE.Vector3;
  max: THREE.Vector3;
  requiresGear?: boolean;
  /** Optional Y-rotated OBB support (keeps min/max when hasYaw is falsy). */
  hasYaw?: boolean;
  cx?: number;
  cz?: number;
  hx?: number;
  hz?: number;
  cosYaw?: number;
  sinYaw?: number;
}

export interface ShipModelHandle {
  group: THREE.Group;
  colliders: ShipColliderBox[];
  leftFlame: THREE.Mesh;
  rightFlame: THREE.Mesh;
  thrusterLight: THREE.PointLight | null;
  flameMaterial: THREE.MeshBasicMaterial;
  setGearExtension: (t: number) => void;
  setCockpitView: (active: boolean) => void;
  setPilotSeated: (seated: boolean) => void;
  updateCockpit: (
    dt: number,
    speed: number,
    altitude: number,
    inSpace: boolean,
    isBoosting: boolean,
    turnInput: number,
    pitchInput: number,
    pitchRad?: number,
    rollRad?: number,
    headingDeg?: number,
    targetBearingDeg?: number,
    fuelRatio?: number,
    hullRatio?: number,
    altitudeActive?: boolean,
  ) => void;
  updateEffects: (
    elapsed: number,
    thrustPower: number,
    isBoosting: boolean,
    reentryIntensity: number,
  ) => void;
  dispose: () => void;
}

export function createShipModel(isMobileOrSoftware: boolean): ShipModelHandle {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // Mobile-first segment budgets cut ship triangles by >50% while preserving the sculpted Solaris silhouette
  const segHullRings = isMobileOrSoftware ? 20 : 36;
  const segHull = isMobileOrSoftware ? 18 : 32;
  const segNoseRings = isMobileOrSoftware ? 4 : 6;
  const segNose = isMobileOrSoftware ? 12 : 18;
  const segTubeRad = isMobileOrSoftware ? 4 : 7;
  const segTube = (desktop: number) =>
    isMobileOrSoftware ? Math.max(6, Math.round(desktop * 0.55)) : desktop;
  const bevelSegs = isMobileOrSoftware ? 1 : 2;
  const segNozzle = isMobileOrSoftware ? 9 : 14;
  const segPodNozzle = isMobileOrSoftware ? 8 : 12;
  const segCanopyW = isMobileOrSoftware ? 14 : 22;
  const segCanopyH = isMobileOrSoftware ? 9 : 14;
  const segPilot = isMobileOrSoftware ? 6 : 8;
  const segHelmet = isMobileOrSoftware ? 10 : 14;
  const segShield = isMobileOrSoftware ? 14 : 20;
  const segFlameCore = isMobileOrSoftware ? 7 : 10;
  const segFlameOuter = isMobileOrSoftware ? 8 : 12;
  const segGearCyl = isMobileOrSoftware ? 6 : 8;
  const segGearFoot = isMobileOrSoftware ? 8 : 10;

  const shipAtlasTex = trackTex(createShipAtlasTexture());

  const shipPaintedMat = trackMat(
    isMobileOrSoftware
      ? new THREE.MeshLambertMaterial({
          map: shipAtlasTex,
          color: 0xffffff,
          vertexColors: true,
        })
      : new THREE.MeshStandardMaterial({
          map: shipAtlasTex,
          color: 0xffffff,
          vertexColors: true,
          metalness: 0.15,
          roughness: 0.30,
          envMapIntensity: 1.0,
        }),
  );

  const brightMetalMat = trackMat(
    isMobileOrSoftware
      ? new THREE.MeshLambertMaterial({
          color: 0xffffff,
          vertexColors: true,
          emissive: 0x261f14,
          emissiveIntensity: 0.22,
        })
      : new THREE.MeshStandardMaterial({
          color: 0xffffff,
          vertexColors: true,
          metalness: 0.88,
          roughness: 0.25,
          envMapIntensity: 1.38,
        }),
  );

  const darkTrimMat = trackMat(
    isMobileOrSoftware
      ? new THREE.MeshLambertMaterial({
          color: 0xffffff,
          vertexColors: true,
        })
      : new THREE.MeshStandardMaterial({
          color: 0xffffff,
          vertexColors: true,
          metalness: 0.58,
          roughness: 0.54,
          envMapIntensity: 0.72,
        }),
  );

  const pilotSuitMat = trackMat(
    isMobileOrSoftware
      ? new THREE.MeshLambertMaterial({
          color: 0xffffff,
          vertexColors: true,
        })
      : new THREE.MeshStandardMaterial({
          color: 0xffffff,
          vertexColors: true,
          roughness: 0.46,
          metalness: 0.14,
          envMapIntensity: 0.85,
        }),
  );

  const cockpitAccentMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
    }),
  );

  const pilotVisorMat = trackMat(
    isMobileOrSoftware
      ? new THREE.MeshLambertMaterial({
          color: 0x9fd8ff,
          emissive: 0x164e7a,
          emissiveIntensity: 0.42,
          transparent: true,
          opacity: 0.40,
          depthWrite: false,
        })
      : new THREE.MeshStandardMaterial({
          color: 0x9fd8ff,
          emissive: 0x0b2239,
          emissiveIntensity: 0.22,
          metalness: 0.2,
          roughness: 0.08,
          envMapIntensity: 1.5,
          transparent: true,
          opacity: 0.36,
          depthWrite: false,
        }),
  );

  // Dynamic Cockpit MFD CanvasTextures (logical 512x384 rendered at 384x288 for crisp instrument readability)
  const MFD_LOGICAL_W = 512;
  const MFD_LOGICAL_H = 384;
  const MFD_TEX_W = 384;
  const MFD_TEX_H = 288;
  const HUD_TEX_W = 256;
  const HUD_TEX_H = 192;
  const createInstrumentScreen = (w = MFD_TEX_W, h = MFD_TEX_H) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(w / MFD_LOGICAL_W, h / MFD_LOGICAL_H);
    }
    const tex = trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        map: tex,
        toneMapped: false,
      }),
    );
    return { canvas, ctx, tex, mat };
  };

  const speedScreen = createInstrumentScreen();
  const altScreen = createInstrumentScreen();

  // Transparent Green HUD Combiner Glass projection CanvasTexture (256x192 logical 512x384)
  const hudCanvas = document.createElement('canvas');
  hudCanvas.width = HUD_TEX_W;
  hudCanvas.height = HUD_TEX_H;
  const hudCtx = hudCanvas.getContext('2d');
  if (hudCtx) {
    hudCtx.scale(HUD_TEX_W / MFD_LOGICAL_W, HUD_TEX_H / MFD_LOGICAL_H);
  }
  const hudTex = trackTex(new THREE.CanvasTexture(hudCanvas));
  hudTex.colorSpace = THREE.SRGBColorSpace;
  hudTex.generateMipmaps = false;
  hudTex.minFilter = THREE.LinearFilter;
  hudTex.magFilter = THREE.LinearFilter;

  const hudGlassTintMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );

  const hudSymbologyMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: hudTex,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );

  const drawChamferPath = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    cut: number,
  ) => {
    ctx.beginPath();
    ctx.moveTo(x + cut, y);
    ctx.lineTo(x + w - cut, y);
    ctx.lineTo(x + w, y + cut);
    ctx.lineTo(x + w, y + h - cut);
    ctx.lineTo(x + w - cut, y + h);
    ctx.lineTo(x + cut, y + h);
    ctx.lineTo(x, y + h - cut);
    ctx.lineTo(x, y + cut);
    ctx.closePath();
  };

  const drawPanelBase = (
    ctx: CanvasRenderingContext2D,
    accent: string,
    tintRgb: string,
  ) => {
    const w = MFD_LOGICAL_W;
    const h = MFD_LOGICAL_H;

    // Deep smoked cockpit glass backing with subtle gradient glow
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#070d18');
    bg.addColorStop(0.45, '#0b1322');
    bg.addColorStop(1, '#050a12');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle upper atmospheric/glass sheen matching dashboard CRT style
    const topGlow = ctx.createLinearGradient(0, 0, 0, 120);
    topGlow.addColorStop(0, `rgba(${tintRgb}, 0.16)`);
    topGlow.addColorStop(1, `rgba(${tintRgb}, 0)`);
    ctx.fillStyle = topGlow;
    ctx.fillRect(0, 0, w, 120);

    // Crisp horizontal scanlines
    ctx.fillStyle = 'rgba(226, 232, 240, 0.04)';
    for (let sy = 6; sy < h; sy += 6) {
      ctx.fillRect(14, sy, w - 28, 2);
    }

    // Outer chamfered bezel frame
    drawChamferPath(ctx, 8, 8, w - 16, h - 16, 18);
    ctx.strokeStyle = `rgba(${tintRgb}, 0.55)`;
    ctx.lineWidth = 3;
    ctx.stroke();

    // Inner recessed hairline frame
    drawChamferPath(ctx, 16, 16, w - 32, h - 32, 13);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // High-contrast corner registration ticks
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    // Top-left & Top-right micro rails
    ctx.moveTo(26, 8);
    ctx.lineTo(94, 8);
    ctx.moveTo(w - 94, 8);
    ctx.lineTo(w - 26, 8);
    // Bottom-left & Bottom-right micro rails
    ctx.moveTo(26, h - 8);
    ctx.lineTo(94, h - 8);
    ctx.moveTo(w - 94, h - 8);
    ctx.lineTo(w - 26, h - 8);
    ctx.stroke();
  };

  const drawFramedBar = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    ratio: number,
    fillColor: string,
    highlightColor: string,
    divisions: number,
    emptyWarning = false,
  ) => {
    const r = THREE.MathUtils.clamp(ratio, 0, 1);

    // Recessed trough
    ctx.fillStyle = emptyWarning
      ? 'rgba(127, 29, 29, 0.35)'
      : 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(x, y, w, h);

    // Active luminous bar
    if (r > 0.004) {
      const innerPad = 3;
      const fillW = Math.max(4, (w - innerPad * 2) * r);
      const innerH = h - innerPad * 2;
      ctx.fillStyle = fillColor;
      ctx.fillRect(x + innerPad, y + innerPad, fillW, innerH);

      // Top backlit highlight strip (NMS-inspired crisp glow line)
      ctx.fillStyle = highlightColor;
      ctx.fillRect(x + innerPad, y + innerPad, fillW, Math.max(3, innerH * 0.24));
    }

    // Subtle division ticks carved across the trough
    if (divisions > 1) {
      ctx.fillStyle = 'rgba(5, 10, 18, 0.82)';
      for (let i = 1; i < divisions; i++) {
        const tx = Math.round(x + (w * i) / divisions);
        ctx.fillRect(tx - 1.5, y + 2, 3, h - 4);
      }
    }

    // Outer frame stroke
    ctx.strokeStyle = emptyWarning
      ? 'rgba(248, 113, 113, 0.85)'
      : 'rgba(203, 213, 225, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
  };

  const drawSkewBadge = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    skew: number,
    fill: string,
    stroke: string,
  ) => {
    ctx.beginPath();
    ctx.moveTo(x + skew, y);
    ctx.lineTo(x + w + skew, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  };

  const drawSpeedConsole = (
    speed: number,
    isBoosting: boolean,
    inSpace: boolean,
    fuelRatio: number,
  ) => {
    const ctx = speedScreen.ctx;
    if (!ctx) return;
    const w = MFD_LOGICAL_W;
    const clampedFuel = THREE.MathUtils.clamp(fuelRatio, 0, 1);
    const fuelPct = Math.round(clampedFuel * 100);
    const fuelEmpty = fuelPct <= 0;
    const fuelLow = !fuelEmpty && fuelPct < 25;

    const accent = isBoosting ? '#fbbf24' : '#38bdf8';
    const accentRgb = isBoosting ? '251, 191, 36' : '56, 189, 248';
    drawPanelBase(ctx, accent, accentRgb);

    // Header strip
    ctx.fillStyle = `rgba(${accentRgb}, 0.14)`;
    ctx.fillRect(20, 22, w - 40, 52);

    // Skewed >>> thrust badge (inspired by reference image left chevron box)
    drawSkewBadge(
      ctx,
      30,
      31,
      58,
      34,
      8,
      isBoosting ? 'rgba(251, 191, 36, 0.32)' : `rgba(${accentRgb}, 0.22)`,
      accent,
    );
    ctx.fillStyle = isBoosting ? '#fef3c7' : '#e0f2fe';
    ctx.font = 'bold 24px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('>>>', 63, 49);

    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = accent;
    ctx.font = 'bold 27px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('VELOCIDADE', 106, 58);

    // Right status pill inside header strip
    const tagText = isBoosting ? 'TURBO' : fuelEmpty ? 'NO TURBO' : 'CRUZ';
    const tagColor = isBoosting
      ? '#fde68a'
      : fuelEmpty
        ? '#fca5a5'
        : '#bae6fd';
    const tagFill = isBoosting
      ? 'rgba(217, 119, 6, 0.38)'
      : fuelEmpty
        ? 'rgba(185, 28, 28, 0.42)'
        : 'rgba(14, 116, 144, 0.32)';
    const tagStroke = isBoosting ? '#fbbf24' : fuelEmpty ? '#f87171' : '#38bdf8';
    drawSkewBadge(ctx, w - 166, 31, 128, 34, 6, tagFill, tagStroke);
    ctx.fillStyle = tagColor;
    ctx.font = 'bold 21px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tagText, w - 99, 49);
    ctx.textBaseline = 'alphabetic';

    // Divider line
    ctx.fillStyle = `rgba(${accentRgb}, 0.32)`;
    ctx.fillRect(28, 84, w - 56, 2);

    // Primary readout zone (reference style: big bold right-aligned numeric readout + subtle left context)
    const maxCap = inSpace ? (isBoosting ? 400 : 300) : 100;
    ctx.fillStyle = 'rgba(148, 163, 184, 0.78)';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(inSpace ? 'ESPAÇO' : 'ATMOS', 32, 134);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.58)';
    ctx.font = 'bold 19px monospace';
    ctx.fillText(`LIM ${maxCap}`, 32, 162);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 104px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(Math.max(0, Math.round(speed))), w - 104, 180);

    ctx.fillStyle = accent;
    ctx.font = 'bold 31px monospace';
    ctx.fillText('m/s', w - 30, 178);

    // Speed gauge bar
    const speedRatio = THREE.MathUtils.clamp(speed / maxCap, 0, 1);
    drawFramedBar(
      ctx,
      30,
      198,
      w - 60,
      30,
      speedRatio,
      isBoosting ? '#f59e0b' : '#0ea5e9',
      isBoosting ? '#fef3c7' : '#bae6fd',
      4,
      false,
    );

    // Middle divider separating Speed module and Turbo Fuel module
    ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.fillRect(28, 248, w - 56, 2);
    ctx.fillStyle = accent;
    ctx.fillRect(28, 247, 26, 4);
    ctx.fillRect(w - 54, 247, 26, 4);

    // Turbo Fuel Module
    const fuelColor = fuelEmpty
      ? '#ef4444'
      : fuelLow
        ? '#f97316'
        : isBoosting
          ? '#fbbf24'
          : '#eab308';
    const fuelHighlight = fuelEmpty
      ? '#fca5a5'
      : fuelLow
        ? '#fed7aa'
        : '#fef08a';
    const fuelLabelColor = fuelEmpty
      ? '#fca5a5'
      : fuelLow
        ? '#fdba74'
        : '#fde68a';

    // Crisp vector bolt icon (avoids inconsistent emoji rendering across browsers)
    ctx.fillStyle = fuelLabelColor;
    ctx.beginPath();
    ctx.moveTo(42, 265);
    ctx.lineTo(31, 281);
    ctx.lineTo(39, 281);
    ctx.lineTo(36, 294);
    ctx.lineTo(49, 276);
    ctx.lineTo(41, 276);
    ctx.closePath();
    ctx.fill();

    ctx.font = 'bold 26px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('COMBUST. TURBO', 58, 288);

    ctx.textAlign = 'right';
    ctx.fillStyle = fuelEmpty ? '#f87171' : '#f8fafc';
    ctx.font = 'bold 28px monospace';
    ctx.fillText(fuelEmpty ? 'VAZIO' : `${fuelPct}%`, w - 30, 288);

    drawFramedBar(
      ctx,
      30,
      304,
      w - 60,
      40,
      clampedFuel,
      fuelColor,
      fuelHighlight,
      5,
      fuelEmpty,
    );

    speedScreen.tex.needsUpdate = true;
  };

  const drawAltConsole = (
    altitude: number,
    inSpace: boolean,
    hullRatio: number,
    altitudeActive = true,
  ) => {
    const ctx = altScreen.ctx;
    if (!ctx) return;
    const w = MFD_LOGICAL_W;
    const clampedHull = THREE.MathUtils.clamp(hullRatio, 0, 1);
    const hullPct = Math.round(clampedHull * 100);
    const hullCrit = hullPct < 35;
    const hullWarn = !hullCrit && hullPct < 65;

    const accent = !altitudeActive
      ? '#64748b'
      : inSpace
        ? '#a78bfa'
        : '#34d399';
    const accentRgb = !altitudeActive
      ? '100, 116, 139'
      : inSpace
        ? '167, 139, 250'
        : '52, 211, 153';
    drawPanelBase(ctx, accent, accentRgb);

    // Header strip
    ctx.fillStyle = `rgba(${accentRgb}, 0.14)`;
    ctx.fillRect(20, 22, w - 40, 52);

    // Small skewed altitude marker badge
    drawSkewBadge(
      ctx,
      30,
      31,
      52,
      34,
      8,
      `rgba(${accentRgb}, 0.22)`,
      accent,
    );
    ctx.strokeStyle = !altitudeActive
      ? '#cbd5e1'
      : inSpace
        ? '#ede9fe'
        : '#d1fae5';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(46, 54);
    ctx.lineTo(60, 39);
    ctx.lineTo(74, 54);
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.font = 'bold 27px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('ALTITUDE', 100, 58);

    // Right regime tag
    drawSkewBadge(
      ctx,
      w - 156,
      31,
      118,
      34,
      6,
      !altitudeActive
        ? 'rgba(51, 65, 85, 0.55)'
        : inSpace
          ? 'rgba(109, 40, 217, 0.34)'
          : 'rgba(5, 150, 105, 0.30)',
      accent,
    );
    ctx.fillStyle = !altitudeActive
      ? '#94a3b8'
      : inSpace
        ? '#ddd6fe'
        : '#a7f3d0';
    ctx.font = 'bold 21px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(!altitudeActive ? 'OFF' : inSpace ? 'LUA' : 'ATMOS', w - 94, 49);
    ctx.textBaseline = 'alphabetic';

    // Divider line
    ctx.fillStyle = `rgba(${accentRgb}, 0.32)`;
    ctx.fillRect(28, 84, w - 56, 2);

    // Primary readout zone
    const roundedAlt = Math.max(0, Math.round(altitude));
    const altText = !altitudeActive
      ? '---'
      : roundedAlt >= 10000
        ? `${(roundedAlt / 1000).toFixed(1)}k`
        : String(roundedAlt);

    ctx.fillStyle = 'rgba(148, 163, 184, 0.78)';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(
      !altitudeActive
        ? 'FORA'
        : roundedAlt <= 4
          ? 'POUSO'
          : roundedAlt < 45
            ? 'BAIXA'
            : 'SOLO',
      32,
      134,
    );
    ctx.fillStyle = 'rgba(148, 163, 184, 0.58)';
    ctx.font = 'bold 19px monospace';
    ctx.fillText(
      !altitudeActive ? 'ATMOSF.' : inSpace ? 'SUPERF.' : 'ATMOSF.',
      32,
      162,
    );

    ctx.fillStyle = altitudeActive ? '#f8fafc' : '#64748b';
    ctx.font = 'bold 104px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(altText, w - (altitudeActive ? 76 : 34), 180);

    if (altitudeActive) {
      ctx.fillStyle = accent;
      ctx.font = 'bold 34px monospace';
      ctx.fillText('m', w - 32, 178);
    }

    // Altitude gauge bar
    const altBarRatio = altitudeActive
      ? THREE.MathUtils.clamp(altitude / 220, 0, 1)
      : 0;
    drawFramedBar(
      ctx,
      30,
      198,
      w - 60,
      30,
      altBarRatio,
      !altitudeActive ? '#475569' : inSpace ? '#8b5cf6' : '#10b981',
      !altitudeActive ? '#94a3b8' : inSpace ? '#ddd6fe' : '#a7f3d0',
      4,
      false,
    );

    // Middle divider separating Altitude module and Ship Condition module
    ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.fillRect(28, 248, w - 56, 2);
    ctx.fillStyle = hullCrit ? '#f87171' : hullWarn ? '#fbbf24' : '#34d399';
    ctx.fillRect(28, 247, 26, 4);
    ctx.fillRect(w - 54, 247, 26, 4);

    // Ship Condition / Hull Module (matches SHIELD module layout in reference cockpit)
    const hullColor = hullCrit ? '#ef4444' : hullWarn ? '#f59e0b' : '#10b981';
    const hullHighlight = hullCrit
      ? '#fca5a5'
      : hullWarn
        ? '#fde68a'
        : '#a7f3d0';
    const hullLabelColor = hullCrit
      ? '#fca5a5'
      : hullWarn
        ? '#fde68a'
        : '#6ee7b7';
    const hullStatus = hullCrit
      ? `CRÍT ${hullPct}%`
      : hullWarn
        ? `DANO ${hullPct}%`
        : `${hullPct}% OK`;

    // Crisp vector shield icon matching the turbo bolt module
    ctx.strokeStyle = hullLabelColor;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(40, 267);
    ctx.lineTo(50, 271);
    ctx.lineTo(48, 284);
    ctx.lineTo(40, 292);
    ctx.lineTo(32, 284);
    ctx.lineTo(30, 271);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = hullLabelColor;
    ctx.font = 'bold 26px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('CONDIÇÃO NAVE', 58, 288);

    ctx.textAlign = 'right';
    ctx.fillStyle = hullCrit ? '#f87171' : hullWarn ? '#fbbf24' : '#f8fafc';
    ctx.font = 'bold 27px monospace';
    ctx.fillText(hullStatus, w - 30, 288);

    drawFramedBar(
      ctx,
      30,
      304,
      w - 60,
      40,
      clampedHull,
      hullColor,
      hullHighlight,
      5,
      hullCrit,
    );

    altScreen.tex.needsUpdate = true;
  };

  const drawHudCombiner = (
    speed: number,
    altitude: number,
    headingDeg: number,
    pitchRad: number,
    rollRad: number,
    altitudeActive = true,
  ) => {
    const ctx = hudCtx;
    if (!ctx) return;
    const w = MFD_LOGICAL_W;
    const h = MFD_LOGICAL_H;
    const cx = w * 0.5;
    const cy = h * 0.52;

    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = '#4ade80';
    ctx.fillStyle = '#86efac';
    ctx.lineWidth = 4.5;

    // Heading tape at top of HUD glass
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(Math.round(headingDeg)).padStart(3, '0'), cx, 46);
    ctx.beginPath();
    ctx.moveTo(cx - 112, 60);
    ctx.lineTo(cx + 112, 60);
    for (let dx = -96; dx <= 96; dx += 32) {
      ctx.moveTo(cx + dx, 52);
      ctx.lineTo(cx + dx, 68);
    }
    ctx.stroke();

    // Left Speed Box & Right Altitude Box
    ctx.font = 'bold 32px monospace';
    ctx.textAlign = 'center';
    ctx.strokeRect(20, cy - 26, 98, 48);
    ctx.fillText(String(Math.round(speed)), 69, cy + 9);

    ctx.strokeRect(w - 118, cy - 26, 98, 48);
    ctx.fillText(altitudeActive ? String(Math.round(altitude)) : '---', w - 69, cy + 9);

    // Center Boresight Watermark Reticle (- v -)
    ctx.beginPath();
    ctx.moveTo(cx - 32, cy);
    ctx.lineTo(cx - 12, cy);
    ctx.lineTo(cx, cy + 12);
    ctx.lineTo(cx + 12, cy);
    ctx.lineTo(cx + 32, cy);
    ctx.stroke();

    // Pitch Ladder rotated by roll inside central HUD zone
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-rollRad);
    const pShift = THREE.MathUtils.clamp(pitchRad * 116, -68, 68);
    ctx.beginPath();
    // Horizon bar
    ctx.moveTo(-66, pShift);
    ctx.lineTo(-20, pShift);
    ctx.moveTo(20, pShift);
    ctx.lineTo(66, pShift);
    // +10 deg / -10 deg pitch bars
    ctx.moveTo(-46, pShift - 46);
    ctx.lineTo(-20, pShift - 46);
    ctx.moveTo(20, pShift - 46);
    ctx.lineTo(46, pShift - 46);
    ctx.moveTo(-46, pShift + 46);
    ctx.lineTo(-20, pShift + 46);
    ctx.moveTo(20, pShift + 46);
    ctx.lineTo(46, pShift + 46);
    ctx.stroke();
    ctx.restore();

    hudTex.needsUpdate = true;
  };

  drawSpeedConsole(0, false, false, 1);
  drawAltConsole(0, false, 1, true);
  drawHudCombiner(0, 0, 0, 0, 0, true);

  const canopyMat = trackMat(
    isMobileOrSoftware
      ? new THREE.MeshLambertMaterial({
          color: 0x2c568a,
          emissive: 0x0a1c36,
          emissiveIntensity: 0.4,
          transparent: true,
          opacity: 0.38,
          depthWrite: false,
        })
      : new THREE.MeshStandardMaterial({
          color: 0x20406a,
          emissive: 0x071327,
          emissiveIntensity: 0.3,
          metalness: 0.16,
          roughness: 0.08,
          envMapIntensity: 1.55,
          transparent: true,
          opacity: 0.38,
          depthWrite: false,
        }),
  );

  const nozzleInnerMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
    }),
  );

  const flameMaterial = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const outerPlumeUniforms = {
    uTime: { value: 0 },
    uPower: { value: 0.25 },
    uColorCore: { value: new THREE.Color(0x38bdf8) },
    uColorEdge: { value: new THREE.Color(0x8b5cf6) },
  };
  const outerPlumeMaterial = trackMat(
    new THREE.ShaderMaterial({
      uniforms: outerPlumeUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 mvPos = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            mvPos = instanceMatrix * mvPos;
          #endif
          gl_Position = projectionMatrix * modelViewMatrix * mvPos;
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uTime;
        uniform float uPower;
        uniform vec3 uColorCore;
        uniform vec3 uColorEdge;

        void main() {
          float axial = 1.0 - vUv.y;
          float machWave = 0.78 + 0.22 * sin(vUv.y * 22.0 - uTime * 42.0);
          float swirl = 0.88 + 0.12 * sin(vUv.x * 18.8495 + uTime * 16.0);
          float fade = pow(clamp(axial, 0.0, 1.0), 1.35);
          vec3 col = mix(uColorEdge, uColorCore, smoothstep(0.15, 0.85, axial));
          float alpha = fade * machWave * swirl * clamp(0.28 + uPower * 0.72, 0.0, 1.0);
          gl_FragColor = vec4(col * (1.0 + uPower * 0.6), alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const machRingMaterial = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const reentryUniforms = {
    uTime: { value: 0 },
    uIntensity: { value: 0 },
  };
  const reentryMaterial = trackMat(
    new THREE.ShaderMaterial({
      uniforms: reentryUniforms,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        uniform float uTime;
        uniform float uIntensity;

        void main() {
          float head = 1.0 - vUv.y;
          float flow = sin(vUv.y * 28.0 - uTime * 28.0 + sin(vUv.x * 12.566) * 1.4) * 0.5 + 0.5;
          float streaks = sin(vUv.x * 37.699 + uTime * 7.0) * 0.5 + 0.5;
          float rim = 1.0 - abs(dot(normalize(vNormalView), normalize(vViewDir)));
          float rimBoost = 0.45 + pow(clamp(rim, 0.0, 1.0), 1.4) * 0.95;

          float mask = smoothstep(0.0, 0.62, head) * (0.65 + 0.35 * flow) * (0.7 + 0.3 * streaks);

          vec3 whiteHot = vec3(1.0, 0.94, 0.82);
          vec3 solarOrange = vec3(1.0, 0.45, 0.08);
          vec3 ionizedViolet = vec3(0.72, 0.25, 0.95);

          vec3 col = mix(ionizedViolet, solarOrange, smoothstep(0.15, 0.65, head));
          col = mix(col, whiteHot, smoothstep(0.68, 0.98, head));

          float alpha = mask * rimBoost * uIntensity * 0.92;
          gl_FragColor = vec4(col * (1.25 + uIntensity * 0.55), clamp(alpha, 0.0, 0.95));
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  // 1. Static ship geometry buckets merged across fuselage/cockpit/exterior (<=10 draw calls total!)
  const COLOR_WHITE = 0xffffff;
  const COLOR_GOLD = 0xd6a64c;
  const COLOR_ENGINE_METAL = 0x5c5750;
  const COLOR_DARK_TRIM = 0x1a2029;
  const COLOR_CRIMSON = 0xc94732;
  const COLOR_SEAT_TAN = 0xb76835;
  const COLOR_PILOT_WHITE = 0xf1f5f9;
  const COLOR_PILOT_GRAY = 0x525d6d;
  const COLOR_PILOT_BLACK = 0x171b22;
  const COLOR_PILOT_SKIN = 0xd9a27e;

  const shipPaintedParts: ColoredGeoPart[] = [
    {
      geo: buildLoftedFuselageGeometry(0, 1, segHullRings, segHull, 0, true),
      color: COLOR_WHITE,
      atlasRegion: 'hull',
    },
  ];
  const shipBrightMetalParts: ColoredGeoPart[] = [];
  const shipDarkTrimParts: ColoredGeoPart[] = [];

  // 2. Cockpit-visible static geometry buckets (flush surface-inlaid gold trim matching Solaris design)
  const hullGoldGeos: THREE.BufferGeometry[] = [
    // Flush gold nose cone cap
    buildLoftedFuselageGeometry(0, 0.062, segNoseRings, segNose, 0.008, false),
    // Nose M-arch seam framing the front of the crimson stripes (100% flush on hull surface)
    buildHullSurfaceTube(
      [
        [0.215, -Math.PI * 0.49],
        [0.185, -Math.PI * 0.36],
        [0.145, -Math.PI * 0.20],
        [0.158, -Math.PI * 0.08],
        [0.165, 0],
        [0.158, Math.PI * 0.08],
        [0.145, Math.PI * 0.20],
        [0.185, Math.PI * 0.36],
        [0.215, Math.PI * 0.49],
      ],
      0.016,
      0.002,
      segTube(28),
      segTubeRad,
    ),
    // Foredeck chevron collar behind the crimson stripes, ahead of sensor ports (100% flush on hull)
    buildHullSurfaceTube(
      [
        [0.405, -Math.PI * 0.49],
        [0.390, -Math.PI * 0.34],
        [0.372, -Math.PI * 0.18],
        [0.362, 0],
        [0.372, Math.PI * 0.18],
        [0.390, Math.PI * 0.34],
        [0.405, Math.PI * 0.49],
      ],
      0.017,
      0.002,
      segTube(26),
      segTubeRad,
    ),
    // Flush canopy coaming ring sampled directly along cockpit opening rim
    buildCockpitCoamingCurve(segTube(36), Math.max(5, segTubeRad)),
    // Forward & aft canopy arch ribs hugging exact canopy ellipsoid surface
    buildCanopyEllipsoidRib(-0.62, 0.013, 0.002, segTube(18), segTubeRad),
    buildCanopyEllipsoidRib(0.58, 0.015, 0.002, segTube(18), segTubeRad),
  ];

  // Flush nose deck sensor ports placed directly on hull surface
  const sensorPortL = hullSurfacePointAt(0.352, -Math.PI * 0.11, 0.004);
  const sensorPortR = hullSurfacePointAt(0.352, Math.PI * 0.11, 0.004);

  const hullDarkGeos: THREE.BufferGeometry[] = [
    makeCyl(0.044, 0.052, 0.025, 10, sensorPortL.x, sensorPortL.y, sensorPortL.z, 0.14, 0, 0.22),
    makeCyl(0.044, 0.052, 0.025, 10, sensorPortR.x, sensorPortR.y, sensorPortR.z, 0.14, 0, -0.22),
    makeBox(0.70, 0.03, 1.12, 0, -0.125, -0.44),
    makeBox(0.68, 0.44, 0.06, 0, 0.11, 0.14),
    makeBox(0.13, 0.24, 0.80, -0.30, 0.01, -0.44),
    makeBox(0.13, 0.24, 0.80, 0.30, 0.01, -0.44),
    makeBox(0.08, 0.045, 0.14, -0.28, 0.15, -0.52),
    makeBox(0.045, 0.04, 0.075, -0.28, 0.185, -0.53, -0.25),
    makeBox(0.62, 0.24, 0.18, 0, 0.04, -0.77, -0.10),
    makeBox(0.18, 0.030, 0.10, -0.20, 0.405, -0.730, 0.10, 0, 0.50),
    makeBox(0.18, 0.030, 0.10, 0.20, 0.405, -0.730, 0.10, 0, -0.50),
    makeBox(0.016, 0.145, 0.026, -0.120, 0.535, -0.710),
    makeBox(0.016, 0.145, 0.026, 0.120, 0.535, -0.710),
    makeCyl(0.038, 0.056, 0.05, 10, 0, -0.085, -0.49),
    makeBox(0.42, 0.06, 0.42, 0, -0.075, -0.16),
    makeBox(0.39, 0.44, 0.065, 0, 0.16, 0.04, -0.20),
    makeBox(0.06, 0.26, 0.20, -0.205, 0.08, -0.09, -0.14),
    makeBox(0.06, 0.26, 0.20, 0.205, 0.08, -0.09, -0.14),
  ];

  const hullMetalGeos: THREE.BufferGeometry[] = [
    makeCyl(0.022, 0.022, 0.03, 8, sensorPortL.x, sensorPortL.y + 0.002, sensorPortL.z, 0.14, 0, 0.22),
    makeCyl(0.022, 0.022, 0.03, 8, sensorPortR.x, sensorPortR.y + 0.002, sensorPortR.z, 0.14, 0, -0.22),
  ];

  // Cockpit-only UI/controls (hidden in chase/orbit views for zero draw calls outside cockpit!)
  const cockpitOnlyGroup = new THREE.Group();
  cockpitOnlyGroup.visible = false;
  group.add(cockpitOnlyGroup);

  const cockpitAccentParts: THREE.BufferGeometry[] = [
    makeBox(0.026, 0.008, 0.38, -0.29, 0.136, -0.34),
    makeBox(0.026, 0.008, 0.38, 0.29, 0.136, -0.34),
  ];
  cockpitOnlyGroup.add(
    new THREE.Mesh(
      trackGeo(mergeStaticGeometries(cockpitAccentParts)),
      cockpitAccentMat,
    ),
  );

  // Transparent Green HUD Combiner Glass + Emissive Green Symbology Projection
  const hudGlassGeo = trackGeo(new THREE.PlaneGeometry(0.228, 0.150));
  const hudGlassMesh = new THREE.Mesh(hudGlassGeo, hudGlassTintMat);
  hudGlassMesh.position.set(0, 0.540, -0.710);
  hudGlassMesh.renderOrder = 3;
  cockpitOnlyGroup.add(hudGlassMesh);

  const hudSymbologyMesh = new THREE.Mesh(hudGlassGeo, hudSymbologyMat);
  hudSymbologyMesh.position.set(0, 0.540, -0.706);
  hudSymbologyMesh.renderOrder = 4;
  cockpitOnlyGroup.add(hudSymbologyMesh);

  // Left (Speed) & Right (Altitude) MFD Screens flanking an open central view
  const sideBodyGeo = new THREE.BoxGeometry(0.174, 0.130, 0.028);
  const sideBezelGeo = new THREE.BoxGeometry(0.180, 0.136, 0.012);
  const sideScreenGeo = trackGeo(new THREE.PlaneGeometry(0.164, 0.120));

  const addMfdPanel = (
    xPos: number,
    yPos: number,
    zPos: number,
    yawAngle: number,
    bodyG: THREE.BufferGeometry,
    bezelG: THREE.BufferGeometry,
    screenG: THREE.BufferGeometry,
    screenMat: THREE.Material,
  ) => {
    const euler = new THREE.Euler(-0.24, yawAngle, 0, 'YXZ');
    const q = new THREE.Quaternion().setFromEuler(euler);
    const pos = new THREE.Vector3(xPos, yPos, zPos);

    const hG = bodyG.clone();
    hG.applyQuaternion(q);
    hG.translate(pos.x, pos.y, pos.z);
    hullDarkGeos.push(hG);

    const bG = bezelG.clone();
    bG.translate(0, 0, 0.01);
    bG.applyQuaternion(q);
    bG.translate(pos.x, pos.y, pos.z);
    hullGoldGeos.push(bG);

    const screen = new THREE.Mesh(screenG, screenMat);
    const offset = new THREE.Vector3(0, 0, 0.017).applyQuaternion(q);
    screen.position.copy(pos).add(offset);
    screen.quaternion.copy(q);
    cockpitOnlyGroup.add(screen);
  };

  addMfdPanel(-0.214, 0.304, -0.648, 0.22, sideBodyGeo, sideBezelGeo, sideScreenGeo, speedScreen.mat);
  addMfdPanel(0.214, 0.304, -0.648, -0.22, sideBodyGeo, sideBezelGeo, sideScreenGeo, altScreen.mat);

  sideBodyGeo.dispose();
  sideBezelGeo.dispose();

  for (let i = 0; i < hullGoldGeos.length; i++) {
    shipBrightMetalParts.push({ geo: hullGoldGeos[i], color: COLOR_GOLD });
  }
  for (let i = 0; i < hullDarkGeos.length; i++) {
    shipDarkTrimParts.push({ geo: hullDarkGeos[i], color: COLOR_DARK_TRIM });
  }
  for (let i = 0; i < hullMetalGeos.length; i++) {
    shipBrightMetalParts.push({ geo: hullMetalGeos[i], color: COLOR_ENGINE_METAL });
  }

  // Low Ergonomic Center Flight Stick (Manche) merged into 1 cockpit-only mesh
  const stickPivot = new THREE.Group();
  stickPivot.position.set(0, -0.06, -0.49);
  cockpitOnlyGroup.add(stickPivot);

  const stickGeo = trackGeo(
    mergeColoredGeometries([
      { geo: makeCyl(0.022, 0.018, 0.105, 8, 0, 0.175, 0.008, 0.14), color: COLOR_DARK_TRIM },
      { geo: makeBox(0.048, 0.028, 0.042, 0, 0.23, 0.006), color: COLOR_DARK_TRIM },
      { geo: makeCyl(0.014, 0.017, 0.125, 8, 0, 0.062, 0), color: COLOR_ENGINE_METAL },
      { geo: makeCyl(0.021, 0.021, 0.016, 8, 0, 0.122, 0), color: COLOR_GOLD },
      { geo: makeBox(0.014, 0.016, 0.016, 0, 0.234, 0.026), color: COLOR_CRIMSON },
    ]),
  );
  stickPivot.add(new THREE.Mesh(stickGeo, darkTrimMat));

  // Seat cushions & harness straps merged directly into shipPaintedParts
  shipPaintedParts.push(
    { geo: makeBox(0.32, 0.055, 0.35, 0, -0.04, -0.17), color: COLOR_SEAT_TAN, atlasRegion: 'white' },
    { geo: makeBox(0.30, 0.36, 0.06, 0, 0.16, 0.005, -0.20), color: COLOR_SEAT_TAN, atlasRegion: 'white' },
    { geo: makeBox(0.22, 0.13, 0.065, 0, 0.39, 0.065, -0.12), color: COLOR_SEAT_TAN, atlasRegion: 'white' },
    { geo: makeBox(0.04, 0.32, 0.025, -0.085, 0.18, -0.025, -0.20), color: COLOR_CRIMSON, atlasRegion: 'white' },
    { geo: makeBox(0.04, 0.32, 0.025, 0.085, 0.18, -0.025, -0.20), color: COLOR_CRIMSON, atlasRegion: 'white' },
  );

  // Seated 1.66 u Astronaut Pilot inside Cockpit:
  // - seatedLegsGroup visible only in Cockpit View when pilotSeated === true
  // - seatedUpperGroup contains 1 merged full-pilot mesh + visor, visible in exterior views when pilotSeated === true
  const seatedLegsGroup = new THREE.Group();
  group.add(seatedLegsGroup);

  const seatedUpperGroup = new THREE.Group();
  group.add(seatedUpperGroup);

  const makePilotLegParts = (): ColoredGeoPart[] => [
    { geo: makeCyl(0.078, 0.066, 0.36, segPilot, -0.115, 0.045, -0.34, Math.PI * 0.42, 0.08, 0), color: COLOR_PILOT_WHITE },
    { geo: makeCyl(0.078, 0.066, 0.36, segPilot, 0.115, 0.045, -0.34, Math.PI * 0.42, -0.08, 0), color: COLOR_PILOT_WHITE },
    { geo: makeCyl(0.064, 0.058, 0.28, segPilot, -0.13, -0.025, -0.60, -0.28, 0, 0), color: COLOR_PILOT_WHITE },
    { geo: makeCyl(0.064, 0.058, 0.28, segPilot, 0.13, -0.025, -0.60, -0.28, 0, 0), color: COLOR_PILOT_WHITE },
    { geo: makeBox(0.095, 0.085, 0.11, -0.125, 0.09, -0.52, -0.28), color: COLOR_PILOT_GRAY },
    { geo: makeBox(0.095, 0.085, 0.11, 0.125, 0.09, -0.52, -0.28), color: COLOR_PILOT_GRAY },
  ];

  const seatedLegsGeo = trackGeo(mergeColoredGeometries(makePilotLegParts()));
  seatedLegsGroup.add(new THREE.Mesh(seatedLegsGeo, pilotSuitMat));

  const pilotExteriorGeo = trackGeo(
    mergeColoredGeometries([
      ...makePilotLegParts(),
      { geo: makeBox(0.31, 0.12, 0.20, 0, 0.015, -0.15, -0.18), color: COLOR_PILOT_WHITE },
      { geo: makeBox(0.35, 0.42, 0.22, 0, 0.26, -0.08, -0.18), color: COLOR_PILOT_WHITE },
      { geo: makeBox(0.30, 0.22, 0.06, 0, 0.31, -0.19, -0.18), color: COLOR_PILOT_WHITE },
      { geo: makeCyl(0.052, 0.046, 0.24, segPilot, -0.22, 0.32, -0.16, 0.62, 0, -0.12), color: COLOR_PILOT_WHITE },
      { geo: makeCyl(0.046, 0.040, 0.24, segPilot, -0.25, 0.20, -0.36, 1.38, -0.12, 0), color: COLOR_PILOT_WHITE },
      { geo: makeCyl(0.052, 0.046, 0.24, segPilot, 0.22, 0.32, -0.16, 0.65, 0, 0.16), color: COLOR_PILOT_WHITE },
      { geo: makeCyl(0.046, 0.040, 0.24, segPilot, 0.11, 0.21, -0.39, 1.42, 0.48, 0), color: COLOR_PILOT_WHITE },
      { geo: makeSeatedHelmetWhiteGeo(segHelmet), color: COLOR_PILOT_WHITE },
      { geo: makeBox(0.14, 0.11, 0.025, 0, 0.32, -0.22, -0.18), color: COLOR_PILOT_GRAY },
      { geo: makeCyl(0.128, 0.14, 0.05, segHelmet, 0, 0.49, -0.04, -0.18), color: COLOR_PILOT_GRAY },
      { geo: makeBox(0.20, 0.024, 0.055, 0, 0.70, -0.13), color: COLOR_PILOT_GRAY },
      { geo: makeBox(0.34, 0.07, 0.22, 0, 0.055, -0.14, -0.18), color: COLOR_PILOT_BLACK },
      { geo: makeBox(0.07, 0.085, 0.075, -0.27, 0.195, -0.50), color: COLOR_PILOT_BLACK },
      { geo: makeBox(0.07, 0.085, 0.075, 0.01, 0.23, -0.54), color: COLOR_PILOT_BLACK },
      { geo: makeBox(0.11, 0.13, 0.10, 0, 0.625, -0.055), color: COLOR_PILOT_SKIN },
    ]),
  );
  seatedUpperGroup.add(new THREE.Mesh(pilotExteriorGeo, pilotSuitMat));

  const seatVisorGeo = trackGeo(
    new THREE.SphereGeometry(
      0.138,
      segHelmet,
      isMobileOrSoftware ? 7 : 10,
      Math.PI * 1.14,
      Math.PI * 0.72,
      Math.PI * 0.24,
      Math.PI * 0.44,
    ),
  );
  seatVisorGeo.scale(0.95, 1.04, 1.06);
  seatVisorGeo.translate(0, 0.632, -0.042);
  const seatVisor = new THREE.Mesh(seatVisorGeo, pilotVisorMat);
  seatVisor.renderOrder = 2;
  seatedUpperGroup.add(seatVisor);

  // Sculpted Bubble Canopy Dome seated onto cockpit opening (apex y = +0.92 -> ample clearance above seated helmet crown ~+0.79!)
  const canopyGeo = trackGeo(
    new THREE.SphereGeometry(1.0, segCanopyW, segCanopyH, 0, Math.PI * 2, 0, Math.PI * 0.54),
  );
  canopyGeo.scale(0.495, 0.52, 0.90);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 0.40, -0.39);
  canopy.renderOrder = 2;
  group.add(canopy);

  // 3. Exterior dynamic parts (hidden in cockpit camera) + collider bounds
  const exteriorPartsGroup = new THREE.Group();
  group.add(exteriorPartsGroup);

  const colliders: ShipColliderBox[] = [];
  const measureGroupBox = (
    id: string,
    geos: THREE.BufferGeometry[],
    extraObjects: THREE.Object3D[] = [],
    pad = 0.15,
    requiresGear = false,
  ): ShipColliderBox => {
    const tmpGroup = new THREE.Group();
    for (let i = 0; i < geos.length; i++) {
      tmpGroup.add(new THREE.Mesh(geos[i], darkTrimMat));
    }
    tmpGroup.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(tmpGroup);
    for (let i = 0; i < extraObjects.length; i++) {
      extraObjects[i].updateMatrixWorld(true);
      const subBox = new THREE.Box3().setFromObject(extraObjects[i]);
      box.union(subBox);
    }
    box.expandByScalar(pad);
    return {
      id,
      min: box.min.clone(),
      max: box.max.clone(),
      requiresGear,
    };
  };

  const extIvoryGeos: THREE.BufferGeometry[] = [];
  const extGoldGeos: THREE.BufferGeometry[] = [];
  const extDarkGeos: THREE.BufferGeometry[] = [];
  const extMetalGeos: THREE.BufferGeometry[] = [];
  const extCrimsonGeos: THREE.BufferGeometry[] = [];
  const extNozzleInnerParts: THREE.BufferGeometry[] = [];

  // Aft Dorsal Spine Cowl + Swept Vertical Stabilizer Fin + Ventral Sensor Pod + Stripes + Flush Hull Collars
  const spineGeo = makeExtrudedSideShape(
    [
      [-0.48, -1.04],
      [0.48, -1.04],
      [0.54, -0.68],
      [0.46, 0.88],
      [0.32, 1.24],
      [-0.32, 1.24],
      [-0.46, 0.88],
      [-0.54, -0.68],
    ],
    1,
    0.20,
    0.05,
    0.05,
    bevelSegs,
  );
  spineGeo.translate(0, 0.50, 1.66);
  extIvoryGeos.push(spineGeo);

  // Swept dorsal vertical stabilizer fin for sharper hero silhouette (zero extra draw calls)
  const dorsalFinGeo = makeVerticalFinGeo(
    [
      [1.38, 0.50],
      [2.16, 1.18],
      [2.64, 1.18],
      [2.82, 0.52],
    ],
    0.088,
    0.012,
    isMobileOrSoftware ? 0 : 1,
  );
  extIvoryGeos.push(dorsalFinGeo);
  extCrimsonGeos.push(
    makeBox(0.098, 0.095, 0.48, 0, 1.11, 2.38),
  );
  extGoldGeos.push(
    makeBox(0.042, 0.98, 0.052, 0, 0.84, 1.77, 0.85),
  );

  // Aft dorsal radiator louver slats flanking the stabilizer fin
  for (const side of [-1, 1] as const) {
    extDarkGeos.push(
      makeBox(0.14, 0.035, 0.42, side * 0.28, 0.555, 1.62),
      makeBox(0.14, 0.035, 0.42, side * 0.28, 0.555, 2.16),
      // Nose lateral RCS thruster blisters
      makeBox(0.09, 0.09, 0.28, side * 0.58, -0.05, -1.62),
    );
    extGoldGeos.push(
      makeBox(0.098, 0.028, 0.14, side * 0.59, -0.05, -1.62),
    );
  }

  // Ventral chin sensor pod under forward hull (well clear of landing gear)
  extDarkGeos.push(
    makeBox(0.28, 0.095, 0.58, 0, -0.35, -1.92),
    makeCyl(0.048, 0.062, 0.12, segGearCyl, 0, -0.36, -2.23, Math.PI / 2),
  );
  extGoldGeos.push(
    makeCyl(0.052, 0.052, 0.026, segGearCyl, 0, -0.36, -2.26, Math.PI / 2),
  );

  const noseMeasureGeo = buildLoftedFuselageGeometry(0, 0.16, 8, 16, 0, false);
  const hullMeasureGeo = buildLoftedFuselageGeometry(0.16, 1, 18, 20, 0, true);
  colliders.push(measureGroupBox('nose', [noseMeasureGeo]));
  colliders.push(
    measureGroupBox('fuselage', [hullMeasureGeo, spineGeo, dorsalFinGeo], [canopy]),
  );
  noseMeasureGeo.dispose();
  hullMeasureGeo.dispose();

  extCrimsonGeos.push(
    makeBox(0.22, 0.018, 1.98, 0, 0.555, 1.75),
    makeBox(0.05, 0.018, 1.95, -0.19, 0.555, 1.75),
    makeBox(0.05, 0.018, 1.95, 0.19, 0.555, 1.75),
  );

  // Aft spine & tail hull collars hugging exact geometry
  extGoldGeos.push(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        hullSurfacePointAt(0.66, -Math.PI * 0.49, 0.002),
        new THREE.Vector3(-0.53, 0.39, 0.62),
        new THREE.Vector3(-0.42, 0.53, 0.66),
        new THREE.Vector3(0, 0.555, 0.68),
        new THREE.Vector3(0.42, 0.53, 0.66),
        new THREE.Vector3(0.53, 0.39, 0.62),
        hullSurfacePointAt(0.66, Math.PI * 0.49, 0.002),
      ]),
      segTube(18),
      0.016,
      segTubeRad,
      false,
    ),
    buildHullSurfaceTube(
      [
        [0.955, -Math.PI * 0.49],
        [0.955, -Math.PI * 0.25],
        [0.955, 0],
        [0.955, Math.PI * 0.25],
        [0.955, Math.PI * 0.49],
      ],
      0.018,
      0.003,
      segTube(18),
      segTubeRad,
    ),
  );

  // Symmetric Pods, Intakes, Wings, Canted Winglets, Beltline Rails & Under-Wing Laser Cannons
  const podPoints: Array<[number, number]> = [
    [-0.38, -1.18],
    [0.29, -0.92],
    [0.38, 0.99],
    [0.26, 1.22],
    [-0.29, 1.22],
    [-0.38, 0.99],
  ];
  const wingPoints: Array<[number, number]> = [
    [0.0, -0.54],
    [1.79, 0.22],
    [1.72, 0.83],
    [0.0, 0.64],
  ];

  for (const side of [-1, 1] as const) {
    const beltSamples: Array<[number, number]> = [];
    const beltCount = isMobileOrSoftware ? 7 : 12;
    for (let k = 0; k <= beltCount; k++) {
      beltSamples.push([
        THREE.MathUtils.lerp(0.215, 0.955, k / beltCount),
        side * Math.PI * 0.49,
      ]);
    }
    extGoldGeos.push(
      buildHullSurfaceTube(beltSamples, 0.016, 0.003, segTube(24), segTubeRad),
    );

    const pylonGeo = makeBox(0.58, 0.25, 1.15, side * 0.99, 0.03, 1.25);
    const podG = makeExtrudedSideShape(podPoints, side, 0.38, 0.075, 0.07, bevelSegs);
    podG.translate(side * 1.44, 0.22, 1.28);
    extIvoryGeos.push(pylonGeo, podG);

    const intakeGold1 = makeBox(0.73, 0.48, 0.22, side * 1.44, 0.03, 0.22, 0, side * -0.32);
    const intakeGold2 = makeBox(0.67, 0.095, 0.12, side * 1.44, 0.22, 2.46);
    const intakeDark = makeBox(0.57, 0.32, 0.25, side * 1.44, 0.03, 0.19, 0, side * -0.32);
    const intakeMetal = makeCyl(0.13, 0.145, 0.16, segPodNozzle, side * 1.44, 0.03, 0.14, Math.PI / 2, side * -0.32);
    extGoldGeos.push(intakeGold1, intakeGold2);
    extDarkGeos.push(intakeDark);
    extMetalGeos.push(intakeMetal);

    const podNozzleGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.08, -0.40),
        new THREE.Vector2(0.38, -0.32),
        new THREE.Vector2(0.41, 0.19),
        new THREE.Vector2(0.34, 0.54),
        new THREE.Vector2(0.26, 0.54),
        new THREE.Vector2(0.22, 0.32),
      ],
      segPodNozzle,
    );
    podNozzleGeo.rotateX(Math.PI / 2);
    podNozzleGeo.scale(0.62, 0.62, 0.72);
    podNozzleGeo.translate(side * 1.44, 0.03, 2.46);
    const podNozzleGlow = makeCyl(0.135, 0.135, 0.075, segPodNozzle, side * 1.44, 0.03, 2.78, Math.PI / 2);
    extMetalGeos.push(podNozzleGeo);
    extNozzleInnerParts.push(podNozzleGlow);

    colliders.push(
      measureGroupBox(side < 0 ? 'pod-left' : 'pod-right', [
        pylonGeo,
        podG,
        intakeGold1,
        intakeGold2,
        intakeDark,
        intakeMetal,
        podNozzleGeo,
        podNozzleGlow,
      ]),
    );

    const wingG = makeExtrudedSideShape(wingPoints, side, 0.12, 0.04, 0.04, bevelSegs);
    wingG.translate(side * 1.79, 0.055, 1.47);
    const wingTrim = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 1.79, -0.005, 0.91),
        new THREE.Vector3(side * 3.58, -0.005, 1.69),
        new THREE.Vector3(side * 3.52, -0.005, 2.30),
      ]),
      segTube(12),
      0.022,
      segTubeRad,
      false,
    );
    // Canted outer wingtip winglets with crimson tip stripe & gold leading trim
    const winglet = makeVerticalFinGeo(
      [
        [1.68, 0.0],
        [2.02, 0.56],
        [2.32, 0.54],
        [2.31, 0.0],
      ],
      0.068,
      0.01,
      0,
    );
    winglet.rotateZ(side * -0.24);
    winglet.translate(side * 3.50, 0.0, 0);
    const wingletTip = makeBox(0.082, 0.085, 0.34, side * 3.62, 0.50, 2.15, 0, 0, side * -0.24);
    const wingletLead = makeBox(0.042, 0.62, 0.046, side * 3.57, 0.28, 1.85, 0.54, 0, side * -0.24);

    extIvoryGeos.push(wingG, winglet);
    extGoldGeos.push(wingTrim, wingletLead);
    extCrimsonGeos.push(wingletTip);

    colliders.push(
      measureGroupBox(side < 0 ? 'wing-left' : 'wing-right', [
        wingG,
        wingTrim,
        winglet,
        wingletTip,
      ]),
    );

    const wx = side * 2.65;
    const cPylon = makeBox(0.12, 0.10, 0.70, wx, -0.08, 1.52);
    const cPod = makeBox(0.21, 0.15, 0.90, wx, -0.15, 1.45);
    const cFairing = makeCyl(0.076, 0.102, 0.22, segGearCyl, wx, -0.15, 0.90, Math.PI / 2);
    const cCollar = makeCyl(0.072, 0.072, 0.10, segGearCyl, wx, -0.15, 0.74, Math.PI / 2);
    const cStripe = makeBox(0.22, 0.042, 0.38, wx, -0.15, 1.52);
    const cBarrel = makeCyl(0.034, 0.044, 0.64, segGearCyl, wx, -0.15, 0.54, Math.PI / 2);
    const cEmitter = makeCyl(0.026, 0.026, 0.04, segGearCyl, wx, -0.15, 0.21, Math.PI / 2);
    extIvoryGeos.push(cPylon);
    extDarkGeos.push(cPod, cFairing);
    extGoldGeos.push(cCollar);
    extCrimsonGeos.push(cStripe);
    extMetalGeos.push(cBarrel);
    extNozzleInnerParts.push(cEmitter);

    colliders.push(
      measureGroupBox(side < 0 ? 'cannon-left' : 'cannon-right', [
        cPylon,
        cPod,
        cFairing,
        cCollar,
        cStripe,
        cBarrel,
        cEmitter,
      ]),
    );
  }

  // Main Engine Nozzle (LatheGeometry) + 4 vectoring shroud vanes
  const mainNozzleProfile = [
    new THREE.Vector2(0.08, -0.40),
    new THREE.Vector2(0.38, -0.32),
    new THREE.Vector2(0.41, 0.19),
    new THREE.Vector2(0.34, 0.54),
    new THREE.Vector2(0.26, 0.54),
    new THREE.Vector2(0.22, 0.32),
  ];
  const mainNozzleGeo = new THREE.LatheGeometry(mainNozzleProfile, segNozzle);
  mainNozzleGeo.rotateX(Math.PI / 2);
  mainNozzleGeo.translate(0, 0.06, 2.98);
  const mainNozzleGlow = makeCyl(0.22, 0.22, 0.09, segNozzle, 0, 0.06, 3.44, Math.PI / 2);
  extMetalGeos.push(mainNozzleGeo);
  extNozzleInnerParts.push(mainNozzleGlow);

  extDarkGeos.push(
    makeBox(0.075, 0.28, 0.36, -0.42, 0.06, 3.16, 0, 0.16),
    makeBox(0.075, 0.28, 0.36, 0.42, 0.06, 3.16, 0, -0.16),
    makeBox(0.28, 0.065, 0.36, 0, 0.46, 3.16, -0.14),
    makeBox(0.28, 0.065, 0.36, 0, -0.34, 3.16, 0.14),
  );

  colliders.push(
    measureGroupBox('tail', [mainNozzleGeo, mainNozzleGlow]),
  );

  for (let i = 0; i < extIvoryGeos.length; i++) {
    shipPaintedParts.push({ geo: extIvoryGeos[i], color: COLOR_WHITE, atlasRegion: 'wing' });
  }
  for (let i = 0; i < extCrimsonGeos.length; i++) {
    shipPaintedParts.push({ geo: extCrimsonGeos[i], color: COLOR_CRIMSON, atlasRegion: 'white' });
  }
  for (let i = 0; i < extGoldGeos.length; i++) {
    shipBrightMetalParts.push({ geo: extGoldGeos[i], color: COLOR_GOLD });
  }
  for (let i = 0; i < extMetalGeos.length; i++) {
    shipBrightMetalParts.push({ geo: extMetalGeos[i], color: COLOR_ENGINE_METAL });
  }
  for (let i = 0; i < extDarkGeos.length; i++) {
    shipDarkTrimParts.push({ geo: extDarkGeos[i], color: COLOR_DARK_TRIM });
  }

  // Merged static meshes (3 opaque draw calls total for entire airframe + cockpit + trim!)
  const shipMainMesh = new THREE.Mesh(
    trackGeo(mergeColoredGeometries(shipPaintedParts)),
    shipPaintedMat,
  );
  shipMainMesh.castShadow = !isMobileOrSoftware;
  group.add(shipMainMesh);

  group.add(
    new THREE.Mesh(
      trackGeo(mergeColoredGeometries(shipBrightMetalParts)),
      brightMetalMat,
    ),
  );
  group.add(
    new THREE.Mesh(
      trackGeo(mergeColoredGeometries(shipDarkTrimParts)),
      darkTrimMat,
    ),
  );

  exteriorPartsGroup.add(
    new THREE.Mesh(
      trackGeo(mergeStaticGeometries(extNozzleInnerParts)),
      nozzleInnerMat,
    ),
  );

  // 7. Instanced Multi-Layer Thruster Exhaust Plumes + Mach Shock Ring (2 instanced draws + 1 ring)
  const coreFlameGeo = trackGeo(new THREE.ConeGeometry(0.10, 1.25, segFlameCore, 1, true));
  coreFlameGeo.rotateX(Math.PI / 2);
  coreFlameGeo.translate(0, 0, 0.62);

  const outerFlameGeo = trackGeo(new THREE.ConeGeometry(0.20, 2.15, segFlameOuter, 1, true));
  outerFlameGeo.rotateX(Math.PI / 2);
  outerFlameGeo.translate(0, 0, 1.08);

  const coreFlamesInstanced = new THREE.InstancedMesh(coreFlameGeo, flameMaterial, 3);
  coreFlamesInstanced.frustumCulled = false;
  exteriorPartsGroup.add(coreFlamesInstanced);

  const outerFlamesInstanced = new THREE.InstancedMesh(outerFlameGeo, outerPlumeMaterial, 3);
  outerFlamesInstanced.frustumCulled = false;
  outerFlamesInstanced.renderOrder = 3;
  exteriorPartsGroup.add(outerFlamesInstanced);

  const _flameMat4 = new THREE.Matrix4();
  const writeFlameMatrices = (
    mainW: number,
    mainL: number,
    podW: number,
    podL: number,
    coreW: number,
    coreL: number,
  ) => {
    _flameMat4.makeScale(mainW * 0.9, mainW * 0.9, mainL * 0.85);
    _flameMat4.setPosition(0, 0.06, 3.46);
    coreFlamesInstanced.setMatrixAt(0, _flameMat4);

    _flameMat4.makeScale(coreW, coreW, coreL);
    _flameMat4.setPosition(-1.44, 0.03, 2.80);
    coreFlamesInstanced.setMatrixAt(1, _flameMat4);
    _flameMat4.setPosition(1.44, 0.03, 2.80);
    coreFlamesInstanced.setMatrixAt(2, _flameMat4);
    coreFlamesInstanced.instanceMatrix.needsUpdate = true;

    _flameMat4.makeScale(mainW, mainW, mainL);
    _flameMat4.setPosition(0, 0.06, 3.46);
    outerFlamesInstanced.setMatrixAt(0, _flameMat4);

    _flameMat4.makeScale(podW, podW, podL);
    _flameMat4.setPosition(-1.44, 0.03, 2.80);
    outerFlamesInstanced.setMatrixAt(1, _flameMat4);
    _flameMat4.setPosition(1.44, 0.03, 2.80);
    outerFlamesInstanced.setMatrixAt(2, _flameMat4);
    outerFlamesInstanced.instanceMatrix.needsUpdate = true;
  };
  writeFlameMatrices(1.28, 0.3, 0.61, 0.2, 0.52, 0.2);

  // Detached proxy handles so FlightPhysics writes leftFlame/rightFlame without extra draw calls
  const leftFlame = new THREE.Mesh(coreFlameGeo, flameMaterial);
  const rightFlame = new THREE.Mesh(coreFlameGeo, flameMaterial);

  const machRingGeo = trackGeo(new THREE.RingGeometry(0.17, 0.25, 12));
  const centerRing = new THREE.Mesh(machRingGeo, machRingMaterial);
  centerRing.position.set(0, 0.06, 4.08);
  exteriorPartsGroup.add(centerRing);

  // 8. Atmospheric Re-entry Bow Plasma Shockwave Shield (1.6x)
  const shieldProfile = [
    new THREE.Vector2(0.10, 4.28),
    new THREE.Vector2(0.67, 3.71),
    new THREE.Vector2(1.40, 2.48),
    new THREE.Vector2(2.48, 0.83),
    new THREE.Vector2(3.76, -0.88),
    new THREE.Vector2(4.40, -2.16),
  ];
  const shieldGeo = trackGeo(new THREE.LatheGeometry(shieldProfile, segShield));
  shieldGeo.rotateX(-Math.PI / 2);
  shieldGeo.scale(1.06, 0.45, 1.0);
  const reentryShield = new THREE.Mesh(shieldGeo, reentryMaterial);
  reentryShield.visible = false;
  reentryShield.renderOrder = 4;
  group.add(reentryShield);

  // 9. Retractable Tricycle Landing Gear (1 instanced draw call when extended)
  const gearPivotY = -0.28;
  const gearReach = GEAR_REST_HEIGHT + gearPivotY; // 0.80
  const footHeight = 0.055;
  const strutLen = 0.42;
  const pistonLen = Math.max(0.18, gearReach - strutLen * 0.92 - footHeight * 0.5);

  const legGeo = trackGeo(
    mergeColoredGeometries([
      { geo: makeCyl(0.042, 0.036, strutLen, segGearCyl, 0, -strutLen * 0.5, 0), color: COLOR_DARK_TRIM },
      {
        geo: makeCyl(0.115, 0.145, footHeight, segGearFoot, 0, -(gearReach - footHeight * 0.5), 0),
        color: COLOR_DARK_TRIM,
      },
      { geo: makeCyl(0.05, 0.05, 0.055, segGearCyl, 0, -strutLen * 0.92, 0), color: COLOR_ENGINE_METAL },
      {
        geo: makeCyl(0.025, 0.028, pistonLen, segGearCyl, 0, -(gearReach - footHeight - pistonLen * 0.5), 0),
        color: COLOR_ENGINE_METAL,
      },
    ]),
  );

  const gearLegOffsets: Array<[number, number]> = [
    [0, -2.0],
    [-1.32, 1.30],
    [1.32, 1.30],
  ];
  const gearInstanced = new THREE.InstancedMesh(legGeo, darkTrimMat, gearLegOffsets.length);
  gearInstanced.frustumCulled = false;
  gearInstanced.visible = false;
  exteriorPartsGroup.add(gearInstanced);

  legGeo.computeBoundingBox();
  const legLocalBox = legGeo.boundingBox!;
  for (let i = 0; i < gearLegOffsets.length; i++) {
    const [gx, gz] = gearLegOffsets[i];
    colliders.push({
      id: `gear-${i}`,
      min: new THREE.Vector3(
        gx + legLocalBox.min.x - 0.15,
        gearPivotY + legLocalBox.min.y - 0.15,
        gz + legLocalBox.min.z - 0.15,
      ),
      max: new THREE.Vector3(
        gx + legLocalBox.max.x + 0.15,
        gearPivotY + legLocalBox.max.y + 0.15,
        gz + legLocalBox.max.z + 0.15,
      ),
      requiresGear: true,
    });
  }

  const _gearMat4 = new THREE.Matrix4();
  let lastGearSmooth = -1;
  const setGearExtension = (t: number) => {
    const s = THREE.MathUtils.smoothstep(THREE.MathUtils.clamp(t, 0, 1), 0, 1);
    if (s < 0.02) {
      gearInstanced.visible = false;
      lastGearSmooth = 0;
      return;
    }
    gearInstanced.visible = true;
    if (Math.abs(s - lastGearSmooth) < 0.0005) return;
    lastGearSmooth = s;
    const xzScale = 0.4 + 0.6 * s;
    for (let i = 0; i < gearLegOffsets.length; i++) {
      const [gx, gz] = gearLegOffsets[i];
      _gearMat4.makeScale(xzScale, s, xzScale);
      _gearMat4.setPosition(gx, gearPivotY, gz);
      gearInstanced.setMatrixAt(i, _gearMat4);
    }
    gearInstanced.instanceMatrix.needsUpdate = true;
  };
  setGearExtension(0);

  // 10. Dynamic Thruster Glow Light
  let thrusterLight: THREE.PointLight | null = null;
  if (!isMobileOrSoftware) {
    thrusterLight = new THREE.PointLight(0x38bdf8, 1.8, 24);
    thrusterLight.position.set(0, 0.14, 3.8);
    exteriorPartsGroup.add(thrusterLight);
  }

  let stickRoll = 0;
  let stickPitch = 0;
  let pilotSeated = true;
  let cockpitActive = false;
  let hudUpdateAccum = 1;
  let lastSpeedText = '';
  let lastSpeedBucket = -1;
  let lastBoostState = false;
  let lastSpeedSpaceState = false;
  let lastFuelPctBucket = -1;
  let lastAltText = '';
  let lastAltBucket = -1;
  let lastSpaceState = false;
  let lastAltActiveState = true;
  let lastHullPctBucket = -1;
  let lastHudSpeed = -1;
  let lastHudAlt = -1;
  let lastHudAltActive = true;
  let lastHudHeading = -1;
  let lastHudPitch = 999;
  let lastHudRoll = 999;
  let lastEffectsBoostState: boolean | null = null;

  const syncPilotVisibility = () => {
    seatedLegsGroup.visible = pilotSeated && cockpitActive;
    seatedUpperGroup.visible = pilotSeated && !cockpitActive;
  };
  syncPilotVisibility();

  const setCockpitView = (active: boolean) => {
    cockpitActive = active;
    const showExterior = !active;
    if (exteriorPartsGroup.visible !== showExterior) {
      exteriorPartsGroup.visible = showExterior;
    }
    if (cockpitOnlyGroup.visible !== active) {
      cockpitOnlyGroup.visible = active;
    }
    syncPilotVisibility();
  };

  const setPilotSeated = (seated: boolean) => {
    pilotSeated = seated;
    syncPilotVisibility();
  };

  const updateCockpit = (
    dt: number,
    speed: number,
    altitude: number,
    inSpace: boolean,
    isBoosting: boolean,
    turnInput: number,
    pitchInput: number,
    pitchRad = 0,
    rollRad = 0,
    headingDeg = 0,
    _targetBearingDeg = 0,
    fuelRatio = 1,
    hullRatio = 1,
    altitudeActive = true,
  ) => {
    if (!cockpitActive) return;

    stickRoll = THREE.MathUtils.damp(stickRoll, turnInput * 0.36, 12, dt);
    stickPitch = THREE.MathUtils.damp(stickPitch, pitchInput * 0.32, 12, dt);
    stickPivot.rotation.set(stickPitch, 0, stickRoll);

    const speedRounded = Math.max(0, Math.round(speed));
    const speedText = String(speedRounded);
    const maxCap = inSpace ? (isBoosting ? 400 : 300) : 100;
    const speedBucket = Math.round(THREE.MathUtils.clamp(speed / maxCap, 0, 1) * 20);
    const fuelPctBucket = Math.round(THREE.MathUtils.clamp(fuelRatio, 0, 1) * 100);
    if (
      speedText !== lastSpeedText ||
      speedBucket !== lastSpeedBucket ||
      isBoosting !== lastBoostState ||
      inSpace !== lastSpeedSpaceState ||
      fuelPctBucket !== lastFuelPctBucket
    ) {
      lastSpeedText = speedText;
      lastSpeedBucket = speedBucket;
      lastBoostState = isBoosting;
      lastSpeedSpaceState = inSpace;
      lastFuelPctBucket = fuelPctBucket;
      drawSpeedConsole(speed, isBoosting, inSpace, fuelRatio);
    }

    const altRounded = Math.max(0, Math.round(altitude));
    const altText = !altitudeActive
      ? '---'
      : altRounded >= 10000
        ? `${(altRounded / 1000).toFixed(1)}k`
        : String(altRounded);
    const altBucket = altitudeActive
      ? Math.round(THREE.MathUtils.clamp(altitude / 220, 0, 1) * 20)
      : 0;
    const hullPctBucket = Math.round(THREE.MathUtils.clamp(hullRatio, 0, 1) * 100);
    if (
      altText !== lastAltText ||
      altBucket !== lastAltBucket ||
      inSpace !== lastSpaceState ||
      altitudeActive !== lastAltActiveState ||
      hullPctBucket !== lastHullPctBucket
    ) {
      lastAltText = altText;
      lastAltBucket = altBucket;
      lastSpaceState = inSpace;
      lastAltActiveState = altitudeActive;
      lastHullPctBucket = hullPctBucket;
      drawAltConsole(altitude, inSpace, hullRatio, altitudeActive);
    }

    hudUpdateAccum += dt;
    if (hudUpdateAccum >= 0.08) {
      hudUpdateAccum = 0;
      const hudSpeed = Math.round(speed);
      const hudAlt = altitudeActive ? Math.round(altitude) : -1;
      const hudHeading = Math.round(headingDeg);
      if (
        hudSpeed !== lastHudSpeed ||
        hudAlt !== lastHudAlt ||
        altitudeActive !== lastHudAltActive ||
        hudHeading !== lastHudHeading ||
        Math.abs(pitchRad - lastHudPitch) >= 0.008 ||
        Math.abs(rollRad - lastHudRoll) >= 0.008
      ) {
        lastHudSpeed = hudSpeed;
        lastHudAlt = hudAlt;
        lastHudAltActive = altitudeActive;
        lastHudHeading = hudHeading;
        lastHudPitch = pitchRad;
        lastHudRoll = rollRad;
        drawHudCombiner(
          speed,
          altitude,
          headingDeg,
          pitchRad,
          rollRad,
          altitudeActive,
        );
      }
    }
  };



  return {
    group,
    colliders,
    leftFlame,
    rightFlame,
    thrusterLight,
    flameMaterial,
    setGearExtension,
    setCockpitView,
    setPilotSeated,
    updateCockpit,
    updateEffects: (
      elapsed: number,
      thrustPower: number,
      isBoosting: boolean,
      reentryIntensity: number,
    ) => {
      outerPlumeUniforms.uTime.value = elapsed;
      outerPlumeUniforms.uPower.value = thrustPower;
      if (lastEffectsBoostState !== isBoosting) {
        lastEffectsBoostState = isBoosting;
        if (isBoosting) {
          outerPlumeUniforms.uColorCore.value.setHex(0xfbbf24);
          outerPlumeUniforms.uColorEdge.value.setHex(0xf97316);
          nozzleInnerMat.color.setHex(0xfbbf24);
          flameMaterial.color.setHex(0xfef3c7);
          machRingMaterial.color.setHex(0xfb923c);
        } else {
          outerPlumeUniforms.uColorCore.value.setHex(0x38bdf8);
          outerPlumeUniforms.uColorEdge.value.setHex(0x8b5cf6);
          nozzleInnerMat.color.setHex(0x38bdf8);
          flameMaterial.color.setHex(0xe0f2fe);
          machRingMaterial.color.setHex(0x7dd3fc);
        }
      }

      const showFlames = leftFlame.visible;
      coreFlamesInstanced.visible = showFlames;
      outerFlamesInstanced.visible = showFlames;

      const podWidth = leftFlame.scale.x * 0.72;
      const podLength = leftFlame.scale.z * 0.78;
      leftFlame.scale.set(podWidth, podWidth, podLength);
      rightFlame.scale.set(podWidth, podWidth, podLength);

      const coreLength = podLength * 0.82;
      const coreWidth = (0.72 + thrustPower * 0.28) * 0.72;

      const mainW = 1.28 + thrustPower * 0.34;
      const mainL = Math.max(0.28, podLength * 1.48);

      if (showFlames) {
        writeFlameMatrices(mainW, mainL, podWidth, podLength, coreWidth, coreLength);
      }

      const showRing = showFlames && thrustPower > 0.25;
      centerRing.visible = showRing;
      if (showRing) {
        const ringPulse = 0.95 + 0.18 * Math.sin(elapsed * 46);
        centerRing.position.z = 3.88 + thrustPower * 0.95;
        centerRing.scale.setScalar(ringPulse * (0.95 + thrustPower * 0.35));
        machRingMaterial.opacity = Math.min(0.85, thrustPower * 0.72);
      }

      const activeReentry = reentryIntensity > 0.025;
      reentryShield.visible = activeReentry;
      if (activeReentry) {
        reentryUniforms.uTime.value = elapsed;
        reentryUniforms.uIntensity.value = reentryIntensity;
        const pulse = 1.0 + Math.sin(elapsed * 32) * 0.02 * reentryIntensity;
        reentryShield.scale.set(pulse, pulse, 1.0);
      }
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
