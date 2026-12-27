import {
  BufferAttribute, BufferGeometry, CapsuleGeometry, CatmullRomCurve3, Color, CylinderGeometry, ExtrudeGeometry, Group,
  LatheGeometry, Mesh, MeshStandardMaterial, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
  type Material, type Object3D,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/** Colors shared by every scene. Brand colors come from the restaurant's theme. */
export type Palette = { brand: string; brandDark: string; brandSoft: string; ground: string };

export const ink = '#33241a';
export const cream = '#fff6e9';
export const white = '#ffffff';

type Look = { rough?: number; metal?: number; glow?: number };

/** Small modelling helpers. Everything is built in code, so there are no model files to download. */
export class Kit {
  private materials = new Map<string, MeshStandardMaterial>();
  constructor(readonly palette: Palette) {}

  mat(color: string, { rough = 0.62, metal = 0, glow = 0 }: Look = {}) {
    const key = `${color}|${rough}|${metal}|${glow}`;
    let material = this.materials.get(key);
    if (!material) {
      material = new MeshStandardMaterial({ color, roughness: rough, metalness: metal });
      if (glow) { material.emissive = new Color(color); material.emissiveIntensity = glow; }
      this.materials.set(key, material);
    }
    return material;
  }

  mesh(geometry: BufferGeometry, color: string | Material, look?: Look) {
    const mesh = new Mesh(geometry, typeof color === 'string' ? this.mat(color, look) : color);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
  /** Tiny parts skip the shadow pass: nobody sees their shadow, and phones feel the cost. */
  private sized(mesh: Mesh, size: number) {
    mesh.castShadow = size > 0.06;
    return mesh;
  }
  box(w: number, h: number, d: number, color: string, radius = 0.06, look?: Look) {
    const r = Math.min(radius, w / 2.01, h / 2.01, d / 2.01);
    return this.sized(this.mesh(new RoundedBoxGeometry(w, h, d, r < 0.03 ? 1 : 3, r), color, look), Math.max(w, h, d) / 2);
  }
  ball(r: number, color: string, look?: Look) {
    const detail = r < 0.05 ? 12 : r < 0.16 ? 20 : 32;
    return this.sized(this.mesh(new SphereGeometry(r, detail, Math.round(detail * 0.7)), color, look), r);
  }
  rod(r: number, h: number, color: string, look?: Look, rTop = r) {
    return this.sized(this.mesh(new CylinderGeometry(rTop, r, h, r < 0.06 ? 10 : 32), color, look), Math.max(r, h / 2));
  }
  pill(r: number, length: number, color: string, look?: Look) {
    return this.sized(this.mesh(new CapsuleGeometry(r, length, r < 0.03 ? 3 : 6, r < 0.03 ? 8 : 16), color, look), length / 2 + r);
  }
  ring(r: number, tube: number, color: string, arc = Math.PI * 2, look?: Look) {
    return this.mesh(new TorusGeometry(r, tube, tube < 0.05 ? 8 : 14, r < 0.1 ? 20 : 44, arc), color, look);
  }
  /** Spun from [radius, height] points, like a vase. */
  lathe(points: Array<[number, number]>, color: string, look?: Look) {
    return this.mesh(new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), 56), color, look);
  }
  tube(points: Array<[number, number, number]>, r: number, color: string, look?: Look) {
    const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)));
    return this.mesh(new TubeGeometry(curve, 32, r, 10), color, look);
  }
  /** A flat outline given soft, inflated edges. */
  puffy(shape: Shape, depth: number, bevel: number, color: string, look?: Look) {
    const geometry = new ExtrudeGeometry(shape, {
      depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 6, curveSegments: 20,
    });
    geometry.translate(0, 0, -depth / 2);
    return this.mesh(geometry, color, look);
  }
  heart(size: number, color: string, look?: Look) {
    const s = new Shape();
    s.moveTo(0, -0.5);
    s.bezierCurveTo(-0.75, -0.05, -0.62, 0.52, -0.28, 0.5);
    s.bezierCurveTo(-0.1, 0.5, 0, 0.34, 0, 0.28);
    s.bezierCurveTo(0, 0.34, 0.1, 0.5, 0.28, 0.5);
    s.bezierCurveTo(0.62, 0.52, 0.75, -0.05, 0, -0.5);
    const mesh = this.puffy(s, 0.1, 0.1, color, look);
    mesh.scale.setScalar(size);
    return mesh;
  }
  /** Rounded base every scene stands on, with its top at y = 0. */
  plinth(r: number, color: string) {
    const h = 0.24;
    const e = 0.08;
    const points: Array<[number, number]> = [[0, -h]];
    for (let i = 0; i <= 6; i++) points.push([r - e + Math.sin(i * Math.PI / 12) * e, -h + e - Math.cos(i * Math.PI / 12) * e]);
    for (let i = 0; i <= 6; i++) points.push([r - e + Math.cos(i * Math.PI / 12) * e, -e + Math.sin(i * Math.PI / 12) * e]);
    points.push([0, 0]);
    return this.lathe(points, color, { rough: 0.8 });
  }
  dispose() { this.materials.forEach(material => material.dispose()); }
}

