import * as THREE from 'three';

const FX_COUNT = 96;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scl = new THREE.Vector3();
const _t1 = new THREE.Vector3();
const _t2 = new THREE.Vector3();
const _col = new THREE.Color();
const _zero = new THREE.Matrix4().makeScale(0, 0, 0);

export const DUST_COLOR_DEFAULT = new THREE.Color(0xcab897);
export const DUST_COLOR_STATION = new THREE.Color(0x9fb4c8);
export const SMOKE_LIGHT = new THREE.Color(0x8a8f96);
export const SMOKE_DARK = new THREE.Color(0x2b2e33);
export const SPARK_COLOR = new THREE.Color(0xffb347);

/**
 * Pool sem alocação (1 draw call) de partículas para poeira de pouso, poeira dos
 * propulsores perto do chão, fumaça do casco danificado e faíscas de impacto.
 */
export class DustFx {
  public readonly root = new THREE.Group();

  private readonly geo = new THREE.IcosahedronGeometry(1, 0);
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly mesh: THREE.InstancedMesh;
  private readonly px = new Float32Array(FX_COUNT);
  private readonly py = new Float32Array(FX_COUNT);
  private readonly pz = new Float32Array(FX_COUNT);
  private readonly vx = new Float32Array(FX_COUNT);
  private readonly vy = new Float32Array(FX_COUNT);
  private readonly vz = new Float32Array(FX_COUNT);
  private readonly age = new Float32Array(FX_COUNT);
  private readonly life = new Float32Array(FX_COUNT);
  private readonly baseScale = new Float32Array(FX_COUNT);
  private readonly grow = new Float32Array(FX_COUNT);
  private readonly drag = new Float32Array(FX_COUNT);
  private cursor = 0;
  private activeCount = 0;
  /** 0..1, vindo da qualidade gráfica (reduz a quantidade de partículas). */
  public countRatio = 1;

