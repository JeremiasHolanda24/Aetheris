import * as THREE from 'three';
import { PlanetParams } from '../types/simulation';
import { sampleBiome } from './biomes';
import { CUBE_FACES, PlanetTerrainManager } from './PlanetTerrainManager';
import { getPlanetTerrainHeight, spherifyCubePoint } from './terrainMath';
import {
  _alignQuat,
  _baseTintColor,
  _biomeSample,
  _genCol,
  _genMat,
  _genOrder,
  _genRank,
  _genVar,
  _gridHead,
  _gridNext,
  _instColor,
  _instMatrix,
  _instPos,
  _instQuat,
  _instScale,
  _instUp,
  _memDir,
  _memNormal,
  _memRadial,
  _meshPt,
  _placedX,
  _placedY,
  _tiltAxis,
  _tiltQuat,
  _unitY,
  _yawQuat,
  BIOME_FLORA_TABLE,
  COS_24_DEG,
  FloraGroupRecord,
  GeneratedGroup,
  hashGroupSeed,
  MAX_GROUP_MEMBERS,
  MAX_ROCK_TILT_RAD,
  mulberry32,
  SEED_FIXA,
  smoothstep,
  SPECIES_GROUP_SPEC,
  SPECIES_LIST,
  VARIANTS_PER_SPECIES,
} from './floraTypes';
import { getSpeciesTrunkRadius } from './floraMeshes';

