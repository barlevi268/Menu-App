import { BufferAttribute, BufferGeometry, DoubleSide, Group, Shape, Vector3, type Object3D } from 'three';
import { at, clamp, damp, group, ink, Kit, Limb, smooth, stretch, white } from './kit';

const W = 1.22, D = 0.82, H = 1.42;
const FLOOR = 0.3;
const KRAFT = '#d9a873';
const KRAFT_DARK = '#b07a48';

export type Hat = 'none' | 'chef' | 'helmet' | 'party' | 'bow';
export type Mouth = 'smile' | 'open' | 'flat' | 'sad' | 'oh';

/** Where the bag wants to be. Scenes set this every frame and the bag eases toward it. */
export type Pose = {
  x: number; y: number; z: number;
  turn: number; lean: number; nod: number; scale: number;
  /** Hand positions relative to the middle of the bag's body. */
  left: [number, number, number]; right: [number, number, number];
  leftFoot: [number, number, number]; rightFoot: [number, number, number];
  mouth: Mouth; happy: boolean; look: [number, number];
};

export const restingPose = (): Pose => ({
  x: 0, y: 0, z: 0, turn: 0, lean: 0, nod: 0, scale: 0.88,
  left: [-0.86, -0.24, 0.2], right: [0.86, -0.24, 0.2],
  leftFoot: [-0.26, 0, 0.06], rightFoot: [0.26, 0, 0.06],
  mouth: 'smile', happy: false, look: [0, 0],
});