  constructor() {
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      fog: false,
    });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, FX_COUNT);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.name = 'DustFx';
    for (let i = 0; i < FX_COUNT; i++) {
      this.mesh.setMatrixAt(i, _zero);
      this.mesh.setColorAt(i, DUST_COLOR_DEFAULT);
    }
    this.root.add(this.mesh);
  }

  private spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    scale: number,
    grow: number,
    drag: number,
    color: THREE.Color,
  ): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % FX_COUNT;
    this.px[i] = x;
    this.py[i] = y;
    this.pz[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.age[i] = 0;
    this.life[i] = life;
    this.baseScale[i] = scale;
    this.grow[i] = grow;
    this.drag[i] = drag;
    this.mesh.setColorAt(i, color);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.visible = true;
  }

  private tangents(normal: THREE.Vector3): void {
    if (Math.abs(normal.y) < 0.9) _t1.set(0, 1, 0);
    else _t1.set(1, 0, 0);
    _t1.crossVectors(_t1, normal).normalize();
    _t2.crossVectors(normal, _t1).normalize();
  }

  /** Anel de poeira que se espalha pelo chão no pouso. strength 0..1. */
  public spawnLandingRing(
    pos: THREE.Vector3,
    normal: THREE.Vector3,
    color: THREE.Color,
    strength = 1,
  ): void {
    this.tangents(normal);
    const n = Math.max(4, Math.round((16 + strength * 12) * this.countRatio));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const off = 1.2 + Math.random() * 1.2;
      const sp = 3.2 + Math.random() * 3.6 * (0.6 + strength);
      this.spawn(
        pos.x - normal.x * 1.0 + (_t1.x * ca + _t2.x * sa) * off,
        pos.y - normal.y * 1.0 + (_t1.y * ca + _t2.y * sa) * off,
        pos.z - normal.z * 1.0 + (_t1.z * ca + _t2.z * sa) * off,
        (_t1.x * ca + _t2.x * sa) * sp + normal.x * (0.4 + Math.random() * 0.9),
        (_t1.y * ca + _t2.y * sa) * sp + normal.y * (0.4 + Math.random() * 0.9),
        (_t1.z * ca + _t2.z * sa) * sp + normal.z * (0.4 + Math.random() * 0.9),
        1.3 + Math.random() * 0.9,
        0.55 + Math.random() * 0.4,
        1.9,
        2.2,
        color,
      );
    }
  }

  /** Poeira levantada pelos propulsores perto do solo. intensity 0..1. */
  public spawnThrusterKick(
    ground: THREE.Vector3,
    normal: THREE.Vector3,
    color: THREE.Color,
    intensity: number,
  ): void {
    this.tangents(normal);
    const n = Math.max(1, Math.round(3 * intensity * this.countRatio));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const sp = 4 + Math.random() * 5 * intensity;
      this.spawn(
        ground.x + normal.x * 0.3,
        ground.y + normal.y * 0.3,
        ground.z + normal.z * 0.3,
        (_t1.x * ca + _t2.x * sa) * sp + normal.x * 0.8,
        (_t1.y * ca + _t2.y * sa) * sp + normal.y * 0.8,
        (_t1.z * ca + _t2.z * sa) * sp + normal.z * 0.8,
        0.9 + Math.random() * 0.6,
        0.45 + Math.random() * 0.3,
        1.7,
        2.6,
        color,
      );
    }
  }

  /** Fumaça subindo da nave danificada. dark 0..1 (0 = clara, 1 = escura). */
  public spawnSmoke(
    pos: THREE.Vector3,
    up: THREE.Vector3,
    dark: number,
  ): void {
    if (Math.random() > this.countRatio) return;
    _col.copy(SMOKE_LIGHT).lerp(SMOKE_DARK, dark);
    this.spawn(
      pos.x,
      pos.y,
      pos.z,
      up.x * (1.2 + Math.random()) + (Math.random() - 0.5) * 0.6,
      up.y * (1.2 + Math.random()) + (Math.random() - 0.5) * 0.6,
      up.z * (1.2 + Math.random()) + (Math.random() - 0.5) * 0.6,
      1.8 + Math.random() * 1.2,
      0.28 + Math.random() * 0.16,
      3.2,
      0.8,
      _col,
    );
  }

  /** Faíscas (impacto ou curto-circuito). */
  public spawnSparks(pos: THREE.Vector3, count: number): void {
    const n = Math.max(1, Math.round(count * Math.max(0.5, this.countRatio)));
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const sp = 4 + Math.random() * 6;
      this.spawn(
        pos.x,
        pos.y,
        pos.z,
        r * Math.cos(a) * sp,
        u * sp,
        r * Math.sin(a) * sp,
        0.35 + Math.random() * 0.3,
        0.08 + Math.random() * 0.06,
        -0.4,
        1.5,
        SPARK_COLOR,
      );
    }
  }

  public update(dt: number): void {
    if (!this.mesh.visible) return;
    let active = 0;
    for (let i = 0; i < FX_COUNT; i++) {
      const life = this.life[i];
      if (life <= 0) continue;
      const age = this.age[i] + dt;
      if (age >= life) {
        this.life[i] = 0;
        this.mesh.setMatrixAt(i, _zero);
        continue;
      }
      this.age[i] = age;
      const damp = Math.exp(-this.drag[i] * dt);
      this.vx[i] *= damp;
      this.vy[i] *= damp;
      this.vz[i] *= damp;
      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      this.pz[i] += this.vz[i] * dt;
      const t = age / life;
      const s =
        this.baseScale[i] * Math.max(0.02, 1 + this.grow[i] * t) * (1 - t * t);
      _pos.set(this.px[i], this.py[i], this.pz[i]);
      _scl.set(s, s, s);
      _m.compose(_pos, _q, _scl);
      this.mesh.setMatrixAt(i, _m);
      active++;
    }
    this.activeCount = active;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (active === 0) this.mesh.visible = false;
  }

  public getActiveCount(): number {
    return this.activeCount;
  }

  public clear(): void {
    this.life.fill(0);
    this.mesh.visible = false;
  }

  public dispose(): void {
    this.root.remove(this.mesh);
    this.geo.dispose();
    this.mat.dispose();
    this.mesh.dispose();
  }
}
