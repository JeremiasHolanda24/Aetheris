import * as THREE from 'three';
import { OtherDrawBreakdown } from '../types/simulation';
import { TreeCollider } from './FloraManager';
import { ShipModelHandle } from './proceduralModels';

const _debugTreeDir = new THREE.Vector3();
const _debugTreeUp = new THREE.Vector3(0, 1, 0);

export function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export function formatWorstFrameCulprit(
  tPhysics: number,
  tTerrain: number,
  tFlora: number,
  tParticles: number,
  tCharacter: number,
  tCamHud: number,
  tRender: number,
  progBefore: number,
  progAfter: number,
): string {
  let maxName = 'física';
  let maxVal = tPhysics;
  if (tTerrain > maxVal) {
    maxVal = tTerrain;
    maxName = 'terreno';
  }
  if (tFlora > maxVal) {
    maxVal = tFlora;
    maxName = 'flora';
  }
  if (tParticles > maxVal) {
    maxVal = tParticles;
    maxName = 'partículas';
  }
  if (tCharacter > maxVal) {
    maxVal = tCharacter;
    maxName = 'personagem';
  }
  if (tCamHud > maxVal) {
    maxVal = tCamHud;
    maxName = 'câmera/HUD';
  }
  if (tRender > maxVal) {
    maxVal = tRender;
    maxName = 'render';
  }
  const msStr = maxVal >= 10 ? String(Math.round(maxVal)) : maxVal.toFixed(1);
  if (maxName === 'render') {
    if (progBefore !== progAfter) {
      return `render ${msStr} ms (prog ${progBefore}→${progAfter})`;
    }
    return `render ${msStr} ms (prog ${progAfter})`;
  }
  return `${maxName} ${msStr} ms`;
}

/**
 * Owns collider wireframe debug meshes and scene draw-call tag auditing.
 * Zero per-frame allocations.
 */
export class FlightDebugAudit {
  private built = false;
  private readonly shipCollidersDebugGroup = new THREE.Group();
  private readonly shipGearDebugLines: THREE.LineSegments[] = [];
  private readonly treeCollidersDebugGroup = new THREE.Group();
  private readonly treeColliderPool: THREE.LineSegments[] = [];
  private readonly debugTrees: TreeCollider[] = [];
  private debugBoxEdgesGeo: THREE.EdgesGeometry | null = null;
  private debugTreeWireGeo: THREE.WireframeGeometry | null = null;
  private debugShipMat: THREE.LineBasicMaterial | null = null;
  private debugGearMat: THREE.LineBasicMaterial | null = null;
  private debugTreeMat: THREE.LineBasicMaterial | null = null;

  public lastOtherAudit = -10;
  public readonly otherBreakdown: OtherDrawBreakdown = {
    nave: 0,
    alvo: 0,
    fundo: 0,
    atmLua: 0,
    fx: 0,
  };

  public ensure(
    scene: THREE.Scene,
    shipRoot: THREE.Object3D,
    shipModel: ShipModelHandle,
  ): void {
    if (this.built) return;
    this.built = true;

    const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.debugBoxEdgesGeo = new THREE.EdgesGeometry(unitBoxGeo);
    unitBoxGeo.dispose();

    const unitTreeCylGeo = new THREE.CylinderGeometry(0.72, 0.72, 1, 10, 1, true);
    this.debugTreeWireGeo = new THREE.WireframeGeometry(unitTreeCylGeo);
    unitTreeCylGeo.dispose();

    this.debugShipMat = new THREE.LineBasicMaterial({ color: 0x22d3ee });
    this.debugGearMat = new THREE.LineBasicMaterial({ color: 0xfbbf24 });
    this.debugTreeMat = new THREE.LineBasicMaterial({ color: 0x4ade80 });

    this.shipCollidersDebugGroup.visible = false;
    this.shipCollidersDebugGroup.userData.perfTag = 'fx';
    for (let i = 0; i < shipModel.colliders.length; i++) {
      const col = shipModel.colliders[i];
      const line = new THREE.LineSegments(
        this.debugBoxEdgesGeo,
        col.requiresGear ? this.debugGearMat : this.debugShipMat,
      );
      line.position.set(
        (col.min.x + col.max.x) * 0.5,
        (col.min.y + col.max.y) * 0.5,
        (col.min.z + col.max.z) * 0.5,
      );
      line.scale.set(
        col.max.x - col.min.x,
        col.max.y - col.min.y,
        col.max.z - col.min.z,
      );
      line.userData.perfTag = 'fx';
      this.shipCollidersDebugGroup.add(line);
      if (col.requiresGear) {
        this.shipGearDebugLines.push(line);
      }
    }
    shipRoot.add(this.shipCollidersDebugGroup);

    this.treeCollidersDebugGroup.visible = false;
    this.treeCollidersDebugGroup.userData.perfTag = 'fx';
    for (let i = 0; i < 64; i++) {
      const line = new THREE.LineSegments(
        this.debugTreeWireGeo,
        this.debugTreeMat,
      );
      line.visible = false;
      line.frustumCulled = false;
      line.userData.perfTag = 'fx';
      this.treeCollidersDebugGroup.add(line);
      this.treeColliderPool.push(line);
    }
    scene.add(this.treeCollidersDebugGroup);
  }

