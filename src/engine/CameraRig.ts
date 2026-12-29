import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  CameraMode,
  CharacterCameraMode,
  LandingState,
} from '../types/simulation';
import { LandingBody } from './GravitySurface';
import { PlanetTerrainManager } from './PlanetTerrainManager';
import { SpaceStationManager } from './SpaceStationManager';

// Pre-allocated math helpers outside render loop (Zero GC)
const _shipForward = new THREE.Vector3();
const _shipUp = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _desiredLookAt = new THREE.Vector3();
const _currentLookAt = new THREE.Vector3();
const _camUp = new THREE.Vector3(0, 1, 0);
const _camOffset = new THREE.Vector3();
const _yawQuat = new THREE.Quaternion();
const _charPivot = new THREE.Vector3();
const _camRadial = new THREE.Vector3();
const _shipDelta = new THREE.Vector3();
const _stationCamLocal = new THREE.Vector3();
const _stationPivotLocal = new THREE.Vector3();
const _stationDirLocal = new THREE.Vector3();
const _stationOrbitFocusLocal = new THREE.Vector3();
const _stationOrbitCamLocal = new THREE.Vector3();
const _orbitOffset = new THREE.Vector3();
const _shipRight = new THREE.Vector3();
const _radialDir = new THREE.Vector3();

/**
 * Manages PerspectiveCamera, OrbitControls, ship chase/cockpit/orbit views,
 * No Man's Sky 3rd-person & 1st-person character views, and speed-driven FOV.
 */