export function generateFloraGroupData(
  group: FloraGroupRecord,
  planetManager: PlanetTerrainManager,
  planet: PlanetParams,
  userDensityFactor: number,
): GeneratedGroup {
  const spIdx = group.speciesIdx;
  const spec = SPECIES_LIST[spIdx];
  const spId = spec.id;
  const grpSpec = SPECIES_GROUP_SPEC[spId];
  const face = CUBE_FACES[group.faceIdx];

  const rng = mulberry32(hashGroupSeed(group.id, SEED_FIXA));
  const targetCount = Math.min(
    MAX_GROUP_MEMBERS,
    Math.max(1, Math.round(group.baseCount * userDensityFactor)),
  );
  const radius = group.radius;
  const minDist = grpSpec.minDist;
  const minDistSq = minDist * minDist;
  const invGridStep = 1 / Math.max(minDist, 0.05);
  const safeMaxH = Math.max(planet.maxHeight, 0.001);
  const invFaceScale = 1 / Math.max(planet.planetRadius * 0.785, 1);

  _gridHead.fill(-1);
  let placed = 0;

  for (let m = 0; m < targetCount; m++) {
    const maxAttempts = m === 0 ? 1 : 6;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      let dxWorld = 0;
      let dyWorld = 0;
      let mu = group.u;
      let mv = group.v;

      if (m > 0) {
        const distFrac = Math.sqrt(rng());
        const falloffProb = 1 - smoothstep(0.55, 1.0, distFrac);
        if (rng() > falloffProb) continue;

        const ang = rng() * Math.PI * 2;
        const radWorld = distFrac * radius;
        dxWorld = Math.cos(ang) * radWorld;
        dyWorld = Math.sin(ang) * radWorld;
        mu = group.u + dxWorld * invFaceScale;
        mv = group.v + dyWorld * invFaceScale;
        if (mu < -1 || mu > 1 || mv < -1 || mv > 1) continue;

        // Spatial grid Poisson check in 3x3 cells around candidate
        const gx = Math.floor((dxWorld + radius) * invGridStep);
        const gy = Math.floor((dyWorld + radius) * invGridStep);
        let tooClose = false;
        for (let oy = -1; oy <= 1 && !tooClose; oy++) {
          const cy = gy + oy;
          for (let ox = -1; ox <= 1; ox++) {
            const cx = gx + ox;
            const bucket = ((Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) >>> 0) & 1023;
            let idx = _gridHead[bucket];
            while (idx !== -1) {
              const pdx = dxWorld - _placedX[idx];
              const pdy = dyWorld - _placedY[idx];
              if (pdx * pdx + pdy * pdy < minDistSq) {
                tooClose = true;
                break;
              }
              idx = _gridNext[idx];
            }
            if (tooClose) break;
          }
        }
        if (tooClose) continue;
      }

      const mp = spherifyCubePoint(
        face.normal[0] + mu * face.uAxis[0] + mv * face.vAxis[0],
        face.normal[1] + mu * face.uAxis[1] + mv * face.vAxis[1],
        face.normal[2] + mu * face.uAxis[2] + mv * face.vAxis[2],
      );
      _memDir.set(mp.nx, mp.ny, mp.nz).normalize();

      if (m > 0) {
        const memRawH = getPlanetTerrainHeight(
          _memDir.x,
          _memDir.y,
          _memDir.z,
          planet.planetRadius,
          planet.noiseScale,
          planet.maxHeight,
        );
        const memRawNorm = THREE.MathUtils.clamp(memRawH / safeMaxH, -1, 1);
        if (
          memRawNorm <= planet.seaLevel + spec.minAboveSea ||
          memRawNorm >= group.maxAllowedNorm
        ) {
          continue;
        }
      }

      planetManager.getSurfaceNormalAt(
        _memDir.x,
        _memDir.y,
        _memDir.z,
        _memNormal,
      );
      if (m > 0 && _memNormal.dot(_memDir) < grpSpec.slopeLimitCos) {
        continue;
      }

      planetManager.getMeshPointAtCubeUV(group.faceIdx, mu, mv, _meshPt);

      const variantIdx = Math.floor(rng() * VARIANTS_PER_SPECIES);
      const scale =
        m === 0
          ? 1.05 + rng() * 0.15
          : spId === 'rock'
            ? 0.55 + rng() * 0.5
            : 0.7 + rng() * 0.45;
      const yaw = rng() * Math.PI * 2;
      const lum = 0.9 + rng() * 0.2;

      _memRadial.copy(_meshPt).normalize();
      const c = THREE.MathUtils.clamp(_memNormal.dot(_memRadial), 0.01, 1);
      const tanSlope = Math.sqrt(1 - c * c) / c;
      const trunkR = getSpeciesTrunkRadius(spId, variantIdx);
      _meshPt.addScaledVector(
        _memRadial,
        -(0.2 * scale + trunkR * scale * tanSlope),
      );

      if (
        spId === 'conifer' ||
        spId === 'broadleaf' ||
        spId === 'palm' ||
        spId === 'cactus'
      ) {
        _instUp.copy(_memRadial);
      } else if (spId === 'rock') {
        _instUp.copy(_memNormal);
      } else {
        _instUp
          .copy(_memRadial)
          .multiplyScalar(0.7)
          .addScaledVector(_memNormal, 0.3)
          .normalize();
      }

      _alignQuat.setFromUnitVectors(_unitY, _instUp);
      _yawQuat.setFromAxisAngle(_unitY, yaw);

      if (spId === 'rock') {
        const tiltFrac = Math.abs(
          Math.sin(yaw * 17.31 + _meshPt.x * 0.13 + _meshPt.z * 0.17),
        );
        const tiltAz = Math.cos(yaw * 29.17 + _meshPt.y * 0.19) * Math.PI;
        _tiltAxis.set(Math.cos(tiltAz), 0, Math.sin(tiltAz));
        _tiltQuat.setFromAxisAngle(_tiltAxis, tiltFrac * MAX_ROCK_TILT_RAD);
        _instQuat.copy(_alignQuat).multiply(_tiltQuat).multiply(_yawQuat);
      } else {
        _instQuat.copy(_alignQuat).multiply(_yawQuat);
      }

      _instPos.copy(_meshPt);
      _instScale.setScalar(scale);
      _instMatrix.compose(_instPos, _instQuat, _instScale);

      const mOff = placed * 16;
      const elems = _instMatrix.elements;
      for (let e = 0; e < 16; e++) {
        _genMat[mOff + e] = elems[e];
      }

      const cOff = placed * 3;
      _genCol[cOff] = group.tintR * lum;
      _genCol[cOff + 1] = group.tintG * lum;
      _genCol[cOff + 2] = group.tintB * lum;
      _genVar[placed] = variantIdx;
      _genRank[placed] = m === 0 ? -1 : rng();
      _genOrder[placed] = placed;

      // Register in spatial hash grid
      _placedX[placed] = dxWorld;
      _placedY[placed] = dyWorld;
      const gx = Math.floor((dxWorld + radius) * invGridStep);
      const gy = Math.floor((dyWorld + radius) * invGridStep);
      const bucket = ((Math.imul(gx, 73856093) ^ Math.imul(gy, 19349663)) >>> 0) & 1023;
      _gridNext[placed] = _gridHead[bucket];
      _gridHead[bucket] = placed;

      placed++;
      break;
    }
  }

  // Sort members by fixed random ranking so LOD1 keeps the first ceil(0.35 * N)
  const orderView = _genOrder.subarray(0, placed);
  orderView.sort((a, b) => _genRank[a] - _genRank[b]);

  const matrices = new Float32Array(placed * 16);
  const colors = new Float32Array(placed * 3);
  const variants = new Uint8Array(placed);
  const harvested = new Uint8Array(placed);

  for (let i = 0; i < placed; i++) {
    const srcIdx = _genOrder[i];
    matrices.set(_genMat.subarray(srcIdx * 16, srcIdx * 16 + 16), i * 16);
    colors.set(_genCol.subarray(srcIdx * 3, srcIdx * 3 + 3), i * 3);
    variants[i] = _genVar[srcIdx];
  }

  return { count: placed, matrices, colors, variants, harvested };
}
