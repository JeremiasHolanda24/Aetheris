import * as THREE from 'three';
import { DiagnosticFlags, PlayerMode, SimulationConfig } from '../types/simulation';
import { BiomeSample, sampleBiome } from './biomes';
import { CameraRig } from './CameraRig';
import { CharacterController } from './CharacterController';
import { FlightPhysics } from './FlightPhysics';
import { PlanetTerrainManager } from './PlanetTerrainManager';
import { SpaceBackground } from './SpaceBackground';
import { SpaceStationManager } from './SpaceStationManager';

// Pre-allocated scratch helpers (Zero GC per frame)
const _localUp = new THREE.Vector3();
const _spaceBgColor = new THREE.Color(0x03040a);
const _dayAtmoBgColor = new THREE.Color(0x1e2c3d);
const _nightAtmoBgColor = new THREE.Color(0x0a1326);
const _sunsetAtmoBgColor = new THREE.Color(0x3a1e32);
const _horizonDayFogColor = new THREE.Color(0x88a8c4);
const _fogBiomeIceColor = new THREE.Color(0xb6cfe4);
const _fogBiomeDesertColor = new THREE.Color(0xd2b38c);
const _fogBiomeForestColor = new THREE.Color(0x7ba1b2);
const _fogBiomeTargetColor = new THREE.Color(0x88a8c4);
const _fogBiomeCurrentColor = new THREE.Color(0x88a8c4);
const _fogBiomeSample: BiomeSample = { biome: 'ocean', T: 0.5, M: 0.5 };
const _horizonSunsetFogColor = new THREE.Color(0xc47e5c);
const _horizonNightFogColor = new THREE.Color(0x16284a);
const _horizonFogMixColor = new THREE.Color();
const _daySunColor = new THREE.Color(0xfff1d6);
const _sunsetSunColor = new THREE.Color(0xff9f5a);
const _hemiSpaceSkyColor = new THREE.Color(0xa5beff);
const _hemiSpaceGroundColor = new THREE.Color(0x3a4663);
const _hemiNightSkyColor = new THREE.Color(0x9cb8f8);
const _hemiNightGroundColor = new THREE.Color(0x445270);
const _hemiDaySkyColor = new THREE.Color(0xd8e8ff);
const _hemiDayGroundColor = new THREE.Color(0x5c6878);
const _hemiSkyTmpColor = new THREE.Color();
const _hemiGroundTmpColor = new THREE.Color();
const _skyAtmoDayColor = new THREE.Color(0x60a5fa);
const _skyAtmoSunsetColor = new THREE.Color(0xfb923c);
const _skyAtmoNightColor = new THREE.Color(0x1e293b);
const _skyAtmoFillColor = new THREE.Color();
const _skyTmpColor = new THREE.Color();
const _blendedBgColor = new THREE.Color();
const _horizonFogRgb = { r: 0, g: 0, b: 0 };

export interface FlightEnvironmentDeps {
  scene: THREE.Scene;
  fog: THREE.FogExp2;
  hemiLight: THREE.HemisphereLight;
  keyLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight | null;
  spaceBackground: SpaceBackground;
  planetManager: PlanetTerrainManager;
  stationManager: SpaceStationManager;
  cameraRig: CameraRig;
  physics: FlightPhysics;
  character: CharacterController;
}

export interface FlightEnvironmentFrameInput {
  dt: number;
  elapsed: number;
  focusPos: THREE.Vector3;
  sunDir: THREE.Vector3;
  config: SimulationConfig;
  diagnostics: DiagnosticFlags;
  playerMode: PlayerMode;
  titleScreenActive: boolean;
  benchmarkActive: boolean;
  descentBenchmarkActive: boolean;
  physSpeed: number;
}

/**
 * Manages per-frame day/night atmosphere lighting, biome horizon fog, headlamp,
 * morph ranges, and horizon culling with zero heap allocations.
 */
export class FlightEnvironment {
  private lastFogBiomeCheck = -1;
  private frameInOrbitalBody = false;
  private frameAtmoT = 1;
  private frameDayFactor = 1;
  private frameSunsetFactor = 0;

  public resetBiomeFogTimer(): void {
    this.lastFogBiomeCheck = -1;
  }