export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private currentMode: CameraMode;
  private frozen = false;
  private userOrbiting = false;
  private landedCamBlend = 0;
  private hasPrevOrbitShipPos = false;
  private readonly prevOrbitShipPos = new THREE.Vector3();
  private impactShake = 0;
  /** Acessibilidade: sem tremor de câmera nem variação de FOV por velocidade. */
  private reducedMotion = false;

  // Station interior/exterior camera transition & pull-in state
  private interiorCamActive = false;
  private interiorTransitionTimer = 0;
  private hasPrevCharCamLocal = false;
  private readonly prevCharCamLocal = new THREE.Vector3();
  private charCamPullDist = -1;
  private orbitLastPullRatio = 1;
  private orbitPullDist = -1;

  constructor(
    domElement: HTMLElement,
    width: number,
    height: number,
    initialMode: CameraMode,
    isSoftwareGl: boolean,
    initialPlanetRadius: number,
  ) {
    this.currentMode = initialMode;
    // Near plane raised to 0.6 outside cockpit to reduce depth fighting along planet borders
    this.camera = new THREE.PerspectiveCamera(
      62,
      width / height,
      initialMode === 'cockpit' ? 0.08 : 0.6,
      Math.max(initialPlanetRadius * 16, 6000),
    );

    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.enableDamping = !isSoftwareGl;
    this.controls.dampingFactor = 0.08;
    this.controls.maxDistance = 420;
    this.controls.minDistance = 2.2;
    this.controls.enabled = initialMode === 'orbit';
    this.controls.addEventListener('start', () => {
      this.userOrbiting = true;
    });
    this.controls.addEventListener('end', () => {
      this.userOrbiting = false;
    });
  }

  public setPlanetRadius(planetRadius: number): void {
    const nextFar = Math.max(planetRadius * 16, 6000);
    if (this.camera.far !== nextFar) {
      this.camera.far = nextFar;
      this.camera.updateProjectionMatrix();
    }
  }

  public setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) this.impactShake = 0;
  }

  public triggerImpactShake(intensity: number): void {
    if (this.reducedMotion) return;
    this.impactShake = Math.max(
      this.impactShake,
      THREE.MathUtils.clamp(intensity, 0, 1.5),
    );
  }

  public setFrozen(frozen: boolean): void {
    this.frozen = frozen;
    this.controls.enabled = !frozen && this.currentMode === 'orbit';
  }

  public setMode(mode: CameraMode, focusPos: THREE.Vector3): void {
    this.currentMode = mode;
    const targetNear = mode === 'cockpit' ? 0.08 : 0.6;
    if (this.camera.near !== targetNear) {
      this.camera.near = targetNear;
      this.camera.updateProjectionMatrix();
    }

    this.controls.enabled = !this.frozen && mode === 'orbit';
    this.hasPrevOrbitShipPos = false;
    this.orbitLastPullRatio = 1;
    this.orbitPullDist = -1;
    if (mode === 'orbit') {
      this.controls.target.copy(focusPos);
      this.prevOrbitShipPos.copy(focusPos);
      this.hasPrevOrbitShipPos = true;
      this.controls.update();
    }
  }

  public setAspect(width: number, height: number): void {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  public snapTo(
    camPos: THREE.Vector3,
    lookAt: THREE.Vector3,
    up: THREE.Vector3,
    isLanded = false,
  ): void {
    this.landedCamBlend = isLanded ? 1 : 0;
    _camUp.copy(up);
    this.camera.up.copy(_camUp);
    this.camera.position.copy(camPos);
    _currentLookAt.copy(lookAt);
    this.camera.lookAt(_currentLookAt);
  }

  private updateOrbitWithStationCollision(
    dt: number,
    focusPos: THREE.Vector3,
    stationManager?: SpaceStationManager,
  ): void {
    if (this.orbitLastPullRatio < 0.9999 && this.hasPrevOrbitShipPos) {
      _orbitOffset
        .subVectors(this.camera.position, this.controls.target)
        .divideScalar(Math.max(0.05, this.orbitLastPullRatio));
      this.camera.position.copy(this.controls.target).add(_orbitOffset);
    }

    if (this.hasPrevOrbitShipPos) {
      _shipDelta.subVectors(focusPos, this.prevOrbitShipPos);
      this.camera.position.add(_shipDelta);
      this.controls.target.add(_shipDelta);
    } else if (!this.userOrbiting) {
      this.controls.target.copy(focusPos);
    }
    this.prevOrbitShipPos.copy(focusPos);
    this.hasPrevOrbitShipPos = true;
    this.controls.update();

    const nearStation = Boolean(
      stationManager &&
        (stationManager.isNearStation(focusPos, 80) ||
          stationManager.isNearStation(this.camera.position, 40)),
    );
    const desiredNear = nearStation ? 0.18 : 0.6;
    if (this.camera.near !== desiredNear) {
      this.camera.near = desiredNear;
      this.camera.updateProjectionMatrix();
    }

    if (nearStation && stationManager) {
      stationManager.worldToLocal(this.controls.target, _stationOrbitFocusLocal);
      stationManager.worldToLocal(this.camera.position, _stationOrbitCamLocal);
      const insideFocus = stationManager.isInsideInteriorLocal(
        _stationOrbitFocusLocal.x,
        _stationOrbitFocusLocal.y,
        _stationOrbitFocusLocal.z,
        0,
      );
      _stationDirLocal.subVectors(_stationOrbitCamLocal, _stationOrbitFocusLocal);
      const rawDist = _stationDirLocal.length();
      if (rawDist > 0.001) {
        const tHit = stationManager.raycastCameraSegmentLocal(
          _stationOrbitFocusLocal.x,
          _stationOrbitFocusLocal.y,
          _stationOrbitFocusLocal.z,
          _stationOrbitCamLocal.x,
          _stationOrbitCamLocal.y,
          _stationOrbitCamLocal.z,
          insideFocus,
        );
        const targetDist =
          tHit <= 1 ? Math.max(0.6, tHit * rawDist - 0.3) : rawDist;
        if (this.orbitPullDist < 0 || targetDist <= this.orbitPullDist) {
          this.orbitPullDist = targetDist;
        } else {
          this.orbitPullDist = THREE.MathUtils.damp(
            this.orbitPullDist,
            targetDist,
            12,
            dt,
          );
        }
        const appliedDist = Math.min(rawDist, this.orbitPullDist);
        this.orbitLastPullRatio = appliedDist / rawDist;
        _stationOrbitCamLocal
          .copy(_stationOrbitFocusLocal)
          .addScaledVector(_stationDirLocal, this.orbitLastPullRatio);
      } else {
        this.orbitLastPullRatio = 1;
      }

      stationManager.pushPointOutLocal(_stationOrbitCamLocal, 0.2, insideFocus);
      stationManager.localToWorld(_stationOrbitCamLocal, this.camera.position);
      const postDist = this.camera.position.distanceTo(this.controls.target);
      if (rawDist > 0.001) {
        this.orbitLastPullRatio = THREE.MathUtils.clamp(postDist / rawDist, 0.05, 1);
      }
    } else {
      this.orbitLastPullRatio = 1;
      this.orbitPullDist = -1;
    }
  }

  public update(
    dt: number,
    elapsed: number,
    params: {
      mode: CameraMode;
      shipPos: THREE.Vector3;
      shipQuat: THREE.Quaternion;
      speed: number;
      maxSpeed: number;
      reentryIntensity: number;
      landingState: LandingState;
      stationManager?: SpaceStationManager;
    },
  ): void {
    const {
      mode,
      shipPos,
      shipQuat,
      speed,
      maxSpeed,
      reentryIntensity,
      landingState,
      stationManager,
    } = params;

    const targetLandedBlend = landingState === 'landed' ? 1 : 0;
    this.landedCamBlend = THREE.MathUtils.damp(
      this.landedCamBlend,
      targetLandedBlend,
      targetLandedBlend > 0.5 ? 2.2 : 2.8,
      dt,
    );

    if (mode === 'orbit') {
      this.updateOrbitWithStationCollision(dt, shipPos, stationManager);
      return;
    }
    this.hasPrevOrbitShipPos = false;
    this.orbitLastPullRatio = 1;
    this.orbitPullDist = -1;

    const desiredNear = mode === 'cockpit' ? 0.08 : 0.6;
    if (this.camera.near !== desiredNear) {
      this.camera.near = desiredNear;
      this.camera.updateProjectionMatrix();
    }

    _shipForward.set(0, 0, -1).applyQuaternion(shipQuat);
    _shipUp.set(0, 1, 0).applyQuaternion(shipQuat);

    if (mode === 'chase') {
      const chaseBack = 16.0 * (1 + 0.25 * this.landedCamBlend);
      const chaseUp = 4.2 + 1.5 * this.landedCamBlend;
      const yawSway =
        THREE.MathUtils.degToRad(6) *
        Math.sin(elapsed * ((Math.PI * 2) / 14)) *
        this.landedCamBlend;

      _camOffset.copy(_shipForward).multiplyScalar(-chaseBack);
      if (Math.abs(yawSway) > 0.00001) {
        _yawQuat.setFromAxisAngle(_shipUp, yawSway);
        _camOffset.applyQuaternion(_yawQuat);
      }
      _desiredCamPos
        .copy(shipPos)
        .add(_camOffset)
        .addScaledVector(_shipUp, chaseUp);

      const lookForward = THREE.MathUtils.lerp(135, 5, this.landedCamBlend);
      _desiredLookAt
        .copy(shipPos)
        .addScaledVector(_shipForward, lookForward)
        .addScaledVector(_shipUp, 0.7 * this.landedCamBlend);
    } else {
      // cockpit: seated inside bubble canopy (0, 0.50, -0.14) framing HUD glass and legible MFDs
      _desiredCamPos
        .copy(shipPos)
        .addScaledVector(_shipForward, 0.14)
        .addScaledVector(_shipUp, 0.50);
      _desiredLookAt
        .copy(shipPos)
        .addScaledVector(_shipForward, 140)
        .addScaledVector(_shipUp, 0.48);
    }

    // Rigidly anchor camera to ship frame so high speed or sharp turns never lose the ship
    this.camera.position.copy(_desiredCamPos);

    if (reentryIntensity > 0.04 && !this.reducedMotion) {
      const shake = reentryIntensity * (mode === 'cockpit' ? 0.05 : 0.12);
      this.camera.position.x += Math.sin(elapsed * 53) * shake;
      this.camera.position.y += Math.cos(elapsed * 61) * shake;
    }

    if (this.impactShake > 0.005) {
      const impAmp = this.impactShake * (mode === 'cockpit' ? 0.22 : 0.48);
      this.camera.position.x += Math.sin(elapsed * 79) * impAmp;
      this.camera.position.y += Math.cos(elapsed * 97) * impAmp;
      this.camera.position.z += Math.sin(elapsed * 67) * impAmp * 0.6;
      this.impactShake = Math.max(0, this.impactShake - dt * 2.9);
    } else {
      this.impactShake = 0;
    }

    _camUp.copy(_shipUp);
    this.camera.up.copy(_camUp);

    _currentLookAt.copy(_desiredLookAt);
    this.camera.lookAt(_currentLookAt);

    const speedRatio = this.reducedMotion
      ? 0
      : THREE.MathUtils.clamp(speed / Math.max(maxSpeed, 1), 0, 1.3);
    const targetFov =
      mode === 'cockpit'
        ? 64 + speedRatio * 6 + (this.reducedMotion ? 0 : reentryIntensity * 2.5)
        : 60 + speedRatio * 10 + (this.reducedMotion ? 0 : reentryIntensity * 4.5);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  public updateTitleShowcase(
    dt: number,
    elapsed: number,
    shipPos: THREE.Vector3,
    shipQuat: THREE.Quaternion,
    planetManager: PlanetTerrainManager,
  ): void {
    if (this.camera.near !== 0.6) {
      this.camera.near = 0.6;
      this.camera.updateProjectionMatrix();
    }
    this.controls.enabled = false;

    _shipForward.set(0, 0, -1).applyQuaternion(shipQuat).normalize();
    _shipUp.set(0, 1, 0).applyQuaternion(shipQuat).normalize();
    _shipRight.crossVectors(_shipForward, _shipUp).normalize();

    const angle = -0.62 + Math.sin(elapsed * 0.14) * 0.34;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const radius = 13.8;
    const height = 3.1 + Math.sin(elapsed * 0.22) * 0.35;

    _camOffset
      .copy(_shipForward)
      .multiplyScalar(cosA * radius)
      .addScaledVector(_shipRight, sinA * radius);

    _desiredCamPos
      .copy(shipPos)
      .add(_camOffset)
      .addScaledVector(_shipUp, height);

    const camDist = _desiredCamPos.length();
    if (camDist > 0.001) {
      _radialDir.copy(_desiredCamPos).divideScalar(camDist);
      const minSurfaceR =
        planetManager.getRenderedSurfaceRadiusAt(
          _radialDir.x,
          _radialDir.y,
          _radialDir.z,
        ) + 1.8;
      if (camDist < minSurfaceR) {
        _desiredCamPos.copy(_radialDir).multiplyScalar(minSurfaceR);
      }
    }

    _desiredLookAt
      .copy(shipPos)
      .addScaledVector(_shipRight, -2.6)
      .addScaledVector(_shipForward, 1.4)
      .addScaledVector(_shipUp, 1.15);

    this.camera.position.copy(_desiredCamPos);
    _camUp.copy(_shipUp);
    this.camera.up.copy(_camUp);
    _currentLookAt.copy(_desiredLookAt);
    this.camera.lookAt(_currentLookAt);

    if (Math.abs(this.camera.fov - 58) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 58, 5, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  public updateCharacter(
    dt: number,
    params: {
      shipOrbitMode: boolean;
      characterCamera: CharacterCameraMode;
      charPos: THREE.Vector3;
      upDir: THREE.Vector3;
      rightDir: THREE.Vector3;
      aimDir: THREE.Vector3;
      speed: number;
      activeBody: LandingBody;
      planetManager: PlanetTerrainManager;
      stationManager?: SpaceStationManager;
    },
  ): void {
    const {
      shipOrbitMode,
      characterCamera,
      charPos,
      upDir,
      rightDir,
      aimDir,
      speed,
      activeBody,
      planetManager,
      stationManager,
    } = params;

    if (shipOrbitMode) {
      _charPivot.copy(charPos).addScaledVector(upDir, 1.1);
      this.updateOrbitWithStationCollision(dt, _charPivot, stationManager);
      this.interiorCamActive = false;
      this.interiorTransitionTimer = 0;
      this.hasPrevCharCamLocal = false;
      this.charCamPullDist = -1;
      return;
    }
    this.hasPrevOrbitShipPos = false;
    this.orbitLastPullRatio = 1;
    this.orbitPullDist = -1;

    const desiredNear = characterCamera === 'first' ? 0.06 : 0.12;
    if (this.camera.near !== desiredNear) {
      this.camera.near = desiredNear;
      this.camera.updateProjectionMatrix();
    }

    const nearStation = Boolean(
      stationManager &&
        (activeBody === 'station' || stationManager.isNearStation(charPos, 30)),
    );

    if (characterCamera === 'first') {
      // 1st-person view inside astronaut helmet eye level + station safety push-out
      _desiredCamPos.copy(charPos).addScaledVector(upDir, 1.5);
      if (nearStation && stationManager) {
        stationManager.worldToLocal(charPos, _stationDirLocal);
        this.interiorCamActive = stationManager.isInsideInteriorLocal(
          _stationDirLocal.x,
          _stationDirLocal.y,
          _stationDirLocal.z,
          this.interiorCamActive ? 0.5 : -0.5,
        );
        stationManager.worldToLocal(_desiredCamPos, _stationCamLocal);
        stationManager.pushPointOutLocal(_stationCamLocal, 0.12, this.interiorCamActive);
        stationManager.localToWorld(_stationCamLocal, _desiredCamPos);
      } else {
        this.interiorCamActive = false;
      }
      this.interiorTransitionTimer = 0;
      this.hasPrevCharCamLocal = false;
      this.charCamPullDist = -1;
      _desiredLookAt.copy(_desiredCamPos).addScaledVector(aimDir, 45);
    } else {
      // No Man's Sky style over-the-right-shoulder 3rd-person camera
      _charPivot.copy(charPos).addScaledVector(upDir, 1.44);
      _desiredCamPos
        .copy(_charPivot)
        .addScaledVector(aimDir, -2.9)
        .addScaledVector(rightDir, 0.52)
        .addScaledVector(upDir, 0.22);

      if (nearStation && stationManager) {
        stationManager.worldToLocal(charPos, _stationDirLocal);
        const nextInside = stationManager.isInsideInteriorLocal(
          _stationDirLocal.x,
          _stationDirLocal.y,
          _stationDirLocal.z,
          this.interiorCamActive ? 0.5 : -0.5,
        );
        if (nextInside !== this.interiorCamActive) {
          this.interiorCamActive = nextInside;
          this.interiorTransitionTimer = 0.2;
          this.charCamPullDist = -1;
        }

        stationManager.worldToLocal(_charPivot, _stationPivotLocal);
        stationManager.worldToLocal(_desiredCamPos, _stationCamLocal);

        if (this.interiorCamActive) {
          const ib = stationManager.getInteriorBounds();
          _stationCamLocal.y = Math.max(ib.floorMinY + 0.25, _stationCamLocal.y);
          const camR = Math.hypot(_stationCamLocal.x, _stationCamLocal.z);
          if (camR <= ib.coreOuterRadius) {
            const maxCoreR = ib.coreOuterRadius - ib.coreCamMargin;
            if (camR > maxCoreR) {
              const s = maxCoreR / camR;
              _stationCamLocal.x *= s;
              _stationCamLocal.z *= s;
            }
            const inAtrium =
              Math.abs(_stationCamLocal.x) <= ib.atriumHalfExtent &&
              Math.abs(_stationCamLocal.z) <= ib.atriumHalfExtent;
            const maxCeil = (inAtrium ? ib.atriumMaxY : ib.ringMaxY) - 0.35;
            _stationCamLocal.y = Math.min(_stationCamLocal.y, maxCeil);
          } else if (camR <= ib.corridorMaxR) {
            const maxLat = ib.corridorHalfWidth - 0.25;
            if (Math.abs(_stationCamLocal.z) >= Math.abs(_stationCamLocal.x)) {
              _stationCamLocal.x = THREE.MathUtils.clamp(
                _stationCamLocal.x,
                -maxLat,
                maxLat,
              );
            } else {
              _stationCamLocal.z = THREE.MathUtils.clamp(
                _stationCamLocal.z,
                -maxLat,
                maxLat,
              );
            }
            _stationCamLocal.y = THREE.MathUtils.clamp(
              _stationCamLocal.y,
              ib.floorMinY + 0.25,
              ib.corridorMaxY - 0.3,
            );
          }
          // Pull-in around interior pillars & closed doors
          _stationDirLocal.subVectors(_stationCamLocal, _stationPivotLocal);
          const rawIntDist = _stationDirLocal.length();
          if (rawIntDist > 0.001) {
            const tHit = stationManager.raycastCameraSegmentLocal(
              _stationPivotLocal.x,
              _stationPivotLocal.y,
              _stationPivotLocal.z,
              _stationCamLocal.x,
              _stationCamLocal.y,
              _stationCamLocal.z,
              true,
            );
            if (tHit <= 1) {
              const clampedDist = Math.max(0.6, tHit * rawIntDist - 0.25);
              _stationCamLocal
                .copy(_stationPivotLocal)
                .addScaledVector(_stationDirLocal, clampedDist / rawIntDist);
            }
          }
          stationManager.pushPointOutLocal(_stationCamLocal, 0.16, true);
        } else {
          // Exterior station camera: segment pull-in + smooth recovery + safety push-out
          _stationDirLocal.subVectors(_stationCamLocal, _stationPivotLocal);
          const rawDist = _stationDirLocal.length();
          if (rawDist > 0.001) {
            const tHit = stationManager.raycastCameraSegmentLocal(
              _stationPivotLocal.x,
              _stationPivotLocal.y,
              _stationPivotLocal.z,
              _stationCamLocal.x,
              _stationCamLocal.y,
              _stationCamLocal.z,
              false,
            );
            const targetDist =
              tHit <= 1 ? Math.max(0.6, tHit * rawDist - 0.3) : rawDist;
            if (this.charCamPullDist < 0 || targetDist <= this.charCamPullDist) {
              this.charCamPullDist = targetDist;
            } else {
              this.charCamPullDist = THREE.MathUtils.damp(
                this.charCamPullDist,
                targetDist,
                12,
                dt,
              );
            }
            const appliedDist = Math.min(rawDist, this.charCamPullDist);
            _stationCamLocal
              .copy(_stationPivotLocal)
              .addScaledVector(_stationDirLocal, appliedDist / rawDist);
          }
          stationManager.pushPointOutLocal(_stationCamLocal, 0.18, false);
        }

        if (this.interiorTransitionTimer > 0 && this.hasPrevCharCamLocal) {
          this.interiorTransitionTimer = Math.max(
            0,
            this.interiorTransitionTimer - dt,
          );
          const u = this.interiorTransitionTimer / 0.2;
          const smoothU = u * u * (3 - 2 * u);
          _stationCamLocal.lerp(this.prevCharCamLocal, smoothU);
          stationManager.pushPointOutLocal(
            _stationCamLocal,
            0.16,
            this.interiorCamActive,
          );
        }
        this.prevCharCamLocal.copy(_stationCamLocal);
        this.hasPrevCharCamLocal = true;
        stationManager.localToWorld(_stationCamLocal, _desiredCamPos);
      } else {
        this.interiorCamActive = false;
        this.interiorTransitionTimer = 0;
        this.hasPrevCharCamLocal = false;
        this.charCamPullDist = -1;

        if (activeBody === 'moon') {
          const moon = planetManager.getMoonState();
          _camRadial.subVectors(_desiredCamPos, moon.center);
          const camDist = _camRadial.length();
          const minR = moon.radius + 0.35;
          if (camDist < minR) {
            if (camDist > 0.0001) {
              _camRadial.divideScalar(camDist);
            } else {
              _camRadial.copy(upDir);
            }
            _desiredCamPos.copy(moon.center).addScaledVector(_camRadial, minR);
          }
        } else {
          const camDist = _desiredCamPos.length();
          if (camDist > 0.0001) {
            _camRadial.copy(_desiredCamPos).divideScalar(camDist);
            const surfR = planetManager.getRenderedSurfaceRadiusAt(
              _camRadial.x,
              _camRadial.y,
              _camRadial.z,
            );
            const minR = surfR + 0.35;
            if (camDist < minR) {
              _desiredCamPos.copy(_camRadial).multiplyScalar(minR);
            }
          }
        }
      }

      _desiredLookAt.copy(_charPivot).addScaledVector(aimDir, 18);
    }

    this.camera.position.copy(_desiredCamPos);
    _camUp.copy(upDir);
    this.camera.up.copy(_camUp);
    _currentLookAt.copy(_desiredLookAt);
    this.camera.lookAt(_currentLookAt);

    const speedBoost = this.reducedMotion ? 0 : THREE.MathUtils.clamp(speed / 18, 0, 1);
    const targetFov =
      (characterCamera === 'first' ? 70 : 64) + speedBoost * 5;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  public dispose(): void {
    this.controls.dispose();
  }
}
