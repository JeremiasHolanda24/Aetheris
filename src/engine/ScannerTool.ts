import * as THREE from 'three';
import { ScannerMode } from '../types/simulation';

const _muzzleWorld = new THREE.Vector3();
const _hitTarget = new THREE.Vector3();
const _beamDir = new THREE.Vector3();
const _beamMid = new THREE.Vector3();
const _unitY = new THREE.Vector3(0, 1, 0);
const _beamQuat = new THREE.Quaternion();

const COLOR_SCAN = 0x38bdf8;
const COLOR_MINE = 0xf59e0b;

/**
 * Lightweight 1st-person handheld multi-tool / scanner viewmodel attached to the camera,
 * plus a pooled world-space laser beam for scanning flora/minerals and collecting resources.
 */
export class ScannerTool {
  public readonly root: THREE.Group;
  private readonly beamMesh: THREE.Mesh;
  private readonly beamMat: THREE.MeshBasicMaterial;
  private readonly muzzleMarker: THREE.Object3D;
  private readonly screenMat: THREE.MeshBasicMaterial;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly ledMat: THREE.MeshBasicMaterial;
  private readonly accentMat: THREE.MeshBasicMaterial;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private currentMode: ScannerMode = 'scan';
  private bobPhase = 0;

  private readonly basePos = new THREE.Vector3(0.32, -0.24, -0.86);
  private readonly baseRot = new THREE.Euler(0.06, -0.14, 0.04);