export const at = <T extends Object3D>(object: T, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  object.position.set(x, y, z);
  object.rotation.set(rx, ry, rz);
  return object;
};
export const stretch = <T extends Object3D>(object: T, x: number, y: number, z: number) => {
  object.scale.set(x, y, z);
  return object;
};
export const group = (...children: Object3D[]) => {
  const parent = new Group();
  if (children.length) parent.add(...children);
  return parent;
};

export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
export const smooth = (a: number, b: number, value: number) => {
  const t = clamp((value - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Overshoots a little, then settles at 1. */
export const spring = (t: number) =>
  t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.exp(-6 * t) * Math.cos(9 * t) * (1 - t);
/** Frame-rate independent easing toward a target. */
export const damp = (from: number, to: number, speed: number, dt: number) => to + (from - to) * Math.exp(-speed * dt);

/** A bendy arm or leg: a tube between two moving points, rebuilt in place every frame. */
export class Limb {
  private static readonly rows = 14;
  private static readonly sides = 10;
  readonly mesh: Mesh;
  private points = new Float32Array((Limb.rows + 1) * Limb.sides * 3);
  private normals = new Float32Array((Limb.rows + 1) * Limb.sides * 3);
  private a = new Vector3(); private t = new Vector3(); private n = new Vector3(); private b = new Vector3();

  constructor(kit: Kit, private radius: number, color: string) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.points, 3));
    geometry.setAttribute('normal', new BufferAttribute(this.normals, 3));
    const index: number[] = [];
    for (let i = 0; i < Limb.rows; i++) for (let j = 0; j < Limb.sides; j++) {
      const a = i * Limb.sides + j;
      const b = i * Limb.sides + (j + 1) % Limb.sides;
      index.push(a, b, a + Limb.sides, b, b + Limb.sides, a + Limb.sides);
    }
    geometry.setIndex(index);
    this.mesh = kit.mesh(geometry, color, { rough: 0.8 });
    this.mesh.frustumCulled = false;
  }

  update(from: Vector3, elbow: Vector3, to: Vector3) {
    const { rows, sides } = Limb;
    for (let i = 0; i <= rows; i++) {
      const s = i / rows;
      const q = 1 - s;
      this.a.set(0, 0, 0).addScaledVector(from, q * q).addScaledVector(elbow, 2 * q * s).addScaledVector(to, s * s);
      this.t.set(0, 0, 0).addScaledVector(from, -q).addScaledVector(elbow, q - s).addScaledVector(to, s).normalize();
      this.n.set(0, 0, 1).addScaledVector(this.t, -this.t.z).normalize();
      this.b.crossVectors(this.t, this.n);
      for (let j = 0; j < sides; j++) {
        const angle = j / sides * Math.PI * 2;
        const c = Math.cos(angle), d = Math.sin(angle);
        const k = (i * sides + j) * 3;
        for (let axis = 0; axis < 3; axis++) {
          const normal = this.n.getComponent(axis) * c + this.b.getComponent(axis) * d;
          this.normals[k + axis] = normal;
          this.points[k + axis] = this.a.getComponent(axis) + normal * this.radius;
        }
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.normal.needsUpdate = true;
  }
}

/** Soft clay puffs that swell and shrink as they drift: steam, exhaust. */
export class Puffs {
  readonly root = new Group();
  constructor(kit: Kit, count: number, private size: number, private path: [number, number, number], private speed: number, color = white) {
    for (let i = 0; i < count; i++) {
      const puff = kit.ball(1, color, { rough: 1 });
      puff.castShadow = false;
      this.root.add(puff);
    }
  }
  update(t: number) {
    const count = this.root.children.length;
    this.root.children.forEach((puff, i) => {
      const p = (t * this.speed + i / count) % 1;
      const wobble = Math.sin(p * 6 + i * 2) * 0.05;
      puff.position.set(this.path[0] * p + wobble, this.path[1] * p, this.path[2] * p);
      puff.scale.setScalar(Math.max(0.0001, this.size * Math.sin(Math.PI * Math.pow(p, 0.7)) * (0.8 + 0.2 * Math.sin(i * 5))));
    });
  }
}