/** An open paper bag: rounded base, pleated sides, a slight belly and a pinked top edge. */
function bagGeometry() {
  const around = 192, up = 30, base = 6;
  const points: number[] = [], index: number[] = [];
  // A box with rounded corners, sampled evenly along its edge so the pinked teeth are all one size.
  const corner = (n: number) => Math.sign(n) * Math.pow(Math.abs(n), 2 / 7);
  const outline: Array<[number, number]> = [];
  const fine = Array.from({ length: 6001 }, (_, i) => {
    const a = i / 6000 * Math.PI * 2;
    return [corner(Math.cos(a)), corner(Math.sin(a))] as [number, number];
  });
  const lengths = [0];
  for (let i = 1; i <= 6000; i++) lengths.push(lengths[i - 1] + Math.hypot((fine[i][0] - fine[i - 1][0]) * W, (fine[i][1] - fine[i - 1][1]) * D));
  for (let i = 0, k = 0; i < around; i++) {
    while (lengths[k + 1] < i / around * lengths[6000]) k++;
    outline.push(fine[k]);
  }
  const rows = base + up;
  for (let r = 0; r <= rows; r++) {
    const rounding = Math.min(1, r / base) * Math.PI / 2;
    const v = r <= base ? 0 : (r - base) / up;
    const inset = r === 0 ? 1 : 0.1 * (1 - Math.sin(rounding));
    const y0 = r <= base ? 0.1 * (1 - Math.cos(rounding)) : 0.1 + v * (H - 0.1);
    for (let i = 0; i < around; i++) {
      const [cx, cz] = outline[i];
      const angle = Math.atan2(cz, cx);
      const c = Math.cos(angle), s = Math.sin(angle);
      const size = 1 + 0.05 * Math.sin(Math.PI * v) - 0.03 * v;
      const pleat = 0.17 * Math.pow(v, 1.3) * Math.exp(-Math.pow(cz / 0.3, 2)) * smooth(0.7, 1, Math.abs(cx));
      const crease = 0.004 * Math.sin(angle * 5 + v * 9) * Math.sin(v * 13 + angle * 3) * smooth(0, 0.3, v);
      const x = cx * Math.max(0, W / 2 * size - (r === 0 ? W / 2 : inset)) - Math.sign(cx) * pleat + crease * c;
      const z = cz * Math.max(0, D / 2 * size - (r === 0 ? D / 2 : inset)) + crease * s;
      const tooth = Math.abs(((i / around * 32) % 1) - 0.5) * 2;
      points.push(x, y0 + smooth(0.93, 1, v) * tooth * 0.055, z);
    }
  }
  for (let r = 0; r < rows; r++) for (let i = 0; i < around; i++) {
    const a = r * around + i, b = r * around + (i + 1) % around;
    index.push(a, a + around, b, b, a + around, b + around);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.translate(0, -H / 2, 0);
  return geometry;
}

function glove(kit: Kit, side: number) {
  return group(
    stretch(kit.ball(0.125, white, { rough: 0.7 }), 1, 1.05, 0.85),
    at(kit.pill(0.045, 0.07, white, { rough: 0.7 }), -side * 0.09, 0.08, 0.04, 0, 0, side * 0.7),
  );
}

function shoe(kit: Kit) {
  return group(
    at(kit.box(0.27, 0.07, 0.42, white, 0.035), 0, 0.035, 0.05),
    at(stretch(kit.ball(0.13, kit.palette.brand, { rough: 0.45 }), 0.95, 0.95, 1.4), 0, 0.09, 0.05),
    at(kit.box(0.12, 0.02, 0.1, white, 0.01), 0, 0.205, 0.07, 0.25),
  );
}

function hats(kit: Kit): Record<Exclude<Hat, 'none'>, Object3D> {
  const { brand, brandDark } = kit.palette;
  const chef = group(at(stretch(kit.lathe([[0.4, 0], [0.43, 0.02], [0.42, 0.3], [0, 0.3]], white, { rough: 0.8 }), 1.15, 1, 0.92), 0, 0, 0));
  chef.add(at(stretch(kit.ring(0.435, 0.035, brand), 1.15, 0.92, 1), 0, 0.06, 0, Math.PI / 2));
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2;
    chef.add(at(kit.ball(0.25, white, { rough: 0.8 }), Math.cos(a) * 0.36, 0.44, Math.sin(a) * 0.26));
  }
  chef.add(at(stretch(kit.ball(0.4, white, { rough: 0.8 }), 1.05, 0.8, 0.85), 0, 0.52, 0));

  const dome: Array<[number, number]> = [];
  for (let i = 0; i <= 14; i++) dome.push([Math.cos(i / 14 * Math.PI / 2) * 0.66, Math.sin(i / 14 * Math.PI / 2) * 0.6]);
  const helmet = group(
    stretch(kit.lathe([[0.6, -0.08], [0.66, -0.04], ...dome], brand, { rough: 0.28 }), 1.02, 1, 0.8),
    at(stretch(kit.ring(0.655, 0.045, brandDark), 1.02, 0.8, 1), 0, -0.02, 0, Math.PI / 2),
    at(stretch(kit.ball(0.4, brandDark, { rough: 0.35 }), 1.1, 0.16, 0.8), 0, 0.02, 0.42, 0.15),
  );
  const stripe = kit.ring(0.61, 0.05, white, Math.PI, { rough: 0.3 });
  helmet.add(at(stretch(stripe, 0.8, 1, 1.6), 0, 0, 0, 0, Math.PI / 2, 0));

  const party = group(
    kit.lathe([[0.36, 0], [0.37, 0.02], [0.02, 0.72], [0, 0.72]], brand, { rough: 0.5 }),
    at(kit.ring(0.29, 0.03, white), 0, 0.17, 0, Math.PI / 2),
    at(kit.ring(0.19, 0.03, '#ffc83d'), 0, 0.37, 0, Math.PI / 2),
    at(kit.ring(0.1, 0.03, white), 0, 0.55, 0, Math.PI / 2),
    at(kit.ball(0.1, '#ffc83d'), 0, 0.75, 0),
  );
  party.rotation.z = -0.12;

  const loop = (side: number) => {
    const shape = new Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(side * 0.12, 0.34, side * 0.56, 0.36, side * 0.52, 0.06);
    shape.bezierCurveTo(side * 0.5, -0.2, side * 0.16, -0.16, 0, 0);
    return kit.puffy(shape, 0.08, 0.05, brand, { rough: 0.4 });
  };
  const tail = (side: number) => at(kit.box(0.13, 0.36, 0.05, brandDark, 0.025), side * 0.13, -0.2, 0, 0, 0, side * 0.4);
  const bow = group(loop(-1), loop(1), tail(-1), tail(1), at(kit.ball(0.12, brandDark, { rough: 0.4 }), 0, 0.02, 0.03));

  return { chef, helmet, party, bow };
}