  public updateLightingAndCamera(
    deps: FlightEnvironmentDeps,
    input: FlightEnvironmentFrameInput,
  ): void {
    const {
      scene,
      fog,
      hemiLight,
      keyLight,
      rimLight,
      spaceBackground,
      planetManager,
      stationManager,
      cameraRig,
      physics,
      character,
    } = deps;
    const {
      dt,
      elapsed,
      focusPos,
      sunDir,
      config,
      playerMode,
      titleScreenActive,
      benchmarkActive,
      descentBenchmarkActive,
      physSpeed,
    } = input;

    // Day/Night atmosphere & lighting modulation at player/ship location
    const moon = planetManager.getMoonState();
    const nearMoon =
      !titleScreenActive && playerMode === 'character'
        ? character.activeBody === 'moon'
        : physics.landing.state === 'landed' &&
          physics.landing.landedBody === 'moon';
    const nearStation =
      !titleScreenActive && playerMode === 'character'
        ? character.activeBody === 'station'
        : (physics.landing.state === 'landed' &&
            physics.landing.landedBody === 'station') ||
          stationManager.isInsideGravityZone(focusPos);
    const inOrbitalBody = nearMoon || nearStation;
    if (nearMoon) {
      _localUp.subVectors(focusPos, moon.center);
    } else if (nearStation) {
      _localUp.copy(stationManager.getStationState().up);
    } else {
      _localUp.copy(focusPos);
    }
    if (_localUp.lengthSq() > 0.0001) {
      _localUp.normalize();
    } else {
      _localUp.set(0, 1, 0);
    }
    const sunDot = _localUp.dot(sunDir);
    const dayFactor = THREE.MathUtils.smoothstep(sunDot, -0.22, 0.3);
    const sunsetFactor = Math.exp(-Math.pow((sunDot - 0.02) * 4.5, 2));

    const atmoT = inOrbitalBody ? 0 : physics.atmospherePct / 100;
    this.frameInOrbitalBody = inOrbitalBody;
    this.frameAtmoT = atmoT;
    this.frameDayFactor = dayFactor;
    this.frameSunsetFactor = sunsetFactor;

    const atmoDayCover =
      atmoT * THREE.MathUtils.smoothstep(dayFactor, 0.05, 0.45);
    const skyVisibility =
      1 - THREE.MathUtils.smoothstep(atmoDayCover, 0.15, 0.55);
    spaceBackground.setSkyVisibility(skyVisibility);

    keyLight.color
      .copy(_daySunColor)
      .lerp(_sunsetSunColor, sunsetFactor * atmoT * 0.72);
    // Fade direct sunlight only deep inside the planet's night-side atmosphere so it never leaks through onto props/trees
    const localSunVis = THREE.MathUtils.smoothstep(sunDot, -0.25, 0.04);
    const keyShadowBlend = THREE.MathUtils.smoothstep(atmoT, 0.15, 0.65);
    keyLight.intensity =
      2.35 * THREE.MathUtils.lerp(1.0, localSunVis, keyShadowBlend);

    // Align hemisphere fill to local planetary up so terrain, trees, rocks, and ship share consistent sky/ground lighting everywhere
    hemiLight.position.copy(_localUp);
    _hemiSkyTmpColor
      .copy(_hemiNightSkyColor)
      .lerp(_hemiDaySkyColor, dayFactor);
    _hemiGroundTmpColor
      .copy(_hemiNightGroundColor)
      .lerp(_hemiDayGroundColor, dayFactor);
    hemiLight.color.lerpColors(_hemiSpaceSkyColor, _hemiSkyTmpColor, atmoT);
    hemiLight.groundColor.lerpColors(
      _hemiSpaceGroundColor,
      _hemiGroundTmpColor,
      atmoT,
    );
    const mobileHemiBoost = rimLight ? 0 : 0.1;
    hemiLight.intensity =
      THREE.MathUtils.lerp(
        0.48,
        THREE.MathUtils.lerp(0.95, 1.08, dayFactor),
        atmoT,
      ) + mobileHemiBoost;
    if (rimLight) {
      rimLight.intensity = THREE.MathUtils.lerp(0.16, 0.28, dayFactor);
    }

    _skyTmpColor
      .copy(_nightAtmoBgColor)
      .lerp(_dayAtmoBgColor, dayFactor)
      .lerp(_sunsetAtmoBgColor, sunsetFactor * 0.65);
    _blendedBgColor.lerpColors(_spaceBgColor, _skyTmpColor, atmoT);
    (scene.background as THREE.Color).copy(_blendedBgColor);
    fog.color.copy(_blendedBgColor);
    fog.density = THREE.MathUtils.lerp(
      0.00018,
      THREE.MathUtils.lerp(0.0009, 0.0017, dayFactor),
      atmoT,
    );

    if (titleScreenActive) {
      cameraRig.updateTitleShowcase(
        dt,
        elapsed,
        physics.shipRoot.position,
        physics.shipQuat,
        planetManager,
      );
    } else if (!benchmarkActive) {
      if (playerMode === 'character') {
        cameraRig.updateCharacter(dt, {
          shipOrbitMode: config.cameraMode === 'orbit',
          characterCamera: config.characterCamera,
          charPos: character.root.position,
          upDir: character.upDir,
          rightDir: character.rightDir,
          aimDir: character.aimDir,
          speed: character.speed,
          activeBody: character.activeBody,
          planetManager,
          stationManager,
        });
      } else {
        cameraRig.update(dt, elapsed, {
          mode:
            descentBenchmarkActive && config.cameraMode === 'orbit'
              ? 'chase'
              : config.cameraMode,
          shipPos: physics.shipRoot.position,
          shipQuat: physics.shipQuat,
          speed: physSpeed,
          maxSpeed: config.ship.maxSpeed,
          reentryIntensity: physics.reentryIntensity,
          landingState: physics.landing.state,
          stationManager,
        });
      }
    }

    spaceBackground.update(elapsed, cameraRig.camera.position);
  }

