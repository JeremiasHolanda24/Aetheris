import * as THREE from 'three';
import { PlanetTerrainManager } from './PlanetTerrainManager';
import { SpaceStationManager } from './SpaceStationManager';

export type LandingBody = 'planet' | 'moon' | 'station';

export interface GravitySurfaceSample {
  body: LandingBody;
  gravityAccel: number;
  surfacePoint: THREE.Vector3;
  surfaceNormal: THREE.Vector3;
  surfaceVelocity: THREE.Vector3;
  altitude: number;
  slopeDeg: number;
  isWater: boolean;
  insideStationBay: boolean;
  platformIndex: number;
}

const _radial = new THREE.Vector3();
const _moonOff = new THREE.Vector3();
const _stationLocal = new THREE.Vector3();
const _surfNorm = new THREE.Vector3();
const _unitY = new THREE.Vector3(0, 1, 0);

/**
 * Shared Zero-GC surface & gravity sampler unifying planet terrain,
 * orbiting moon, and the static space station platforms / interior.
 */
export function sampleDominantGravitySurface(
  worldPos: THREE.Vector3,
  planetManager: PlanetTerrainManager,
  stationManager: SpaceStationManager | undefined,
  out: GravitySurfaceSample,
): void {
  if (stationManager && stationManager.isInsideGravityZone(worldPos)) {
    const st = stationManager.getStationState();
    stationManager.worldToLocal(worldPos, _stationLocal);
    const platIdx = stationManager.getPlatformIndexLocal(
      _stationLocal.x,
      _stationLocal.z,
    );
    const signedAlt = _stationLocal.y;

    _stationLocal.y = 0;
    stationManager.localToWorld(_stationLocal, out.surfacePoint);
    out.surfaceNormal.copy(st.up);
    out.surfaceVelocity.set(0, 0, 0);
    out.body = 'station';
    out.gravityAccel = 15.5 * 0.6;
    out.altitude = signedAlt;
    out.slopeDeg = 0;
    out.isWater = false;
    out.insideStationBay = platIdx >= 0;
    out.platformIndex = platIdx;
    return;
  }

  const planetDist = worldPos.length();
  if (planetDist > 0.0001) {
    _radial.copy(worldPos).divideScalar(planetDist);
  } else {
    _radial.copy(_unitY);
  }
  const planetSurfR = planetManager.getRenderedSupportRadiusAt(
    _radial.x,
    _radial.y,
    _radial.z,
  );
  const planetAlt = planetDist - planetSurfR;

  const moon = planetManager.getMoonState();
  _moonOff.subVectors(worldPos, moon.center);
  const moonDist = _moonOff.length();
  const moonAlt = moonDist - moon.radius;

  if (moonAlt < planetAlt) {
    if (moonDist > 0.0001) {
      _moonOff.divideScalar(moonDist);
    } else {
      _moonOff.copy(_unitY);
    }
    out.body = 'moon';
    out.gravityAccel = 5.8;
    out.surfacePoint.copy(moon.center).addScaledVector(_moonOff, moon.radius);
    out.surfaceNormal.copy(_moonOff);
    out.surfaceVelocity.copy(moon.moonVelocity);
    out.altitude = moonAlt;
    out.slopeDeg = 0;
    out.isWater = false;
    out.insideStationBay = false;
    out.platformIndex = -1;
    return;
  }

  planetManager.getSurfaceNormalAt(_radial.x, _radial.y, _radial.z, _surfNorm);
  const slopeDot = THREE.MathUtils.clamp(_surfNorm.dot(_radial), -1, 1);

  out.body = 'planet';
  out.gravityAccel = 15.5;
  out.surfacePoint.copy(_radial).multiplyScalar(planetSurfR);
  out.surfaceNormal.copy(_surfNorm);
  out.surfaceVelocity.set(0, 0, 0);
  out.altitude = planetAlt;
  out.slopeDeg = THREE.MathUtils.radToDeg(Math.acos(slopeDot));
  out.isWater =
    planetManager.getRawHeightNormAt(_radial.x, _radial.y, _radial.z) <=
    planetManager.getSeaLevel();
  out.insideStationBay = false;
  out.platformIndex = -1;
}