/** The narrator. Owns its body, face, clothes and limbs; scenes only pose it. */
export class Bag {
  readonly root = new Group();
  readonly body = new Group();
  /** Follow the hands, for things the bag holds. */
  readonly leftHand: Group; readonly rightHand: Group;
  readonly opening = new Vector3(0, H / 2, 0);
  private pose = restingPose();
  private limbs: [Limb, Limb, Limb, Limb];
  private feet: [Group, Group];
  private hands: [Vector3, Vector3] = [new Vector3(...this.pose.left), new Vector3(...this.pose.right)];
  private footAt: [Vector3, Vector3] = [new Vector3(...this.pose.leftFoot), new Vector3(...this.pose.rightFoot)];
  private hats: ReturnType<typeof hats>;
  private eyes = new Group(); private happyEyes = new Group();
  private mouths: Record<Mouth, Object3D>;
  private squash = 0; private squashSpeed = 0; private chewing = 0;
  private from = new Vector3(); private elbow = new Vector3(); private to = new Vector3();

  constructor(kit: Kit) {
    const paper = kit.mat(KRAFT, { rough: 0.86 }).clone();
    paper.side = DoubleSide;
    const inside = kit.box(W * 0.88, 0.02, D * 0.84, '#8a5a30', 0.01);
    inside.position.y = H / 2 - 0.2;
    this.body.add(kit.mesh(bagGeometry(), paper), inside);

    const face = group();
    face.position.set(0, 0.12, D / 2 + 0.017);
    for (const side of [-1, 1]) {
      const eye = group(
        stretch(kit.ball(0.088, ink, { rough: 0.16 }), 0.85, 1.12, 0.5),
        at(kit.ball(0.026, white, { glow: 0.6 }), -0.022, 0.038, 0.04),
        at(kit.ball(0.012, white, { glow: 0.6 }), 0.026, -0.03, 0.043),
      );
      this.eyes.add(at(eye, side * 0.24, 0.08, 0));
      this.happyEyes.add(at(kit.ring(0.08, 0.026, ink, Math.PI, { rough: 0.3 }), side * 0.24, 0.05, 0.01));
      const cheek = stretch(kit.ball(0.075, '#f08a74', { rough: 0.9 }), 1.15, 0.8, 0.22);
      cheek.castShadow = false;
      face.add(at(cheek, side * 0.4, -0.06, 0));
    }
    const lips = (points: Array<[number, number, number]>) => kit.tube(points, 0.024, ink, { rough: 0.4 });
    const grin = new Shape();
    grin.moveTo(-0.13, 0.04);
    grin.bezierCurveTo(-0.06, 0.02, 0.06, 0.02, 0.13, 0.04);
    grin.bezierCurveTo(0.14, -0.14, -0.14, -0.14, -0.13, 0.04);
    const open = group(
      kit.puffy(grin, 0.004, 0.012, '#5e1b1b', { rough: 0.5 }),
      at(stretch(kit.ball(0.06, '#f2776b'), 1.1, 0.55, 0.3), 0, -0.065, 0.008),
    );
    this.mouths = {
      smile: lips([[-0.1, 0.02, 0], [-0.05, -0.035, 0.005], [0, -0.052, 0.006], [0.05, -0.035, 0.005], [0.1, 0.02, 0]]),
      flat: lips([[-0.06, -0.02, 0], [0, -0.022, 0.004], [0.06, -0.02, 0]]),
      sad: lips([[-0.09, -0.07, 0], [-0.045, -0.025, 0.005], [0, -0.012, 0.006], [0.045, -0.025, 0.005], [0.09, -0.07, 0]]),
      oh: stretch(kit.ball(0.075, '#5e1b1b'), 0.85, 1.05, 0.3),
      open,
    };
    const mouth = group(...Object.values(this.mouths));
    mouth.position.y = -0.09;
    face.add(this.eyes, this.happyEyes, mouth);
    this.body.add(face, at(kit.heart(0.25, kit.palette.brand, { rough: 0.35 }), 0, -0.4, D / 2 + 0.012));

    this.hats = hats(kit);
    Object.values(this.hats).forEach(hat => { hat.visible = false; this.body.add(hat); });
    this.hats.chef.position.set(0, H / 2 - 0.04, 0);
    this.hats.helmet.position.set(0, H / 2 - 0.02, 0);
    this.hats.party.position.set(0.02, H / 2 - 0.02, 0);
    this.hats.bow.position.set(0, H / 2 + 0.03, D / 2 - 0.06);

    this.leftHand = glove(kit, -1);
    this.rightHand = glove(kit, 1);
    this.limbs = [new Limb(kit, 0.055, KRAFT_DARK), new Limb(kit, 0.055, KRAFT_DARK), new Limb(kit, 0.065, KRAFT_DARK), new Limb(kit, 0.065, KRAFT_DARK)];
    this.feet = [shoe(kit), shoe(kit)];
    this.body.add(this.leftHand, this.rightHand, this.limbs[0].mesh, this.limbs[1].mesh);
    this.root.add(this.body, this.limbs[2].mesh, this.limbs[3].mesh, ...this.feet);
  }