  public setVisible(showShip: boolean, showTrees: boolean): void {
    if (!this.built) return;
    this.shipCollidersDebugGroup.visible = showShip;
    this.treeCollidersDebugGroup.visible = showTrees;
  }

  public hideAll(): void {
    this.setVisible(false, false);
  }

  public resetAuditTimer(): void {
    this.lastOtherAudit = -10;
  }

  private incrementPerfTag(tag: string): void {
    switch (tag) {
      case 'nave':
        this.otherBreakdown.nave++;
        break;
      case 'alvo':
        this.otherBreakdown.alvo++;
        break;
      case 'fundo':
        this.otherBreakdown.fundo++;
        break;
      case 'atmLua':
        this.otherBreakdown.atmLua++;
        break;
      case 'fx':
        this.otherBreakdown.fx++;
        break;
    }
  }

  private visitPerfObject(obj: THREE.Object3D, inheritedTag?: string): void {
    if (!obj.visible) return;
    const tag = (obj.userData?.perfTag as string | undefined) ?? inheritedTag;
    if (tag === 'flora') return;
    if (tag) {
      const inst = obj as THREE.InstancedMesh;
      const mesh = obj as THREE.Mesh;
      const pts = obj as THREE.Points;
      const line = obj as THREE.Line;
      if (inst.isInstancedMesh) {
        if (inst.count > 0) {
          this.incrementPerfTag(tag);
        }
      } else if (mesh.isMesh || pts.isPoints || line.isLine) {
        this.incrementPerfTag(tag);
      }
    }
    const children = obj.children;
    for (let i = 0; i < children.length; i++) {
      this.visitPerfObject(children[i], tag);
    }
  }

  public auditOtherDraws(scene: THREE.Scene): void {
    this.otherBreakdown.nave = 0;
    this.otherBreakdown.alvo = 0;
    this.otherBreakdown.fundo = 0;
    this.otherBreakdown.atmLua = 0;
    this.otherBreakdown.fx = 0;
    const roots = scene.children;
    for (let i = 0; i < roots.length; i++) {
      this.visitPerfObject(roots[i]);
    }
  }

  public update(
    scene: THREE.Scene,
    elapsed: number,
    focusPos: THREE.Vector3,
    showColliders: boolean,
    shipGroupQuat: THREE.Quaternion,
    gearT: number,
    queryTrees: ((pos: THREE.Vector3, out: TreeCollider[]) => number) | null,
  ): void {
    if (elapsed - this.lastOtherAudit >= 1.0) {
      this.lastOtherAudit = elapsed;
      this.auditOtherDraws(scene);
    }

    if (showColliders && this.built) {
      this.shipCollidersDebugGroup.quaternion.copy(shipGroupQuat);
      const gearVisible = gearT > 0.2;
      for (let i = 0; i < this.shipGearDebugLines.length; i++) {
        this.shipGearDebugLines[i].visible = gearVisible;
      }

      const treeCount = queryTrees ? queryTrees(focusPos, this.debugTrees) : 0;
      const limit = Math.min(treeCount, this.treeColliderPool.length);
      for (let i = 0; i < limit; i++) {
        const tree = this.debugTrees[i];
        const line = this.treeColliderPool[i];
        line.visible = true;
        line.position.set(
          tree.x + tree.nx * tree.height * 0.5,
          tree.y + tree.ny * tree.height * 0.5,
          tree.z + tree.nz * tree.height * 0.5,
        );
        _debugTreeDir.set(tree.nx, tree.ny, tree.nz);
        line.quaternion.setFromUnitVectors(_debugTreeUp, _debugTreeDir);
        line.scale.set(1, tree.height, 1);
      }
      for (let i = limit; i < this.treeColliderPool.length; i++) {
        this.treeColliderPool[i].visible = false;
      }
    }
  }

  public dispose(scene: THREE.Scene, shipRoot: THREE.Object3D): void {
    if (this.built) {
      shipRoot.remove(this.shipCollidersDebugGroup);
      scene.remove(this.treeCollidersDebugGroup);
    }
    this.debugBoxEdgesGeo?.dispose();
    this.debugTreeWireGeo?.dispose();
    this.debugShipMat?.dispose();
    this.debugGearMat?.dispose();
    this.debugTreeMat?.dispose();
  }
}
