import * as THREE from 'three';

export interface BeaconModelHandle {
  group: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  core: THREE.Mesh;
  beam: THREE.Mesh;
  update: (elapsed: number, dt: number) => void;
  dispose: () => void;
}

export function createBeaconModel(
  isMobileOrSoftware = false,
): BeaconModelHandle {
  const group = new THREE.Group();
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

  const ringMat = trackMat(
    isMobileOrSoftware
      ? new THREE.MeshLambertMaterial({
          color: 0xfacc15,
          emissive: 0xca8a04,
          emissiveIntensity: 0.55,
        })
      : new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          metalness: 0.85,
          roughness: 0.2,
          emissive: 0xca8a04,
          emissiveIntensity: 0.45,
        }),
  );

  const innerMat = trackMat(
    isMobileOrSoftware
      ? new THREE.MeshLambertMaterial({
          color: 0xfef08a,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.85,
        })
      : new THREE.MeshStandardMaterial({
          color: 0xfef08a,
          metalness: 0.65,
          roughness: 0.25,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.8,
        }),
  );

  const coreMat = trackMat(
    isMobileOrSoftware
      ? new THREE.MeshLambertMaterial({
          color: 0xffffff,
          emissive: 0xf59e0b,
          emissiveIntensity: 1.6,
        })
      : new THREE.MeshStandardMaterial({
          color: 0xffffff,
          metalness: 0.2,
          roughness: 0.1,
          emissive: 0xf59e0b,
          emissiveIntensity: 1.6,
        }),
  );

  const beamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const baseMat = trackMat(
    isMobileOrSoftware
      ? new THREE.MeshLambertMaterial({
          color: 0x2c3a4f,
        })
      : new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          metalness: 0.8,
          roughness: 0.5,
        }),
  );

  const baseGeo = trackGeo(new THREE.CylinderGeometry(2.6, 3.0, 0.45, 14, 1, true));
  const baseRing = new THREE.Mesh(baseGeo, baseMat);
  baseRing.position.y = -2.2;
  group.add(baseRing);

  const outerGeo = trackGeo(new THREE.TorusGeometry(2.4, 0.14, 8, 24));
  const outerRing = new THREE.Mesh(outerGeo, ringMat);
  group.add(outerRing);

  const innerGeo = trackGeo(new THREE.TorusGeometry(1.65, 0.11, 8, 20));
  const innerRing = new THREE.Mesh(innerGeo, innerMat);
  group.add(innerRing);

  const coreGeo = trackGeo(new THREE.OctahedronGeometry(0.85, 0));
  const core = new THREE.Mesh(coreGeo, coreMat);
  group.add(core);

  const beamGeo = trackGeo(new THREE.CylinderGeometry(0.45, 1.35, 36, 10, 1, true));
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.y = 14;
  group.add(beam);



  return {
    group,
    outerRing,
    innerRing,
    core,
    beam,
    update: (elapsed: number, dt: number) => {
      outerRing.rotation.y += dt * 1.1;
      outerRing.rotation.x = Math.sin(elapsed * 0.9) * 0.4;
      innerRing.rotation.x += dt * 1.5;
      innerRing.rotation.z += dt * 0.8;
      core.rotation.y -= dt * 1.8;
      core.position.y = Math.sin(elapsed * 2.4) * 0.32;
      beamMat.opacity = 0.2 + Math.sin(elapsed * 3.0) * 0.06;
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
