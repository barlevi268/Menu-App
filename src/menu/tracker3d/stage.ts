import {
  BoxGeometry, Color, DirectionalLight, DynamicDrawUsage, Group, HemisphereLight, InstancedMesh, MeshStandardMaterial,
  NeutralToneMapping, Object3D, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Scene as World, Vector3, WebGLRenderer, type BufferGeometry, type Mesh,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Bag, restingPose } from './bag';
import { foods, snackOrder } from './food';
import { clamp, damp, Kit, spring, type Palette } from './kit';
import { scenes, type Mood, type Scene } from './scenes';

export type StageOptions = {
  canvas: HTMLCanvasElement;
  brand: string;
  dark: boolean;
  /** Draw one settled picture per change instead of animating. */
  still: boolean;
  onLost: () => void;
};

const FOV = 22;
const VIEW = { width: 4.25, height: 3.8, middle: 1.02 };

/** Keeps extreme brand colors from losing all shading: pure black and white show no form. */
function makePalette(brand: string, dark: boolean): Palette {
  const color = new Color(brand);
  const hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl);
  color.setHSL(hsl.h, hsl.s, clamp(hsl.l, 0.2, 0.9));
  const mix = (other: string, amount: number) => `#${color.clone().lerp(new Color(other), amount).getHexString()}`;
  return {
    brand: `#${color.getHexString()}`,
    brandDark: mix('#1d1410', 0.35),
    brandSoft: mix('#fff4e6', 0.72),
    ground: dark ? mix('#4a4550', 0.72) : mix('#fff6ea', 0.72),
  };
}

export class Stage {
  private renderer: WebGLRenderer;
  private world = new World();
  private camera = new PerspectiveCamera(FOV, 1, 0.1, 40);
  private kit: Kit;
  private bag: Bag;
  private current: { mood: Mood; scene: Scene; attached: Object3D[]; since: number } | null = null;
  private next: Mood | null = null;
  private leaving = 0;
  private time = 0;
  private last = 0;
  private frame = 0;
  private awake = false;
  private sharpness = 2; private pace = 1 / 60; private paced = 0;
  private size = { width: 0, height: 0 };
  private spin = 0; private spinTarget = 0; private tilt = 0; private tiltTarget = 0;
  private snacks: Array<{ object: Object3D; age: number; side: number }> = [];
  private fed = 0;
  private confetti: InstancedMesh;
  private bits: Array<{ x: number; y: number; z: number; vx: number; vy: number; vz: number; spin: number }> = [];
  private confettiAge = Infinity;
  private helper = new Object3D();
  private mouth = new Vector3();
  private environment: ReturnType<PMREMGenerator['fromScene']>;
  private onLost = (event: Event) => { event.preventDefault(); this.sleep(); this.options.onLost(); };