  wear(hat: Hat) {
    for (const name in this.hats) this.hats[name as keyof typeof this.hats].visible = name === hat;
  }
  /** Squash and bounce back, from a landing or a snack. */
  bump(force = 3) { this.squashSpeed -= force; }
  chew() { this.chewing = 0.9; this.bump(3.4); }

  update(target: Pose, t: number, dt: number) {
    const p = this.pose;
    const ease = (from: number, to: number, speed = 11) => damp(from, to, speed, dt);
    p.x = ease(p.x, target.x); p.y = ease(p.y, target.y, 22); p.z = ease(p.z, target.z);
    p.turn = ease(p.turn, target.turn, 8); p.lean = ease(p.lean, target.lean); p.nod = ease(p.nod, target.nod);
    p.scale = ease(p.scale, target.scale, 8);
    p.look[0] = ease(p.look[0], target.look[0], 7); p.look[1] = ease(p.look[1], target.look[1], 7);

    // A damped spring, in small steps so a slow frame cannot make it explode.
    for (let left = dt; left > 0; left -= 1 / 120) {
      const step = Math.min(left, 1 / 120);
      this.squashSpeed += (-190 * this.squash - 11 * this.squashSpeed) * step;
      this.squash += this.squashSpeed * step;
    }
    this.chewing = Math.max(0, this.chewing - dt);
    const breathe = Math.sin(t * 2.4) * 0.012;
    const tall = 1 + clamp(this.squash + breathe, -0.3, 0.3);
    const wide = 1 / Math.sqrt(tall);

    this.root.position.set(p.x, 0, p.z);
    this.root.rotation.y = p.turn;
    this.root.scale.setScalar(p.scale);
    this.body.position.y = FLOOR + p.y + H / 2 * tall;
    this.body.rotation.set(p.nod, 0, p.lean);
    this.body.scale.set(wide, tall, wide);

    [target.left, target.right].forEach((goal, i) => {
      const hand = this.hands[i];
      hand.set(ease(hand.x, goal[0], 15), ease(hand.y, goal[1], 15), ease(hand.z, goal[2], 15));
      const side = i ? 1 : -1;
      this.from.set(side * (W / 2 - 0.05), 0.0, 0.05);
      this.elbow.copy(this.from).lerp(hand, 0.5);
      this.elbow.x += side * 0.12; this.elbow.y -= 0.17;
      this.limbs[i].update(this.from, this.elbow, hand);
      (i ? this.rightHand : this.leftHand).position.copy(hand);
    });
    [target.leftFoot, target.rightFoot].forEach((goal, i) => {
      const foot = this.footAt[i];
      foot.set(ease(foot.x, goal[0]), ease(foot.y, goal[1], 22), ease(foot.z, goal[2]));
      this.feet[i].position.copy(foot);
      this.from.set((i ? 1 : -1) * 0.26, FLOOR + p.y + 0.06, 0);
      this.to.set(foot.x, foot.y + 0.12, foot.z);
      this.elbow.copy(this.from).lerp(this.to, 0.5);
      this.elbow.z += clamp(0.34 - this.from.distanceTo(this.to), 0, 0.2);
      this.limbs[2 + i].update(this.from, this.elbow, this.to);
    });

    const chewing = this.chewing > 0;
    const happy = target.happy || chewing;
    this.eyes.visible = !happy;
    this.happyEyes.visible = happy;
    const blink = t % 3.7;
    this.eyes.scale.y = blink < 0.14 ? Math.max(0.08, Math.abs(blink / 0.07 - 1)) : 1;
    this.eyes.position.set(p.look[0] * 0.05, p.look[1] * 0.04, 0);
    const mouth: Mouth = chewing ? (Math.floor(this.chewing * 9) % 2 ? 'oh' : 'smile') : target.mouth;
    for (const name in this.mouths) this.mouths[name as Mouth].visible = name === mouth;
  }
}