  public updateHorizonAndCulling(
    deps: FlightEnvironmentDeps,
    input: FlightEnvironmentFrameInput,
  ): void {
    const { planetManager, cameraRig, character } = deps;
    const { dt, elapsed, focusPos, config, diagnostics, playerMode } = input;

    const inOrbitalBody = this.frameInOrbitalBody;
    const atmoT = this.frameAtmoT;
    const dayFactor = this.frameDayFactor;
    const sunsetFactor = this.frameSunsetFactor;

    const camDist = cameraRig.camera.position.length();
    const baseR =
      config.planet.planetRadius +
      config.planet.seaLevel * config.planet.maxHeight;
    const tangentDist = Math.sqrt(Math.max(0, camDist * camDist - baseR * baseR));
    const mountainRim = Math.sqrt(
      Math.max(0, 2 * baseR * Math.max(1, config.planet.maxHeight)),
    );
    const radiusScale = config.planet.planetRadius / 360;
    const horizonDist = Math.max(
      155 * radiusScale,
      tangentDist + mountainRim * 0.95,
    );
    const fogFar = horizonDist;
    const fogNear = fogFar * 0.55;
    const fogStrength =
      inOrbitalBody || diagnostics.noAtmosphere || diagnostics.terrainNoSkyAtmo
        ? 0
        : THREE.MathUtils.smoothstep(atmoT, 0.02, 0.55);

    if (elapsed - this.lastFogBiomeCheck >= 0.25 || this.lastFogBiomeCheck < 0) {
      this.lastFogBiomeCheck = elapsed;
      const cPos = cameraRig.camera.position;
      const cLen = cPos.length();
      if (cLen > 0.001 && !inOrbitalBody) {
        const dx = cPos.x / cLen;
        const dy = cPos.y / cLen;
        const dz = cPos.z / cLen;
        const groundR = planetManager.getSurfaceRadiusAt(dx, dy, dz);
        const rawNorm =
          (groundR - config.planet.planetRadius) /
          Math.max(config.planet.maxHeight, 0.001);
        sampleBiome(
          dx,
          dy,
          dz,
          rawNorm,
          config.planet.seaLevel,
          _fogBiomeSample,
        );
        const b = _fogBiomeSample.biome;
        if (b === 'ice') {
          _fogBiomeTargetColor.copy(_fogBiomeIceColor);
        } else if (b === 'desert') {
          _fogBiomeTargetColor.copy(_fogBiomeDesertColor);
        } else if (b === 'forest' || b === 'taiga') {
          _fogBiomeTargetColor.copy(_fogBiomeForestColor);
        } else {
          _fogBiomeTargetColor.copy(_horizonDayFogColor);
        }
      } else {
        _fogBiomeTargetColor.copy(_horizonDayFogColor);
      }
    }

    _fogBiomeCurrentColor.lerp(
      _fogBiomeTargetColor,
      1 - Math.exp(-1.6 * Math.min(dt, 0.1)),
    );
    _horizonFogMixColor
      .copy(_horizonNightFogColor)
      .lerp(_fogBiomeCurrentColor, dayFactor)
      .lerp(_horizonSunsetFogColor, sunsetFactor * 0.65);
    _horizonFogMixColor.getRGB(_horizonFogRgb, THREE.SRGBColorSpace);
    planetManager.setHorizonFog(
      _horizonFogRgb.r,
      _horizonFogRgb.g,
      _horizonFogRgb.b,
      fogNear,
      fogFar,
      fogStrength,
    );

    _skyAtmoFillColor
      .copy(_skyAtmoNightColor)
      .lerp(_skyAtmoDayColor, dayFactor)
      .lerp(_skyAtmoSunsetColor, sunsetFactor * 0.55);
    const skyAtmoStrength =
      inOrbitalBody || diagnostics.noAtmosphere || diagnostics.terrainNoSkyAtmo
        ? 0
        : atmoT * THREE.MathUtils.lerp(0.18, 0.85, dayFactor);
    planetManager.setSkyAtmoLight(
      _skyAtmoFillColor.r,
      _skyAtmoFillColor.g,
      _skyAtmoFillColor.b,
      skyAtmoStrength,
    );

    if (playerMode === 'character' && character.activeBody === 'planet') {
      const headlampIntensity = THREE.MathUtils.clamp(
        (0.35 - dayFactor) / 0.45,
        0,
        1,
      );
      const cp = character.root.position;
      const cu = character.upDir;
      const ca = character.aimDir;
      planetManager.setHeadlamp(
        cp.x + cu.x * 1.48,
        cp.y + cu.y * 1.48,
        cp.z + cu.z * 1.48,
        ca.x,
        ca.y,
        ca.z,
        headlampIntensity,
      );
    } else {
      planetManager.setHeadlamp(0, 0, 0, 0, 0, -1, 0);
    }

    planetManager.setMorphRange(
      Math.max(45 * radiusScale, horizonDist * 0.34),
      Math.max(115 * radiusScale, horizonDist * 0.85),
    );
    planetManager.updateHorizonCulling(
      cameraRig.camera.position,
      cameraRig.camera,
      focusPos,
    );
  }
}