  constructor(private options: StageOptions) {
    const { canvas, dark } = options;
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    canvas.addEventListener('webglcontextlost', this.onLost);

    const pmrem = new PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environment = pmrem.fromScene(room, 0.05);
    room.dispose();
    pmrem.dispose();
    this.world.environment = this.environment.texture;
    this.world.environmentIntensity = dark ? 0.3 : 0.36;

    const sun = new DirectionalLight('#fff1dc', dark ? 2.7 : 3);
    sun.position.set(-3.2, 6, 4.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.radius = 5;
    sun.shadow.normalBias = 0.025;
    Object.assign(sun.shadow.camera, { left: -2.9, right: 2.9, top: 3.4, bottom: -2.4, near: 1, far: 14 });
    this.world.add(sun, new HemisphereLight('#ffffff', '#e8a77c', 0.42));

    this.kit = new Kit(makePalette(options.brand, dark));
    const plinth = this.kit.plinth(2.02, this.kit.palette.ground);
    this.world.add(plinth);
    this.bag = new Bag(this.kit);
    this.world.add(this.bag.root);

    this.confetti = new InstancedMesh(new BoxGeometry(0.07, 0.105, 0.012), new MeshStandardMaterial({ roughness: 0.5 }), 110);
    this.confetti.instanceMatrix.setUsage(DynamicDrawUsage);
    this.confetti.frustumCulled = false;
    this.confetti.visible = false;
    const colors = [this.kit.palette.brand, '#ffc83d', '#ff7f8f', '#4fd1a1', '#6fb7ff'].map(c => new Color(c));
    for (let i = 0; i < this.confetti.count; i++) this.confetti.setColorAt(i, colors[i % colors.length]);
    this.world.add(this.confetti);
  }

  setMood(mood: Mood) {
    if (this.next === mood || (!this.next && this.current?.mood === mood)) return;
    this.next = mood;
    this.leaving = this.current && !this.options.still ? 0.26 : 0;
    if (this.options.still) this.settle();
  }

  resize(width: number, height: number) {
    if (!width || !height) return;
    this.size = { width, height };
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.sharpness));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    // Resizing wipes the canvas, so redraw before the browser paints it empty.
    this.draw();
  }

  /** Turns the scene, from -1 to 1. */
  look(x: number, y: number) { this.spinTarget = clamp(x, -1, 1) * 0.62; this.tiltTarget = clamp(y, -1, 1) * 0.16; }

  feed() {
    if (this.options.still || this.snacks.length > 3) return;
    const object = foods[snackOrder[this.fed % snackOrder.length]](this.kit);
    this.world.add(object);
    this.snacks.push({ object, age: 0, side: this.fed++ % 2 ? 1 : -1 });
  }

  celebrate() {
    if (this.options.still) return;
    this.confettiAge = 0;
    this.bits = Array.from({ length: this.confetti.count }, (_, i) => {
      const a = Math.random() * Math.PI * 2, out = 0.5 + Math.random() * 1.5;
      return { x: (i % 2 ? 1 : -1) * 0.5, y: 1.7, z: 0, vx: Math.cos(a) * out, vy: 2.6 + Math.random() * 2.2, vz: Math.sin(a) * out * 0.8 + 0.4, spin: 3 + Math.random() * 7 };
    });
  }

  wake() {
    if (this.awake || this.options.still) return;
    this.awake = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.awake) return;
      this.frame = requestAnimationFrame(loop);
      const elapsed = (now - this.last) / 1000;
      this.keepPace(elapsed);
      this.advance(Math.min(0.05, elapsed));
      this.last = now;
      this.draw();
    };
    this.frame = requestAnimationFrame(loop);
  }
  /** Trades sharpness for smoothness on phones that cannot keep up. */
  private keepPace(elapsed: number) {
    // Long gaps are the page being in the background, not a slow phone.
    if (elapsed > 0.25 || this.sharpness <= 1) return;
    this.pace += (elapsed - this.pace) * 0.05;
    // Battery savers cap pages at 30 frames a second, which less sharpness cannot fix.
    if (++this.paced < 90 || this.pace < 1 / 26) return;
    this.sharpness = this.sharpness > 1.5 ? 1.5 : 1;
    this.paced = 0;
    this.pace = 1 / 60;
    this.resize(this.size.width, this.size.height);
  }
  sleep() { this.awake = false; cancelAnimationFrame(this.frame); }

  /** Plays ahead without drawing, for a finished-looking still picture. */
  settle(seconds = 3.4) {
    for (let t = 0; t < seconds; t += 1 / 30) this.advance(1 / 30);
    this.draw();
  }

  advance(dt: number) {
    this.time += dt;
    if (this.next) {
      this.leaving -= dt;
      if (this.leaving <= 0) this.swap(this.next);
      else this.current?.scene.root.scale.setScalar(Math.max(0.001, this.leaving / 0.26));
    }
    if (this.current) {
      const { scene, since } = this.current;
      const t = this.time - since;
      if (!this.next) {
        // Props pop up one after another.
        scene.root.scale.setScalar(1);
        scene.root.children.forEach((child, i) => {
          const grow = spring((t - i * 0.05) / 0.85);
          child.userData.size ??= child.scale.clone();
          if (t < 1.6) child.scale.copy(child.userData.size).multiplyScalar(Math.max(0.001, grow));
          else if (!child.userData.grown) { child.scale.copy(child.userData.size); child.userData.grown = true; }
        });
      }
      const pose = restingPose();
      if (t >= 0) scene.update(t, pose);
      if (this.next) { pose.y += 0.25; }
      this.bag.update(pose, this.time, dt);
    }
    this.moveSnacks(dt);
    this.moveConfetti(dt);
    this.spin = damp(this.spin, this.spinTarget, 6, dt);
    this.tilt = damp(this.tilt, this.tiltTarget, 6, dt);
  }

  draw() {
    const half = Math.tan(FOV / 2 * Math.PI / 180);
    const distance = Math.max(VIEW.height / 2 / half, VIEW.width / 2 / half / this.camera.aspect) + 0.5;
    const turn = 0.2 + this.spin, up = 0.24 + this.tilt;
    this.camera.position.set(Math.sin(turn) * Math.cos(up) * distance, VIEW.middle + Math.sin(up) * distance, Math.cos(turn) * Math.cos(up) * distance);
    this.camera.lookAt(0, VIEW.middle, 0);
    this.renderer.render(this.world, this.camera);
  }

  dispose() {
    this.sleep();
    this.options.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.world.traverse(object => release(object));
    this.current?.attached.forEach(object => object.traverse(release));
    this.confetti.dispose();
    this.kit.dispose();
    this.environment.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private swap(mood: Mood) {
    if (this.current) {
      this.current.attached.forEach(object => { object.removeFromParent(); object.traverse(release); });
      this.world.remove(this.current.scene.root);
      this.current.scene.root.traverse(release);
      this.bag.bump(3);
    }
    const scene = scenes[mood](this.kit);
    this.current = { mood, scene, attached: scene.attach?.(this.bag) ?? [], since: this.time };
    this.bag.wear(scene.hat);
    this.world.add(scene.root);
    this.next = null;
  }

  private moveSnacks(dt: number) {
    this.snacks = this.snacks.filter(snack => {
      snack.age += dt;
      const p = snack.age / 0.72;
      this.bag.body.updateWorldMatrix(true, false);
      this.mouth.copy(this.bag.opening).applyMatrix4(this.bag.body.matrixWorld);
      if (p >= 1) {
        this.world.remove(snack.object);
        snack.object.traverse(release);
        this.bag.chew();
        return false;
      }
      const startX = snack.side * 1.9;
      snack.object.position.set(startX + (this.mouth.x - startX) * p, 1.1 + (this.mouth.y - 1.1) * p + 4 * p * (1 - p) * 0.95, 1.1 + (this.mouth.z - 1.1) * p);
      snack.object.rotation.set(p * 3, p * 5 * snack.side, 0);
      snack.object.scale.setScalar(1.25 * Math.min(1, p * 8) * (1 - Math.max(0, p - 0.8) * 2.2));
      return true;
    });
  }

  private moveConfetti(dt: number) {
    this.confettiAge += dt;
    this.confetti.visible = this.confettiAge < 3.2;
    if (!this.confetti.visible) return;
    const fade = clamp((3.2 - this.confettiAge) / 0.5);
    this.bits.forEach((bit, i) => {
      bit.vy = Math.max(-1.25, bit.vy - 6.5 * dt);
      const drag = Math.exp(-0.9 * dt);
      bit.vx *= drag; bit.vz *= drag;
      bit.x += bit.vx * dt + Math.sin(this.confettiAge * 4 + i) * 0.005; bit.y += bit.vy * dt; bit.z += bit.vz * dt;
      const landed = bit.y < 0.02 && Math.hypot(bit.x, bit.z) < 1.95;
      if (landed) { bit.y = 0.02; bit.vx = bit.vz = 0; }
      this.helper.position.set(bit.x, bit.y, bit.z);
      if (landed) this.helper.rotation.set(Math.PI / 2, 0, i);
      else this.helper.rotation.set(this.confettiAge * bit.spin, i, this.confettiAge * bit.spin * 0.6);
      this.helper.scale.setScalar(fade);
      this.helper.updateMatrix();
      this.confetti.setMatrixAt(i, this.helper.matrix);
    });
    this.confetti.instanceMatrix.needsUpdate = true;
  }
}

/** Geometries belong to one mesh each; materials are shared and freed with the kit. */
function release(object: Object3D) {
  const geometry = (object as Mesh).geometry as BufferGeometry | undefined;
  geometry?.dispose();
}