  constructor(camera: THREE.Camera, scene: THREE.Scene) {
    this.root = new THREE.Group();
    this.root.name = 'HandheldScannerTool';
    this.root.userData.perfTag = 'nave';
    this.root.position.copy(this.basePos);
    this.root.rotation.copy(this.baseRot);
    this.root.visible = false;

    const bodyGeo = new THREE.BoxGeometry(0.115, 0.105, 0.34);
    const bodyMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.castShadow = false;
    body.receiveShadow = false;
    this.root.add(body);

    const noseGeo = new THREE.BoxGeometry(0.095, 0.088, 0.12);
    const noseMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const nose = new THREE.Mesh(noseGeo, noseMat);
    nose.position.set(0, 0.008, -0.2);
    this.root.add(nose);

    const gripGeo = new THREE.BoxGeometry(0.072, 0.16, 0.085);
    const gripMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
    const grip = new THREE.Mesh(gripGeo, gripMat);
    grip.position.set(0, -0.105, 0.09);
    grip.rotation.x = 0.36;
    this.root.add(grip);

    const accentGeo = new THREE.BoxGeometry(0.122, 0.016, 0.28);
    this.accentMat = new THREE.MeshBasicMaterial({ color: COLOR_SCAN });
    const accent = new THREE.Mesh(accentGeo, this.accentMat);
    accent.position.set(0, 0.024, -0.02);
    this.root.add(accent);

    // Compact rear diagnostic screen visible in 1st-person view
    const screenGeo = new THREE.PlaneGeometry(0.078, 0.044);
    this.screenMat = new THREE.MeshBasicMaterial({
      color: COLOR_SCAN,
      transparent: true,
      opacity: 0.85,
    });
    const screen = new THREE.Mesh(screenGeo, this.screenMat);
    screen.position.set(-0.006, 0.056, 0.125);
    screen.rotation.x = -0.58;
    this.root.add(screen);

    // Emitter lens ring
    const ringGeo = new THREE.TorusGeometry(0.031, 0.007, 6, 14);
    this.ringMat = new THREE.MeshBasicMaterial({ color: COLOR_SCAN });
    const ring = new THREE.Mesh(ringGeo, this.ringMat);
    ring.position.set(0, 0.008, -0.262);
    this.root.add(ring);

    // Small status LED on top edge
    const ledGeo = new THREE.BoxGeometry(0.022, 0.012, 0.022);
    this.ledMat = new THREE.MeshBasicMaterial({ color: COLOR_SCAN });
    const led = new THREE.Mesh(ledGeo, this.ledMat);
    led.position.set(0.036, 0.06, -0.09);
    this.root.add(led);

    this.muzzleMarker = new THREE.Object3D();
    this.muzzleMarker.position.set(0, 0.008, -0.27);
    this.root.add(this.muzzleMarker);

    // Pooled world-space beam (Cylinder along +Y scaled to hit distance)
    const beamGeo = new THREE.CylinderGeometry(0.014, 0.028, 1, 6, 1, true);
    this.beamMat = new THREE.MeshBasicMaterial({
      color: COLOR_SCAN,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.beamMesh = new THREE.Mesh(beamGeo, this.beamMat);
    this.beamMesh.visible = false;
    this.beamMesh.frustumCulled = false;
    this.beamMesh.userData.perfTag = 'fx';

    this.geometries.push(
      bodyGeo,
      noseGeo,
      gripGeo,
      accentGeo,
      screenGeo,
      ringGeo,
      ledGeo,
      beamGeo,
    );
    this.materials.push(
      bodyMat,
      noseMat,
      gripMat,
      this.accentMat,
      this.screenMat,
      this.ringMat,
      this.ledMat,
      this.beamMat,
    );

    camera.add(this.root);
    scene.add(this.beamMesh);
  }

  public setMode(mode: ScannerMode): void {
    if (this.currentMode === mode) return;
    this.currentMode = mode;
    const hex = mode === 'scan' ? COLOR_SCAN : COLOR_MINE;
    this.accentMat.color.setHex(hex);
    this.screenMat.color.setHex(hex);
    this.ringMat.color.setHex(hex);
    this.ledMat.color.setHex(hex);
    this.beamMat.color.setHex(hex);
  }

  public update(
    dt: number,
    elapsed: number,
    visible: boolean,
    mode: ScannerMode,
    moveSpeed: number,
    beamActive: boolean,
    hitX: number,
    hitY: number,
    hitZ: number,
  ): void {
    if (!visible) {
      this.root.visible = false;
      this.beamMesh.visible = false;
      return;
    }

    this.root.visible = true;
    this.setMode(mode);

    const speedFactor = Math.min(1, moveSpeed / 6);
    this.bobPhase += dt * (2.2 + speedFactor * 6.8);

    const bobX = Math.cos(this.bobPhase * 0.5) * (0.004 + speedFactor * 0.01);
    const bobY = Math.sin(this.bobPhase) * (0.004 + speedFactor * 0.011);
    const jitterZ =
      beamActive && mode === 'mine' ? Math.sin(elapsed * 58) * 0.008 : 0;

    this.root.position.set(
      this.basePos.x + bobX,
      this.basePos.y + bobY + (beamActive ? 0.012 : 0),
      this.basePos.z + jitterZ,
    );
    this.root.rotation.set(
      this.baseRot.x + (beamActive ? 0.035 : 0),
      this.baseRot.y + (beamActive ? 0.04 : 0),
      this.baseRot.z,
    );

    // Subtle emissive pulse while actively scanning/mining
    const pulse = beamActive ? 0.65 + 0.35 * Math.sin(elapsed * 14) : 0.78;
    this.screenMat.opacity = beamActive ? pulse : 0.62;

    if (beamActive) {
      this.root.updateMatrixWorld(true);
      this.muzzleMarker.getWorldPosition(_muzzleWorld);
      _hitTarget.set(hitX, hitY, hitZ);
      _beamDir.subVectors(_hitTarget, _muzzleWorld);
      const len = _beamDir.length();
      if (len > 0.25) {
        _beamDir.divideScalar(len);
        _beamMid.addVectors(_muzzleWorld, _hitTarget).multiplyScalar(0.5);
        _beamQuat.setFromUnitVectors(_unitY, _beamDir);
        this.beamMesh.position.copy(_beamMid);
        this.beamMesh.quaternion.copy(_beamQuat);
        const thick =
          mode === 'mine'
            ? 1.0 + 0.35 * Math.sin(elapsed * 42)
            : 0.7 + 0.22 * Math.sin(elapsed * 20);
        this.beamMesh.scale.set(thick, len, thick);
        this.beamMat.opacity =
          mode === 'mine'
            ? 0.65 + 0.25 * Math.sin(elapsed * 32)
            : 0.42 + 0.22 * Math.sin(elapsed * 16);
        this.beamMesh.visible = true;
      } else {
        this.beamMesh.visible = false;
      }
    } else {
      this.beamMesh.visible = false;
    }
  }

  public dispose(): void {
    this.root.parent?.remove(this.root);
    this.beamMesh.parent?.remove(this.beamMesh);
    for (let i = 0; i < this.geometries.length; i++) {
      this.geometries[i].dispose();
    }
    for (let i = 0; i < this.materials.length; i++) {
      this.materials[i].dispose();
    }
  }
}
